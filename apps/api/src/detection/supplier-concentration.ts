import {
  makeFingerprint,
  sourceUrls,
  type DetectedAnomaly,
  type ProcurementRecord,
} from './types.js';

export function detectSupplierConcentration(
  records: ProcurementRecord[],
  minimumSharePercent: number,
  minimumContracts = 2,
): DetectedAnomaly[] {
  const byMinistryYear = new Map<string, ProcurementRecord[]>();
  for (const record of records) {
    const key = `${record.ministryId}:${record.financialYearId}`;
    byMinistryYear.set(key, [...(byMinistryYear.get(key) ?? []), record]);
  }

  const anomalies: DetectedAnomaly[] = [];
  for (const contracts of byMinistryYear.values()) {
    const totalValue = contracts.reduce(
      (sum, contract) => sum + BigInt(contract.contractValueKes),
      0n,
    );
    if (totalValue === 0n) continue;

    const bySupplier = new Map<string, ProcurementRecord[]>();
    for (const contract of contracts) {
      const key = contract.supplierName.trim().toLocaleLowerCase('en');
      bySupplier.set(key, [...(bySupplier.get(key) ?? []), contract]);
    }

    for (const supplierContracts of bySupplier.values()) {
      if (supplierContracts.length < minimumContracts) continue;
      const supplierValue = supplierContracts.reduce(
        (sum, contract) => sum + BigInt(contract.contractValueKes),
        0n,
      );
      if (
        Number((supplierValue * 10_000n) / totalValue) / 100 <
        minimumSharePercent
      ) {
        continue;
      }

      const first = supplierContracts[0]!;
      const sharePercent = Number((supplierValue * 10_000n) / totalValue) / 100;
      const evidence = supplierContracts.map((contract) => ({
        table: 'procurement_records',
        record_id: contract.id,
        ...(contract.sourceUrl ? { source_url: contract.sourceUrl } : {}),
        amount_kes: contract.contractValueKes,
      }));
      anomalies.push({
        ruleId: 'supplier_concentration',
        severity: 'medium',
        ministryId: first.ministryId,
        ministryName: first.ministryName,
        financialYearId: first.financialYearId,
        financialYearLabel: first.financialYearLabel,
        description: `Supplier "${first.supplierName}" accounts for approximately ${sharePercent}% of recorded ministry contract value in this financial year.`,
        sources: sourceUrls(evidence),
        evidence,
        fingerprint: makeFingerprint('supplier_concentration', [
          first.ministryId,
          first.financialYearId,
          first.supplierName.trim().toLocaleLowerCase('en'),
          ...supplierContracts
            .map((contract) => contract.id)
            .sort((a, b) => a - b),
        ]),
      });
    }
  }
  return anomalies;
}
