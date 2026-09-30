import { Injectable } from '@nestjs/common';
import { llmOutputSchemaStrict, normalizeLlmOutput } from '../llm.schema';
import { mapProviderError } from './llm-provider.error';
import {
  LlmCallInput,
  LlmProvider,
  LlmProviderResult,
} from './llm-provider.interface';

const DEFAULT_GROQ_MODEL = 'llama-3.1-8b-instant';

@Injectable()
export class GroqProvider implements LlmProvider {
  readonly id = 'groq' as const;

  isConfigured(): boolean {
    return Boolean(process.env.GROQ_API_KEY?.trim());
  }

  async generate(input: LlmCallInput): Promise<LlmProviderResult> {
    const modelId = this.resolveModel();
    try {
      const [{ generateObject }, { groq }] = await Promise.all([
        import('ai'),
        import('@ai-sdk/groq'),
      ]);

      const { object } = await generateObject({
        model: groq(modelId),
        schema: llmOutputSchemaStrict,
        schemaName: 'KanbanAssistantOutput',
        schemaDescription:
          'Assistant reply plus optional allowlisted board intents',
        system: input.system,
        prompt: input.prompt,
      });

      return {
        object: normalizeLlmOutput(object),
        model: modelId,
        provider: this.id,
      };
    } catch (error) {
      throw mapProviderError(error, this.id);
    }
  }

  async *stream(
    input: LlmCallInput,
  ): AsyncGenerator<string, LlmProviderResult> {
    const modelId = this.resolveModel();
    try {
      const [{ streamText, Output }, { groq }] = await Promise.all([
        import('ai'),
        import('@ai-sdk/groq'),
      ]);

      const result = streamText({
        model: groq(modelId),
        output: Output.object({
          schema: llmOutputSchemaStrict,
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
        yield delta;
      }

      const object = await result.output;
      if (!object?.reply) {
        throw mapProviderError(
          new Error('LLM provider request failed'),
          this.id,
        );
      }

      const normalized = normalizeLlmOutput(object);
      const tail = replyDelta(previousReply, normalized.reply);
      if (tail) {
        yield tail;
      }

      return { object: normalized, model: modelId, provider: this.id };
    } catch (error) {
      throw mapProviderError(error, this.id);
    }
  }

  private resolveModel(): string {
    return process.env.GROQ_LLM_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  }
}

function replyDelta(previous: string, next: string): string | null {
  if (!next.startsWith(previous) || next.length === previous.length) return null;
  return next.slice(previous.length);
}
