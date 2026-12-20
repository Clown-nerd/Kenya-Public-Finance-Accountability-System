import postgres from 'postgres';

export interface CobReportInsert {
  financialYearLabel: string;
  sourceUrl: string;
  rawPdfPath: string;
  quarterLabel: string;
  governmentLevel: string;
  title: string;
  contentHash: string;
}

/**
 * Returns the subset of `urls` that already exist in cob_reports.source_url,
 * so the caller can skip re-downloading/re-inserting known reports.
 */
export async function findExistingSourceUrls(
  sql: postgres.Sql,
  urls: string[],
): Promise<Set<string>> {
  if (urls.length === 0) return new Set();
  const rows = await sql<{ source_url: string }[]>`
    select source_url from cob_reports where source_url in ${sql(urls)}
  `;
  return new Set(rows.map((r) => r.source_url));
}

export async function insertCobReport(
  sql: postgres.TransactionSql,
  report: CobReportInsert,
): Promise<{ id: number }> {
  // 1. Resolve or insert financial_year_id from financial_years table
  const parts = report.financialYearLabel.split('/');
  const startYear = parts[0] ?? '2024';
  const endYear = parts[1] ?? '2025';
  const startDate = `${startYear}-07-01`;
  const endDate = `${endYear}-06-30`;

  const fyRows = await sql<{ id: number }[]>`
    insert into financial_years (label, start_date, end_date)
    values (${report.financialYearLabel}, ${startDate}, ${endDate})
    on conflict (label) do update set label = excluded.label
    returning id
  `;
  const financialYearId = fyRows[0]?.id;
  if (!financialYearId) {
    throw new Error(
      `Could not resolve financial_year_id for label ${report.financialYearLabel}`,
    );
  }

  // 2. Insert into cob_reports
  const rows = await sql<{ id: number }[]>`
    insert into cob_reports (
      financial_year_id,
      source_url,
      raw_pdf_path,
      title,
      quarter_label,
      government_level,
      content_hash
    ) values (
      ${financialYearId},
      ${report.sourceUrl},
      ${report.rawPdfPath},
      ${report.title},
      ${report.quarterLabel},
      ${report.governmentLevel},
      ${report.contentHash}
    )
    returning id
  `;
  const row = rows[0];
  if (!row) throw new Error('insert into cob_reports returned no row');
  return { id: row.id };
}

/** Append-only audit trail entry, per project convention: every ingested record is hashed and logged. */
export async function writeAuditLogEntry(
  sql: postgres.TransactionSql,
  recordId: number,
  contentHash: string,
): Promise<void> {
  await sql`
    insert into audit_log (record_id, table_name, content_hash, created_at)
    values (${recordId}, 'cob_reports', ${contentHash}, now())
  `;
}

export async function persistCobReportWithLog(
  sql: postgres.Sql,
  report: CobReportInsert,
): Promise<{ id: number }> {
  return sql.begin(async (transaction) => {
    const inserted = await insertCobReport(transaction, report);
    await writeAuditLogEntry(transaction, inserted.id, report.contentHash);
    return inserted;
  });
}
