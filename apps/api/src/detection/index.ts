import { detectOverBudgetDisbursements } from './over-budget-disbursement.js';
import { detectProcurementPatterns } from './procurement-pattern.js';
import { detectRepeatAuditFindings } from './repeat-audit-finding.js';
import { detectSupplierConcentration } from './supplier-concentration.js';
import { detectUnapprovedDisbursements } from './unapproved-disbursement.js';
import { detectUnresolvedLargeFindings } from './unresolved-large-finding.js';
import type { DetectedAnomaly, DetectionInput } from './types.js';

export * from './types.js';
export { detectOverBudgetDisbursements } from './over-budget-disbursement.js';
export { detectProcurementPatterns } from './procurement-pattern.js';
export { detectRepeatAuditFindings } from './repeat-audit-finding.js';
export { detectSupplierConcentration } from './supplier-concentration.js';
export { detectUnapprovedDisbursements } from './unapproved-disbursement.js';
export { detectUnresolvedLargeFindings } from './unresolved-large-finding.js';

export function detectAnomalies(input: DetectionInput): DetectedAnomaly[] {
  return [
    ...detectOverBudgetDisbursements(input.allocations, input.disbursements),
    ...detectRepeatAuditFindings(input.findings),
    ...detectUnresolvedLargeFindings(
      input.findings,
      input.thresholds.unresolvedAmountKes,
    ),
    ...detectSupplierConcentration(
      input.procurement,
      input.thresholds.supplierConcentrationPercent,
    ),
    ...detectProcurementPatterns(input.procurement, {
      thresholdKes: input.thresholds.procurementThresholdKes,
      nearThresholdPercent: input.thresholds.procurementNearThresholdPercent,
      splitWindowDays: input.thresholds.splitAwardWindowDays,
    }),
    ...detectUnapprovedDisbursements(input.disbursements),
  ];
}

export type { DetectedAnomaly };
