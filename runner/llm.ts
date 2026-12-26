import type { RuntimeConfig } from './config.js'

export interface ChatRequestOptions {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  seed: number
  maxTokens: number
  thinking: boolean
}

function objectValue(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

export function buildChatCompletionRequest(
  config: RuntimeConfig,
  options: ChatRequestOptions,
): Record<string, unknown> {
  const request: Record<string, unknown> = {
    ...config.extraBody,
    model: config.model,
    messages: options.messages,
    max_tokens: options.maxTokens,
  }

  if (config.sampling.temperature !== undefined) request.temperature = config.sampling.temperature
  if (config.sampling.top_p !== undefined) request.top_p = config.sampling.top_p
  if (config.sendSeed) request.seed = options.seed

  if (config.provider === 'llama.cpp') {
    if (config.sampling.top_k !== undefined) request.top_k = config.sampling.top_k
    request.cache_prompt = false
    request.chat_template_kwargs = {
      ...objectValue(config.extraBody.chat_template_kwargs),
      enable_thinking: options.thinking,
    }
  } else if (options.thinking) {
    // Compatible providers may accept provider-specific template arguments.
    request.chat_template_kwargs = {
      ...objectValue(config.extraBody.chat_template_kwargs),
      enable_thinking: true,
    }
  }

  return request
}

export function buildRequestHeaders(apiKey?: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    accept: 'application/json',
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
  }
}
