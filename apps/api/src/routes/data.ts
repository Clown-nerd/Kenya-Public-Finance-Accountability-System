import type { FastifyPluginAsync } from 'fastify';
import postgres from 'postgres';
import { z } from 'zod';

const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    perPage: z.coerce.number().int().min(1).max(100).default(25),
    format: z.enum(['json', 'csv']).default('json'),
    ministryId: z.coerce.number().int().positive().optional(),
    yearId: z.coerce.number().int().positive().optional(),
    severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    status: z
      .enum([
        'open',
        'reviewed',
        'escalated',
        'under_investigation',
        'resolved',
        'closed',
      ])
      .optional(),
  })
  .strict();

const anomalyIdSchema = z.object({ id: z.coerce.number().int().positive() });

type ListQuery = z.infer<typeof listQuerySchema>;

interface ResourceSpec {
  columns: string;
  from: string;
  orderBy: string;
  ministryColumn?: string;
  yearColumn?: string;
  severityColumn?: string;
  statusColumn?: string;
}

interface ListResult {
  rows: Record<string, unknown>[];
  total: number;
}

const resources: Record<string, ResourceSpec> = {
  ministries: {
    columns: 'm.id, m.name, m.code, m.type, m.parent_ministry_id, m.created_at',
    from: 'ministries m',
    orderBy: 'm.name, m.id',
  },
  'financial-years': {
    columns: 'fy.id, fy.label, fy.start_date, fy.end_date, fy.created_at',
    from: 'financial_years fy',
    orderBy: 'fy.start_date desc, fy.id desc',
  },
  'budget-allocations': {
    columns:
      'ba.id, ba.ministry_id, m.name as ministry_name, ba.financial_year_id, fy.label as financial_year, ba.vote_head, ba.allocated_amount, ba.source_url, ba.created_at',
    from: 'budget_allocations ba join ministries m on m.id = ba.ministry_id join financial_years fy on fy.id = ba.financial_year_id',
    orderBy: 'fy.start_date desc, m.name, ba.vote_head',
    ministryColumn: 'ba.ministry_id',
    yearColumn: 'ba.financial_year_id',
  },
  disbursements: {
    columns:
      'd.id, d.ministry_id, m.name as ministry_name, d.financial_year_id, fy.label as financial_year, d.quarter, d.vote_head, d.amount_disbursed, d.cob_approved, d.source_url, d.created_at',
    from: 'disbursements d join ministries m on m.id = d.ministry_id join financial_years fy on fy.id = d.financial_year_id',
    orderBy: 'fy.start_date desc, m.name, d.quarter',
    ministryColumn: 'd.ministry_id',
    yearColumn: 'd.financial_year_id',
  },
  'audit-reports': {
    columns:
      'ar.id, ar.ministry_id, m.name as ministry_name, ar.financial_year_id, fy.label as financial_year, ar.source_url, ar.title, ar.entity_type, ar.entity_label, ar.content_hash, ar.parsed_at, ar.created_at',
    from: 'audit_reports ar left join ministries m on m.id = ar.ministry_id join financial_years fy on fy.id = ar.financial_year_id',
    orderBy: 'fy.start_date desc, ar.id desc',
    ministryColumn: 'ar.ministry_id',
    yearColumn: 'ar.financial_year_id',
  },
  'audit-findings': {
    columns:
      'af.id, af.audit_report_id, ar.ministry_id, m.name as ministry_name, ar.financial_year_id, fy.label as financial_year, af.finding_type, af.amount, af.description, af.status, af.repeat_flag, ar.source_url, af.created_at',
    from: 'audit_findings af join audit_reports ar on ar.id = af.audit_report_id left join ministries m on m.id = ar.ministry_id join financial_years fy on fy.id = ar.financial_year_id',
    orderBy: 'fy.start_date desc, af.id desc',
    ministryColumn: 'ar.ministry_id',
    yearColumn: 'ar.financial_year_id',
  },
  procurement: {
    columns:
      'pr.id, pr.ppra_reference, pr.ministry_id, m.name as ministry_name, fy.id as financial_year_id, fy.label as financial_year, pr.supplier_name, pr.contract_value, pr.award_date, pr.source_url, pr.created_at',
    from: 'procurement_records pr join ministries m on m.id = pr.ministry_id left join financial_years fy on pr.award_date between fy.start_date and fy.end_date',
    orderBy: 'pr.award_date desc, pr.id desc',
    ministryColumn: 'pr.ministry_id',
    yearColumn: 'fy.id',
  },
  anomalies: {
    columns:
      'a.id, a.rule_id, a.severity, a.ministry_id, m.name as ministry_name, a.financial_year_id, fy.label as financial_year, a.description, a.sources, a.status, a.evidence_json, a.fingerprint, a.created_at, a.updated_at',
    from: 'anomalies a join ministries m on m.id = a.ministry_id join financial_years fy on fy.id = a.financial_year_id',
    orderBy: 'a.created_at desc, a.id desc',
    ministryColumn: 'a.ministry_id',
    yearColumn: 'a.financial_year_id',
    severityColumn: 'a.severity',
    statusColumn: 'a.status',
  },
};

