import { Agent, fetch } from 'undici'
const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0 })
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs, promisify } from 'node:util'

const exec = promisify(execFile)
const { values: args } = parseArgs({ options: {
  case: { type: 'string' }, runs: { type: 'string', default: '5' },
  think: { type: 'boolean', default: false }, validate: { type: 'boolean', default: false },
} })
const config = JSON.parse(await readFile('config.json', 'utf8'))
const image = 'bench-env'

async function runTests(caseDir: string, srcDir: string) {
  const flags = ['run', '--rm', '--init', '--network', 'none', '--memory', '1g', '--cpus', '2',
    '--pids-limit', '256', '--read-only', '--tmpfs', '/tmp:size=128m', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '-v', `${path.resolve(srcDir)}:/app/src:ro`, '-v', `${path.resolve(caseDir)}:/app/tests:ro`,
    image, 'timeout', '90', 'sh', '-c',
    'npx tsc -p tsconfig.json || exit 10; npx vitest run --configLoader runner || exit 11']
  const start = Date.now()
  try {
    const { stdout, stderr } = await exec('docker', flags, { timeout: 150_000, maxBuffer: 10e6 })
    return { status: 'PASS', log: stdout + stderr, testMs: Date.now() - start }
  } catch (e: any) {
    const codes: Record<number, string> = { 10: 'TYPE_FAIL', 11: 'TEST_FAIL', 124: 'TEST_TIMEOUT' }
    return { status: codes[e.code] ?? 'DOCKER_ERROR', log: `${e.stdout}${e.stderr}\n${e.message}`, testMs: Date.now() - start }
  }
}

function extractCode(text: string) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  return [...clean.matchAll(/```(?:typescript|ts)?[ \t]*\r?\n([\s\S]*?)```/g)].at(-1)?.[1]
}

async function hashFile(file: string) {
  if (!existsSync(file)) return null
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

const names = args.case ? [args.case]
  : (await readdir('cases', { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name)

// Gagal cepat kalau Docker atau image belum siap
const { stdout: imageId } = await exec('docker', ['image', 'inspect', image, '--format', '{{.Id}}'])

if (args.validate) {
  let ok = true
  for (const name of names) {
    const dir = path.join('cases', name)
    for (const [folder, expected] of [['solution', 'PASS'], ['negative', 'TEST_FAIL']]) {
      const r = await runTests(dir, path.join(dir, folder))
      console.log(`${name}/${folder}: ${r.status} (harus ${expected})`)
      if (r.status !== expected) { ok = false; console.log(r.log) }
    }
  }
  process.exit(ok ? 0 : 1)
}

const runs = Number(args.runs)
if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs harus bilangan bulat >= 1')

const props: any = await fetch(`${config.baseUrl}/props`).then(r => r.json())
const out = path.join('results', new Date().toISOString().replace(/[:.]/g, '-'))
await mkdir(out, { recursive: true })
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({
  config, thinking: args.think, runs, serverBuild: props.build_info, chatTemplate: props.chat_template,
  modelSha256: await hashFile(config.modelPath), imageId: imageId.trim(),
}, null, 2))

const results: any[] = []
for (const name of names) {
  const dir = path.join('cases', name)
  const prompt = await readFile(path.join(dir, 'prompt.md'), 'utf8')
  for (let i = 1; i <= runs; i++) {
    const runDir = path.join(out, name, `run-${i}`)
    const srcDir = path.join(runDir, 'src')
    await mkdir(srcDir, { recursive: true })
    const request = {
      model: config.model, messages: [{ role: 'user', content: prompt }], ...config.sampling,
      seed: 1000 + i, cache_prompt: false,
      max_tokens: args.think ? config.maxTokensThinking : config.maxTokens,
      chat_template_kwargs: { enable_thinking: args.think },
    }
    const record: any = { case: name, run: i, seed: request.seed,
      promptHash: createHash('sha256').update(prompt).digest('hex') }
    const start = Date.now()
    try {
      const res = await fetch(`${config.baseUrl}/v1/chat/completions`, {
        dispatcher, method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request), signal: AbortSignal.timeout(config.requestTimeoutMs),
      })
      const body = await res.text()
      await writeFile(path.join(runDir, 'raw.json'), JSON.stringify({ request, httpStatus: res.status, body }, null, 2))
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 300)}`)
      const json = JSON.parse(body)
      const choice = json.choices[0]
      Object.assign(record, { generationMs: Date.now() - start, finishReason: choice.finish_reason,
        usage: json.usage, tokPerSec: json.timings?.predicted_per_second })
      const code = extractCode(choice.message.content ?? '')
      if (choice.finish_reason === 'length') record.status = 'OUTPUT_TRUNCATED'
      else if (!code) record.status = 'NO_CODE'
      else {
        await writeFile(path.join(srcDir, 'app.ts'), code)
        const test = await runTests(dir, srcDir)
        await writeFile(path.join(runDir, 'test.log'), test.log)
        Object.assign(record, { status: test.status, testMs: test.testMs })
      }
    } catch (e: any) {
      record.status = e.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : 'API_ERROR'
      record.error = String(e.cause?.message ?? e.message)
    }
    results.push(record)
    console.log(`${name} #${i}: ${record.status}`)
    // ditulis tiap run supaya hasil tidak hilang kalau proses berhenti
    const summary = names.map(n => {
      const all = results.filter(r => r.case === n)
      const valid = all.filter(r => !['API_ERROR', 'DOCKER_ERROR'].includes(r.status))
      return { case: n, samples: valid.length, pass: valid.filter(r => r.status === 'PASS').length,
        anyPass: valid.some(r => r.status === 'PASS'), infraErrors: all.length - valid.length }
    }).filter(s => s.samples + s.infraErrors > 0)
    await writeFile(path.join(out, 'summary.json'), JSON.stringify({ summary, results }, null, 2))
    if (i === runs && summary.at(-1)) console.table([summary.at(-1)])
  }
}
console.log(`Hasil: ${out}`)
