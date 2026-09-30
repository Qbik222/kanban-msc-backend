import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AiAuditLog } from './ai-audit-log.schema';
import { ActionExecutionResult, AiIntent, BoardContextSnapshot } from './ai.types';

export interface AiAuditRecordInput {
  userId: string;
  boardId: string;
  message: string;
  reply: string;
  intents: AiIntent[];
  executedActions: ActionExecutionResult[];
  context: BoardContextSnapshot;
  model?: string;
  provider?: 'gemini' | 'groq';
}

@Injectable()
export class AiAuditService {
  private readonly logger = new Logger(AiAuditService.name);

  constructor(
    @InjectModel(AiAuditLog.name)
    private readonly auditLogModel: Model<AiAuditLog>,
  ) {}

  async record(input: AiAuditRecordInput): Promise<string> {
    const contextSummary = {
      columnCount: input.context.totals.columnCount,
      cardCount: input.context.totals.cardCount,
      includedCardCount: input.context.totals.includedCardCount,
      retrievalMode: input.context.totals.retrievalMode,
      focusedCardId: input.context.focusedCardId,
    };

    try {
      const saved = await new this.auditLogModel({
        userId: new Types.ObjectId(input.userId),
        boardId: new Types.ObjectId(input.boardId),
        message: input.message,
        reply: input.reply,
        model: input.model,
        provider: input.provider,
        intents: input.intents,
        executedActions: input.executedActions,
        contextSummary,
      }).save();

      const auditId = saved._id.toString();
      this.logger.log(
        JSON.stringify({
          event: 'llm_audit',
          auditId,
          userId: input.userId,
          boardId: input.boardId,
          messageLength: input.message.length,
          intentCount: input.intents.length,
          model: input.model,
          provider: input.provider,
          actionStatuses: input.executedActions.map((action) => ({
            type: action.type,
            status: action.status,
          })),
        }),
      );
      return auditId;
    } catch (error) {
      const auditId = new Types.ObjectId().toString();
      this.logger.error(
        JSON.stringify({
          event: 'llm_audit_failure',
          auditId,
          userId: input.userId,
          boardId: input.boardId,
          errorName: error instanceof Error ? error.name : 'unknown',
        }),
      );
      return auditId;
    }
  }
}
