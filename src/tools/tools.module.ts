import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tool } from './entities/tool.entity';
import { ToolsService } from './tools.service';
import { ToolsController } from './tools.controller';
import { AgentsModule } from '../agents/agents.module';
import { AgentTool } from './entities/agent-tool.entity';
import { Mcp } from '../mcp/entities/mcp.entity';
import { McpModule } from '../mcp/mcp.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Tool, AgentTool, Mcp]),
    AgentsModule,
    McpModule,
  ],
  providers: [ToolsService],
  controllers: [ToolsController],
  exports: [ToolsService],
})
export class ToolsModule {}
