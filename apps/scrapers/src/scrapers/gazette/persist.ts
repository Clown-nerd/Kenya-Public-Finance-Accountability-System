import postgres from 'postgres';

export interface GazetteIssueInsert {
  title: string;
  issueNumber: number;
  gazetteDate: string; // ISO date string: "YYYY-MM-DD"
  issueType: 'special' | 'weekly';
  isSupplement: boolean;
  sourceUrl: string;
  rawPdfPath: string;
  contentHash: string;
}

/**
 * Returns the subset of `sourceUrls` that already exist in gazette_issues.source_url,
 * so the caller can skip re-downloading/re-inserting known issues.
 *
 * source_url (the issue detail page URL) is used as the dedup key rather than
 * pdfUrl because it encodes issue_number + gazette_date, making it a stable,
 * permanent identifier for a gazette issue.
 */
export async function findExistingSourceUrls(
  sql: postgres.Sql,
  sourceUrls: string[],
): Promise<Set<string>> {
  if (sourceUrls.length === 0) return new Set();
  const rows = await sql<{ source_url: string }[]>`
    select source_url from gazette_issues where source_url in ${sql(sourceUrls)}
  `;
  return new Set(rows.map((r) => r.source_url));
}

/**
 * Insert a gazette issue row into gazette_issues and return its auto-generated id.
 * Uses ON CONFLICT DO NOTHING as an extra safety net (source_url has a UNIQUE
 * constraint in the migration).
 */
export async function insertGazetteIssue(
  sql: postgres.TransactionSql,
  issue: GazetteIssueInsert,
): Promise<{ id: number }> {
  const rows = await sql<{ id: number }[]>`
    insert into gazette_issues (
      title,
      issue_number,
      gazette_date,
      issue_type,
      is_supplement,
      source_url,
      raw_pdf_path,
      content_hash
    ) values (
      ${issue.title},
      ${issue.issueNumber},
      ${issue.gazetteDate},
      ${issue.issueType},
      ${issue.isSupplement},
      ${issue.sourceUrl},
      ${issue.rawPdfPath},
      ${issue.contentHash}
    )
    on conflict (source_url) do nothing
    returning id
  `;
  const row = rows[0];
  if (!row) {
    // ON CONFLICT DO NOTHING returned no row -- duplicate, already counted as skipped
    throw new Error(
      `insert into gazette_issues returned no row (likely duplicate source_url ${issue.sourceUrl})`,
    );
  }
  return { id: row.id };
}

/** Append-only audit trail entry, per project convention. */
export async function writeAuditLogEntry(
  sql: postgres.TransactionSql,
  recordId: number,
  contentHash: string,
): Promise<void> {
  await sql`
    insert into audit_log (record_id, table_name, content_hash, created_at)
    values (${recordId}, 'gazette_issues', ${contentHash}, now())
  `;
}

export async function persistGazetteIssueWithLog(
  sql: postgres.Sql,
  issue: GazetteIssueInsert,
): Promise<{ id: number }> {
  return sql.begin(async (transaction) => {
    const inserted = await insertGazetteIssue(transaction, issue);
    await writeAuditLogEntry(transaction, inserted.id, issue.contentHash);
    return inserted;
  });
}
