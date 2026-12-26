import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString } from 'class-validator';

export class SyncMcpToolsDto {
  @ApiPropertyOptional({
    description:
      'Complete selected tool set for this agent. Include existing selections to keep them.',
    example: ['search_orders'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  toolNames?: string[];
}