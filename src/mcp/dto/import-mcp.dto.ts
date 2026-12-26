import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

export class ImportMcpDto {
  @ApiProperty({
    description: 'Names returned by the MCP server that should be imported.',
    example: ['search_orders', 'get_customer'],
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  toolNames: string[];
}