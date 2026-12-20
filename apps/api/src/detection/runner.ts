import postgres from 'postgres';
import { detectionThresholds } from './config.js';
import { detectAnomalies, type DetectionInput } from './index.js';

async function loadDetectionInput(sql: postgres.Sql): Promise<DetectionInput> {
  const [allocations, disbursements, findings, procurement] = await Promise.all(
    [
      sql<DetectionInput['allocations']>`
      select
        ba.id,
        ba.ministry_id as "ministryId",
        m.name as "ministryName",
        ba.financial_year_id as "financialYearId",
        fy.label as "financialYearLabel",
        ba.vote_head as "voteHead",
        ba.allocated_amount::text as "amountKes",
        ba.source_url as "sourceUrl"
      from budget_allocations ba
      join ministries m on m.id = ba.ministry_id
      join financial_years fy on fy.id = ba.financial_year_id
    `,
      sql<DetectionInput['disbursements']>`
      select
        d.id,
        d.ministry_id as "ministryId",
        m.name as "ministryName",
        d.financial_year_id as "financialYearId",
        fy.label as "financialYearLabel",
        d.vote_head as "voteHead",
        d.amount_disbursed::text as "amountKes",
        d.cob_approved as "cobApproved",
        d.quarter,
        d.source_url as "sourceUrl"
      from disbursements d
      join ministries m on m.id = d.ministry_id
      join financial_years fy on fy.id = d.financial_year_id
    `,
      sql<DetectionInput['findings']>`
      select
        af.id,
        af.audit_report_id as "auditReportId",
        af.finding_type as "findingType",
        af.amount::text as "amountKes",
        af.status,
        af.repeat_flag as "repeatFlag",
        ar.ministry_id as "ministryId",
        m.name as "ministryName",
        fy.id as "financialYearId",
        fy.label as "financialYearLabel",
        extract(year from fy.start_date)::integer as "financialYearStart",
        ar.source_url as "sourceUrl"
      from audit_findings af
      join audit_reports ar on ar.id = af.audit_report_id
      join ministries m on m.id = ar.ministry_id
      join financial_years fy on fy.id = ar.financial_year_id
    `,
      sql<DetectionInput['procurement']>`
      select
        pr.id,
        pr.ministry_id as "ministryId",
        m.name as "ministryName",
        fy.id as "financialYearId",
        fy.label as "financialYearLabel",
        pr.supplier_name as "supplierName",
        pr.contract_value::text as "contractValueKes",
        pr.award_date::text as "awardDate",
        pr.source_url as "sourceUrl"
      from procurement_records pr
      join ministries m on m.id = pr.ministry_id
      join financial_years fy
        on pr.award_date between fy.start_date and fy.end_date
    `,
    ],
  );

  return {
    allocations,
    disbursements,
    findings,
    procurement,
    thresholds: detectionThresholds(),
  };
}

export interface DetectionRunResult {
  evaluated: number;
  inserted: number;
  updated: number;
}

export async function runDetection(
  sql: postgres.Sql,
): Promise<DetectionRunResult> {
  const anomalies = detectAnomalies(await loadDetectionInput(sql));
  let inserted = 0;
  let updated = 0;

  for (const anomaly of anomalies) {
    const evidenceJson = {
      references: anomaly.evidence.map((reference) => ({
        table: reference.table,
        record_id: reference.record_id,
        source_url: reference.source_url ?? null,
        amount_kes: reference.amount_kes ?? null,
      })),
    };
    const newRows = await sql<{ id: number }[]>`
      insert into anomalies (
        rule_id,
        severity,
        ministry_id,
        financial_year_id,
        description,
        sources,
        evidence_json,
        fingerprint
      ) values (
        ${anomaly.ruleId},
        ${anomaly.severity},
        ${anomaly.ministryId},
        ${anomaly.financialYearId},
        ${anomaly.description},
        ${sql.array(anomaly.sources)},
        ${sql.json(evidenceJson)},
        ${anomaly.fingerprint}
      )
      on conflict (rule_id, fingerprint) do nothing
      returning id
    `;

    if (newRows.length > 0) {
      inserted += 1;
      continue;
    }

    await sql`
      update anomalies
      set severity = ${anomaly.severity},
          description = ${anomaly.description},
          sources = ${sql.array(anomaly.sources)},
          evidence_json = ${sql.json(evidenceJson)},
          updated_at = now()
      where rule_id = ${anomaly.ruleId}
        and fingerprint = ${anomaly.fingerprint}
    `;
    updated += 1;
  }

  return { evaluated: anomalies.length, inserted, updated };
}
