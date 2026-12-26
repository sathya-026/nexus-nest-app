import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ToolsService } from './tools.service';
import { CreateToolDto, UpdateToolDto } from './dto/tool.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators';
import { AuthUser } from '@modules/auth/interfaces/jwt-payload.interface';
import { Roles } from '@common/decorators/roles.decorator';
import { Role } from '@common/enums/role.enum';
import { AssignMcpToolsDto } from './dto/assign-mcp-tools.dto';
import { ImportMcpDto } from '../mcp/dto/import-mcp.dto';
import { SyncMcpToolsDto } from '../mcp/dto/sync-mcp-tools.dto';
import { CreateAndImportMcpDto } from '../mcp/dto/create-and-import-mcp.dto';

@ApiTags('Tools')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/:agentId/tools')
export class ToolsController {
  constructor(private readonly toolsService: ToolsService) {}

  @Post()
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Add a tool to an agent' })
  create(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Body() dto: CreateToolDto,
  ) {
    return this.toolsService.create(user.orgId, agentId, dto);
  }

  @Post('mcp/connect')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Save a tested MCP connection and import selected tools' })
  createAndImportMcp(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Body() dto: CreateAndImportMcpDto,
  ) {
    return this.toolsService.createAndImportMcp(user.orgId, agentId, dto);
  }

  @Post('mcp/:mcpId')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Add selected MCP tools to an agent' })
  assignMcpTools(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('mcpId') mcpId: string,
    @Body() dto: AssignMcpToolsDto,
  ) {
    return this.toolsService.assignMcpTools(
      user.orgId,
      agentId,
      mcpId,
      dto,
    );
  }

  @Post('mcp/:mcpId/import')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Import selected MCP tools to an agent' })
  importMcpTools(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('mcpId') mcpId: string,
    @Body() dto: ImportMcpDto,
  ) {
    return this.toolsService.importMcpTools(
      user.orgId,
      agentId,
      mcpId,
      dto?.toolNames,
    );
  }

  @Post('mcp/:mcpId/sync-preview')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Preview MCP changes for an agent without applying them' })
  previewMcpSync(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('mcpId') mcpId: string,
  ) {
    return this.toolsService.previewMcpSync(user.orgId, agentId, mcpId);
  }

  @Post('mcp/:mcpId/sync')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Apply selected MCP updates for an agent' })
  syncMcpTools(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('mcpId') mcpId: string,
    @Body() dto: SyncMcpToolsDto,
  ) {
    return this.toolsService.syncMcpTools(
      user.orgId,
      agentId,
      mcpId,
      dto?.toolNames,
    );
  }

  @Get()
  @ApiOperation({ summary: 'List tools for an agent' })
  findAll(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
  ) {
    return this.toolsService.findAll(user.orgId, agentId);
  }

  @Get(':toolId')
  @ApiOperation({ summary: 'Get a single tool' })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('toolId') toolId: string,
  ) {
    return this.toolsService.findOne(user.orgId, agentId, toolId);
  }

  @Patch(':toolId')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Update a tool' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('toolId') toolId: string,
    @Body() dto: UpdateToolDto,
  ) {
    return this.toolsService.update(user.orgId, agentId, toolId, dto);
  }

  @Delete(':toolId')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Delete a tool' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('toolId') toolId: string,
  ) {
    return this.toolsService.remove(user.orgId, agentId, toolId);
  }
}
