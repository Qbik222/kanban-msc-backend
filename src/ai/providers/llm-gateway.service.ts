import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LlmProviderError, LlmProviderId } from './llm-provider.error';
import {
  LlmCallInput,
  LlmProvider,
  LlmProviderResult,
} from './llm-provider.interface';
import { GeminiProvider } from './gemini.provider';
import { GroqProvider } from './groq.provider';

@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);
  private readonly providers: Record<LlmProviderId, LlmProvider>;

  constructor(
    gemini: GeminiProvider,
    groq: GroqProvider,
  ) {
    this.providers = {
      gemini,
      groq,
    };
  }

  async generate(input: LlmCallInput): Promise<LlmProviderResult> {
    const chain = this.resolveProviderChain();
    let lastError: LlmProviderError | undefined;

    for (let i = 0; i < chain.length; i += 1) {
      const provider = chain[i];
      try {
        return await provider.generate(input);
      } catch (error) {
        const mapped =
          error instanceof LlmProviderError
            ? error
            : new LlmProviderError({
                message: 'LLM provider request failed',
                provider: provider.id,
                retryable: false,
                cause: error,
              });
        lastError = mapped;

        const next = chain[i + 1];
        if (next && mapped.retryable) {
          this.logger.warn(
            JSON.stringify({
              event: 'llm_provider_failover',
              from: provider.id,
              to: next.id,
              statusCode: mapped.statusCode,
              reason: mapped.message,
            }),
          );
          continue;
        }
        break;
      }
    }

    this.rethrow(lastError);
  }

  async *stream(
    input: LlmCallInput,
  ): AsyncGenerator<string, LlmProviderResult> {
    const chain = this.resolveProviderChain();
    let lastError: LlmProviderError | undefined;

    for (let i = 0; i < chain.length; i += 1) {
      const provider = chain[i];
      let yieldedDelta = false;
      try {
        const stream = provider.stream(input);
        let step = await stream.next();
        while (!step.done) {
          yieldedDelta = true;
          yield step.value;
          step = await stream.next();
        }
        return step.value;
      } catch (error) {
        const mapped =
          error instanceof LlmProviderError
            ? error
            : new LlmProviderError({
                message: 'LLM provider request failed',
                provider: provider.id,
                retryable: false,
                cause: error,
              });
        lastError = mapped;

        const next = chain[i + 1];
        if (next && !yieldedDelta && mapped.retryable) {
          this.logger.warn(
            JSON.stringify({
              event: 'llm_provider_failover',
              from: provider.id,
              to: next.id,
              statusCode: mapped.statusCode,
              reason: mapped.message,
            }),
          );
          continue;
        }
        break;
      }
    }

    this.rethrow(lastError);
  }

  private resolveProviderChain(): LlmProvider[] {
    const primaryId = this.normalizeProviderId(
      process.env.LLM_PRIMARY_PROVIDER,
      'gemini',
    );
    const fallbackRaw = process.env.LLM_FALLBACK_PROVIDER?.trim();
    const fallbackId = fallbackRaw
      ? this.normalizeProviderId(fallbackRaw, 'groq')
      : primaryId === 'gemini'
        ? 'groq'
        : 'gemini';

    const orderedIds: LlmProviderId[] =
      primaryId === fallbackId ? [primaryId] : [primaryId, fallbackId];

    const chain = orderedIds
      .map((id) => this.providers[id])
      .filter((provider) => provider.isConfigured());

    if (chain.length === 0) {
      throw new ServiceUnavailableException('LLM is not configured');
    }

    return chain;
  }

  private normalizeProviderId(
    value: string | undefined,
    fallback: LlmProviderId,
  ): LlmProviderId {
    const normalized = value?.trim().toLowerCase();
    if (normalized === 'gemini' || normalized === 'groq') {
      return normalized;
    }
    return fallback;
  }

  private rethrow(error: LlmProviderError | undefined): never {
    this.logger.error(
      JSON.stringify({
        event: 'llm_failure',
        provider: error?.provider,
        statusCode: error?.statusCode,
        errorName: error?.name ?? 'unknown',
      }),
    );
    throw new BadGatewayException('LLM provider request failed');
  }
}
