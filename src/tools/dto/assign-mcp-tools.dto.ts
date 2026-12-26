import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

export class AssignMcpToolsDto {
  @ApiProperty({ example: ['12', '13'], type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  toolIds: string[];
}
