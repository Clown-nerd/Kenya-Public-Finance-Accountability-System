import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import postgres from 'postgres';
import { z } from 'zod';

const paramsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const bodySchema = z.object({
  status: z.enum(['reviewed', 'escalated']),
  reason: z.string().trim().min(1).max(2000),
});

export function reviewRoutes(sql: postgres.Sql): FastifyPluginAsync {
  return async (fastify) => {
    fastify.patch(
      '/anomalies/:id/status',
      {
        schema: {
          tags: ['Reviewer actions'],
          summary: 'Record a human review or escalation decision',
          security: [{ bearerAuth: [] }],
          params: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'integer', minimum: 1 } },
          },
          body: {
            type: 'object',
            required: ['status', 'reason'],
            additionalProperties: false,
            properties: {
              status: { type: 'string', enum: ['reviewed', 'escalated'] },
              reason: { type: 'string', minLength: 1, maxLength: 2000 },
            },
          },
        },
        preHandler: async (request, reply) => {
          await request.jwtVerify();
          const role = request.user.role;
          if (
            !['reviewer', 'senior_reviewer', 'admin'].includes(role) ||
            typeof request.user.sub !== 'string' ||
            !request.user.sub.trim()
          ) {
            return reply.code(403).send({ error: 'Reviewer role required' });
          }
          if (
            request.body &&
            typeof request.body === 'object' &&
            'status' in request.body &&
            request.body.status === 'escalated' &&
            role === 'reviewer'
          ) {
            return reply
              .code(403)
              .send({ error: 'Senior reviewer role required to escalate' });
          }
        },
      },
      async (request, reply) => {
        const parsedParams = paramsSchema.safeParse(request.params);
        const parsedBody = bodySchema.safeParse(request.body);
        if (!parsedParams.success || !parsedBody.success) {
          return reply.code(400).send({
            error: 'Invalid reviewer action',
            details: {
              params: parsedParams.success
                ? undefined
                : parsedParams.error.flatten(),
              body: parsedBody.success ? undefined : parsedBody.error.flatten(),
            },
          });
        }

        const { id } = parsedParams.data;
        const { status, reason } = parsedBody.data;
        const actorId = request.user.sub;
        const action = await sql.begin(async (transaction) => {
          const anomalies = await transaction<{ id: number; status: string }[]>`
            select id, status
            from anomalies
            where id = ${id}
            for update
          `;
          const anomaly = anomalies[0];
          if (!anomaly) return { kind: 'missing' as const };

          const expectedPreviousStatus =
            status === 'reviewed' ? 'open' : 'reviewed';
          if (anomaly.status !== expectedPreviousStatus) {
            return {
              kind: 'conflict' as const,
              currentStatus: anomaly.status,
              requestedStatus: status,
            };
          }

          await transaction`
            select set_config('kpfas.reviewer_action', 'true', true)
          `;
          const occurredAt = new Date().toISOString();
          const contentHash = createHash('sha256')
            .update(
              JSON.stringify([
                'anomaly_status_transition',
                id,
                anomaly.status,
                status,
                actorId,
                reason,
                occurredAt,
              ]),
            )
            .digest('hex');
          await transaction`
            update anomalies
            set status = ${status}, updated_at = now()
            where id = ${id}
          `;
          const logEntries = await transaction<
            { id: number; created_at: Date }[]
          >`
            insert into audit_log (
              record_id, table_name, content_hash, actor_id, action, reason
            ) values (
              ${id}, 'anomalies', ${contentHash}, ${actorId}, ${status}, ${reason}
            )
            returning id, created_at
          `;
          const auditLog = logEntries[0];
          if (!auditLog) {
            throw new Error('Audit-log insert returned no row');
          }
          return { kind: 'updated' as const, auditLog };
        });

        if (action.kind === 'missing') {
          return reply.code(404).send({ error: 'Anomaly not found' });
        }
        if (action.kind === 'conflict') {
          return reply.code(409).send({
            error: 'Invalid anomaly status transition',
            current_status: action.currentStatus,
            requested_status: action.requestedStatus,
          });
        }
        return {
          anomaly_id: id,
          status,
          reviewer_id: actorId,
          reason,
          audit_log_id: action.auditLog.id,
          recorded_at: action.auditLog.created_at,
        };
      },
    );
  };
}
