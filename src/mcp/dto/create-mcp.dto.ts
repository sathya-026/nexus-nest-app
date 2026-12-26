import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { McpAuthType } from '../entities/mcp.entity';

export class CreateMcpDto {
  @ApiProperty({ example: 'CRM MCP' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'https://mcp.example.com/mcp' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  endpointUrl: string;

  @ApiPropertyOptional({ enum: McpAuthType, default: McpAuthType.NONE })
  @IsOptional()
  @IsEnum(McpAuthType)
  authType?: McpAuthType;

  @ApiPropertyOptional({ example: { Authorization: 'Bearer token' } })
  @IsOptional()
  @IsObject()
  headers?: Record<string, string>;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  status?: boolean;
}
