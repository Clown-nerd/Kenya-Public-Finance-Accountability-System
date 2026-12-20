import {
  makeFingerprint,
  sourceUrls,
  type AuditFinding,
  type DetectedAnomaly,
} from './types.js';

export function detectUnresolvedLargeFindings(
  findings: AuditFinding[],
  minimumAmountKes: bigint,
): DetectedAnomaly[] {
  return findings.flatMap((finding) => {
    if (
      finding.status !== 'unresolved' ||
      finding.amountKes === null ||
      BigInt(finding.amountKes) < minimumAmountKes
    ) {
      return [];
    }

    const evidence = [
      {
        table: 'audit_findings',
        record_id: finding.id,
        source_url: finding.sourceUrl,
        amount_kes: finding.amountKes,
      },
    ];
    return [
      {
        ruleId: 'unresolved_large_finding',
        severity: 'high' as const,
        ministryId: finding.ministryId,
        ministryName: finding.ministryName,
        financialYearId: finding.financialYearId,
        financialYearLabel: finding.financialYearLabel,
        description: `An audit finding is marked unresolved with a recorded amount of KES ${finding.amountKes}, at or above the configured review threshold of KES ${minimumAmountKes}.`,
        sources: sourceUrls(evidence),
        evidence,
        fingerprint: makeFingerprint('unresolved_large_finding', [finding.id]),
      },
    ];
  });
}
