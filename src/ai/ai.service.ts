import { Injectable } from '@nestjs/common';
import { ActionEngineService } from './action-engine.service';
import { AiAuditService } from './ai-audit.service';
import { AiInputService } from './ai-input.service';
import { ContextAggregatorService } from './context-aggregator.service';
import { AiChatRequestDto } from './dto/chat-request.dto';
import { AiChatResponseDto } from './dto/chat-response.dto';
import { LlmOrchestratorService } from './llm-orchestrator.service';
import { BoardContextSnapshot, LlmOrchestratorResult } from './ai.types';

export type AiChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; payload: AiChatResponseDto };

@Injectable()
export class AiService {
  constructor(
    private readonly inputService: AiInputService,
    private readonly contextAggregator: ContextAggregatorService,
    private readonly orchestrator: LlmOrchestratorService,
    private readonly actionEngine: ActionEngineService,
    private readonly auditService: AiAuditService,
  ) {}

  async chat(
    boardId: string,
    userId: string,
    dto: AiChatRequestDto,
  ): Promise<AiChatResponseDto> {
    const input = this.inputService.normalize(dto);
    const context = await this.contextAggregator.aggregate(
      boardId,
      userId,
      input.message,
      input.focusedCardId,
    );
    const llm = await this.orchestrator.run(input.message, context);
    return this.finishChat(boardId, userId, input.message, context, llm);
  }

  async *chatStream(
    boardId: string,
    userId: string,
    dto: AiChatRequestDto,
  ): AsyncGenerator<AiChatStreamEvent> {
    const input = this.inputService.normalize(dto);
    const context = await this.contextAggregator.aggregate(
      boardId,
      userId,
      input.message,
      input.focusedCardId,
    );

    const stream = this.orchestrator.stream(input.message, context);
    let step = await stream.next();
    while (!step.done) {
      yield { type: 'delta', text: step.value };
      step = await stream.next();
    }

    yield {
      type: 'done',
      payload: await this.finishChat(boardId, userId, input.message, context, step.value),
    };
  }

  private async finishChat(
    boardId: string,
    userId: string,
    message: string,
    context: BoardContextSnapshot,
    llm: LlmOrchestratorResult,
  ): Promise<AiChatResponseDto> {
    const executedActions = await this.actionEngine.execute(
      llm.intents,
      userId,
      boardId,
    );
    const auditId = await this.auditService.record({
      userId,
      boardId,
      message,
      reply: llm.reply,
      intents: llm.intents,
      executedActions,
      context,
      model: llm.model,
      provider: llm.provider,
    });

    return {
      reply: llm.reply,
      intents: llm.intents,
      executedActions,
      provider: llm.provider,
      model: llm.model,
      contextSummary: {
        boardId: context.boardId,
        boardTitle: context.boardTitle,
        columnCount: context.totals.columnCount,
        cardCount: context.totals.cardCount,
        includedCardCount: context.totals.includedCardCount,
        retrievalMode: context.totals.retrievalMode,
        focusedCardId: context.focusedCardId,
      },
      auditId,
    };
  }
}
