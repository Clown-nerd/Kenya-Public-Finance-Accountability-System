import { describe, expect, it } from 'vitest';
import {
  detectOverBudgetDisbursements,
  detectProcurementPatterns,
  detectRepeatAuditFindings,
  detectSupplierConcentration,
  detectUnapprovedDisbursements,
  detectUnresolvedLargeFindings,
  type AuditFinding,
  type BudgetAllocation,
  type Disbursement,
  type ProcurementRecord,
} from '../src/detection/index.js';

const ministry = {
  ministryId: 7,
  ministryName: 'Synthetic ministry fixture',
  financialYearId: 8,
  financialYearLabel: '2098/2099',
};

const allocation: BudgetAllocation = {
  ...ministry,
  id: 1,
  voteHead: 'Fixture vote',
  amountKes: '100',
  sourceUrl: 'https://example.test/allocation/1',
};

function disbursement(overrides: Partial<Disbursement> = {}): Disbursement {
  return {
    ...ministry,
    id: 2,
    voteHead: 'Fixture vote',
    amountKes: '60',
    cobApproved: true,
    quarter: 'Q1',
    sourceUrl: 'https://example.test/disbursement/2',
    ...overrides,
  };
}

function finding(overrides: Partial<AuditFinding> = {}): AuditFinding {
  return {
    ...ministry,
    id: 3,
    auditReportId: 4,
    findingType: 'Fixture finding',
    amountKes: '100',
    status: 'unresolved',
    repeatFlag: false,
    financialYearStart: 2098,
    sourceUrl: 'https://example.test/audit/4',
    ...overrides,
  };
}

function contract(
  overrides: Partial<ProcurementRecord> = {},
): ProcurementRecord {
  return {
    ...ministry,
    id: 5,
    supplierName: 'Synthetic supplier',
    contractValueKes: '10',
    awardDate: '2098-01-01',
    sourceUrl: 'https://example.test/contracts/5',
    ...overrides,
  };
}

describe('disbursement rules', () => {
  it('compares summed disbursements with the same vote-head allocation', () => {
    const result = detectOverBudgetDisbursements(
      [allocation],
      [
        disbursement({ id: 10, amountKes: '60' }),
        disbursement({ id: 11, amountKes: '50', quarter: 'Q2' }),
        disbursement({ id: 12, voteHead: null, amountKes: '900' }),
      ],
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.evidence).toHaveLength(3);
    expect(result[0]?.sources).toContain(allocation.sourceUrl);
  });

  it('flags only positive disbursements marked as not approved', () => {
    const result = detectUnapprovedDisbursements([
      disbursement({ id: 1, cobApproved: false, amountKes: '1' }),
      disbursement({ id: 2, cobApproved: true }),
      disbursement({ id: 3, cobApproved: false, amountKes: '0' }),
    ]);
    expect(result.map((entry) => entry.evidence[0]?.record_id)).toEqual([1]);
  });
});

describe('audit finding rules', () => {
  it('uses the current repeat flag and requires adjacent financial years', () => {
    const result = detectRepeatAuditFindings([
      finding({ id: 10, financialYearStart: 2097, repeatFlag: false }),
      finding({ id: 11, financialYearStart: 2098, repeatFlag: true }),
      finding({ id: 12, financialYearStart: 2100, repeatFlag: true }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.evidence.map((entry) => entry.record_id)).toEqual([
      10, 11,
    ]);
  });

  it('flags unresolved findings at or above the configured amount threshold', () => {
    const result = detectUnresolvedLargeFindings(
      [
        finding({ id: 1, amountKes: '100' }),
        finding({ id: 2, amountKes: '101', status: 'resolved' }),
        finding({ id: 3, amountKes: null }),
      ],
      100n,
    );
    expect(result.map((entry) => entry.evidence[0]?.record_id)).toEqual([1]);
  });
});

describe('procurement rules', () => {
  it('detects supplier concentration only when the configured share and count are met', () => {
    const records = [
      contract({ id: 1, contractValueKes: '60' }),
      contract({ id: 2, contractValueKes: '30' }),
      contract({
        id: 3,
        supplierName: 'Other supplier',
        contractValueKes: '10',
      }),
    ];
    expect(detectSupplierConcentration(records, 80)).toHaveLength(1);
    expect(detectSupplierConcentration(records.slice(0, 1), 80)).toHaveLength(
      0,
    );
  });

  it('detects near-threshold clusters only when a threshold is provided', () => {
    const records = [
      contract({ id: 1, contractValueKes: '950', supplierName: 'A' }),
      contract({ id: 2, contractValueKes: '960', supplierName: 'B' }),
      contract({ id: 3, contractValueKes: '999', supplierName: 'C' }),
    ];
    expect(
      detectProcurementPatterns(records, {
        thresholdKes: null,
        nearThresholdPercent: 95,
        splitWindowDays: 14,
      }),
    ).toHaveLength(0);
    expect(
      detectProcurementPatterns(records, {
        thresholdKes: 1000n,
        nearThresholdPercent: 95,
        splitWindowDays: 14,
      }),
    ).toHaveLength(1);
  });

  it('identifies close awards to one supplier without assuming a procurement threshold', () => {
    const result = detectProcurementPatterns(
      [
        contract({ id: 1, awardDate: '2098-06-01' }),
        contract({ id: 2, awardDate: '2098-06-10' }),
      ],
      {
        thresholdKes: null,
        nearThresholdPercent: 95,
        splitWindowDays: 14,
      },
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.evidence).toHaveLength(2);
  });
});
