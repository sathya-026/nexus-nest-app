import {
    Column,
    CreateDateColumn,
    Entity,
    OneToMany,
    PrimaryGeneratedColumn
} from 'typeorm';
import { Tool } from '@modules/tools/entities/tool.entity';

export enum McpAuthType {
    NONE = 'none',
    BASIC = 'basic',
    BEARER = 'bearer',
    API_KEY = 'apiKey',
}

export enum McpServerType {
    INTERNAL = 'internal',
    EXTERNAL = 'external',
}

@Entity('mcp')
export class Mcp {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ type: 'uuid', name: 'org_id' })
    orgId: string;

    @Column({ type: 'varchar', length: 255, nullable: false })
    name: string;

    @Column({ type: 'text', name: 'endpoint_url', nullable: false })
    endpointUrl: string;

    @Column({ type: 'varchar', length: 50, name: 'auth_type', default: McpAuthType.NONE })
    authType: McpAuthType;

    @Column({ type: 'varchar', length: 50, name: 'server_type', default: McpServerType.EXTERNAL })
    serverType: McpServerType;

    // Headers stored encrypted (AES-256) — may include API keys, Bearer tokens etc.
    @Column({ type: 'jsonb', nullable: true })
    headers: Record<string, string>;

    @Column({ type: 'boolean', name: 'status', default: true })
    status: boolean;

    @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
    lastSyncedAt: Date | null;

    @OneToMany(() => Tool, (tool) => tool.mcpServer)
    tools: Tool[];
}
