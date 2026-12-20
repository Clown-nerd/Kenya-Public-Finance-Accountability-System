const migrationFilenamePattern = /^(\d{3})_[a-z0-9][a-z0-9_-]*\.sql$/;

export interface MigrationChecksum {
  version: string;
  checksum: string;
}

export interface AppliedMigrationChecksum {
  version: string;
  checksum: string | null;
}

export function assertContiguousMigrationFiles(
  filenames: readonly string[],
): void {
  if (filenames.length === 0) {
    throw new Error('No SQL migration files found');
  }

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
  }
}

export function validateAppliedMigrationChecksums(
  migrations: readonly MigrationChecksum[],
  appliedRows: readonly AppliedMigrationChecksum[],
): void {
  const knownVersions = new Set(
    migrations.map((migration) => migration.version),
  );
  const applied = new Map(
    appliedRows.map((row) => [row.version, row.checksum]),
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

    const currentMigration = migrations.find(
      (migration) => migration.version === version,
    );
    if (currentMigration?.checksum !== checksum) {
      throw new Error(
        `Migration ${version} has changed since it was applied. ` +
          'Create a new migration instead of editing an applied file.',
      );
    }
  }

  let highestAppliedIndex = -1;
  for (let index = 0; index < migrations.length; index += 1) {
    if (applied.has(migrations[index]!.version)) highestAppliedIndex = index;
  }

  for (let index = 0; index <= highestAppliedIndex; index += 1) {
    const migration = migrations[index]!;
    if (!applied.has(migration.version)) {
      throw new Error(
        `Applied migration history has a gap before ${migration.version}`,
      );
    }
  }
}
