import { describe, expect, it } from 'vitest';
import {
  assertContiguousMigrationFiles,
  validateAppliedMigrationChecksums,
} from '../../../scripts/migration-validation.js';

const migrationFiles = [
  '001_initial_schema.sql',
  '002_cob_reports_table.sql',
  '003_gazette_issues.sql',
];

const checksums = migrationFiles.map((version, index) => ({
  version,
  checksum: `checksum-${index + 1}`,
}));

describe('migration validation', () => {
  it('accepts a consecutively numbered migration set', () => {
    expect(() => assertContiguousMigrationFiles(migrationFiles)).not.toThrow();
  });

  it('rejects gaps in migration filenames', () => {
    expect(() =>
      assertContiguousMigrationFiles([
        '001_initial_schema.sql',
        '003_gazette_issues.sql',
      ]),
    ).toThrow(/numbering has a gap/);
  });

  it('rejects a migration changed after application', () => {
    expect(() =>
      validateAppliedMigrationChecksums(checksums, [
        { version: migrationFiles[0]!, checksum: 'different-checksum' },
      ]),
    ).toThrow(/has changed since it was applied/);
  });

  it('rejects applied migration history with a gap', () => {
    expect(() =>
      validateAppliedMigrationChecksums(checksums, [
        { version: migrationFiles[0]!, checksum: checksums[0]!.checksum },
        { version: migrationFiles[2]!, checksum: checksums[2]!.checksum },
      ]),
    ).toThrow(/history has a gap/);
  });
});
