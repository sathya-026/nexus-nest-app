import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';
import { CreateMcpDto } from './create-mcp.dto';

export class CreateAndImportMcpDto extends CreateMcpDto {
  @ApiProperty({
    description: 'Names selected from the successful connection preview.',
    example: ['search_orders', 'get_customer'],
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  toolNames: string[];
}
