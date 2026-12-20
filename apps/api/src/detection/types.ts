import { createHash } from 'node:crypto';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export interface MinistryYear {
  ministryId: number;
  ministryName: string;
  financialYearId: number;
  financialYearLabel: string;
}

export interface BudgetAllocation extends MinistryYear {
  id: number;
  voteHead: string;
  amountKes: string;
  sourceUrl: string | null;
}

export interface Disbursement extends MinistryYear {
  id: number;
  voteHead: string | null;
  amountKes: string;
  cobApproved: boolean;
  quarter: string;
  sourceUrl: string | null;
}

export interface AuditFinding extends MinistryYear {
  id: number;
  auditReportId: number;
  findingType: string;
  amountKes: string | null;
  status: 'resolved' | 'unresolved';
  repeatFlag: boolean;
  financialYearStart: number;
  sourceUrl: string;
}

export interface ProcurementRecord extends MinistryYear {
  id: number;
  supplierName: string;
  contractValueKes: string;
  awardDate: string;
  sourceUrl: string | null;
}

export interface EvidenceReference {
  table: string;
  record_id: number;
  source_url?: string;
  amount_kes?: string;
}

export interface DetectedAnomaly extends MinistryYear {
  ruleId: string;
  severity: Severity;
  description: string;
  sources: string[];
  evidence: EvidenceReference[];
  fingerprint: string;
}

export interface DetectionThresholds {
  unresolvedAmountKes: bigint;
  supplierConcentrationPercent: number;
  procurementThresholdKes: bigint | null;
  procurementNearThresholdPercent: number;
  splitAwardWindowDays: number;
}

export interface DetectionInput {
  allocations: BudgetAllocation[];
  disbursements: Disbursement[];
  findings: AuditFinding[];
  procurement: ProcurementRecord[];
  thresholds: DetectionThresholds;
}

export function makeFingerprint(
  ruleId: string,
  identifyingParts: readonly (string | number)[],
): string {
  return createHash('sha256')
    .update(JSON.stringify([ruleId, ...identifyingParts]))
    .digest('hex');
}

export function sourceUrls(evidence: EvidenceReference[]): string[] {
  return [
    ...new Set(
      evidence.flatMap((reference) =>
        reference.source_url ? [reference.source_url] : [],
      ),
    ),
  ];
}
