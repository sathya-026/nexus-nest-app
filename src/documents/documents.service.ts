import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AgentsService } from "../agents/agents.service";
import { Document, DocumentStatus } from "./entities/document.entity";
import { UpdateDocDto } from "./dto/update-doc.dto";
import { Job, JobType } from "../jobs/entities/job.entity";
import { uuidv7 } from "uuidv7";
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-codes';

import { issueSignedToken, presignUrl, del } from '@vercel/blob';



import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";


@Injectable()
export class DocumentsService {
  private s3: S3Client;
  private bucket: string;

  constructor(
    @InjectRepository(Document)
    private readonly docsRepo: Repository<Document>,
    private readonly agentsService: AgentsService,
    private readonly config: ConfigService,
  ) {
    // this.initS3Client(config);
  }

  private initS3Client = (config: ConfigService) => {
    this.s3 = new S3Client({
      region: config.get<string>("aws.region"),
      credentials: {
        accessKeyId: config.get<string>("aws.accessKeyId"),
        secretAccessKey: config.get<string>("aws.secretAccessKey"),
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    this.bucket = config.get<string>("aws.s3Bucket");
  }

  /**
   * Returns a pre-signed S3 URL + creates a pending Document record.
   * Upload flow: frontend gets URL → uploads directly to S3 → calls confirmUpload.
   */
  async getUploadUrl(
    orgId: string,
    agentId: string,
    fileName: string,
    fileType: string,
  ): Promise<{ uploadUrl: string; documentId: string; s3Key: string }> {
    await this.agentsService.findOne(orgId, agentId);

    const s3Key = `${orgId}/${agentId}/${Date.now()}_${fileName}`;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: s3Key,
      ContentType: fileType,
    });
    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 600 });

    const doc = this.docsRepo.create({
      agentId,
      name: fileName,
      fileType,
      s3Key,
      status: DocumentStatus.PENDING,
    });
    const saved = await this.docsRepo.save(doc);

    return { uploadUrl, documentId: saved.id, s3Key };
  }

  async getVercelUploadUrl(
    orgId: string,
    agentId: string,
    fileName: string,
    fileType: string,
  ): Promise<{ uploadUrl: string; documentId: string; }> {
    await this.agentsService.findOne(orgId, agentId);

    const signedToken = await issueSignedToken({
      operations: ['put'],
      token: this.config.get<string>('vercelBlob.readWriteToken'),
      storeId: this.config.get<string>('vercelBlob.storeId')
    });
    const vercelKey = `${orgId}:${agentId}:${Date.now()}_${fileName}`;
    const preSignResult = await presignUrl(
      signedToken,
      {
        operation: 'put',
        pathname: `${vercelKey}`,
        access: 'private',
      });

    const doc = this.docsRepo.create({
      agentId,
      name: fileName,
      fileType,
      s3Key: vercelKey,
      status: DocumentStatus.PENDING,
    });
    const saved = await this.docsRepo.save(doc);

    return { uploadUrl: preSignResult.presignedUrl, documentId: saved.id };
  }

  /**
   * Called after the frontend confirms the upload succeeded.
   * Marks the document 'indexing' and enqueues the job in one transaction,
   * so neither can exist without the other. agent-core's worker picks it up.
   */
  async confirmUpload(
    orgId: string,
    agentId: string,
    documentId: string,
    description: string,
    requestId?: string,
  ): Promise<Document> {
    const doc = await this.findOne(orgId, agentId, documentId);

    await this.docsRepo.manager.transaction(async (manager) => {
      await manager.update(Document, doc.id, {
        status: DocumentStatus.INDEXING,
        description,
      });
      // orIgnore: a repeated confirm while a job is still active adds nothing
      await manager
        .createQueryBuilder()
        .insert()
        .into(Job)
        .values({
          id: uuidv7(),
          orgId,
          agentId: doc.agentId,
          type: JobType.INDEX_DOCUMENT,
          input: { document_id: doc.id },
          dedupeKey: `${JobType.INDEX_DOCUMENT}:${doc.id}`,
          requestId: requestId?.slice(0, 64),
        })
        .orIgnore()
        .execute();
    });

    return { ...doc, status: DocumentStatus.INDEXING, description } as Document;
  }

  async findAll(orgId: string, agentId: string): Promise<Document[]> {
    await this.agentsService.findOne(orgId, agentId);
    return this.docsRepo.find({ where: { agentId } });
  }

  async findOne(
    orgId: string,
    agentId: string,
    documentId: string,
  ): Promise<Document> {
    await this.agentsService.findOne(orgId, agentId);
    const doc = await this.docsRepo.findOne({
      where: { id: documentId, agentId },
    });
    if (!doc) throw new AppException(
      ErrorCode.RESOURCE_NOT_FOUND,
      HttpStatus.NOT_FOUND,
      "Document not found",
    );
    return doc;
  }

  async remove(
    orgId: string,
    agentId: string,
    documentId: string,
  ): Promise<void> {
    const doc = await this.findOne(orgId, agentId, documentId);

    // Delete from S3 first, then DB (order matters for cleanup consistency)
    await this.s3.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: doc.s3Key }),
    );
    await this.docsRepo.remove(doc);
  }

    async removeVercel(
    orgId: string,
    agentId: string,
    documentId: string,
  ): Promise<void> {
    const doc = await this.findOne(orgId, agentId, documentId);

    await del(doc.s3Key);
    await this.docsRepo.remove(doc);
  }

  async updateDoc(
    orgId: string,
    agentId: string,
    documentId: string,
    payload: UpdateDocDto
  ): Promise<Document> {
    // Ownership check: 404/403 unless the document belongs to this org's agent
    await this.findOne(orgId, agentId, documentId);
    await this.docsRepo.update(documentId, { description: payload.description });
    return this.findOne(orgId, agentId, documentId);
  }

  // Called by agent-core after indexing completes
  async updateStatus(
    documentId: string,
    status: DocumentStatus,
    chunkCount?: number,
  ): Promise<void> {
    await this.docsRepo.update(documentId, {
      status,
      ...(chunkCount !== undefined && { chunkCount }),
    });
  }
}
