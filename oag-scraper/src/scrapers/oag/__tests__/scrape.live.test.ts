import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { OAG_CATEGORIES } from '../config.js';
import { discoverFinancialYearPages, scrapeReportsFromFyPage } from '../scrape.js';

/**
 * This suite hits the real oagkenya.go.ke site and is skipped by default --
 * it exists to catch site-structure drift (OAG changing their WordPress
 * Download Manager markup or URL slug convention), which no amount of
 * mocking can catch.
 *
 * Run locally with:  OAG_LIVE_SCRAPE_TEST=1 npm test -- scrape.live.test.ts
 */
const shouldRun = process.env.OAG_LIVE_SCRAPE_TEST === '1';

describe.skipIf(!shouldRun)('OAG live site smoke test', () => {
  it(
    'discovers at least one FY page and one report row for the ministries category',
    async () => {
      const browser = await chromium.launch({ headless: true });
      try {
        const page = await browser.newPage();
        const category = OAG_CATEGORIES[0]!; // ministries_departments_agencies

        const fyPages = await discoverFinancialYearPages(page, category);
        expect(fyPages.length).toBeGreaterThan(0);

        const rows = await scrapeReportsFromFyPage(page, fyPages[0]!.url);
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
          expect(row.pdfUrl.toLowerCase()).toMatch(/\.pdf$/);
          expect(row.title.length).toBeGreaterThan(0);
        }
      } finally {
        await browser.close();
      }
    },
    60_000,
  );
});
