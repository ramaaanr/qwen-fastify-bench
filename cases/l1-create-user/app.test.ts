import { expect, test } from 'vitest'
import { buildApp } from '../src/app'

const post = async (payload: object) => (await buildApp()).inject({ method: 'POST', url: '/users', payload })

test('membuat user', async () => {
  const res = await post({ name: 'Rama' })
  expect(res.statusCode).toBe(201)
  expect(res.json()).toMatchObject({ meta: { code: 201, status: 'success' }, data: { name: 'Rama' } })
  expect(typeof res.json().data.id).toBe('string')
})

test.each([{ name: 'ab' }, {}, { name: 123 }])('menolak input tidak valid %o', async payload => {
  const res = await post(payload)
  expect(res.statusCode).toBe(422)
  expect(res.json()).toMatchObject({ meta: { code: 422, status: 'error' }, data: null })
})
