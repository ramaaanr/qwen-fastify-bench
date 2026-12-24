import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractCode } from './extract-code.js'

test('extracts a fenced TypeScript block', () => {
  const fence = String.fromCharCode(96).repeat(3)
  const response = [
    fence + 'typescript',
    "import Fastify from 'fastify'",
    'export async function buildApp() {}',
    fence,
  ].join('\n')
  const expected = [
    "import Fastify from 'fastify'",
    'export async function buildApp() {}',
  ].join('\n')
  assert.equal(extractCode(response), expected)
})

test('accepts raw TypeScript source without Markdown fences', () => {
  const response = [
    "import Fastify from 'fastify'",
    '',
    'export async function buildApp() {}',
  ].join('\n')
  assert.equal(extractCode(response), response)
})

test('ignores a text preamble before raw source', () => {
  const response = [
    'Here is app.ts:',
    '',
    "import Fastify from 'fastify'",
    'export async function buildApp() {}',
  ].join('\n')
  const expected = [
    "import Fastify from 'fastify'",
    'export async function buildApp() {}',
  ].join('\n')
  assert.equal(extractCode(response), expected)
})

test('removes a closed thinking block before extracting source', () => {
  const response = "<think>internal reasoning</think>\nimport Fastify from 'fastify'"
  assert.equal(extractCode(response), "import Fastify from 'fastify'")
})

test('returns undefined when the response contains no recognizable source', () => {
  assert.equal(extractCode('This is a Fastify health-check implementation.'), undefined)
})
