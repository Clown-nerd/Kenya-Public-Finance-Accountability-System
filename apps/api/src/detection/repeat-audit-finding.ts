import {
  makeFingerprint,
  sourceUrls,
  type AuditFinding,
  type DetectedAnomaly,
} from './types.js';

function normalizedType(value: string): string {
  return value.trim().toLocaleLowerCase('en');
}

export function detectRepeatAuditFindings(
  findings: AuditFinding[],
): DetectedAnomaly[] {
  const byMinistryAndType = new Map<string, AuditFinding[]>();
  for (const finding of findings) {
    const key = `${finding.ministryId}:${normalizedType(finding.findingType)}`;
    byMinistryAndType.set(key, [
      ...(byMinistryAndType.get(key) ?? []),
      finding,
    ]);
  }

  const anomalies: DetectedAnomaly[] = [];
  for (const group of byMinistryAndType.values()) {
    group.sort((a, b) => a.financialYearStart - b.financialYearStart);
    for (let index = 1; index < group.length; index += 1) {
      const previous = group[index - 1]!;
      const current = group[index]!;
      if (
        !current.repeatFlag ||
        current.financialYearStart !== previous.financialYearStart + 1
      ) {
        continue;
      }

      const evidence = [previous, current].map((finding) => ({
        table: 'audit_findings',
        record_id: finding.id,
        source_url: finding.sourceUrl,
        ...(finding.amountKes ? { amount_kes: finding.amountKes } : {}),
      }));
      anomalies.push({
        ruleId: 'repeat_audit_finding',
        severity: 'high',
        ministryId: current.ministryId,
        ministryName: current.ministryName,
        financialYearId: current.financialYearId,
        financialYearLabel: current.financialYearLabel,
        description: `An audit finding categorized as "${current.findingType}" is marked repeat_flag in consecutive financial years.`,
        sources: sourceUrls(evidence),
        evidence,
        fingerprint: makeFingerprint('repeat_audit_finding', [
          current.ministryId,
          normalizedType(current.findingType),
          previous.financialYearId,
          previous.id,
          current.id,
        ]),
      });
    }
  }
  return anomalies;
}
