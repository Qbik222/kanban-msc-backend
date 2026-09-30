export const MAX_CONTEXT_CARDS = 50;

export type RetrievalMode = 'full' | 'ranked' | 'fallback';

export interface CardRetrievalInput {
  id: string;
  title: string;
  columnTitle: string;
  description: string;
  commentTexts: string[];
}

const TITLE_WEIGHT = 3;
const DESCRIPTION_WEIGHT = 2;
const COLUMN_WEIGHT = 2;
const COMMENT_WEIGHT = 1;

export function selectCardIdsForContext(
  cards: CardRetrievalInput[],
  message: string,
  focusedCardId: string | undefined,
  limit = MAX_CONTEXT_CARDS,
): { ids: string[]; mode: RetrievalMode } {
  const order = cards.map((card) => card.id);

  if (cards.length <= limit) {
    return { ids: pinFocused(order, focusedCardId), mode: 'full' };
  }

  const tokens = tokenize(message);
  const scored = cards.map((card, index) => ({
    id: card.id,
    index,
    score: scoreCard(card, tokens),
  }));
  const hasHit = scored.some((card) => card.score > 0);

  if (!hasHit) {
    return {
      ids: pinWithinLimit(order, focusedCardId, limit),
      mode: 'fallback',
    };
  }

  const ranked = [...scored]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((card) => card.id);

  return {
    ids: pinWithinLimit(ranked, focusedCardId, limit),
    mode: 'ranked',
  };
}

function pinWithinLimit(ids: string[], focusedCardId: string | undefined, limit: number): string[] {
  const head = ids.slice(0, limit);
  if (!focusedCardId || !ids.includes(focusedCardId)) return head;
  if (head.includes(focusedCardId)) return pinFocused(head, focusedCardId);
  return [focusedCardId, ...head.slice(0, limit - 1)];
}

function pinFocused(ids: string[], focusedCardId?: string): string[] {
  if (!focusedCardId || !ids.includes(focusedCardId)) return ids;
  return [focusedCardId, ...ids.filter((id) => id !== focusedCardId)];
}

function scoreCard(card: CardRetrievalInput, tokens: string[]): number {
  if (tokens.length === 0) return 0;

  const title = new Set(tokenize(card.title));
  const column = new Set(tokenize(card.columnTitle));
  const description = new Set(tokenize(card.description));
  const comments = new Set(card.commentTexts.flatMap((text) => tokenize(text)));

  let score = 0;
  for (const token of tokens) {
    if (title.has(token)) score += TITLE_WEIGHT;
    else if (description.has(token)) score += DESCRIPTION_WEIGHT;
    else if (column.has(token)) score += COLUMN_WEIGHT;
    else if (comments.has(token)) score += COMMENT_WEIGHT;
  }
  return score;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2);
}
