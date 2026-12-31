import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Agent } from '../../agents/entities/agent.entity';

export enum JobType {
  INDEX_DOCUMENT = 'index_document',
  CHAT_TURN = 'chat_turn',
}

export enum JobStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

// NestJS enqueues indexing and agent-core records chat turns; agent-core runs both.
@Entity('jobs')
@Check('CHK_jobs_status', `"status" IN ('queued', 'running', 'succeeded', 'failed')`)
@Index('IDX_jobs_claim', ['runAfter'], { where: `"status" = 'queued'` })
@Index('IDX_jobs_lease', ['leaseExpiresAt'], { where: `"status" = 'running'` })
@Index('UQ_jobs_active_dedupe', ['dedupeKey'], { unique: true, where: `"status" IN ('queued', 'running')` })
export class Job {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'PK_jobs' })
  id: string;

  @Column({ type: 'uuid', name: 'org_id' })
  orgId: string;

  @Column({ type: 'uuid', name: 'agent_id' })
  agentId: string;

  @ManyToOne(() => Agent, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agent_id', foreignKeyConstraintName: 'FK_jobs_agent' })
  agent: Agent;

  @Column({ type: 'varchar', length: 50 })
  type: JobType;

  @Column({ type: 'jsonb' })
  input: Record<string, unknown>;

  @Column({ type: 'varchar', length: 20, default: JobStatus.QUEUED })
  status: JobStatus;

  @Column({ type: 'jsonb', nullable: true })
  result: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'int', name: 'max_attempts', default: 5 })
  maxAttempts: number;

  @Column({ type: 'timestamptz', name: 'run_after', default: () => 'now()' })
  runAfter: Date;

  @Column({ type: 'varchar', length: 100, name: 'locked_by', nullable: true })
  lockedBy: string | null;

  @Column({ type: 'timestamptz', name: 'lease_expires_at', nullable: true })
  leaseExpiresAt: Date | null;

  // Only one queued/running job may exist per key
  @Column({ type: 'varchar', length: 255, name: 'dedupe_key', nullable: true })
  dedupeKey: string | null;

  @Column({ type: 'varchar', length: 64, name: 'request_id', nullable: true })
  requestId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
