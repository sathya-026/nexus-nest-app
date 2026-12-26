import {
  BadRequestException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-codes';
import { decryptHeaders, encryptHeaders } from '@common/utils/header-encryption';
import { Tool, ToolType } from './entities/tool.entity';
import { AgentTool } from './entities/agent-tool.entity';
import { Mcp, McpServerType } from '../mcp/entities/mcp.entity';
import { CreateAndImportMcpDto } from '../mcp/dto/create-and-import-mcp.dto';
import { CreateToolDto, UpdateToolDto } from './dto/tool.dto';
import { AssignMcpToolsDto } from './dto/assign-mcp-tools.dto';
import { AgentsService } from '../agents/agents.service';
import { McpService } from '../mcp/mcp.service';

@Injectable()
export class ToolsService {
  constructor(
    @InjectRepository(Tool)
    private readonly toolsRepo: Repository<Tool>,
    @InjectRepository(AgentTool)
    private readonly agentToolsRepo: Repository<AgentTool>,
    @InjectRepository(Mcp)
    private readonly mcpsRepo: Repository<Mcp>,
    private readonly agentsService: AgentsService,
    private readonly mcpService: McpService,
    private readonly config: ConfigService,
  ) {}

  async create(
    orgId: string,
    agentId: string,
    dto: CreateToolDto,
  ): Promise<Tool> {
    await this.agentsService.findOne(orgId, agentId);
    if (
      dto.type &&
      dto.type !== ToolType.HTTP &&
      dto.type !== ToolType.WEBHOOK
    ) {
      throw new BadRequestException(
        'MCP tools must be imported from an MCP server',
      );
    }

    return this.toolsRepo.manager.transaction(async (manager) => {
      const toolsRepo = manager.getRepository(Tool);
      const agentToolsRepo = manager.getRepository(AgentTool);
      const tool = toolsRepo.create({
        orgId,
        name: dto.name,
        description: dto.description,
        type: dto.type ?? ToolType.HTTP,
        endpointUrl: dto.endpointUrl,
        httpMethod: dto.httpMethod,
        headers: dto.headers ? encryptHeaders(dto.headers, this.config) : null,
        parametersSchema: dto.parametersSchema ?? null,
        isActive: dto.isActive ?? true,
        mcpServerId: null,
        mcpToolName: null,
      });
      const savedTool = await toolsRepo.save(tool);
      await agentToolsRepo.save(
        agentToolsRepo.create({ agentId, toolId: savedTool.id }),
      );
      return { ...savedTool, headers: undefined };
    });
  }

  async findAll(orgId: string, agentId: string): Promise<Record<string, unknown>[]> {
    await this.agentsService.findOne(orgId, agentId);
    const assignments = await this.agentToolsRepo.find({
      where: { agentId, tool: { orgId } },
      relations: { tool: true },
      order: { createdAt: 'ASC' },
    });
    return assignments.map((assignment) => this.presentAssignment(assignment));
  }

  async findOne(
    orgId: string,
    agentId: string,
    toolId: string,
  ): Promise<Record<string, unknown>> {
    await this.agentsService.findOne(orgId, agentId);
    const assignment = await this.agentToolsRepo.findOne({
      where: { agentId, toolId, tool: { orgId } },
      relations: { tool: true },
    });
    if (!assignment) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Tool not found',
      );
    }
    return this.presentAssignment(assignment);
  }

  async assignMcpTools(
    orgId: string,
    agentId: string,
    mcpId: string,
    dto: AssignMcpToolsDto,
  ): Promise<Record<string, unknown>[]> {
    await this.agentsService.findOne(orgId, agentId);
    const mcp = await this.mcpsRepo.findOne({ where: { id: mcpId, orgId } });
    if (!mcp) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'MCP server not found',
      );
    }

    const toolIds = [...new Set(dto.toolIds)];
    const tools = await this.toolsRepo.find({
      where: {
        id: In(toolIds),
        orgId,
        mcpServerId: mcpId,
        isActive: true,
      },
    });
    if (tools.length !== toolIds.length) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'One or more selected tools are not available on this MCP server',
      );
    }

    await this.agentToolsRepo
      .createQueryBuilder()
      .insert()
      .values(tools.map((tool) => ({ agentId, toolId: tool.id })))
      .orIgnore()
      .execute();
    return this.findAll(orgId, agentId);
  }

  async importMcpTools(
    orgId: string,
    agentId: string,
    mcpId: string,
    toolNames: string[],
  ): Promise<Record<string, unknown>[]> {
    await this.agentsService.findOne(orgId, agentId);
    if (toolNames.length === 0) {
      throw new BadRequestException('Select at least one MCP tool to import');
    }
    const tools = await this.mcpService.importTools(orgId, mcpId, toolNames);
    await this.agentToolsRepo
      .createQueryBuilder()
      .insert()
      .values(tools.map((tool) => ({ agentId, toolId: tool.id })))
      .orIgnore()
      .execute();
    return this.findAll(orgId, agentId);
  }

  async createAndImportMcp(
    orgId: string,
    agentId: string,
    dto: CreateAndImportMcpDto,
  ) {
    await this.agentsService.findOne(orgId, agentId);
    const remoteTools = await this.mcpService.testConnection(dto);
    const selectedNames = [...new Set(dto.toolNames)];
    const remoteByName = new Map(remoteTools.map((tool) => [tool.name, tool]));
    if (selectedNames.some((name) => !remoteByName.has(name))) {
      throw new BadRequestException(
        'One or more selected tools are not currently available from this MCP server',
      );
    }

    return this.toolsRepo.manager.transaction(async (manager) => {
      const mcpRepo = manager.getRepository(Mcp);
      const toolsRepo = manager.getRepository(Tool);
      const agentToolsRepo = manager.getRepository(AgentTool);
      const mcp = await mcpRepo.save(
        mcpRepo.create({
          orgId,
          name: dto.name,
          endpointUrl: dto.endpointUrl,
          authType: dto.authType,
          serverType: McpServerType.EXTERNAL,
          headers: dto.headers
            ? encryptHeaders(dto.headers, this.config)
            : null,
          status: true,
          lastSyncedAt: new Date(),
        }),
      );
      const tools = await toolsRepo.save(
        selectedNames.map((name) => {
          const remoteTool = remoteByName.get(name);
          return toolsRepo.create({
            orgId,
            name: remoteTool.name,
            description: remoteTool.description ?? '',
            type: ToolType.MCP_EXTERNAL,
            endpointUrl: mcp.endpointUrl,
            mcpServerId: mcp.id,
            mcpToolName: remoteTool.name,
            parametersSchema:
              remoteTool.inputSchema ?? { type: 'object', properties: {} },
            isActive: true,
          });
        }),
      );
      const assignments = await agentToolsRepo.save(
        tools.map((tool) =>
          agentToolsRepo.create({ agentId, toolId: tool.id }),
        ),
      );
      return {
        mcp: { ...mcp, headers: undefined },
        tools: tools.map((tool, index) => ({
          ...tool,
          headers: undefined,
          isEnabled: assignments[index].isEnabled,
          descriptionOverride: assignments[index].descriptionOverride,
          agentToolId: assignments[index].id,
        })),
      };
    });
  }

  async previewMcpSync(
    orgId: string,
    agentId: string,
    mcpId: string,
  ) {
    await this.agentsService.findOne(orgId, agentId);
    const preview = await this.mcpService.previewSync(orgId, mcpId);
    const assignments = await this.agentToolsRepo.find({
      where: { agentId, tool: { orgId, mcpServerId: mcpId } },
      relations: { tool: true },
    });
    const selectedNames = new Set(
      assignments.map((assignment) => assignment.tool.mcpToolName),
    );
    return {
      ...preview,
      tools: preview.tools.map((tool) => ({
        ...tool,
        selected: selectedNames.has(tool.name),
      })),
      removed: preview.removed.map((tool) => ({
        ...tool,
        selected: selectedNames.has(tool.name),
      })),
    };
  }

  async syncMcpTools(
    orgId: string,
    agentId: string,
    mcpId: string,
    toolNames?: string[],
  ) {
    await this.agentsService.findOne(orgId, agentId);
    const sync = await this.mcpService.syncTools(orgId, mcpId, toolNames ?? []);
    if (toolNames !== undefined) {
      const selectedNames = [...new Set(toolNames)];
      const tools = await this.toolsRepo.find({
        where: {
          orgId,
          mcpServerId: mcpId,
          mcpToolName: In(selectedNames),
          isActive: true,
        },
      });
      if (tools.length !== selectedNames.length) {
        throw new BadRequestException(
          'One or more selected tools are not available after synchronization',
        );
      }
      const selectedToolIds = new Set(tools.map((tool) => tool.id));
      const existingAssignments = await this.agentToolsRepo.find({
        where: { agentId, tool: { orgId, mcpServerId: mcpId } },
      });
      await this.agentToolsRepo.remove(
        existingAssignments.filter(
          (assignment) => !selectedToolIds.has(assignment.toolId),
        ),
      );
      await this.agentToolsRepo
        .createQueryBuilder()
        .insert()
        .values(tools.map((tool) => ({ agentId, toolId: tool.id })))
        .orIgnore()
        .execute();
    }
    return {
      ...sync,
      tools: await this.findAll(orgId, agentId),
    };
  }

  async findForExecution(agentId: string, toolId: string): Promise<Tool> {
    const assignment = await this.agentToolsRepo.findOne({
      where: {
        agentId,
        toolId,
        isEnabled: true,
        tool: { isActive: true },
      },
      relations: { tool: { mcpServer: true } },
    });
    if (!assignment) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Tool not found or disabled for this agent',
      );
    }

    const tool = assignment.tool;
    if (
      (tool.type === ToolType.HTTP || tool.type === ToolType.WEBHOOK) &&
      tool.headers
    ) {
      tool.headers = decryptHeaders(tool.headers, this.config);
    }
    if (tool.mcpServer?.headers) {
      tool.mcpServer.headers = decryptHeaders(
        tool.mcpServer.headers,
        this.config,
      );
    }
    return {
      ...tool,
      description: assignment.descriptionOverride ?? tool.description,
    };
  }

  async executeMcpTool(
    agentId: string,
    toolId: string,
    arguments_: Record<string, unknown>,
  ): Promise<unknown> {
    const assignment = await this.agentToolsRepo.findOne({
      where: {
        agentId,
        toolId,
        isEnabled: true,
        tool: { isActive: true },
      },
      relations: { tool: true },
    });
    if (
      !assignment ||
      !assignment.tool.mcpServerId ||
      !assignment.tool.mcpToolName
    ) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Enabled MCP tool not found for this agent',
      );
    }
    if (
      assignment.tool.type !== ToolType.MCP_EXTERNAL &&
      assignment.tool.type !== ToolType.MCP_INTERNAL
    ) {
      throw new BadRequestException('The selected tool is not an MCP tool');
    }
    return this.mcpService.callTool(
      assignment.tool.orgId,
      assignment.tool.mcpServerId,
      assignment.tool.mcpToolName,
      arguments_,
    );
  }

  async update(
    orgId: string,
    agentId: string,
    toolId: string,
    dto: UpdateToolDto,
  ): Promise<Record<string, unknown>> {
    await this.agentsService.findOne(orgId, agentId);
    const assignment = await this.agentToolsRepo.findOne({
      where: { agentId, toolId, tool: { orgId } },
      relations: { tool: true },
    });
    if (!assignment) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Tool not found',
      );
    }

    const { isEnabled, descriptionOverride, ...toolUpdates } = dto;
    if (isEnabled !== undefined) assignment.isEnabled = isEnabled;
    if (descriptionOverride !== undefined) {
      assignment.descriptionOverride = descriptionOverride;
    }

    if (Object.keys(toolUpdates).length > 0) {
      if (assignment.tool.mcpServerId) {
        throw new BadRequestException(
          'Synchronized MCP tool definitions can only be changed on the MCP server',
        );
      }
      if (
        toolUpdates.type &&
        toolUpdates.type !== ToolType.HTTP &&
        toolUpdates.type !== ToolType.WEBHOOK
      ) {
        throw new BadRequestException(
          'MCP tools must be imported from an MCP server',
        );
      }
      if (toolUpdates.headers) {
        toolUpdates.headers = encryptHeaders(toolUpdates.headers, this.config);
      }
      Object.assign(assignment.tool, toolUpdates);
      await this.toolsRepo.save(assignment.tool);
    }
    await this.agentToolsRepo.save(assignment);
    return this.presentAssignment(assignment);
  }

  async remove(orgId: string, agentId: string, toolId: string): Promise<void> {
    await this.agentsService.findOne(orgId, agentId);
    const assignment = await this.agentToolsRepo.findOne({
      where: { agentId, toolId, tool: { orgId } },
      relations: { tool: true },
    });
    if (!assignment) {
      throw new AppException(
        ErrorCode.RESOURCE_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Tool not found',
      );
    }
    await this.agentToolsRepo.remove(assignment);
    if (
      !assignment.tool.mcpServerId &&
      (await this.agentToolsRepo.count({ where: { toolId } })) === 0
    ) {
      await this.toolsRepo.remove(assignment.tool);
    }
  }

  private presentAssignment(
    assignment: AgentTool,
  ): Record<string, unknown> {
    return {
      ...assignment.tool,
      endpointUrl:
        assignment.tool.type === ToolType.MCP_INTERNAL
          ? undefined
          : assignment.tool.endpointUrl,
      headers: undefined,
      isEnabled: assignment.isEnabled,
      descriptionOverride: assignment.descriptionOverride,
      agentToolId: assignment.id,
    };
  }
}
