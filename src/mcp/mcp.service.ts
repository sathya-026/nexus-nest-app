import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { decryptHeaders, encryptHeaders } from '@common/utils/header-encryption';
import { CreateMcpDto } from './dto/create-mcp.dto';
import { UpdateMcpDto } from './dto/update-mcp.dto';
import { Mcp, McpServerType } from './entities/mcp.entity';
import { Tool, ToolType } from '@modules/tools/entities/tool.entity';

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface PlatformToolView {
  id: string;
  mcpServerId: string;
  mcpServerName: string;
  name: string;
  description: string;
  type: ToolType.MCP_INTERNAL;
  mcpToolName: string;
  parametersSchema: Record<string, any> | null;
  isActive: boolean;
}

interface McpSession {
  id?: string;
  protocolVersion: string;
}

@Injectable()
export class McpService {
  constructor(
    @InjectRepository(Mcp)
    private readonly mcpsRepo: Repository<Mcp>,
    @InjectRepository(Tool)
    private readonly toolsRepo: Repository<Tool>,
    private readonly config: ConfigService,
  ) {}

  async create(orgId: string, dto: CreateMcpDto): Promise<Partial<Mcp>> {
    const mcp = this.mcpsRepo.create({
      orgId,
      name: dto.name,
      endpointUrl: dto.endpointUrl,
      authType: dto.authType,
      serverType: McpServerType.EXTERNAL,
      headers: dto.headers ? encryptHeaders(dto.headers, this.config) : null,
      status: dto.status ?? true,
      lastSyncedAt: null,
    });
    return this.withoutHeaders(await this.mcpsRepo.save(mcp));
  }

  async testConnection(dto: CreateMcpDto): Promise<McpToolDefinition[]> {
    const transientServer = this.mcpsRepo.create({
      ...dto,
      serverType: McpServerType.EXTERNAL,
      headers: dto.headers ? encryptHeaders(dto.headers, this.config) : null,
      status: true,
    });
    return this.validateRemoteTools(await this.listRemoteTools(transientServer));
  }

  async findAll(orgId: string): Promise<Partial<Mcp>[]> {
    const mcps = await this.mcpsRepo.find({ where: { orgId } });
    return mcps.map((mcp) => this.withoutHeaders(mcp));
  }

  async findPlatformTools(orgId: string): Promise<PlatformToolView[]> {
    const tools = await this.toolsRepo
      .createQueryBuilder('tool')
      .innerJoin('tool.mcpServer', 'mcp')
      .where('tool.orgId = :orgId', { orgId })
      .andWhere('tool.type = :toolType', {
        toolType: ToolType.MCP_INTERNAL,
      })
      .andWhere('tool.isActive = true')
      .andWhere('mcp.orgId = :orgId', { orgId })
      .andWhere('mcp.serverType = :serverType', {
        serverType: McpServerType.INTERNAL,
      })
      .andWhere('mcp.status = true')
      .select('tool.id', 'id')
      .addSelect('tool.mcpServerId', 'mcpServerId')
      .addSelect('mcp.name', 'mcpServerName')
      .addSelect('tool.name', 'name')
      .addSelect('tool.description', 'description')
      .addSelect('tool.type', 'type')
      .addSelect('tool.mcpToolName', 'mcpToolName')
      .addSelect('tool.parametersSchema', 'parametersSchema')
      .addSelect('tool.isActive', 'isActive')
      .orderBy('mcp.name', 'ASC')
      .addOrderBy('tool.name', 'ASC')
      .getRawMany<PlatformToolView>();

    return tools;
  }

  async findOne(orgId: string, id: string): Promise<Partial<Mcp>> {
    return this.withoutHeaders(await this.findOwned(orgId, id));
  }

  async update(
    orgId: string,
    id: string,
    dto: UpdateMcpDto,
  ): Promise<Partial<Mcp>> {
    const mcp = await this.findOwned(orgId, id);
    if (mcp.serverType === McpServerType.INTERNAL) {
      throw new ForbiddenException(
        'Internal MCP connections are managed by the platform team',
      );
    }
    if (dto.name !== undefined) mcp.name = dto.name;
    if (dto.endpointUrl !== undefined) mcp.endpointUrl = dto.endpointUrl;
    if (dto.authType !== undefined) mcp.authType = dto.authType;
    if (dto.status !== undefined) mcp.status = dto.status;
    if (Object.prototype.hasOwnProperty.call(dto, 'headers')) {
      mcp.headers = dto.headers ? encryptHeaders(dto.headers, this.config) : null;
    }
    return this.withoutHeaders(await this.mcpsRepo.save(mcp));
  }

