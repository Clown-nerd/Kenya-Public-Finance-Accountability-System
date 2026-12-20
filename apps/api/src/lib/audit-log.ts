import postgres from 'postgres';

export interface AuditLogVerification {
  valid: boolean;
  entriesChecked: number;
  errors: string[];
}

export async function verifyAuditLogChain(
  sql: postgres.Sql,
): Promise<AuditLogVerification> {
  const rows = await sql<
    {
      id: number;
      prev_hash: string;
      entry_hash: string;
      expected_prev_hash: string | null;
      expected_entry_hash: string;
    }[]
  >`
    select
      id,
      prev_hash,
      entry_hash,
      lag(entry_hash) over (order by id) as expected_prev_hash,
      encode(
        digest(
          convert_to(
            jsonb_build_array(
              prev_hash,
              table_name,
              record_id,
              content_hash,
              to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
              actor_id,
              action,
              reason
            )::text,
            'UTF8'
          ),
          'sha256'
        ),
        'hex'
      ) as expected_entry_hash
    from audit_log
    order by id
  `;

  const genesisHash = '0'.repeat(64);
  const errors: string[] = [];
  for (const row of rows) {
    const expectedPreviousHash = row.expected_prev_hash ?? genesisHash;
    if (row.prev_hash !== expectedPreviousHash) {
      errors.push(
        `Entry ${row.id} links to ${row.prev_hash}, expected ${expectedPreviousHash}`,
      );
    }
    if (row.entry_hash !== row.expected_entry_hash) {
      errors.push(
        `Entry ${row.id} content hash does not match its stored fields`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    entriesChecked: rows.length,
    errors,
  };
}
