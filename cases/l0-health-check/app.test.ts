import { expect, test } from 'vitest'
import { buildApp } from '../src/app'

test('GET /health returns HTTP 200 and the expected JSON body', async () => {
  const app = await buildApp()

  try {
    const response = await app.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  } finally {
    await app.close()
  }
})
