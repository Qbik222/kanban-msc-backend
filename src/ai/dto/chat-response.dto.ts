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

  @ApiProperty({
    example: 'full',
    enum: ['full', 'ranked', 'fallback'],
    description: 'full: every card fit; ranked: lexical top matches; fallback: no token hit, first cards',
  })
  retrievalMode!: 'full' | 'ranked' | 'fallback';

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

  @ApiProperty({ example: 'executed', enum: ['executed', 'rejected', 'skipped'] })
  status!: 'executed' | 'rejected' | 'skipped';

  @ApiPropertyOptional({ example: 'Missing permission card:create' })
  reason?: string;

  @ApiPropertyOptional({
    example: '65f0b3c3f2b7f6a1e9b1a012',
    description: 'Card id created or updated by this action',
  })
  entityId?: string;
}

export class AiChatResponseDto {
  @ApiProperty({
    example: 'There are 2 overdue cards in In Progress. I can move one if you want.',
  })
  reply!: string;

  @ApiProperty({ type: [AiIntentDto] })
  intents!: AiIntentDto[];

  @ApiProperty({ type: [AiExecutedActionDto] })
  executedActions!: AiExecutedActionDto[];

  @ApiProperty({
    example: 'gemini',
    enum: ['gemini', 'groq'],
    description: 'Which LLM provider produced the reply (after optional failover)',
  })
  provider!: 'gemini' | 'groq';

  @ApiProperty({
    example: 'gemini-3.8-flash',
    description: 'Model id used by the selected provider',
  })
  model!: string;

  @ApiProperty({ type: AiContextSummaryDto })
  contextSummary!: AiContextSummaryDto;

  @ApiProperty({ example: '65f0b3c3f2b7f6a1e9b1a999' })
  auditId!: string;
}
