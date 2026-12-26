import { Agent, fetch } from 'undici'
const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0 })
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { parseArgs, promisify } from 'node:util'
import { extractCode } from './extract-code.js'
import { loadRuntimeConfig, configForManifest } from './config.js'
import { buildChatCompletionRequest, buildRequestHeaders } from './llm.js'
import { buildRepairMessages, MAX_REPAIR_ATTEMPTS, shouldAttemptRepair } from './repair.js'

const exec = promisify(execFile)
const { values: args } = parseArgs({ options: {
  case: { type: 'string' }, runs: { type: 'string', default: '5' },
  think: { type: 'boolean', default: false }, repair: { type: 'boolean', default: false },
  validate: { type: 'boolean', default: false },
} })
const config = await loadRuntimeConfig()
const image = 'bench-env'

async function runTests(caseDir: string, srcDir: string) {
  const flags = ['run', '--rm', '--init', '--network', 'none', '--memory', '1g', '--cpus', '2',
    '--pids-limit', '256', '--read-only', '--tmpfs', '/tmp:size=128m', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '-v', `${path.resolve(srcDir)}:/app/src:ro`, '-v', `${path.resolve(caseDir)}:/app/tests:ro`,
    image, 'timeout', '90', 'sh', '-c',
    'npx tsc -p tsconfig.json || exit 10; npx vitest run --configLoader runner || exit 11']
  const start = performance.now()
  try {
    const { stdout, stderr } = await exec('docker', flags, { timeout: 150_000, maxBuffer: 10e6 })
    return { status: 'PASS', log: stdout + stderr, testMs: Math.round(performance.now() - start) }
  } catch (e: any) {
    const codes: Record<number, string> = { 10: 'TYPE_FAIL', 11: 'TEST_FAIL', 124: 'TEST_TIMEOUT' }
    return { status: codes[e.code] ?? 'DOCKER_ERROR', log: `${e.stdout}${e.stderr}\n${e.message}`, testMs: Math.round(performance.now() - start) }
  }
}

