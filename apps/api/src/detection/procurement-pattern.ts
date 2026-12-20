import {
  makeFingerprint,
  sourceUrls,
  type DetectedAnomaly,
  type ProcurementRecord,
} from './types.js';

function reference(record: ProcurementRecord) {
  return {
    table: 'procurement_records',
    record_id: record.id,
    ...(record.sourceUrl ? { source_url: record.sourceUrl } : {}),
    amount_kes: record.contractValueKes,
  };
}

function makeAnomaly(
  records: ProcurementRecord[],
  pattern: 'near_threshold_cluster' | 'short_window_split',
  description: string,
): DetectedAnomaly {
  const first = records[0]!;
  const evidence = records.map(reference);
  return {
    ruleId: 'procurement_threshold_pattern',
    severity: 'medium',
    ministryId: first.ministryId,
    ministryName: first.ministryName,
    financialYearId: first.financialYearId,
    financialYearLabel: first.financialYearLabel,
    description,
    sources: sourceUrls(evidence),
    evidence,
    fingerprint: makeFingerprint('procurement_threshold_pattern', [
      pattern,
      first.ministryId,
      first.financialYearId,
      ...records.map((record) => record.id).sort((a, b) => a - b),
    ]),
  };
}

export function detectProcurementPatterns(
  records: ProcurementRecord[],
  options: {
    thresholdKes: bigint | null;
    nearThresholdPercent: number;
    splitWindowDays: number;
  },
): DetectedAnomaly[] {
  const anomalies: DetectedAnomaly[] = [];
  const byMinistryYear = new Map<string, ProcurementRecord[]>();
  for (const record of records) {
    const key = `${record.ministryId}:${record.financialYearId}`;
    byMinistryYear.set(key, [...(byMinistryYear.get(key) ?? []), record]);
  }

  for (const contracts of byMinistryYear.values()) {
    if (options.thresholdKes !== null) {
      const lowerBound =
        (options.thresholdKes *
          BigInt(Math.round(options.nearThresholdPercent * 100))) /
        10_000n;
      const nearThreshold = contracts.filter((contract) => {
        const value = BigInt(contract.contractValueKes);
        return value >= lowerBound && value < options.thresholdKes!;
      });
      if (nearThreshold.length >= 3) {
        anomalies.push(
          makeAnomaly(
            nearThreshold,
            'near_threshold_cluster',
            `${nearThreshold.length} recorded contract awards fall within the configured band immediately below the procurement threshold of KES ${options.thresholdKes}.`,
          ),
        );
      }
    }

    const bySupplier = new Map<string, ProcurementRecord[]>();
    for (const contract of contracts) {
      const supplier = contract.supplierName.trim().toLocaleLowerCase('en');
      bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), contract]);
    }

    for (const supplierContracts of bySupplier.values()) {
      const sorted = [...supplierContracts].sort((a, b) =>
        a.awardDate.localeCompare(b.awardDate),
      );
      for (let firstIndex = 0; firstIndex < sorted.length; firstIndex += 1) {
        for (
          let secondIndex = firstIndex + 1;
          secondIndex < sorted.length;
          secondIndex += 1
        ) {
          const first = sorted[firstIndex]!;
          const second = sorted[secondIndex]!;
          const elapsedDays =
            (Date.parse(`${second.awardDate}T00:00:00Z`) -
              Date.parse(`${first.awardDate}T00:00:00Z`)) /
            86_400_000;
          if (elapsedDays > options.splitWindowDays) break;
          if (elapsedDays < 0) continue;

          anomalies.push(
            makeAnomaly(
              [first, second],
              'short_window_split',
              `Two contracts recorded for the same supplier were awarded within ${options.splitWindowDays} days; review the source records for context.`,
            ),
          );
        }
      }
    }
  }

  return anomalies;
}
