import { z } from 'zod';

const prioritySchema = z.enum(['low', 'medium', 'high']);

export const createCardPayloadSchema = z.object({
  columnId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  priority: prioritySchema.optional(),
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

/** Groq strict JSON Schema: every property key must appear in `required` (use null, not omit). */
const createCardPayloadSchemaStrict = z.object({
  columnId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable(),
  priority: prioritySchema.nullable(),
});

const updateCardPayloadSchemaStrict = z.object({
  cardId: z.string().min(1),
  title: z.string().min(1).nullable(),
  description: z.string().nullable(),
  priority: prioritySchema.nullable(),
  assigneeId: z.string().min(1).nullable(),
});

const setDeadlinePayloadSchemaStrict = z.object({
  cardId: z.string().min(1),
  startDate: z.string().nullable().describe('ISO 8601 datetime'),
  endDate: z.string().nullable().describe('ISO 8601 datetime'),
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
  intents: z.array(llmIntentSchema).max(3),
});

export type LlmOutput = z.infer<typeof llmOutputSchema>;

const llmIntentSchemaStrict = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_card'),
    payload: createCardPayloadSchemaStrict,
  }),
  z.object({
    type: z.literal('update_card'),
    payload: updateCardPayloadSchemaStrict,
  }),
  z.object({ type: z.literal('move_card'), payload: moveCardPayloadSchema }),
  z.object({
    type: z.literal('set_deadline'),
    payload: setDeadlinePayloadSchemaStrict,
  }),
  z.object({ type: z.literal('add_comment'), payload: addCommentPayloadSchema }),
]);

/** Used only by GroqProvider for structured output API compatibility. */
export const llmOutputSchemaStrict = z.object({
  reply: z.string().min(1),
  intents: z.array(llmIntentSchemaStrict).max(15),
});

export type LlmOutputStrict = z.infer<typeof llmOutputSchemaStrict>;

/**
 * Strip null optional fields from Groq strict output, then validate with soft schema.
 */
export function normalizeLlmOutput(raw: unknown): LlmOutput {
  return llmOutputSchema.parse(omitNulls(raw));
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