  async remove(orgId: string, id: string): Promise<void> {
    const mcp = await this.findOwned(orgId, id);
    if (mcp.serverType === McpServerType.INTERNAL) {
      throw new ForbiddenException(
        'Internal MCP connections are managed by the platform team',
      );
    }
    await this.mcpsRepo.remove(mcp);
  }

  async findTools(orgId: string, id: string): Promise<Tool[]> {
    const mcp = await this.findOwned(orgId, id);
    const tools = await this.toolsRepo.find({
      where: { orgId, mcpServerId: mcp.id, isActive: true },
      order: { name: 'ASC' },
    });
    return tools.map((tool) => ({
      ...tool,
      endpointUrl:
        tool.type === ToolType.MCP_INTERNAL ? undefined : tool.endpointUrl,
      headers: undefined,
    }));
  }

  async previewSync(orgId: string, id: string) {
    const mcp = await this.findOwned(orgId, id);
    this.assertExternalServer(mcp);
    if (!mcp.status) throw new BadRequestException('MCP server is disabled');
    const remoteTools = this.validateRemoteTools(await this.listRemoteTools(mcp));
    const currentTools = await this.toolsRepo.find({
      where: { orgId, mcpServerId: mcp.id },
    });
    const currentByName = new Map(
      currentTools.map((tool) => [tool.mcpToolName, tool]),
    );
    const expectedType = this.toolTypeFor(mcp);
    const availableNames = new Set(remoteTools.map((tool) => tool.name));
    const tools = remoteTools.map((remoteTool) => {
      const current = currentByName.get(remoteTool.name);
      const description = remoteTool.description ?? '';
      const parametersSchema =
        remoteTool.inputSchema ?? { type: 'object', properties: {} };
      const upToDate =
        current?.isActive === true &&
        current.type === expectedType &&
        current.endpointUrl === mcp.endpointUrl &&
        current.description === description &&
        JSON.stringify(current.parametersSchema) ===
          JSON.stringify(parametersSchema);
      return {
        ...remoteTool,
        status: !current ? 'new' : upToDate ? 'current' : 'updated',
        imported: Boolean(current?.isActive),
      };
    });
    const removed = currentTools
      .filter((tool) => tool.isActive && !availableNames.has(tool.mcpToolName))
      .map((tool) => ({ name: tool.mcpToolName, imported: true }));

    return {
      tools,
      removed,
      hasChanges:
        tools.some((tool) => tool.status !== 'current') || removed.length > 0,
    };
  }

  async importTools(
    orgId: string,
    id: string,
    toolNames: string[],
  ): Promise<Tool[]> {
    const mcp = await this.findOwned(orgId, id);
    if (!mcp.status) throw new BadRequestException('MCP server is disabled');
    const selectedNames = [...new Set(toolNames)];
    if (selectedNames.length === 0) {
      throw new BadRequestException('Select at least one MCP tool to import');
    }

    if (mcp.serverType === McpServerType.INTERNAL) {
      const tools = await this.toolsRepo.find({
        where: {
          orgId,
          mcpServerId: mcp.id,
          mcpToolName: In(selectedNames),
          isActive: true,
        },
      });
      if (tools.length !== selectedNames.length) {
        throw new BadRequestException(
          'One or more selected platform tools are not available',
        );
      }
      return tools;
    }

    const remoteTools = this.validateRemoteTools(await this.listRemoteTools(mcp));
    const remoteByName = new Map(remoteTools.map((tool) => [tool.name, tool]));
    if (selectedNames.some((name) => !remoteByName.has(name))) {
      throw new BadRequestException(
        'One or more selected tools are not currently available from this MCP server',
      );
    }

    return this.toolsRepo.manager.transaction(async (manager) => {
      const toolsRepo = manager.getRepository(Tool);
      const currentTools = await toolsRepo.find({
        where: { orgId, mcpServerId: mcp.id },
      });
      const toolsByName = new Map(
        currentTools.map((tool) => [tool.mcpToolName, tool]),
      );
      const selectedTools = selectedNames.map((name) => {
        const remoteTool = remoteByName.get(name);
        const tool = toolsByName.get(name) ?? toolsRepo.create();
        return this.applyRemoteDefinition(tool, mcp, remoteTool);
      });
      await toolsRepo.save(selectedTools);
      await manager.getRepository(Mcp).update(mcp.id, {
        lastSyncedAt: new Date(),
      });
      return selectedTools;
    });
  }

