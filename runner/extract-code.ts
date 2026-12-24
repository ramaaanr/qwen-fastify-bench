/**
 * Extract generated source code from a model response.
 *
 * Accepts fenced TypeScript/JavaScript blocks and plain source-code responses.
 * The raw-source fallback is intentionally conservative: it only starts when
 * the response contains a recognizable code declaration/import.
 */
export function extractCode(text: string): string | undefined {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!clean) return undefined

  const fenced = [...clean.matchAll(
    /\x60{3}(?:typescript|ts|tsx|javascript|js)?[ \t]*\r?\n([\s\S]*?)\x60{3}/gi,
  )].at(-1)?.[1]?.trim()

  if (fenced) return fenced

  // Some chat templates return source directly without Markdown fences.
  // Ignore any short preamble and start at the first recognizable code line.
  const lines = clean.split(/\r?\n/)
  const sourceStart = /^\s*(?:import\b|export\b|(?:async\s+)?function\b|const\b|let\b|var\b|class\b|interface\b|type\b|enum\b|namespace\b|declare\b|\/\/|\/\*|\*\/?)/

  const firstCodeLine = lines.findIndex(line => sourceStart.test(line))
  if (firstCodeLine < 0) return undefined

  const source = lines.slice(firstCodeLine).join('\n').trim()
  return source || undefined
}
