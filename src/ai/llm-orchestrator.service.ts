import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiIntent, BoardContextSnapshot, LlmOrchestratorResult } from './ai.types';
import { buildSystemPrompt, buildUserPrompt } from './llm-prompt';
import { LlmOutput, llmOutputSchema } from './llm.schema';

const DEFAULT_LLM_MODEL = 'gemini-2.0-flash';

@Injectable()
export class LlmOrchestratorService {
  private readonly logger = new Logger(LlmOrchestratorService.name);

  async run(
    message: string,
    context: BoardContextSnapshot,
  ): Promise<LlmOrchestratorResult> {
    const modelId = this.requireModelId();

    try {
      const [{ generateObject }, { google }] = await Promise.all([
        import('ai'),
        import('@ai-sdk/google'),
      ]);

      const { object } = await generateObject({
        model: google(modelId),
        schema: llmOutputSchema,
        schemaName: 'KanbanAssistantOutput',
        schemaDescription:
          'Assistant reply plus optional allowlisted board intents',
        system: buildSystemPrompt(),
        prompt: buildUserPrompt(message, context),
      });

      return this.toResult(object, modelId);
    } catch (error) {
      this.rethrowProviderError(error, modelId);
    }
  }

  /**
   * Streams reply text deltas, then returns the validated object.
   * Callers must finish the generator (read the return value) before running actions.
   */
  async *stream(
    message: string,
    context: BoardContextSnapshot,
  ): AsyncGenerator<string, LlmOrchestratorResult> {
    const modelId = this.requireModelId();

    try {
      const [{ streamText, Output }, { google }] = await Promise.all([
        import('ai'),
        import('@ai-sdk/google'),
      ]);

      const result = streamText({
        model: google(modelId),
        output: Output.object({
          schema: llmOutputSchema,
          name: 'KanbanAssistantOutput',
          description: 'Assistant reply plus optional allowlisted board intents',
        }),
        system: buildSystemPrompt(),
        prompt: buildUserPrompt(message, context),
      });

      let previousReply = '';
      for await (const partial of result.partialOutputStream) {
        const reply = typeof partial?.reply === 'string' ? partial.reply : '';
        const delta = this.replyDelta(previousReply, reply);
        if (!delta) continue;
        previousReply = reply;
        yield delta;
      }

      const object = await result.output;
      if (!object?.reply) {
        throw new BadGatewayException('LLM provider request failed');
      }

      const tail = this.replyDelta(previousReply, object.reply);
      if (tail) yield tail;

      return this.toResult(object, modelId);
    } catch (error) {
      this.rethrowProviderError(error, modelId);
    }
  }

  private requireModelId(): string {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      throw new ServiceUnavailableException('LLM is not configured');
    }
    return process.env.LLM_MODEL || DEFAULT_LLM_MODEL;
  }

  private replyDelta(previous: string, next: string): string | null {
    if (!next.startsWith(previous) || next.length === previous.length) return null;
    return next.slice(previous.length);
  }

  private toResult(object: LlmOutput, modelId: string): LlmOrchestratorResult {
    const intents: AiIntent[] = object.intents.map((intent) => ({
      type: intent.type,
      payload: { ...intent.payload } as Record<string, unknown>,
    }));

    this.logger.log(
      JSON.stringify({
        event: 'llm_success',
        model: modelId,
        intentCount: intents.length,
      }),
    );

    return {
      reply: object.reply,
      intents,
      model: modelId,
    };
  }

  private rethrowProviderError(error: unknown, modelId: string): never {
    if (
      error instanceof ServiceUnavailableException ||
      error instanceof BadGatewayException
    ) {
      throw error;
    }

    this.logger.error(
      JSON.stringify({
        event: 'llm_failure',
        model: modelId,
        errorName: error instanceof Error ? error.name : 'unknown',
      }),
    );

    throw new BadGatewayException('LLM provider request failed');
  }
}
