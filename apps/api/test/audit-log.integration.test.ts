import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { verifyAuditLogChain } from '../src/lib/audit-log.js';
import { runDetection } from '../src/detection/runner.js';
import { persistAuditReportWithLog } from '../../scrapers/src/scrapers/oag/persist.js';
import { buildApp } from '../src/app.js';

const enabled = process.env['INTEGRATION_TESTS'] === '1';

describe.skipIf(!enabled)('PostgreSQL integration', () => {
  const sql = postgres(process.env['DATABASE_URL']!, { max: 1 });
  let app: FastifyInstance;
  const sourceUrl = `https://integration.invalid/${randomUUID()}`;
  const startYear = new Date().getUTCFullYear() + 40;
  const financialYearLabel = `${startYear}/${startYear + 1}`;
  const report = {
    financialYearLabel,
    sourceUrl,
    rawPdfPath: '/tmp/kpfas-integration-report.pdf',
    entityType: 'integration_test',
    entityLabel: 'Automated integration test fixture, not a real report',
    title: 'Automated integration test fixture',
    contentHash: 'a'.repeat(64),
  };

  beforeAll(async () => {
    await sql`select 1`;
    app = await buildApp(sql);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await sql.end();
  });

  it('persists the OAG report and its audit-log entry atomically', async () => {
    const inserted = await persistAuditReportWithLog(sql, report);
    const rows = await sql<
      { record_id: number; prev_hash: string; entry_hash: string }[]
    >`
      select record_id, prev_hash, entry_hash
      from audit_log
      where table_name = 'audit_reports' and record_id = ${inserted.id}
    `;

    expect(rows).toHaveLength(1);
    expect(rows[0]?.record_id).toBe(inserted.id);
    expect(rows[0]?.prev_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(rows[0]?.entry_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rolls back the report when audit-log insertion fails', async () => {
    await sql.unsafe(`
      create or replace function kpfas_integration_reject_audit_log()
      returns trigger language plpgsql as $$
      begin
        if NEW.content_hash = 'integration-reject' then
          raise exception 'intentional integration-test failure';
        end if;
        return NEW;
      end;
      $$
    `);
    await sql.unsafe(`
      create trigger zz_kpfas_integration_reject_audit_log
      before insert on audit_log
      for each row execute function kpfas_integration_reject_audit_log()
    `);

    const failingSourceUrl = `https://integration.invalid/${randomUUID()}`;
    try {
      await expect(
        persistAuditReportWithLog(sql, {
          ...report,
          sourceUrl: failingSourceUrl,
          financialYearLabel: `${startYear + 1}/${startYear + 2}`,
          contentHash: 'integration-reject',
        }),
      ).rejects.toThrow('intentional integration-test failure');

      const reports = await sql<{ count: number }[]>`
        select count(*)::int as count
        from audit_reports
        where source_url = ${failingSourceUrl}
      `;
      expect(reports[0]?.count).toBe(0);
    } finally {
      await sql.unsafe(
        'drop trigger if exists zz_kpfas_integration_reject_audit_log on audit_log',
      );
      await sql.unsafe(
        'drop function if exists kpfas_integration_reject_audit_log()',
      );
    }
  });

  it('rejects audit-log mutation and verifies the full hash chain', async () => {
    const rows = await sql<{ id: number }[]>`
      select id
      from audit_log
      where table_name = 'audit_reports'
      order by id desc
      limit 1
    `;
    const id = rows[0]?.id;
    expect(id).toBeDefined();
    await expect(
      sql`update audit_log set reason = 'tampered' where id = ${id}`,
    ).rejects.toThrow(/audit_log is append-only/);

    const verification = await verifyAuditLogChain(sql);
    expect(verification.valid).toBe(true);
    expect(verification.entriesChecked).toBeGreaterThan(0);
  });

  it('reruns detections without duplicating anomaly rows', async () => {
    const suffix = randomUUID();
    const ministryRows = await sql<{ id: number }[]>`
      insert into ministries (name, code, type)
      values (
        ${`Integration fixture ${suffix}`},
        ${`T${suffix.replaceAll('-', '').slice(0, 7)}`},
        'national'
      )
      returning id
    `;
    const ministryId = ministryRows[0]!.id;
    let startYear = 9000 + Math.floor(Math.random() * 800);
    let yearLabel = `${startYear}/${startYear + 1}`;

    try {
      let existingYear = true;
      while (existingYear && startYear < 9900) {
        const existingRows = await sql<{ exists: boolean }[]>`
          select exists(
            select 1 from financial_years where label = ${yearLabel}
          ) as exists
        `;
        existingYear = existingRows[0]!.exists;
        if (existingYear) {
          startYear += 1;
          yearLabel = `${startYear}/${startYear + 1}`;
        }
      }
      if (existingYear) {
        throw new Error('No unused synthetic financial-year label available');
      }
      const endYear = startYear + 1;
      const yearRows = await sql<{ id: number }[]>`
        insert into financial_years (label, start_date, end_date)
        values (
          ${yearLabel},
          ${`${startYear}-07-01`},
          ${`${endYear}-06-30`}
        )
        returning id
      `;
      const financialYearId = yearRows[0]!.id;
      await sql`
        insert into budget_allocations (
          ministry_id, financial_year_id, vote_head, allocated_amount, source_url
        ) values (
          ${ministryId}, ${financialYearId}, 'Integration fixture vote', 100,
          ${`https://integration.invalid/${suffix}/allocation`}
        )
      `;
      await sql`
        insert into disbursements (
          ministry_id, financial_year_id, quarter, vote_head,
          amount_disbursed, cob_approved, source_url
        ) values (
          ${ministryId}, ${financialYearId}, 'Q1', 'Integration fixture vote',
          101, false, ${`https://integration.invalid/${suffix}/disbursement`}
        )
      `;

      const firstRun = await runDetection(sql);
      const secondRun = await runDetection(sql);
      expect(firstRun.inserted).toBe(2);
      expect(secondRun.inserted).toBe(0);
      expect(secondRun.updated).toBe(2);
    } finally {
      await sql`delete from anomalies where ministry_id = ${ministryId}`;
      await sql`delete from disbursements where ministry_id = ${ministryId}`;
      await sql`delete from budget_allocations where ministry_id = ${ministryId}`;
      await sql`delete from financial_years where label = ${yearLabel}`;
      await sql`delete from ministries where id = ${ministryId}`;
    }
  });

  it('records authenticated reviewer transitions in the immutable audit log', async () => {
    const suffix = randomUUID();
    const ministryRows = await sql<{ id: number }[]>`
      insert into ministries (name, code, type)
      values (
        ${`Review fixture ${suffix}`},
        ${`R${suffix.replaceAll('-', '').slice(0, 7)}`},
        'national'
      )
      returning id
    `;
    const ministryId = ministryRows[0]!.id;
    const startYear = 9100 + Math.floor(Math.random() * 700);
    const yearLabel = `${startYear}/${startYear + 1}`;
    const yearRows = await sql<{ id: number }[]>`
      insert into financial_years (label, start_date, end_date)
      values (
        ${yearLabel},
        ${`${startYear}-04-01`},
        ${`${startYear + 1}-03-31`}
      )
      returning id
    `;
    const financialYearId = yearRows[0]!.id;
    const anomalies = await sql<{ id: number }[]>`
      insert into anomalies (
        rule_id, severity, ministry_id, financial_year_id,
        description, fingerprint, evidence_json
      ) values (
        'integration_review_flow', 'low', ${ministryId}, ${financialYearId},
        'Synthetic review workflow fixture.', ${`review:${suffix}`}, '[]'::jsonb
      )
      returning id
    `;
    const anomalyId = anomalies[0]!.id;

    try {
      const reviewerToken = app.jwt.sign(
        { role: 'reviewer' },
        { sub: `reviewer:${suffix}` },
      );
      const reviewed = await app.inject({
        method: 'PATCH',
        url: `/api/anomalies/${anomalyId}/status`,
        headers: { authorization: `Bearer ${reviewerToken}` },
        payload: {
          status: 'reviewed',
          reason: 'Reviewed source links and retained the open question.',
        },
      });
      expect(reviewed.statusCode).toBe(200);
      expect(reviewed.json().status).toBe('reviewed');

      const reviewerEscalation = await app.inject({
        method: 'PATCH',
        url: `/api/anomalies/${anomalyId}/status`,
        headers: { authorization: `Bearer ${reviewerToken}` },
        payload: {
          status: 'escalated',
          reason: 'Reviewer role cannot escalate.',
        },
      });
      expect(reviewerEscalation.statusCode).toBe(403);

      const seniorToken = app.jwt.sign(
        { role: 'senior_reviewer' },
        { sub: `senior-reviewer:${suffix}` },
      );
      const escalated = await app.inject({
        method: 'PATCH',
        url: `/api/anomalies/${anomalyId}/status`,
        headers: { authorization: `Bearer ${seniorToken}` },
        payload: {
          status: 'escalated',
          reason: 'Escalated after documented human review.',
        },
      });
      expect(escalated.statusCode).toBe(200);
      expect(escalated.json().status).toBe('escalated');

      const auditEntries = await sql<
        { actor_id: string; action: string; reason: string }[]
      >`
        select actor_id, action, reason
        from audit_log
        where table_name = 'anomalies' and record_id = ${anomalyId}
        order by id
      `;
      expect(auditEntries.map((entry) => entry.action)).toEqual([
        'reviewed',
        'escalated',
      ]);
      expect(auditEntries.map((entry) => entry.actor_id)).toEqual([
        `reviewer:${suffix}`,
        `senior-reviewer:${suffix}`,
      ]);
      expect(auditEntries[0]?.reason).toContain('Reviewed source links');
      expect((await verifyAuditLogChain(sql)).valid).toBe(true);

      await expect(
        sql`update anomalies set status = 'open' where id = ${anomalyId}`,
      ).rejects.toThrow(/authenticated reviewer action/);
    } finally {
      await sql`delete from anomalies where id = ${anomalyId}`;
      await sql`delete from financial_years where id = ${financialYearId}`;
      await sql`delete from ministries where id = ${ministryId}`;
    }
  });
});
