import {
  makeFingerprint,
  sourceUrls,
  type BudgetAllocation,
  type DetectedAnomaly,
  type Disbursement,
} from './types.js';

export function detectOverBudgetDisbursements(
  allocations: BudgetAllocation[],
  disbursements: Disbursement[],
): DetectedAnomaly[] {
  const groupedAllocations = new Map<string, BudgetAllocation>();
  const groupedDisbursements = new Map<string, Disbursement[]>();

  for (const allocation of allocations) {
    const key = `${allocation.ministryId}:${allocation.financialYearId}:${allocation.voteHead}`;
    groupedAllocations.set(key, allocation);
  }
  for (const disbursement of disbursements) {
    if (!disbursement.voteHead) continue;
    const key = `${disbursement.ministryId}:${disbursement.financialYearId}:${disbursement.voteHead}`;
    groupedDisbursements.set(key, [
      ...(groupedDisbursements.get(key) ?? []),
      disbursement,
    ]);
  }

  const anomalies: DetectedAnomaly[] = [];
  for (const [key, allocation] of groupedAllocations) {
    const rows = groupedDisbursements.get(key) ?? [];
    const totalDisbursed = rows.reduce(
      (total, row) => total + BigInt(row.amountKes),
      0n,
    );
    const allocated = BigInt(allocation.amountKes);
    if (totalDisbursed <= allocated) continue;

    const evidence = [
      {
        table: 'budget_allocations',
        record_id: allocation.id,
        ...(allocation.sourceUrl ? { source_url: allocation.sourceUrl } : {}),
        amount_kes: allocation.amountKes,
      },
      ...rows.map((row) => ({
        table: 'disbursements',
        record_id: row.id,
        ...(row.sourceUrl ? { source_url: row.sourceUrl } : {}),
        amount_kes: row.amountKes,
      })),
    ];
    anomalies.push({
      ruleId: 'over_budget_disbursement',
      severity: 'critical',
      ministryId: allocation.ministryId,
      ministryName: allocation.ministryName,
      financialYearId: allocation.financialYearId,
      financialYearLabel: allocation.financialYearLabel,
      description: `Recorded disbursements for vote head "${allocation.voteHead}" total KES ${totalDisbursed}, above the recorded allocation of KES ${allocated}.`,
      sources: sourceUrls(evidence),
      evidence,
      fingerprint: makeFingerprint('over_budget_disbursement', [
        allocation.ministryId,
        allocation.financialYearId,
        allocation.voteHead,
        ...rows.map((row) => row.id).sort((a, b) => a - b),
      ]),
    });
  }
  return anomalies;
}
