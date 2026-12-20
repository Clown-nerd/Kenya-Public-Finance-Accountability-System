import 'dotenv/config';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import { verifyAuditLogChain } from '../apps/api/src/lib/audit-log.js';

const sql = postgres(env.DATABASE_URL, { max: 1 });

try {
  const result = await verifyAuditLogChain(sql);
  console.log(
    `${result.valid ? 'OK' : 'INVALID'}: checked ${result.entriesChecked} audit-log entries`,
  );
  for (const error of result.errors) console.error(error);
  if (!result.valid) process.exitCode = 1;
} catch (error) {
  console.error('Audit-log verification failed:', error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
