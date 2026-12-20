import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';

const migrationsDirectory = fileURLToPath(
  new URL('../apps/api/src/db/migrations/', import.meta.url),
);
const migrationFilenamePattern = /^(\d{3})_[a-z0-9][a-z0-9_-]*\.sql$/;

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
  const migrations: MigrationFile[] = [];

  for (const [index, filename] of filenames.entries()) {
    const match = migrationFilenamePattern.exec(filename);
    if (!match) {
      throw new Error(`Invalid migration filename: ${filename}`);
    }

    const expectedNumber = String(index + 1).padStart(3, '0');
    if (match[1] !== expectedNumber) {
      throw new Error(
        `Migration numbering has a gap or duplicate: expected ${expectedNumber}, found ${match[1]} (${filename})`,
      );
    }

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
    const applied = new Map(
      appliedRows.map((row) => [row.version, row.checksum]),
    );
    const knownVersions = new Set(
      migrations.map((migration) => migration.version),
    );

    for (const [version, checksum] of applied) {
      if (!knownVersions.has(version)) {
        throw new Error(
          `Database contains migration ${version}, which is not present in this checkout. ` +
            'Back up the database and reconcile its migration history before continuing.',
        );
      }
      if (checksum === null) {
        throw new Error(
          `Migration ${version} was recorded without a checksum. ` +
            'This legacy database needs a reviewed, backed-up migration-history conversion before it can be used.',
        );
      }
    }

    let highestAppliedIndex = -1;
    for (let index = 0; index < migrations.length; index += 1) {
      const migration = migrations[index]!;
      if (applied.has(migration.version)) highestAppliedIndex = index;
    }

    for (let index = 0; index <= highestAppliedIndex; index += 1) {
      const migration = migrations[index]!;
      if (!applied.has(migration.version)) {
        throw new Error(
          `Applied migration history has a gap before ${migration.version}`,
        );
      }
    }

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
