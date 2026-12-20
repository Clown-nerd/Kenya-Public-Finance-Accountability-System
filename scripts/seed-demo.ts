import 'dotenv/config';
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import { runDetection } from '../apps/api/src/detection/runner.js';

const sourceRoot = 'https://example.invalid/kpfas-demo';
const pdfPath = 'synthetic-demo-only';
const syntheticHash = createHash('sha256')
  .update('KPFAS synthetic demonstration records only')
  .digest('hex');
const sql = postgres(env.DATABASE_URL);

try {
  const seeded = await sql.begin(async (transaction) => {
    const years = await transaction<{ id: number }[]>`
      insert into financial_years (label, start_date, end_date)
      values ('2098/2099', '2098-04-01', '2099-03-31')
      on conflict (label) do update
        set start_date = excluded.start_date, end_date = excluded.end_date
      returning id
    `;
    const yearId = years[0]!.id;
    const ministries = await transaction<{ id: number }[]>`
      insert into ministries (name, code, type)
      values ('DEMO ONLY — Sample National Ministry', 'DEMO-KPFAS-001', 'national')
      on conflict (code) do update set name = excluded.name
      returning id
    `;
    const ministryId = ministries[0]!.id;
    await transaction`
      insert into budget_allocations (
        ministry_id, financial_year_id, vote_head, allocated_amount, source_url
      ) values (
        ${ministryId}, ${yearId}, 'DEMO-VOTE-001', 1000000,
        ${`${sourceRoot}/budget`}
      )
      on conflict (ministry_id, financial_year_id, vote_head)
      do update set allocated_amount = excluded.allocated_amount,
                    source_url = excluded.source_url
    `;
    await transaction`
      insert into disbursements (
        ministry_id, financial_year_id, quarter, amount_disbursed,
        cob_approved, vote_head, source_url
      ) values (
        ${ministryId}, ${yearId}, 'Q1', 1500000, false, 'DEMO-VOTE-001',
        ${`${sourceRoot}/disbursement`}
      )
      on conflict (ministry_id, financial_year_id, quarter)
      do update set amount_disbursed = excluded.amount_disbursed,
                    cob_approved = excluded.cob_approved,
                    vote_head = excluded.vote_head,
                    source_url = excluded.source_url
    `;

    const reportSource = `${sourceRoot}/audit-report`;
    const reports = await transaction<{ id: number }[]>`
      insert into audit_reports (
        ministry_id, financial_year_id, source_url, raw_pdf_path,
        title, entity_type, entity_label, content_hash, parsed_at
      ) values (
        ${ministryId}, ${yearId}, ${reportSource}, ${pdfPath},
        'DEMO ONLY — Synthetic audit report', 'national',
        'DEMO ONLY — Sample National Ministry', ${syntheticHash}, now()
      )
      on conflict (source_url) do update
        set title = excluded.title, content_hash = excluded.content_hash
      returning id
    `;
    const reportId = reports[0]!.id;
    await transaction`
      delete from audit_findings
      where audit_report_id = ${reportId}
        and finding_type = 'DEMO ONLY — Synthetic unresolved finding'
    `;
    await transaction`
      insert into audit_findings (
        audit_report_id, finding_type, amount, description, status
      ) values (
        ${reportId}, 'DEMO ONLY — Synthetic unresolved finding',
        125000000, 'DEMO ONLY — Synthetic example record for interface testing.',
        'unresolved'
      )
    `;

    for (const [reference, value, date] of [
      ['DEMO-PPRA-001', 900000, '2098-06-01'],
      ['DEMO-PPRA-002', 100000, '2098-06-06'],
    ] as const) {
      await transaction`
        insert into procurement_records (
          ppra_reference, ministry_id, supplier_name, contract_value,
          award_date, source_url
        ) values (
          ${reference}, ${ministryId}, 'DEMO ONLY — Example Supplier',
          ${value}, ${date}, ${`${sourceRoot}/procurement/${reference}`}
        )
        on conflict (ppra_reference) do update
          set contract_value = excluded.contract_value,
              source_url = excluded.source_url
      `;
    }

    await transaction`
      insert into cob_reports (
        title, financial_year_id, quarter_label, government_level,
        source_url, raw_pdf_path, content_hash, parsed_at
      ) values (
        'DEMO ONLY — Synthetic Controller of Budget report',
        ${yearId}, 'DEMO ONLY — Q1', 'national',
        ${`${sourceRoot}/cob-report`}, ${pdfPath}, ${syntheticHash}, now()
      )
      on conflict (source_url) do update set title = excluded.title
    `;
    await transaction`
      insert into gazette_issues (
        title, issue_number, gazette_date, issue_type, source_url,
        raw_pdf_path, content_hash, parsed_at
      ) values (
        'DEMO ONLY — Synthetic Gazette issue', 999999,
        '2098-06-15', 'special', ${`${sourceRoot}/gazette-issue`},
        ${pdfPath}, ${syntheticHash}, now()
      )
      on conflict (source_url) do update set title = excluded.title
    `;
    await transaction`
      insert into system_metadata (key, value)
      values ('demo_mode', ${transaction.json({ enabled: true })})
      on conflict (key) do update
        set value = excluded.value, updated_at = now()
    `;
    return { ministryId, yearId };
  });

  const result = await runDetection(sql);
  console.log(
    `Seeded synthetic demo records for ministry ${seeded.ministryId}, financial year ${seeded.yearId}.`,
  );
  console.log(
    `Detection evaluated ${result.evaluated} indicators (${result.inserted} new, ${result.updated} refreshed).`,
  );
} catch (error) {
  console.error('Demo seed failed:', error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
