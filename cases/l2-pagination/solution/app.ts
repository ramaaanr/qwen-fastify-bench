import Fastify, { type FastifyError } from 'fastify'

export async function buildApp() {
  const app = Fastify()
  const all = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }))
  app.setErrorHandler((err: FastifyError, _req, reply) => {
    const code = err.validation ? 422 : 500
    return reply.code(code).send({ meta: { code, status: 'error', message: err.message }, data: null })
  })
  app.get<{ Querystring: { page: number; per_page: number } }>('/items', {
    schema: { querystring: { type: 'object', properties: {
      page: { type: 'integer', minimum: 1, default: 1 },
      per_page: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
    } } },
  }, async req => {
    const { page, per_page } = req.query
    const total_pages = Math.ceil(all.length / per_page)
    const link = (n: number) => `/items?page=${n}&per_page=${per_page}`
    return {
      meta: { code: 200, status: 'success', message: 'ok' },
      data: {
        items: all.slice((page - 1) * per_page, page * per_page),
        links: { first: link(1), last: link(total_pages),
          prev: page > 1 ? link(page - 1) : null, next: page < total_pages ? link(page + 1) : null },
        meta: { current_page: page, per_page, total: all.length, total_pages },
      },
    }
  })
  return app
}
