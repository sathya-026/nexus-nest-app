import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  MinLength,
  MaxLength,
  IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { LLM_PROVIDERS, LlmProvider } from '../llm-models';

export class CreateAgentDto {
  @ApiProperty({ example: 'Support Bot' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'You are a helpful support agent for Acme Inc...' })
  @IsString()
  systemPrompt: string;

  @ApiProperty({ example: 'private' })
  @IsString()
  accessType: 'public' | 'private'

  @ApiProperty({ example: 'openai' })
  @IsIn(LLM_PROVIDERS)
  llmProvider: LlmProvider;

  @ApiProperty({ example: 'gpt-4o-mini' })
  @IsString()
  llmModel: string;

  @ApiPropertyOptional({
    example: { primaryColor: '#6366f1', position: 'bottom-right', welcomeMessage: 'Hi!' },
  })
  @IsOptional()
  @IsObject()
  widgetConfig?: Record<string, any>;

  @ApiPropertyOptional({ example: 'example.com,app.example.com' })
  @IsOptional()
  @IsString()
  allowedDomains?: string;
}

export class UpdateAgentDto extends PartialType(CreateAgentDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class EmbedDto {
  @ApiProperty({ example: 'http://localhost:3000/api' })
  @IsString()
  nestUrl: string;

  @ApiProperty({ example: 'http://localhost:4000/api' })
  @IsString()
  agentCoreUrl: string;
}