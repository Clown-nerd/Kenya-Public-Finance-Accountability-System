import type { DetectionThresholds } from './types.js';

function percentage(
  name: string,
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
    throw new Error(`${name} must be greater than 0 and no greater than 100`);
  }
  return parsed;
}

function positiveKes(
  name: string,
  value: string | undefined,
  fallback: bigint,
): bigint {
  if (value === undefined || value.trim() === '') return fallback;
  if (!/^\d+$/.test(value) || BigInt(value) <= 0n) {
    throw new Error(`${name} must be a positive whole-shilling integer`);
  }
  return BigInt(value);
}

export function detectionThresholds(
  variables: NodeJS.ProcessEnv = process.env,
): DetectionThresholds {
  const splitAwardWindowDays = Number(
    variables['SPLIT_AWARD_WINDOW_DAYS'] ?? 14,
  );
  if (
    !Number.isInteger(splitAwardWindowDays) ||
    splitAwardWindowDays < 1 ||
    splitAwardWindowDays > 365
  ) {
    throw new Error('SPLIT_AWARD_WINDOW_DAYS must be an integer from 1 to 365');
  }

  const rawProcurementThreshold = variables['PROCUREMENT_THRESHOLD_KES'];
  const procurementNearThresholdPercent = percentage(
    'PROCUREMENT_NEAR_THRESHOLD_PERCENT',
    variables['PROCUREMENT_NEAR_THRESHOLD_PERCENT'],
    95,
  );
  if (procurementNearThresholdPercent >= 100) {
    throw new Error('PROCUREMENT_NEAR_THRESHOLD_PERCENT must be less than 100');
  }

  return {
    unresolvedAmountKes: positiveKes(
      'UNRESOLVED_AMOUNT_THRESHOLD_KES',
      variables['UNRESOLVED_AMOUNT_THRESHOLD_KES'],
      100_000_000n,
    ),
    supplierConcentrationPercent: percentage(
      'SUPPLIER_CONCENTRATION_PERCENT',
      variables['SUPPLIER_CONCENTRATION_PERCENT'],
      80,
    ),
    procurementThresholdKes:
      rawProcurementThreshold === undefined ||
      rawProcurementThreshold.trim() === ''
        ? null
        : positiveKes('PROCUREMENT_THRESHOLD_KES', rawProcurementThreshold, 1n),
    procurementNearThresholdPercent,
    splitAwardWindowDays,
  };
}
