import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AiContextSummaryDto {
  @ApiProperty({ example: '65f0b3c3f2b7f6a1e9b1a001' })
  boardId!: string;

  @ApiProperty({ example: 'Sprint board' })
  boardTitle!: string;

  @ApiProperty({ example: 3 })
  columnCount!: number;

  @ApiProperty({ example: 12 })
  cardCount!: number;

  @ApiProperty({ example: 12, description: 'Cards included in the LLM context after truncation' })
  includedCardCount!: number;

  @ApiPropertyOptional({ example: '65f0b3c3f2b7f6a1e9b1a012' })
  focusedCardId?: string;
}

export class AiIntentDto {
  @ApiProperty({
    example: 'create_card',
    enum: ['create_card', 'update_card', 'move_card', 'set_deadline', 'add_comment'],
  })
  type!: string;

  @ApiProperty({ example: { columnId: '65f0b3c3f2b7f6a1e9b1a099', title: 'New task' } })
  payload!: Record<string, unknown>;
}

export class AiExecutedActionDto {
  @ApiProperty({ example: 'create_card' })
  type!: string;

  @ApiProperty({ example: 'skipped', enum: ['executed', 'rejected', 'skipped'] })
  status!: 'executed' | 'rejected' | 'skipped';

  @ApiPropertyOptional({ example: 'Action Engine stub: mutations not wired yet' })
  reason?: string;
}

export class AiChatResponseDto {
  @ApiProperty({
    example:
      'AI stub: received your message. Board context loaded (12 cards). LLM and actions are not wired yet.',
  })
  reply!: string;

  @ApiProperty({ type: [AiIntentDto] })
  intents!: AiIntentDto[];

  @ApiProperty({ type: [AiExecutedActionDto] })
  executedActions!: AiExecutedActionDto[];

  @ApiProperty({ type: AiContextSummaryDto })
  contextSummary!: AiContextSummaryDto;

  @ApiProperty({ example: '65f0b3c3f2b7f6a1e9b1a999' })
  auditId!: string;
}
