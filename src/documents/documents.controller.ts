import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { AuthUser } from '@modules/auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '@common/decorators';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { DocumentsService } from './documents.service';
import { UpdateDocDto } from './dto/update-doc.dto';
import { ConfigService } from '@nestjs/config';
import { Roles } from '@common/decorators/roles.decorator';
import { Role } from '@common/enums/role.enum';
import { Request } from 'express';

class RequestUploadDto {
  @IsString() fileName: string;
  @IsString() fileType: string; // MIME type, e.g. "application/pdf"
}

@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/:agentId/documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService, private readonly config: ConfigService) { }

  private readonly logger = new Logger('DocumentsController');

  @Post('upload-url')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Get a pre-signed S3 URL to upload a document' })
  @ApiBody({ type: RequestUploadDto })
  getUploadUrl(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Body() dto: RequestUploadDto,
  ) {
    return this.documentsService.getVercelUploadUrl(
      user.orgId,
      agentId,
      dto.fileName,
      dto.fileType,
    );
  }

  @Post(':documentId/confirm')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Confirm S3 upload succeeded — triggers indexing' })
  async confirmUpload(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateDocDto,
    @Param('agentId') agentId: string,
    @Param('documentId') documentId: string,
    @Req() req: Request,
  ) {
    const doc = await this.documentsService.confirmUpload(
      user.orgId,
      agentId,
      documentId,
      dto.description,
      (req as any).id as string | undefined,
    );

    // Best effort: wakes agent-core if the host has put it to sleep. The job is
    // already saved, so a failure here loses nothing.
    void fetch(`${this.config.get<string>('AGENT_CORE_URL')}/api/health`, {
      signal: AbortSignal.timeout(60_000),
    }).catch(() => this.logger.warn(`agent-core wake-up failed: document=${doc.id}`));

    return doc;
  }

  @Get()
  @ApiOperation({ summary: 'List documents for an agent' })
  findAll(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
  ) {
    return this.documentsService.findAll(user.orgId, agentId);
  }

  @Get(':documentId')
  @ApiOperation({ summary: 'Get document details + indexing status' })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('documentId') documentId: string,
  ) {
    return this.documentsService.findOne(user.orgId, agentId, documentId);
  }

  @Patch(':documentId')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Update a document description' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('documentId') documentId: string,
    @Body() dto: UpdateDocDto,
  ) {
    return this.documentsService.updateDoc(user.orgId, agentId, documentId, dto);
  }

  @Delete(':documentId')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Delete a document and remove from S3 + vector store' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('documentId') documentId: string,
  ) {
    return this.documentsService.removeVercel(user.orgId, agentId, documentId);
  }
}
