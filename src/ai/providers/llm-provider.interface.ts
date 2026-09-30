import { LlmOutput } from '../llm.schema';
import { LlmProviderId } from './llm-provider.error';

export interface LlmCallInput {
  system: string;
  prompt: string;
}

export interface LlmProviderResult {
  object: LlmOutput;
  model: string;
  provider: LlmProviderId;
}

export interface LlmProvider {
  readonly id: LlmProviderId;
  isConfigured(): boolean;
  generate(input: LlmCallInput): Promise<LlmProviderResult>;
  stream(input: LlmCallInput): AsyncGenerator<string, LlmProviderResult>;
}
