import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class UpdateUserPreferencesDto {
  @ApiPropertyOptional({ example: 'dark', enum: ['dark', 'light'] })
  @IsOptional()
  @IsIn(['dark', 'light'])
  theme?: 'dark' | 'light';

  @ApiPropertyOptional({ example: 'short_month_day', enum: ['short_month_day'] })
  @IsOptional()
  @IsIn(['short_month_day'])
  dateFormat?: 'short_month_day';

  @ApiPropertyOptional({ example: 'monday', enum: ['monday'] })
  @IsOptional()
  @IsIn(['monday'])
  weekStartsOn?: 'monday';
}

export class UpdateUserNotificationsDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  assignedToCard?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  followedCardMoved?: boolean;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Jane Doe', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({
    example: '/uploads/avatars/65f0b3c3f2b7f6a1e9b1a012.png',
    nullable: true,
    description: 'Pass null to clear the avatar',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2048)
  avatarUrl?: string | null;

  @ApiPropertyOptional({ type: UpdateUserPreferencesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateUserPreferencesDto)
  preferences?: UpdateUserPreferencesDto;

  @ApiPropertyOptional({ type: UpdateUserNotificationsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateUserNotificationsDto)
  notifications?: UpdateUserNotificationsDto;
}
