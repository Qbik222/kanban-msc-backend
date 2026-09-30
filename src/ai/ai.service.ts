import { Injectable } from '@nestjs/common';
import { ActionEngineService } from './action-engine.service';
import { AiAuditService } from './ai-audit.service';
import { AiInputService } from './ai-input.service';
import { ContextAggregatorService } from './context-aggregator.service';
import { AiChatRequestDto } from './dto/chat-request.dto';
import { AiChatResponseDto } from './dto/chat-response.dto';
import { LlmOrchestratorService } from './llm-orchestrator.service';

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
      input.focusedCardId,
    );
    const llm = await this.orchestrator.run(input.message, context);
    const executedActions = await this.actionEngine.execute(
      llm.intents,
      userId,
      boardId,
    );
    const auditId = await this.auditService.record({
      userId,
      boardId,
      message: input.message,
      reply: llm.reply,
      intents: llm.intents,
      executedActions,
      context,
      model: llm.model,
    });

    return {
      reply: llm.reply,
      intents: llm.intents,
      executedActions,
      contextSummary: {
        boardId: context.boardId,
        boardTitle: context.boardTitle,
        columnCount: context.totals.columnCount,
        cardCount: context.totals.cardCount,
        includedCardCount: context.totals.includedCardCount,
        focusedCardId: context.focusedCardId,
      },
      auditId,
    };
  }
}
