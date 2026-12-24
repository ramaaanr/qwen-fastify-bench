import { expect, test } from 'vitest'
import { buildApp } from '../src/app'

const get = async (url: string) => (await buildApp()).inject({ method: 'GET', url })

test('halaman pertama', async () => {
  const { data } = (await get('/items')).json()
  expect(data.items).toHaveLength(10)
  expect(data.meta).toEqual({ current_page: 1, per_page: 10, total: 25, total_pages: 3 })
  expect(data.links).toEqual({ first: '/items?page=1&per_page=10', last: '/items?page=3&per_page=10',
    prev: null, next: '/items?page=2&per_page=10' })
})

test('halaman terakhir', async () => {
  const { data } = (await get('/items?page=3&per_page=10')).json()
  expect(data.items.map((i: { id: number }) => i.id)).toEqual([21, 22, 23, 24, 25])
  expect(data.links.next).toBeNull()
})

test.each(['page=0', 'per_page=51', 'page=abc'])('menolak %s', async q => {
  const res = await get(`/items?${q}`)
  expect(res.statusCode).toBe(422)
  expect(res.json().data).toBeNull()
})
