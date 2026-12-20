import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyAuditLogChain } from '../src/lib/audit-log.js';
import { persistAuditReportWithLog } from '../../scrapers/src/scrapers/oag/persist.js';

const enabled = process.env['INTEGRATION_TESTS'] === '1';

describe.skipIf(!enabled)('PostgreSQL audit-log integration', () => {
  const sql = postgres(process.env['DATABASE_URL']!, { max: 1 });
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
  });

  afterAll(async () => {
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
});
