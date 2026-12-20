import {
  makeFingerprint,
  type DetectedAnomaly,
  type Disbursement,
} from './types.js';

export function detectUnapprovedDisbursements(
  disbursements: Disbursement[],
): DetectedAnomaly[] {
  return disbursements.flatMap((disbursement) => {
    if (disbursement.cobApproved || BigInt(disbursement.amountKes) <= 0n) {
      return [];
    }

    const evidence = [
      {
        table: 'disbursements',
        record_id: disbursement.id,
        ...(disbursement.sourceUrl
          ? { source_url: disbursement.sourceUrl }
          : {}),
        amount_kes: disbursement.amountKes,
      },
    ];
    return [
      {
        ruleId: 'unapproved_disbursement',
        severity: 'high' as const,
        ministryId: disbursement.ministryId,
        ministryName: disbursement.ministryName,
        financialYearId: disbursement.financialYearId,
        financialYearLabel: disbursement.financialYearLabel,
        description: `A disbursement of KES ${disbursement.amountKes} is marked disbursed while cob_approved is false.`,
        sources: disbursement.sourceUrl ? [disbursement.sourceUrl] : [],
        evidence,
        fingerprint: makeFingerprint('unapproved_disbursement', [
          disbursement.id,
        ]),
      },
    ];
  });
}
