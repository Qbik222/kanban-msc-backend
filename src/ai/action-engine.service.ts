import { Injectable } from '@nestjs/common';
import {
  ActionExecutionResult,
  AI_INTENT_ALLOWLIST,
  AiIntent,
  AiIntentType,
} from './ai.types';

/**
 * Stub Action Engine. Validates allowlist only; does not mutate board data yet.
 * Real wiring must call CardsService / existing guards — never raw model output.
 */
@Injectable()
export class ActionEngineService {
  async execute(
    intents: AiIntent[],
    _userId: string,
    _boardId: string,
  ): Promise<ActionExecutionResult[]> {
    if (!intents.length) {
      return [];
    }

    return intents.map((intent) => {
      if (!this.isAllowed(intent.type)) {
        return {
          type: intent.type,
          status: 'rejected' as const,
          reason: `Intent “${intent.type}” is not in the v1 allowlist`,
        };
      }

      return {
        type: intent.type,
        status: 'skipped' as const,
        reason: 'Action Engine stub: mutations not wired yet',
      };
    });
  }

  private isAllowed(type: string): type is AiIntentType {
    return (AI_INTENT_ALLOWLIST as readonly string[]).includes(type);
  }
}
