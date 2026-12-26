import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Mcp } from './entities/mcp.entity';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';
import { Tool } from '@modules/tools/entities/tool.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Mcp, Tool])],
  controllers: [McpController],
  providers: [McpService],
  exports: [McpService],
})
export class McpModule {}
