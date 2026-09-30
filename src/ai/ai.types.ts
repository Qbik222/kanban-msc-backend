/** Allowed Action Engine intents for v1 (see LLM.functionality.md). */
export const AI_INTENT_ALLOWLIST = [
  'create_card',
  'update_card',
  'move_card',
  'set_deadline',
  'add_comment',
] as const;

export type AiIntentType = (typeof AI_INTENT_ALLOWLIST)[number];

export interface AiIntent {
  type: AiIntentType;
  payload: Record<string, unknown>;
}

export interface BoardContextCard {
  id: string;
  title: string;
  description: string;
  columnId: string;
  columnTitle: string;
  priority?: string;
  taskComplete: boolean;
  assigneeId?: string;
  deadline?: { startDate?: string; endDate?: string };
  recentComments: Array<{ text: string; authorName?: string; createdAt?: string }>;
}

export interface BoardContextSnapshot {
  boardId: string;
  boardTitle: string;
  currentUser: {
    id: string;
    name: string;
  };
  columns: Array<{ id: string; title: string; order: number }>;
  cards: BoardContextCard[];
  focusedCardId?: string;
  totals: {
    columnCount: number;
    cardCount: number;
    includedCardCount: number;
    retrievalMode: 'full' | 'ranked' | 'fallback';
  };
}

export type LlmProviderName = 'gemini' | 'groq';

export interface LlmOrchestratorResult {
  reply: string;
  intents: AiIntent[];
  model: string;
  provider: LlmProviderName;
}

export interface ActionExecutionResult {
  type: string;
  status: 'executed' | 'rejected' | 'skipped';
  reason?: string;
  entityId?: string;
}
