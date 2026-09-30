import { Injectable, Logger } from '@nestjs/common';
import { Types } from 'mongoose';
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
}

/**
 * Stub audit. Persists nothing yet; returns an id and logs a structured line.
 * Next step: AiAuditLog Mongo collection.
 */
@Injectable()
export class AiAuditService {
  private readonly logger = new Logger(AiAuditService.name);

  async record(input: AiAuditRecordInput): Promise<string> {
    const auditId = new Types.ObjectId().toString();

    this.logger.log(
      JSON.stringify({
        auditId,
        userId: input.userId,
        boardId: input.boardId,
        messageLength: input.message.length,
        intentCount: input.intents.length,
        model: input.model,
        executedActions: input.executedActions,
        contextSummary: input.context.totals,
      }),
    );

    return auditId;
  }
}
