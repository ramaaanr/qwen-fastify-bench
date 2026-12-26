import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyRequest,
  type FastifyReply,
} from 'fastify'
import { randomUUID } from 'node:crypto'

type CreateUser = {
  name: string
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ ajv: { customOptions: { coerceTypes: false } } })

  app.setErrorHandler((err: FastifyError, _request, reply) => {
    const code = err.validation ? 422 : 500
    return reply.code(code).send({
      meta: { code, status: 'error', message: err.message },
      data: null,
    })
  })

  app.post<{ Body: CreateUser }>('/users', {
    schema: {
      body: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string', minLength: 3 } },
      },
    },
  }, async (
    request: FastifyRequest<{ Body: CreateUser }>,
    reply: FastifyReply<{ Body: CreateUser }>,
  ) => {
    return reply.code(201).send({
      meta: { code: 201, status: 'success', message: 'created' },
      data: { id: randomUUID(), name: request.body.name },
    })
  })

  return app
}
