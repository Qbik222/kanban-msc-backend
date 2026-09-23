import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AiChatRequestDto {
  @ApiProperty({
    example: 'Summarize overdue cards on this board',
    minLength: 1,
    maxLength: 4000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  message!: string;

  @ApiPropertyOptional({
    example: '65f0b3c3f2b7f6a1e9b1a012',
    description: 'Optional card to prioritize in context',
  })
  @IsOptional()
  @IsMongoId()
  focusedCardId?: string;
}
