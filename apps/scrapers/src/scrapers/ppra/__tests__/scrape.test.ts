import { describe, it, expect } from 'vitest';
import { extractRowFromApiItem, runPpraScraper } from '../scrape.js';

describe('PPRA Scraper: Pure Extraction', () => {
  it('correctly extracts a valid contract row', () => {
    const rawApiItem = {
      id: 164241,
      contract_number: 'PO25/26-006734',
      supplier_id: 62935,
      pe_id: 5175,
      amount: 75400,
      award_date: '2026-05-07',
      supplier: {
        name: 'JUMEIRAH SAFARIS LIMITED',
      },
    };

    const row = extractRowFromApiItem(rawApiItem);

    expect(row).not.toBeNull();
    expect(row?.ppra_reference).toBe('PO25/26-006734');
    expect(row?.ministry_id).toBe(5175);
    expect(row?.supplier_name).toBe('JUMEIRAH SAFARIS LIMITED');
    expect(row?.contract_value).toBe(75400);
    expect(row?.award_date.getFullYear()).toBe(2026);
    expect(row?.award_date.getMonth()).toBe(4); // zero-indexed
    expect(row?.award_date.getDate()).toBe(7);
  });

  it('throws an error if required fields are missing', () => {
    const missingAmountItem = {
      contract_number: 'PO25/26-006734',
      pe_id: 5175,
      award_date: '2026-05-07',
      supplier: {
        name: 'JUMEIRAH SAFARIS LIMITED',
      },
    };

    expect(() => extractRowFromApiItem(missingAmountItem)).toThrowError(
      /contract_value/,
    );
  });

  it('throws an error if supplier is missing', () => {
    const missingSupplierItem = {
      contract_number: 'PO25/26-006734',
      pe_id: 5175,
      amount: 75400,
      award_date: '2026-05-07',
    };

    expect(() => extractRowFromApiItem(missingSupplierItem)).toThrowError(
      /supplier_name/,
    );
  });
});

describe('PPRA Scraper: Live Smoke Test', () => {
  const isLiveTest = process.env.PPRA_LIVE_SCRAPE_TEST === '1';

  (isLiveTest ? it : it.skip)(
    'hits the live API and extracts at least one page of contracts',
    async () => {
      const result = await runPpraScraper(1); // scrape 1 page only

      expect(result.errors.length).toBeLessThan(100); // Allow some malformed data, but not completely broken
      expect(result.rows.length).toBeGreaterThan(0);

      const firstRow = result.rows[0];
      expect(firstRow.ppra_reference).toBeTruthy();
      expect(firstRow.ministry_id).toBeGreaterThan(0);
      expect(firstRow.supplier_name.length).toBeGreaterThan(0);
      expect(firstRow.contract_value).toBeGreaterThan(0);
      expect(firstRow.award_date).toBeInstanceOf(Date);
    },
    10000,
  ); // 10 second timeout for the network request
});
