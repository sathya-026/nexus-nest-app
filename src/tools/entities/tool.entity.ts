import { Mcp } from '@modules/mcp/entities/mcp.entity';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AgentTool } from './agent-tool.entity';

export enum ToolType {
  HTTP = 'http',
  MCP_INTERNAL = 'mcp_internal',
  MCP_EXTERNAL = 'mcp_external',
  WEBHOOK = 'webhook',
}

export enum HttpMethod {
  GET = 'GET',
  POST = 'POST',
  PUT = 'PUT',
  PATCH = 'PATCH',
  DELETE = 'DELETE',
}

// Uses BIGSERIAL — internal only, FK'd from tool_calls
@Entity('tools')
export class Tool {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: string;

  @Column({ type: 'uuid', name: 'org_id' })
  orgId: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  // The agent reads this to decide when to call the tool (used in system prompt injection)
  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'varchar', length: 50, default: ToolType.HTTP })
  type: ToolType;

  @Column({ type: 'varchar', length: 2048, name: 'endpoint_url' })
  endpointUrl: string;

  @Column({
    type: 'varchar',
    length: 10,
    name: 'http_method',
    default: HttpMethod.POST,
  })
  httpMethod: HttpMethod;

  // Headers stored encrypted (AES-256) — may include API keys, Bearer tokens etc.
  // Encryption/decryption handled in ToolsService via crypto module.
  @Column({ type: 'jsonb', nullable: true })
  headers: Record<string, string>; // Decrypted in memory, encrypted at rest

  // JSON Schema for OpenAI function calling — describes the tool's input parameters
  @Column({ type: 'jsonb', name: 'parameters_schema', nullable: true })
  parametersSchema: Record<string, any>;

  @Column({ type: 'bigint', name: 'mcp_server_id', nullable: true })
  mcpServerId: string | null;

  // Tool identifier advertised by the MCP server (e.g. "search_issues")
  @Column({ type: 'varchar', length: 255, name: 'mcp_tool_name', nullable: true })
  mcpToolName: string | null;

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Mcp, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'mcp_server_id' })
  mcpServer?: Mcp;

  @OneToMany(() => AgentTool, (agentTool) => agentTool.tool)
  agentTools: AgentTool[];
}
