import { describe, expect, it } from 'vitest';
import {
  parseCobReportTitle,
  extractDownloadUrlFromOnclick,
} from '../scrape.js';

describe('COB scraper logic', () => {
  describe('parseCobReportTitle', () => {
    it('extracts FY and Q3 correctly', () => {
      const res = parseCobReportTitle(
        'National Government Budget Implementation Review Report for First Nine months FY 2025/26',
      );
      expect(res.financialYearLabel).toBe('2025/2026');
      expect(res.quarterLabel).toBe('Q3');
    });

    it('extracts FY and Q2 correctly (first six months)', () => {
      const res = parseCobReportTitle(
        'National Government Budget Implementation Review Report for First Six months FY 2024/25',
      );
      expect(res.financialYearLabel).toBe('2024/2025');
      expect(res.quarterLabel).toBe('Q2');
    });

    it('extracts FY and Q2 correctly (half year)', () => {
      const res = parseCobReportTitle(
        'Half Year National Government Budget Implementation Review Report FY2020/2021',
      );
      expect(res.financialYearLabel).toBe('2020/2021');
      expect(res.quarterLabel).toBe('Q2');
    });

    it('extracts FY and Q1 correctly', () => {
      const res = parseCobReportTitle(
        'National Government Budget Implementation Review Report first three months FY 2025/2026',
      );
      expect(res.financialYearLabel).toBe('2025/2026');
      expect(res.quarterLabel).toBe('Q1');
    });

    it('extracts FY and Annual correctly', () => {
      const res = parseCobReportTitle(
        'National Government Budget Implementation Review Report FY 2024/2025',
      );
      expect(res.financialYearLabel).toBe('2024/2025');
      expect(res.quarterLabel).toBe('Annual');
    });
  });

  describe('extractDownloadUrlFromOnclick', () => {
    it('extracts URL from onclick attribute', () => {
      const attr =
        "location.href='https://cob.go.ke/download/national-government-budget-implementation-review-report-for-first-nine-months-fy-2025-26/?wpdmdl=16376';return false;";
      const url = extractDownloadUrlFromOnclick(attr);
      expect(url).toBe(
        'https://cob.go.ke/download/national-government-budget-implementation-review-report-for-first-nine-months-fy-2025-26/?wpdmdl=16376',
      );
    });

    it('returns null if no match', () => {
      const attr = "console.log('hello')";
      const url = extractDownloadUrlFromOnclick(attr);
      expect(url).toBeNull();
    });
  });
});

describe('COB Live Scrape Test', () => {
  it.runIf(process.env.COB_LIVE_SCRAPE_TEST === '1')(
    'can scrape the live COB page',
    async () => {
      const { chromium } = await import('playwright');
      const { scrapeCategory } = await import('../scrape.js');
      const { COB_CATEGORIES } = await import('../config.js');

      const browser = await chromium.launch({ headless: true });
      try {
        const page = await browser.newPage();
        const nationalCategory = COB_CATEGORIES.find(
          (c) => c.governmentLevel === 'national',
        )!;
        const result = await scrapeCategory(page, nationalCategory);

        expect(result.errors).toEqual([]); // No non-fatal errors
        expect(result.rows.length).toBeGreaterThan(0);

        // Verify the first row parsed correctly
        const firstRow = result.rows[0];
        expect(firstRow?.title).toBeTruthy();
        expect(firstRow?.pdfUrl).toContain('cob.go.ke');
        expect(firstRow?.financialYearLabel).toMatch(/^\d{4}\/\d{4}$/);
        expect(firstRow?.quarterLabel).toBeTruthy();
      } finally {
        await browser.close();
      }
    },
    60_000,
  ); // give the live test 60 seconds
});