async function hashFile(file?: string) {
  if (!file || !existsSync(file)) return null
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

let props: any = null
if (config.propsUrl) {
  try {
    const propsResponse = await fetch(config.propsUrl, {
      dispatcher,
      signal: AbortSignal.timeout(Math.min(config.requestTimeoutMs, 15_000)),
    })
    if (propsResponse.ok) props = await propsResponse.json()
    else console.warn(`Metadata endpoint returned HTTP ${propsResponse.status}; continuing without /props metadata.`)
  } catch (error: any) {
    console.warn(`Could not read optional /props metadata: ${error.message}`)
  }
}
const out = path.join('results', new Date().toISOString().replace(/[:.]/g, '-'))
await mkdir(out, { recursive: true })
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({
  config: configForManifest(config), thinking: args.think, repair: args.repair,
  maxRepairAttempts: args.repair ? MAX_REPAIR_ATTEMPTS : 0,
  runs, serverBuild: props?.build_info ?? null, chatTemplate: props?.chat_template ?? null,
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
    const seed = 1000 + i
    const request = buildChatCompletionRequest(config, {
      messages: [{ role: 'user', content: prompt }],
      seed,
      maxTokens: args.think ? config.maxTokensThinking : config.maxTokens,
      thinking: args.think,
    })
    const record: any = { case: name, run: i, seed,
      promptHash: createHash('sha256').update(prompt).digest('hex') }
    const start = performance.now()
    try {
      const res = await fetch(config.chatCompletionsUrl, {
        dispatcher, method: 'POST', headers: buildRequestHeaders(config.apiKey),
        body: JSON.stringify(request), signal: AbortSignal.timeout(config.requestTimeoutMs),
      })
      const body = await res.text()
      await writeFile(path.join(runDir, 'raw.json'), JSON.stringify({ request, httpStatus: res.status, body }, null, 2))
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 300)}`)
      const json = JSON.parse(body)
      const choice = json.choices[0]
      Object.assign(record, { generationMs: Math.round(performance.now() - start), finishReason: choice.finish_reason,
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

      record.initialStatus = record.status

      if (args.repair && code && shouldAttemptRepair(record.initialStatus)) {
        let candidate = code
        let diagnosticLog = await readFile(path.join(runDir, 'test.log'), 'utf8')
        record.repairAttempted = true
        record.repairHistory = []

        for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
          const attemptDir = path.join(runDir, 'repair', `attempt-${attempt}`)
          const attemptSrcDir = path.join(attemptDir, 'src')
          await mkdir(attemptDir, { recursive: true })
          await mkdir(attemptSrcDir, { recursive: true })

          const repairMessages = buildRepairMessages(prompt, candidate, diagnosticLog, attempt)
          const repairRequest = buildChatCompletionRequest(config, {
            messages: repairMessages,
            seed: seed + attempt * 1_000_000,
            maxTokens: args.think ? config.maxTokensThinking : config.maxTokens,
            thinking: args.think,
          })
          const repairPromptHash = createHash('sha256')
            .update(repairMessages.map(message => `${message.role}:${message.content}`).join('\n'))
            .digest('hex')

          const attemptStart = performance.now()
          let attemptStatus = 'API_ERROR'
          let nextCandidate: string | null = null
          let nextDiagnostics: string | null = null
          const attemptRecord: any = {
            attempt,
            seed: seed + attempt * 1_000_000,
            promptHash: repairPromptHash,
          }

          try {
            const repairRes = await fetch(config.chatCompletionsUrl, {
              dispatcher, method: 'POST', headers: buildRequestHeaders(config.apiKey),
              body: JSON.stringify(repairRequest), signal: AbortSignal.timeout(config.requestTimeoutMs),
            })
            const repairBody = await repairRes.text()
            await writeFile(path.join(attemptDir, 'raw.json'), JSON.stringify({
              request: repairRequest, httpStatus: repairRes.status, body: repairBody,
            }, null, 2))
            if (!repairRes.ok) throw new Error(`HTTP ${repairRes.status}: ${repairBody.slice(0, 300)}`)

            const repairJson = JSON.parse(repairBody)
            const repairChoice = repairJson.choices[0]
            Object.assign(attemptRecord, {
              generationMs: Math.round(performance.now() - attemptStart),
              finishReason: repairChoice.finish_reason,
              usage: repairJson.usage,
              tokPerSec: repairJson.timings?.predicted_per_second,
            })

            const repairedCode = extractCode(repairChoice.message.content ?? '')
            if (repairChoice.finish_reason === 'length') {
              attemptStatus = 'OUTPUT_TRUNCATED'
            } else if (!repairedCode) {
              attemptStatus = 'NO_CODE'
            } else {
              await writeFile(path.join(attemptSrcDir, 'app.ts'), repairedCode)
              const repairTest = await runTests(dir, attemptSrcDir)
              await writeFile(path.join(attemptDir, 'test.log'), repairTest.log)
              Object.assign(attemptRecord, { testMs: repairTest.testMs })
              attemptStatus = repairTest.status

              if (['PASS', 'TYPE_FAIL', 'TEST_FAIL'].includes(attemptStatus)) {
                record.status = attemptStatus
              }
              if (shouldAttemptRepair(attemptStatus)) {
                nextCandidate = repairedCode
                nextDiagnostics = repairTest.log
              }
            }
          } catch (e: any) {
            attemptStatus = e.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : 'API_ERROR'
            attemptRecord.error = String(e.cause?.message ?? e.message)
            attemptRecord.generationMs = Math.round(performance.now() - attemptStart)
          }

          attemptRecord.status = attemptStatus
          record.repairHistory.push(attemptRecord)
          record.repairAttempts = attempt
          record.repairStatus = attemptStatus

          // Keep first-attempt fields for compatibility with existing result analysis.
          if (attempt === 1) {
            record.repairSeed = repairRequest.seed
            record.repairPromptHash = repairPromptHash
            if (attemptRecord.generationMs !== undefined) record.repairGenerationMs = attemptRecord.generationMs
            if (attemptRecord.finishReason !== undefined) record.repairFinishReason = attemptRecord.finishReason
            if (attemptRecord.usage !== undefined) record.repairUsage = attemptRecord.usage
            if (attemptRecord.tokPerSec !== undefined) record.repairTokPerSec = attemptRecord.tokPerSec
            if (attemptRecord.testMs !== undefined) record.repairTestMs = attemptRecord.testMs
          }

          // Stop on success or when the latest result is not a repairable code failure.
          if (attemptStatus === 'PASS' || !shouldAttemptRepair(attemptStatus)) break
          if (nextCandidate === null || nextDiagnostics === null) break

          // The next attempt repairs the latest candidate using the latest diagnostics.
          candidate = nextCandidate
          diagnosticLog = nextDiagnostics
        }
      }
    } catch (e: any) {
      record.status = e.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : 'API_ERROR'
      record.error = String(e.cause?.message ?? e.message)
    }
    results.push(record)
    console.log(`${name} #${i}: ${record.status}${record.repairStatus ? ` (repair: ${record.repairStatus}, attempts: ${record.repairAttempts})` : ''}`)
    // ditulis tiap run supaya hasil tidak hilang kalau proses berhenti
    const summary = names.map(n => {
      const all = results.filter(r => r.case === n)
      const valid = all.filter(r => !['API_ERROR', 'DOCKER_ERROR'].includes(r.status))
      return {
        case: n,
        samples: valid.length,
        initialPass: valid.filter(r => r.initialStatus === 'PASS').length,
        pass: valid.filter(r => r.status === 'PASS').length,
        repairedPass: valid.filter(r => r.initialStatus && r.initialStatus !== 'PASS' && r.status === 'PASS').length,
        repairAttempts: all.filter(r => r.repairAttempted).length,
        repairRequests: all.reduce((total, r) => total + (r.repairAttempts ?? 0), 0),
        anyPass: valid.some(r => r.status === 'PASS'),
        infraErrors: all.length - valid.length,
      }
    }).filter(s => s.samples + s.infraErrors > 0)
    await writeFile(path.join(out, 'summary.json'), JSON.stringify({ summary, results }, null, 2))
    if (i === runs && summary.at(-1)) console.table([summary.at(-1)])
  }
}
console.log(`Hasil: ${out}`)
