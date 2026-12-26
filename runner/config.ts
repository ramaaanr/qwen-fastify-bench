import { readFile } from 'node:fs/promises'

export type LLMProvider = 'llama.cpp' | 'openai-compatible'

export interface ConfigFile {
  baseUrl: string
  model: string
  modelPath?: string
  sampling?: {
    temperature?: number
    top_p?: number
    top_k?: number
  }
  maxTokens: number
  maxTokensThinking: number
  requestTimeoutMs: number
}

export interface RuntimeConfig {
  provider: LLMProvider
  baseUrl: string
  chatCompletionsUrl: string
  propsUrl?: string
  apiKey?: string
  model: string
  modelPath?: string
  sampling: {
    temperature?: number
    top_p?: number
    top_k?: number
  }
  maxTokens: number
  maxTokensThinking: number
  requestTimeoutMs: number
  sendSeed: boolean
  extraBody: Record<string, unknown>
}

function parseEnvValue(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed.at(-1)
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      const unquoted = trimmed.slice(1, -1)
      return first === '"' ? unquoted.replace(/\\n/g, '\n').replace(/\\r/g, '\r') : unquoted
    }
  }

  const commentIndex = trimmed.search(/\s+#/)
  return commentIndex >= 0 ? trimmed.slice(0, commentIndex).trim() : trimmed
}

export function parseEnvFile(source: string): Record<string, string> {
  const values: Record<string, string> = {}

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue

    values[match[1]] = parseEnvValue(match[2])
  }

  return values
}

export async function loadDotEnv(filePath = '.env'): Promise<void> {
  let source: string

  try {
    source = await readFile(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }

  const values = parseEnvFile(source)
  for (const [key, value] of Object.entries(values)) {
    // Variables already supplied by the shell take precedence over .env.
    if (process.env[key] === undefined) process.env[key] = value
  }
}

function numberFromEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number | undefined,
): number | undefined {
  const raw = env[key]
  if (raw === undefined || raw.trim() === '') return fallback

  const value = Number(raw)
  if (!Number.isFinite(value)) throw new Error(`Environment variable ${key} must be a valid number`)
  return value
}

function booleanFromEnv(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const raw = env[key]
  if (raw === undefined || raw.trim() === '') return fallback

  if (['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase())) return true
  if (['0', 'false', 'no', 'off'].includes(raw.trim().toLowerCase())) return false
  throw new Error(`Environment variable ${key} must be true or false`)
}

function parseJsonObject(raw: string | undefined, key: string): Record<string, unknown> {
  if (raw === undefined || raw.trim() === '') return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(`Environment variable ${key} must contain valid JSON`)
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Environment variable ${key} must contain a JSON object`)
  }

  return parsed as Record<string, unknown>
}

function joinUrl(baseUrl: string, pathname: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${pathname.replace(/^\/+/, '')}`
}

export function resolveRuntimeConfig(
  fileConfig: ConfigFile,
  env: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  const providerValue = env.LLM_PROVIDER?.trim() || 'llama.cpp'
  if (providerValue !== 'llama.cpp' && providerValue !== 'openai-compatible') {
    throw new Error('LLM_PROVIDER must be either "llama.cpp" or "openai-compatible"')
  }

  const provider = providerValue
  const baseUrl = env.LLM_BASE_URL?.trim() || fileConfig.baseUrl
  const directUrl = env.LLM_CHAT_COMPLETIONS_URL?.trim()
  const defaultPath = provider === 'llama.cpp' ? '/v1/chat/completions' : '/chat/completions'
  const requestPath = env.LLM_CHAT_COMPLETIONS_PATH?.trim() || defaultPath
  const chatCompletionsUrl = directUrl || joinUrl(baseUrl, requestPath)

  const configuredPropsUrl = env.LLM_PROPS_URL?.trim()
  const propsUrl = configuredPropsUrl
    ? (configuredPropsUrl.toLowerCase() === 'none' ? undefined : configuredPropsUrl)
    : provider === 'llama.cpp' ? joinUrl(baseUrl, '/props') : undefined

  const modelPath = env.LLM_MODEL_PATH?.trim()
    || (provider === 'llama.cpp' ? fileConfig.modelPath : undefined)

  return {
    provider,
    baseUrl,
    chatCompletionsUrl,
    ...(propsUrl ? { propsUrl } : {}),
    ...(env.LLM_API_KEY?.trim() || env.NVIDIA_API_KEY?.trim() || env.OPENAI_API_KEY?.trim()
      ? { apiKey: env.LLM_API_KEY?.trim() || env.NVIDIA_API_KEY?.trim() || env.OPENAI_API_KEY?.trim() }
      : {}),
    model: env.LLM_MODEL?.trim() || fileConfig.model,
    ...(modelPath ? { modelPath } : {}),
    sampling: {
      temperature: numberFromEnv(env, 'LLM_TEMPERATURE', fileConfig.sampling?.temperature),
      top_p: numberFromEnv(env, 'LLM_TOP_P', fileConfig.sampling?.top_p),
      top_k: numberFromEnv(env, 'LLM_TOP_K', fileConfig.sampling?.top_k),
    },
    maxTokens: numberFromEnv(env, 'LLM_MAX_TOKENS', fileConfig.maxTokens) ?? fileConfig.maxTokens,
    maxTokensThinking: numberFromEnv(env, 'LLM_MAX_TOKENS_THINKING', fileConfig.maxTokensThinking) ?? fileConfig.maxTokensThinking,
    requestTimeoutMs: numberFromEnv(env, 'LLM_REQUEST_TIMEOUT_MS', fileConfig.requestTimeoutMs) ?? fileConfig.requestTimeoutMs,
    sendSeed: booleanFromEnv(env, 'LLM_SEND_SEED', true),
    extraBody: parseJsonObject(env.LLM_EXTRA_BODY_JSON, 'LLM_EXTRA_BODY_JSON'),
  }
}

export async function loadRuntimeConfig(configPath = 'config.json'): Promise<RuntimeConfig> {
  await loadDotEnv()
  const fileConfig = JSON.parse(await readFile(configPath, 'utf8')) as ConfigFile
  return resolveRuntimeConfig(fileConfig)
}

export function configForManifest(config: RuntimeConfig) {
  return {
    provider: config.provider,
    baseUrl: config.baseUrl,
    chatCompletionsUrl: config.chatCompletionsUrl,
    propsUrl: config.propsUrl ?? null,
    model: config.model,
    modelPath: config.modelPath ?? null,
    sampling: config.sampling,
    maxTokens: config.maxTokens,
    maxTokensThinking: config.maxTokensThinking,
    requestTimeoutMs: config.requestTimeoutMs,
    sendSeed: config.sendSeed,
    extraBody: config.extraBody,
    apiKeyConfigured: Boolean(config.apiKey),
  }
}