function filterClause(sql: postgres.Sql, spec: ResourceSpec, query: ListQuery) {
  return sql`where true
    ${
      spec.ministryColumn && query.ministryId
        ? sql`and ${sql.unsafe(spec.ministryColumn)} = ${query.ministryId}`
        : sql``
    }
    ${
      spec.yearColumn && query.yearId
        ? sql`and ${sql.unsafe(spec.yearColumn)} = ${query.yearId}`
        : sql``
    }
    ${
      spec.severityColumn && query.severity
        ? sql`and ${sql.unsafe(spec.severityColumn)} = ${query.severity}`
        : sql``
    }
    ${
      spec.statusColumn && query.status
        ? sql`and ${sql.unsafe(spec.statusColumn)} = ${query.status}`
        : sql``
    }`;
}

async function listResource(
  sql: postgres.Sql,
  spec: ResourceSpec,
  query: ListQuery,
): Promise<ListResult> {
  const where = filterClause(sql, spec, query);
  const [rows, count] = await Promise.all([
    sql<Record<string, unknown>[]>`
      select ${sql.unsafe(spec.columns)}
      from ${sql.unsafe(spec.from)}
      ${where}
      order by ${sql.unsafe(spec.orderBy)}
      limit ${query.perPage}
      offset ${(query.page - 1) * query.perPage}
    `,
    sql<{ total: number }[]>`
      select count(*)::integer as total
      from ${sql.unsafe(spec.from)}
      ${where}
    `,
  ]);
  return { rows, total: count[0]?.total ?? 0 };
}

function csvCell(value: unknown): string {
  const text =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const columns = Object.keys(rows[0]!);
  return [
    columns.map(csvCell).join(','),
    ...rows.map((row) =>
      columns.map((column) => csvCell(row[column])).join(','),
    ),
  ].join('\r\n');
}

export function dataRoutes(sql: postgres.Sql): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get(
      '/meta',
      {
        schema: {
          tags: ['Public data'],
          summary: 'Report whether synthetic demo data is enabled',
        },
      },
      async () => {
        const rows = await sql<{ value: { enabled?: boolean } }[]>`
          select value from system_metadata where key = 'demo_mode'
        `;
        return { demo_mode: rows[0]?.value.enabled === true };
      },
    );

    for (const [resourceName, spec] of Object.entries(resources)) {
      fastify.get(
        `/${resourceName}`,
        {
          schema: {
            tags: ['Public data'],
            summary: `List ${resourceName}`,
            querystring: {
              type: 'object',
              properties: {
                page: { type: 'integer', minimum: 1, default: 1 },
                perPage: {
                  type: 'integer',
                  minimum: 1,
                  maximum: 100,
                  default: 25,
                },
                format: {
                  type: 'string',
                  enum: ['json', 'csv'],
                  default: 'json',
                },
                ministryId: { type: 'integer', minimum: 1 },
                yearId: { type: 'integer', minimum: 1 },
                severity: {
                  type: 'string',
                  enum: ['low', 'medium', 'high', 'critical'],
                },
                status: { type: 'string' },
              },
            },
          },
        },
        async (request, reply) => {
          const parsed = listQuerySchema.safeParse(request.query);
          if (!parsed.success) {
            return reply.code(400).send({
              error: 'Invalid query parameters',
              details: parsed.error.flatten(),
            });
          }

          const query = parsed.data;
          const result = await listResource(sql, spec, query);
          if (query.format === 'csv') {
            reply
              .header('content-type', 'text/csv; charset=utf-8')
              .header(
                'content-disposition',
                `attachment; filename="${resourceName}.csv"`,
              );
            return toCsv(result.rows);
          }
          return {
            data: result.rows,
            pagination: {
              page: query.page,
              perPage: query.perPage,
              total: result.total,
              totalPages: Math.ceil(result.total / query.perPage),
            },
          };
        },
      );
    }

    fastify.get(
      '/anomalies/:id',
      {
        schema: {
          tags: ['Public data'],
          summary: 'Get an anomaly and its structured evidence',
          params: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'integer', minimum: 1 } },
          },
        },
      },
      async (request, reply) => {
        const parsed = anomalyIdSchema.safeParse(request.params);
        if (!parsed.success) {
          return reply.code(400).send({
            error: 'Invalid anomaly id',
            details: parsed.error.flatten(),
          });
        }

        const rows = await sql<Record<string, unknown>[]>`
          select
            a.id,
            a.rule_id,
            a.severity,
            a.ministry_id,
            m.name as ministry_name,
            a.financial_year_id,
            fy.label as financial_year,
            a.description,
            a.sources,
            a.status,
            a.evidence_json,
            a.created_at,
            a.updated_at
          from anomalies a
          join ministries m on m.id = a.ministry_id
          join financial_years fy on fy.id = a.financial_year_id
          where a.id = ${parsed.data.id}
        `;
        if (!rows[0]) {
          return reply.code(404).send({ error: 'Anomaly not found' });
        }
        return rows[0];
      },
    );
  };
}
