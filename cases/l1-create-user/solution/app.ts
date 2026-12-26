import Fastify, { type FastifyError } from 'fastify'
import { randomUUID } from 'node:crypto'

export async function buildApp() {
  const app = Fastify({ ajv: { customOptions: { coerceTypes: false } } })
  app.setErrorHandler((err: FastifyError, _req, reply) => {
    const code = err.validation ? 422 : 500
    return reply.code(code).send({ meta: { code, status: 'error', message: err.message }, data: null })
  })
  app.post<{ Body: { name: string } }>('/users', {
    schema: { body: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 3 } } } },
  }, async (req, reply) => reply.code(201).send({
    meta: { code: 201, status: 'success', message: 'created' },
    data: { id: randomUUID(), name: req.body.name },
  }))
  return app
}
