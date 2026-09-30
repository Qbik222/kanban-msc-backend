import { Injectable, Logger } from '@nestjs/common';
import { AiIntent, BoardContextSnapshot, LlmOrchestratorResult } from './ai.types';
import { buildSystemPrompt, buildUserPrompt } from './llm-prompt';
import { LlmOutput } from './llm.schema';
import { LlmGatewayService } from './providers/llm-gateway.service';
import { LlmProviderResult } from './providers/llm-provider.interface';

@Injectable()
export class LlmOrchestratorService {
  private readonly logger = new Logger(LlmOrchestratorService.name);

  constructor(private readonly gateway: LlmGatewayService) {}

  async run(
    message: string,
    context: BoardContextSnapshot,
  ): Promise<LlmOrchestratorResult> {
    const result = await this.gateway.generate({
      system: buildSystemPrompt(),
      prompt: buildUserPrompt(message, context),
    });
    return this.toResult(result);
  }

  /**
   * Streams reply text deltas, then returns the validated object.
   * Callers must finish the generator (read the return value) before running actions.
   * Provider failover only happens before the first reply delta is yielded.
   */
  async *stream(
    message: string,
    context: BoardContextSnapshot,
  ): AsyncGenerator<string, LlmOrchestratorResult> {
    const stream = this.gateway.stream({
      system: buildSystemPrompt(),
      prompt: buildUserPrompt(message, context),
    });

    let step = await stream.next();
    while (!step.done) {
      yield step.value;
      step = await stream.next();
    }

    return this.toResult(step.value);
  }

  private toResult(result: LlmProviderResult): LlmOrchestratorResult {
    return this.mapOutput(result.object, result.model, result.provider);
  }

  private mapOutput(
    object: LlmOutput,
    modelId: string,
    provider: LlmOrchestratorResult['provider'],
  ): LlmOrchestratorResult {
    const intents: AiIntent[] = object.intents.map((intent) => ({
      type: intent.type,
      payload: { ...intent.payload } as Record<string, unknown>,
    }));

    this.logger.log(
      JSON.stringify({
        event: 'llm_success',
        provider,
        model: modelId,
        intentCount: intents.length,
      }),
    );

    return {
      reply: object.reply,
      intents,
      model: modelId,
      provider,
    };
  }
}
