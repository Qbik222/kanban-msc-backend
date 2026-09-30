import { Injectable, Logger } from '@nestjs/common';
import { llmOutputSchema } from '../llm.schema';
import { mapProviderError } from './llm-provider.error';
import {
  LlmCallInput,
  LlmProvider,
  LlmProviderResult,
} from './llm-provider.interface';

const FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

@Injectable()
export class GeminiProvider implements LlmProvider {
  readonly id = 'gemini' as const;
  private readonly logger = new Logger(GeminiProvider.name);

  isConfigured(): boolean {
    return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
  }

  async generate(input: LlmCallInput): Promise<LlmProviderResult> {
    const candidates = this.resolveModelCandidates();
    const [{ generateObject }, { google }] = await Promise.all([
      import('ai'),
      import('@ai-sdk/google'),
    ]);

    let lastError: unknown;

    for (let i = 0; i < candidates.length; i += 1) {
      const modelId = candidates[i];
      try {
        const { object } = await generateObject({
          model: google(modelId),
          schema: llmOutputSchema,
          schemaName: 'KanbanAssistantOutput',
          schemaDescription:
            'Assistant reply plus optional allowlisted board intents',
          system: input.system,
          prompt: input.prompt,
        });

        return { object, model: modelId, provider: this.id };
      } catch (error) {
        lastError = error;
        const mapped = mapProviderError(error, this.id);
        const next = candidates[i + 1];
        if (next && mapped.retryable) {
          this.logger.warn(
            JSON.stringify({
              event: 'llm_model_fallback',
              provider: this.id,
              from: modelId,
              to: next,
            }),
          );
          continue;
        }
        throw mapped;
      }
    }

    throw mapProviderError(lastError, this.id);
  }

  async *stream(
    input: LlmCallInput,
  ): AsyncGenerator<string, LlmProviderResult> {
    const candidates = this.resolveModelCandidates();
    const [{ streamText, Output }, { google }] = await Promise.all([
      import('ai'),
      import('@ai-sdk/google'),
    ]);

    let lastError: unknown;

    for (let i = 0; i < candidates.length; i += 1) {
      const modelId = candidates[i];
      let yieldedDelta = false;
      try {
        const result = streamText({
          model: google(modelId),
          output: Output.object({
            schema: llmOutputSchema,
            name: 'KanbanAssistantOutput',
            description:
              'Assistant reply plus optional allowlisted board intents',
          }),
          system: input.system,
          prompt: input.prompt,
        });

        let previousReply = '';
        for await (const partial of result.partialOutputStream) {
          const reply = typeof partial?.reply === 'string' ? partial.reply : '';
          const delta = replyDelta(previousReply, reply);
          if (!delta) continue;
          previousReply = reply;
          yieldedDelta = true;
          yield delta;
        }

        const object = await result.output;
        if (!object?.reply) {
          throw mapProviderError(
            new Error('LLM provider request failed'),
            this.id,
          );
        }

        const tail = replyDelta(previousReply, object.reply);
        if (tail) {
          yieldedDelta = true;
          yield tail;
        }

        return { object, model: modelId, provider: this.id };
      } catch (error) {
        lastError = error;
        const mapped = mapProviderError(error, this.id);
        const next = candidates[i + 1];
        if (next && !yieldedDelta && mapped.retryable) {
          this.logger.warn(
            JSON.stringify({
              event: 'llm_model_fallback',
              provider: this.id,
              from: modelId,
              to: next,
            }),
          );
          continue;
        }
        throw mapped;
      }
    }

    throw mapProviderError(lastError, this.id);
  }

  private resolveModelCandidates(): string[] {
    const preferred = process.env.LLM_MODEL?.trim();
    const ordered = preferred
      ? [preferred, ...FALLBACK_MODELS]
      : [...FALLBACK_MODELS];
    return [...new Set(ordered)];
  }
}

function replyDelta(previous: string, next: string): string | null {
  if (!next.startsWith(previous) || next.length === previous.length) return null;
  return next.slice(previous.length);
}
