import { CurrentUser } from '@common/decorators';
import { Roles } from '@common/decorators/roles.decorator';
import { Role } from '@common/enums/role.enum';
import { AuthUser } from '@modules/auth/interfaces/jwt-payload.interface';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateMcpDto } from './dto/create-mcp.dto';
import { SyncMcpCatalogDto } from './dto/sync-mcp-catalog.dto';
import { UpdateMcpDto } from './dto/update-mcp.dto';
import { McpService } from './mcp.service';

@ApiTags('MCP')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('mcp')
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @Post()
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Register an MCP server' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMcpDto) {
    return this.mcpService.create(user.orgId, dto);
  }

  @Post('test-connection')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Test an MCP connection and preview its tools' })
  testConnection(@Body() dto: CreateMcpDto) {
    return this.mcpService.testConnection(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List MCP servers for the organization' })
  findAll(@CurrentUser() user: AuthUser) {
    return this.mcpService.findAll(user.orgId);
  }

  @Get('platform-tools')
  @ApiOperation({
    summary: 'List available platform-managed tools for the organization',
    description:
      'Returns active internal MCP tool metadata only; connection URLs and credentials are excluded.',
  })
  findPlatformTools(@CurrentUser() user: AuthUser) {
    return this.mcpService.findPlatformTools(user.orgId);
  }

  @Get(':id/tools')
  @ApiOperation({ summary: 'List synchronized tools from an MCP server' })
  findTools(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.mcpService.findTools(user.orgId, id);
  }

  @Post(':id/sync-preview')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Preview MCP tool changes without importing them' })
  previewSync(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.mcpService.previewSync(user.orgId, id);
  }

  @Post(':id/sync')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Apply an MCP sync and import selected new tools' })
  syncTools(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SyncMcpCatalogDto,
  ) {
    return this.mcpService.syncTools(user.orgId, id, dto?.toolNames ?? []);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an MCP server' })
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.mcpService.findOne(user.orgId, id);
  }

  @Patch(':id')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Update an MCP server' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateMcpDto,
  ) {
    return this.mcpService.update(user.orgId, id, dto);
  }

  @Delete(':id')
  @Roles(Role.Admin, Role.Owner)
  @ApiOperation({ summary: 'Remove an MCP server' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.mcpService.remove(user.orgId, id);
  }
}
