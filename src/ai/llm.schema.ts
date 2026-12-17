import { z } from 'zod';

const prioritySchema = z.enum(['low', 'medium', 'high']);

const intentTypeSchema = z.enum([
  'create_card',
  'update_card',
  'move_card',
  'set_deadline',
  'add_comment',
]);

export const createCardPayloadSchema = z.object({
  columnId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  priority: prioritySchema.optional(),
  assigneeId: z.string().min(1).optional(),
  startDate: z.string().optional().describe('ISO 8601 datetime'),
  endDate: z.string().optional().describe('ISO 8601 datetime'),
});

export const updateCardPayloadSchema = z
  .object({
    cardId: z.string().min(1),
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    priority: prioritySchema.optional(),
    assigneeId: z.string().min(1).optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.description !== undefined ||
      value.priority !== undefined ||
      value.assigneeId !== undefined,
    { message: 'update_card requires at least one patch field' },
  );

export const moveCardPayloadSchema = z.object({
  cardId: z.string().min(1),
  targetColumnId: z.string().min(1),
});

export const setDeadlinePayloadSchema = z.object({
  cardId: z.string().min(1),
  startDate: z.string().optional().describe('ISO 8601 datetime'),
  endDate: z.string().optional().describe('ISO 8601 datetime'),
});

export const addCommentPayloadSchema = z.object({
  cardId: z.string().min(1),
  text: z.string().min(1),
});

export const intentPayloadSchemas = {
  create_card: createCardPayloadSchema,
  update_card: updateCardPayloadSchema,
  move_card: moveCardPayloadSchema,
  set_deadline: setDeadlinePayloadSchema,
  add_comment: addCommentPayloadSchema,
} as const;

export const llmIntentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create_card'), payload: createCardPayloadSchema }),
  z.object({ type: z.literal('update_card'), payload: updateCardPayloadSchema }),
  z.object({ type: z.literal('move_card'), payload: moveCardPayloadSchema }),
  z.object({ type: z.literal('set_deadline'), payload: setDeadlinePayloadSchema }),
  z.object({ type: z.literal('add_comment'), payload: addCommentPayloadSchema }),
]);

export const llmOutputSchema = z.object({
  reply: z.string().min(1),
  intents: z.array(llmIntentSchema).max(5),
});

export type LlmOutput = z.infer<typeof llmOutputSchema>;

/**
 * Flat wire schema for Groq json_schema (no oneOf / no z.record → propertyNames).
 * Soft validation of payloads happens in normalizeLlmOutput → llmOutputSchema.
 */
const nullableString = z.string().nullable();

const groqIntentPayloadSchema = z.object({
  columnId: nullableString,
  title: nullableString,
  description: nullableString,
  priority: nullableString,
  assigneeId: nullableString,
  startDate: nullableString,
  endDate: nullableString,
  cardId: nullableString,
  targetColumnId: nullableString,
  text: nullableString,
});

export const llmOutputSchemaStrict = z.object({
  reply: z.string().min(1),
  intents: z
    .array(
      z.object({
        type: intentTypeSchema,
        payload: groqIntentPayloadSchema,
      }),
    )
    .max(5),
});

export type LlmOutputStrict = z.infer<typeof llmOutputSchemaStrict>;

/**
 * Coerce bare intent arrays, strip nulls, then validate with soft schema.
 */
export function normalizeLlmOutput(raw: unknown): LlmOutput {
  const coerced = Array.isArray(raw)
    ? { reply: 'OK', intents: raw }
    : raw;
  return llmOutputSchema.parse(omitNulls(coerced));
}

function omitNulls(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(omitNulls);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (child === null) continue;
      out[key] = omitNulls(child);
    }
    return out;
  }
  return value;
}
