import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEnvFile, resolveRuntimeConfig } from './config.js'

const fileConfig = {
  baseUrl: 'http://127.0.0.1:8080',
  model: 'qwen3.5-4b-q4_k_m',
  modelPath: '/models/qwen.gguf',
  sampling: { temperature: 0.7, top_p: 0.8, top_k: 20 },
  maxTokens: 2048,
  maxTokensThinking: 6000,
  requestTimeoutMs: 1200000,
}

test('.env parser handles comments, exports, and quoted JSON values', () => {
  const parsed = parseEnvFile([
    '# local comment',
    'LLM_PROVIDER=openai-compatible',
    'export LLM_MODEL="nvidia/example-model"',
    'LLM_EXTRA_BODY_JSON={"chat_template_kwargs":{"enable_thinking":false}}',
    'LLM_NOTE="hello # world"',
  ].join('\n'))

  assert.equal(parsed.LLM_PROVIDER, 'openai-compatible')
  assert.equal(parsed.LLM_MODEL, 'nvidia/example-model')
  assert.equal(parsed.LLM_EXTRA_BODY_JSON, '{"chat_template_kwargs":{"enable_thinking":false}}')
  assert.equal(parsed.LLM_NOTE, 'hello # world')
})

test('NVIDIA-compatible settings override model, URL, key, and token budget', () => {
  const config = resolveRuntimeConfig(fileConfig, {
    LLM_PROVIDER: 'openai-compatible',
    LLM_BASE_URL: 'https://integrate.api.nvidia.com/v1',
    LLM_CHAT_COMPLETIONS_PATH: '/chat/completions',
    NVIDIA_API_KEY: 'test-secret',
    LLM_MODEL: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    LLM_MAX_TOKENS: '4096',
    LLM_TEMPERATURE: '1',
    LLM_TOP_P: '0.95',
    LLM_EXTRA_BODY_JSON: '{"chat_template_kwargs":{"enable_thinking":false}}',
  })

  assert.equal(config.chatCompletionsUrl, 'https://integrate.api.nvidia.com/v1/chat/completions')
  assert.equal(config.model, 'nvidia/nemotron-3.5-super-vl-120b-a12b')
  assert.equal(config.apiKey, 'test-secret')
  assert.equal(config.maxTokens, 4096)
  assert.equal(config.sampling.temperature, 1)
  assert.equal(config.sampling.top_p, 0.95)
  assert.equal(config.propsUrl, undefined)
  assert.equal(config.modelPath, undefined)
  assert.deepEqual(config.extraBody, { chat_template_kwargs: { enable_thinking: false } })
})

test('llama.cpp keeps its defaults and props metadata endpoint', () => {
  const config = resolveRuntimeConfig(fileConfig, {})
  assert.equal(config.chatCompletionsUrl, 'http://127.0.0.1:8080/v1/chat/completions')
  assert.equal(config.propsUrl, 'http://127.0.0.1:8080/props')
  assert.equal(config.modelPath, '/models/qwen.gguf')
})

test('invalid provider and malformed extra request JSON fail early', () => {
  assert.throws(
    () => resolveRuntimeConfig(fileConfig, { LLM_PROVIDER: 'unknown' }),
    /LLM_PROVIDER/,
  )
  assert.throws(
    () => resolveRuntimeConfig(fileConfig, { LLM_EXTRA_BODY_JSON: '[' }),
    /LLM_EXTRA_BODY_JSON/,
  )
})
