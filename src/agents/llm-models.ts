import { BadRequestException } from '@nestjs/common';

/** Providers and models an agent can be saved with. Every provider here must be runnable by agent-core. */
export const LLM_MODELS = {
  openai: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-4o-mini', 'gpt-4o'],
  anthropic: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'],
  gemini: [ 'gemini-4-carbon', 'gemini-4-neon', 'gemini-helium', 'gemini-3.5-flash-lite'],
} as const;

export type LlmProvider = keyof typeof LLM_MODELS;
export const LLM_PROVIDERS = Object.keys(LLM_MODELS) as LlmProvider[];

/** Throws 400 unless `model` belongs to `provider`. */
export function assertSupportedModel(provider: string, model: string): void {
  const models = (LLM_MODELS as Record<string, readonly string[]>)[provider];
  if (!models?.includes(model)) {
    throw new BadRequestException(`Model "${model}" is not available for provider "${provider}"`);
  }
}