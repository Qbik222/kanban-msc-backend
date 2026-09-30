import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiIntent, BoardContextSnapshot, LlmOrchestratorResult } from './ai.types';
import { buildSystemPrompt, buildUserPrompt } from './llm-prompt';
import { llmOutputSchema } from './llm.schema';

const DEFAULT_LLM_MODEL = 'gemini-2.0-flash';

@Injectable()
export class LlmOrchestratorService {
  private readonly logger = new Logger(LlmOrchestratorService.name);

  async run(
    message: string,
    context: BoardContextSnapshot,
  ): Promise<LlmOrchestratorResult> {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException('LLM is not configured');
    }

    const modelId = process.env.LLM_MODEL || DEFAULT_LLM_MODEL;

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
    } catch (error) {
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
}