  async syncTools(
    orgId: string,
    id: string,
    selectedToolNames: string[] = [],
  ): Promise<{ added: string[]; updated: string[]; removed: string[] }> {
    const mcp = await this.findOwned(orgId, id);
    this.assertExternalServer(mcp);
    if (!mcp.status) throw new BadRequestException('MCP server is disabled');
    const remoteTools = this.validateRemoteTools(await this.listRemoteTools(mcp));
    const remoteByName = new Map(remoteTools.map((tool) => [tool.name, tool]));
    const selectedNames = [...new Set(selectedToolNames)];
    if (selectedNames.some((name) => !remoteByName.has(name))) {
      throw new BadRequestException(
        'One or more selected tools are not currently available from this MCP server',
      );
    }

    return this.toolsRepo.manager.transaction(async (manager) => {
      const toolsRepo = manager.getRepository(Tool);
      const currentTools = await toolsRepo.find({
        where: { orgId, mcpServerId: mcp.id },
      });
      const currentByName = new Map(
        currentTools.map((tool) => [tool.mcpToolName, tool]),
      );
      const expectedType = this.toolTypeFor(mcp);
      const added: string[] = [];
      const updated: string[] = [];
      const removed: string[] = [];
      const changedTools: Tool[] = [];
      for (const remoteTool of remoteTools) {
        const current = currentByName.get(remoteTool.name);
        if (!current && !selectedNames.includes(remoteTool.name)) continue;
        const definition = remoteTool.inputSchema ?? {
          type: 'object',
          properties: {},
        };
        const isCurrent =
          current?.isActive === true &&
          current.type === expectedType &&
          current.endpointUrl === mcp.endpointUrl &&
          current.description === (remoteTool.description ?? '') &&
          JSON.stringify(current.parametersSchema) ===
            JSON.stringify(definition);
        if (current && !isCurrent) {
          updated.push(remoteTool.name);
        } else if (!current) {
          added.push(remoteTool.name);
        }
        if (!isCurrent) {
          changedTools.push(
            this.applyRemoteDefinition(
              current ?? toolsRepo.create(),
              mcp,
              remoteTool,
            ),
          );
        }
      }
      const availableNames = new Set(remoteTools.map((tool) => tool.name));
      for (const tool of currentTools) {
        if (tool.isActive && !availableNames.has(tool.mcpToolName)) {
          tool.isActive = false;
          removed.push(tool.mcpToolName);
          changedTools.push(tool);
        }
      }
      await toolsRepo.save(changedTools);
      await manager.getRepository(Mcp).update(mcp.id, {
        lastSyncedAt: new Date(),
      });
      return { added, updated, removed };
    });
  }

