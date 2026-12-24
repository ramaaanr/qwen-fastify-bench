import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildRepairMessages,
  MAX_REPAIR_DIAGNOSTICS_CHARS,
  shouldAttemptRepair,
} from './repair.js'

test('repair is attempted only for code validation failures', () => {
  assert.equal(shouldAttemptRepair('TYPE_FAIL'), true)
  assert.equal(shouldAttemptRepair('TEST_FAIL'), true)
  assert.equal(shouldAttemptRepair('PASS'), false)
  assert.equal(shouldAttemptRepair('NO_CODE'), false)
  assert.equal(shouldAttemptRepair('OUTPUT_TRUNCATED'), false)
  assert.equal(shouldAttemptRepair('DOCKER_ERROR'), false)
  assert.equal(shouldAttemptRepair('API_ERROR'), false)
})

test('repair conversation preserves the task and previous candidate', () => {
  const messages = buildRepairMessages(
    'Implement GET /health.',
    'export async function buildApp() {}',
    'TS2339: Property does not exist.',
  )

  assert.equal(messages.length, 3)
  assert.equal(messages[0].content, 'Implement GET /health.')
  assert.match(messages[1].content, /export async function buildApp/)
  assert.match(messages[2].content, /TS2339/)
  assert.match(messages[2].content, /complete replacement/)
})

test('repair diagnostics are bounded to the most recent output', () => {
  const longLog = 'x'.repeat(MAX_REPAIR_DIAGNOSTICS_CHARS + 100)
  const messages = buildRepairMessages('task', 'candidate', longLog)
  const diagnosticMessage = messages[2].content

  assert.ok(diagnosticMessage.includes('[100 earlier characters omitted]'))
  assert.ok(diagnosticMessage.length < MAX_REPAIR_DIAGNOSTICS_CHARS + 1_000)
  assert.ok(diagnosticMessage.endsWith(`${'x'.repeat(MAX_REPAIR_DIAGNOSTICS_CHARS)}\n--- END DIAGNOSTICS ---`))
})
