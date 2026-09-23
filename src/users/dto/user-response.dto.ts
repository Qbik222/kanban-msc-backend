import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserPreferencesDto {
  @ApiProperty({ example: 'dark', enum: ['dark', 'light'] })
  theme!: 'dark' | 'light';

  @ApiProperty({ example: 'short_month_day', enum: ['short_month_day'] })
  dateFormat!: 'short_month_day';

  @ApiProperty({ example: 'monday', enum: ['monday'] })
  weekStartsOn!: 'monday';
}

export class UserNotificationsDto {
  @ApiProperty({ example: false })
  assignedToCard!: boolean;

  @ApiProperty({ example: false })
  followedCardMoved!: boolean;
}

export class UserResponseDto {
  @ApiProperty({ example: '123' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  email!: string;

  @ApiProperty({ example: 'User Name' })
  name!: string;

  @ApiPropertyOptional({ example: 'https://example.com/avatar.png', nullable: true })
  avatarUrl?: string | null;

  @ApiProperty({ type: UserPreferencesDto })
  preferences!: UserPreferencesDto;

  @ApiProperty({ type: UserNotificationsDto })
  notifications!: UserNotificationsDto;

  @ApiProperty({
    example: false,
    description: 'When false, notification switches are disabled on the client',
  })
  notificationsEnabled!: boolean;

  @ApiPropertyOptional({ example: '2024-01-01T00:00:00.000Z' })
  createdAt?: Date;

  @ApiPropertyOptional({ example: '2024-01-01T00:00:00.000Z' })
  updatedAt?: Date;
}