  async callTool(
    orgId: string,
    mcpId: string,
    toolName: string,
    arguments_: Record<string, unknown>,
  ): Promise<unknown> {
    const mcp = await this.findOwned(orgId, mcpId);
    if (!mcp.status) throw new BadRequestException('MCP server is disabled');
    const tool = await this.toolsRepo.findOne({
      where: {
        orgId,
        mcpServerId: mcpId,
        mcpToolName: toolName,
        isActive: true,
      },
    });
    if (!tool) throw new NotFoundException('Synchronized MCP tool not found');
    const headers = this.requestHeaders(mcp);
    const session = await this.initialize(mcp.endpointUrl, headers);
    await this.request(
      mcp.endpointUrl,
      headers,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      session,
    );
    const result = await this.request(
      mcp.endpointUrl,
      headers,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: toolName, arguments: arguments_ },
      },
      session,
    );
    return result;
  }

  private async findOwned(orgId: string, id: string): Promise<Mcp> {
    const mcp = await this.mcpsRepo.findOne({ where: { id, orgId } });
    if (!mcp) throw new NotFoundException('MCP server not found');
    return mcp;
  }

  private assertExternalServer(mcp: Mcp): void {
    if (mcp.serverType === McpServerType.INTERNAL) {
      throw new ForbiddenException(
        'Internal MCP tools are synchronized by the platform team',
      );
    }
  }

  private withoutHeaders(mcp: Mcp): Partial<Mcp> {
    return {
      ...mcp,
      endpointUrl:
        mcp.serverType === McpServerType.INTERNAL ? undefined : mcp.endpointUrl,
      headers: undefined,
    };
  }

  private requestHeaders(mcp: Mcp): Record<string, string> {
    const headers = mcp.headers
      ? decryptHeaders(mcp.headers, this.config)
      : {};
    if (mcp.serverType === McpServerType.INTERNAL) {
      const secret = this.config.get<string>('mcp.internalSecret');
      if (!secret) {
        throw new BadRequestException(
          'MCP_INTERNAL_SECRET is required for internal MCP servers',
        );
      }
      const secretHeader = this.config.get<string>('mcp.internalSecretHeader');
      headers[secretHeader] = secret;
    }
    return headers;
  }

  private async listRemoteTools(mcp: Mcp): Promise<McpToolDefinition[]> {
    const headers = this.requestHeaders(mcp);
    const session = await this.initialize(mcp.endpointUrl, headers);
    await this.request(
      mcp.endpointUrl,
      headers,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      session,
    );

    const tools: McpToolDefinition[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();
    do {
      const result = await this.request(
        mcp.endpointUrl,
        headers,
        {
          jsonrpc: '2.0',
          id: tools.length + 1,
          method: 'tools/list',
          params: cursor ? { cursor } : {},
        },
        session,
      );
      if (!result || !Array.isArray(result.tools)) {
        throw new BadGatewayException('MCP server returned an invalid tools/list response');
      }
      tools.push(...result.tools);
      const nextCursor = result.nextCursor;
      if (nextCursor !== undefined && typeof nextCursor !== 'string') {
        throw new BadGatewayException('MCP server returned an invalid pagination cursor');
      }
      cursor = nextCursor;
      if (cursor && seenCursors.has(cursor)) {
        throw new BadGatewayException('MCP server returned a repeated pagination cursor');
      }
      if (cursor) seenCursors.add(cursor);
      if (seenCursors.size > 100) {
        throw new BadGatewayException('MCP server returned too many tool pages');
      }
    } while (cursor);
    return tools;
  }

  private validateRemoteTools(
    tools: McpToolDefinition[],
  ): McpToolDefinition[] {
    const names = new Set<string>();
    for (const tool of tools) {
      if (
        !tool ||
        typeof tool.name !== 'string' ||
        !tool.name.trim() ||
        tool.name.length > 255
      ) {
        throw new BadGatewayException(
          'MCP server returned a tool with an invalid name',
        );
      }
      if (names.has(tool.name)) {
        throw new BadGatewayException(
          'MCP server returned duplicate tool names',
        );
      }
      names.add(tool.name);
    }
    return tools;
  }

  private applyRemoteDefinition(
    tool: Tool,
    mcp: Mcp,
    remoteTool: McpToolDefinition,
  ): Tool {
    tool.orgId = mcp.orgId;
    tool.name = remoteTool.name;
    tool.description = remoteTool.description ?? '';
    tool.type = this.toolTypeFor(mcp);
    tool.endpointUrl = mcp.endpointUrl;
    tool.mcpServerId = mcp.id;
    tool.mcpToolName = remoteTool.name;
    tool.parametersSchema =
      remoteTool.inputSchema ?? { type: 'object', properties: {} };
    tool.isActive = true;
    return tool;
  }

  private toolTypeFor(mcp: Mcp): ToolType {
    return mcp.serverType === McpServerType.INTERNAL
      ? ToolType.MCP_INTERNAL
      : ToolType.MCP_EXTERNAL;
  }

  private async initialize(
    endpointUrl: string,
    headers: Record<string, string>,
  ): Promise<McpSession> {
    const response = await this.request(
      endpointUrl,
      headers,
      {
        jsonrpc: '2.0',
        id: 0,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'nexus', version: '1.0.0' },
        },
      },
    );
    if (!response || typeof response.protocolVersion !== 'string') {
      throw new BadGatewayException('MCP server returned an invalid initialize response');
    }
    return {
      id: response.__sessionId as string | undefined,
      protocolVersion: response.protocolVersion,
    };
  }

  private async request(
    endpointUrl: string,
    authHeaders: Record<string, string>,
    payload: Record<string, unknown>,
    session?: McpSession,
  ): Promise<Record<string, any> | undefined> {
    const controller = new AbortController();
    const timeoutMs = this.config.get<number>('mcp.requestTimeoutMs', 15000);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        ...authHeaders,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      };
      if (session?.id) headers['MCP-Session-Id'] = session.id;
      if (session) headers['MCP-Protocol-Version'] = session.protocolVersion;

      const response = await fetch(endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok) {
        throw new BadGatewayException(
          `MCP server request failed with status ${response.status}`,
        );
      }
      const responseSessionId = response.headers.get('mcp-session-id');
      if (response.status === 202 || response.status === 204) {
        return undefined;
      }
      const body = await response.text();
      if (!body) return undefined;

      const contentType = response.headers.get('content-type') ?? '';
      const messages = contentType.includes('text/event-stream')
        ? body
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .filter(Boolean)
            .map((data) => JSON.parse(data))
        : [JSON.parse(body)];
      const expectedId = payload.id;
      const message = messages.find(
        (item) => expectedId === undefined || item.id === expectedId,
      );
      if (!message) return undefined;
      if (message.error) {
        throw new BadGatewayException(
          `MCP server error: ${message.error.message ?? 'request failed'}`,
        );
      }
      const result = message.result;
      if (responseSessionId && result && typeof result === 'object') {
        result.__sessionId = responseSessionId;
      }
      return result;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof SyntaxError) {
        throw new BadGatewayException('MCP server returned invalid JSON');
      }
      if (controller.signal.aborted) {
        throw new BadGatewayException('MCP server request timed out');
      }
      throw new BadGatewayException(
        `Unable to reach MCP server: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
