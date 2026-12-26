import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString } from 'class-validator';

export class SyncMcpCatalogDto {
  @ApiPropertyOptional({
    description: 'Names of newly discovered tools to add to the organization catalog.',
    example: ['search_orders'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  toolNames?: string[];
}
