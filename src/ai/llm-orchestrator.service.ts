import { Injectable } from '@nestjs/common';
import { BoardContextSnapshot, LlmOrchestratorResult } from './ai.types';

/**
 * Stub orchestrator. Next step: Vercel AI SDK + Zod structured intents.
 * Keys and provider calls must stay on the server only.
 */
@Injectable()
export class LlmOrchestratorService {
  async run(
    message: string,
    context: BoardContextSnapshot,
  ): Promise<LlmOrchestratorResult> {
    const focusHint = context.focusedCardId
      ? ` Focused card: ${context.focusedCardId}.`
      : '';

    return {
      reply:
        `AI stub: received “${this.truncate(message, 120)}”. ` +
        `Board “${context.boardTitle}” context loaded ` +
        `(${context.totals.includedCardCount}/${context.totals.cardCount} cards, ` +
        `${context.totals.columnCount} columns).` +
        focusHint +
        ' LLM provider and structured intents are not wired yet.',
      intents: [],
    };
  }

  private truncate(value: string, max: number): string {
    if (value.length <= max) return value;
    return `${value.slice(0, max - 1)}…`;
  }
}
