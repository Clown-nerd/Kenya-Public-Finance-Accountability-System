import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import {
  assertContiguousMigrationFiles,
  validateAppliedMigrationChecksums,
} from './migration-validation.js';

const migrationsDirectory = fileURLToPath(
  new URL('../apps/api/src/db/migrations/', import.meta.url),
);

interface MigrationFile {
  version: string;
  filename: string;
  contents: string;
  checksum: string;
}

async function loadMigrations(): Promise<MigrationFile[]> {
  const filenames = (await readdir(migrationsDirectory))
    .filter((filename) => filename.endsWith('.sql'))
    .sort();
  assertContiguousMigrationFiles(filenames);
  const migrations: MigrationFile[] = [];

  for (const filename of filenames) {
    const contents = await readFile(
      path.join(migrationsDirectory, filename),
      'utf8',
    );
    migrations.push({
      version: filename,
      filename,
      contents,
      checksum: createHash('sha256').update(contents).digest('hex'),
    });
  }

  return migrations;
}

async function migrate(): Promise<void> {
  const migrations = await loadMigrations();
  const sql = postgres(env.DATABASE_URL, { max: 1 });

  try {
    await sql`
      create table if not exists schema_migrations (
        version text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )
    `;
    await sql`alter table schema_migrations add column if not exists checksum text`;

    const appliedRows = await sql<
      { version: string; checksum: string | null }[]
    >`
      select version, checksum from schema_migrations order by version
    `;
    validateAppliedMigrationChecksums(migrations, appliedRows);
    const applied = new Map(
      appliedRows.map((row) => [row.version, row.checksum]),
    );

    for (const migration of migrations) {
      const recordedChecksum = applied.get(migration.version);
      if (recordedChecksum !== undefined) {
        if (recordedChecksum !== migration.checksum) {
          throw new Error(
            `Migration ${migration.filename} has changed since it was applied. ` +
              'Create a new migration instead of editing an applied file.',
          );
        }
        console.log(`Already applied ${migration.version}`);
        continue;
      }

      await sql.begin(async (transaction) => {
        await transaction.unsafe(migration.contents);
        await transaction`
          insert into schema_migrations (version, checksum)
          values (${migration.version}, ${migration.checksum})
        `;
      });
      console.log(`Applied ${migration.version}`);
    }
  } finally {
    await sql.end();
  }
}

try {
  await migrate();
} catch (error) {
  console.error('Migration failed:', error);
  process.exitCode = 1;
}
