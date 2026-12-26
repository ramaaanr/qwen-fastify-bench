import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveRuntimeConfig } from './config.js'
import { buildChatCompletionRequest, buildRequestHeaders } from './llm.js'

const fileConfig = {
  baseUrl: 'http://127.0.0.1:8080',
  model: 'qwen3.5-4b-q4_k_m',
  sampling: { temperature: 0.7, top_p: 0.8, top_k: 20 },
  maxTokens: 2048,
  maxTokensThinking: 6000,
  requestTimeoutMs: 1200000,
}

const messages = [{ role: 'user' as const, content: 'Implement POST /users.' }]

test('llama.cpp payload keeps llama-specific cache, top_k, and thinking fields', () => {
  const config = resolveRuntimeConfig(fileConfig, {})
  const request = buildChatCompletionRequest(config, {
    messages, seed: 1001, maxTokens: 2048, thinking: false,
  })

  assert.equal(request.model, 'qwen3.5-4b-q4_k_m')
  assert.equal(request.seed, 1001)
  assert.equal(request.top_k, 20)
  assert.equal(request.cache_prompt, false)
  assert.deepEqual(request.chat_template_kwargs, { enable_thinking: false })
})

test('OpenAI-compatible payload omits llama-only fields and preserves custom template kwargs', () => {
  const config = resolveRuntimeConfig(fileConfig, {
    LLM_PROVIDER: 'openai-compatible',
    LLM_EXTRA_BODY_JSON: '{"chat_template_kwargs":{"enable_thinking":false}}',
  })
  const request = buildChatCompletionRequest(config, {
    messages, seed: 1001, maxTokens: 4096, thinking: false,
  })

  assert.equal(request.max_tokens, 4096)
  assert.equal(request.seed, 1001)
  assert.equal(request.cache_prompt, undefined)
  assert.equal(request.top_k, undefined)
  assert.deepEqual(request.chat_template_kwargs, { enable_thinking: false })
})

test('thinking flag overrides a false provider template option when explicitly enabled', () => {
  const config = resolveRuntimeConfig(fileConfig, {
    LLM_PROVIDER: 'openai-compatible',
    LLM_EXTRA_BODY_JSON: '{"chat_template_kwargs":{"enable_thinking":false,"custom_option":"kept"}}',
  })
  const request = buildChatCompletionRequest(config, {
    messages, seed: 1001, maxTokens: 4096, thinking: true,
  })

  assert.deepEqual(request.chat_template_kwargs, {
    enable_thinking: true,
    custom_option: 'kept',
  })
})

test('authorization header is included only when an API key is configured', () => {
  assert.deepEqual(buildRequestHeaders(), {
    'content-type': 'application/json',
    accept: 'application/json',
  })
  assert.equal(buildRequestHeaders('secret').authorization, 'Bearer secret')
})
