import { describe, expect, it, vi } from 'vitest';
import { parseGazetteRow, type RawGazetteRow } from '../scrape.js';
import { deriveBackfillYears } from '../config.js';
import { buildStoragePath, slugifyGazetteIssue } from '../download.js';
import type { ScrapedGazetteRow } from '../types.js';

// ─── parseGazetteRow ────────────────────────────────────────────────────────

describe('parseGazetteRow', () => {
  const validRaw: RawGazetteRow = {
    titleText: 'Kenya Gazette Vol. CXXVII-No. 266',
    relativeHref: '/akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24',
    issueTypeText: '',
    issueNumberText: '266',
  };

  it('parses a weekly issue correctly', () => {
    const result = parseGazetteRow(validRaw, 'https://new.kenyalaw.org');
    expect(result.error).toBeUndefined();
    expect(result.row).toMatchObject({
      title: 'Kenya Gazette Vol. CXXVII-No. 266',
      issueNumber: 266,
      gazetteDate: '2025-12-24',
      issueType: 'weekly',
      isSupplement: false,
      pdfUrl:
        'https://new.kenyalaw.org/akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24/source.pdf',
      sourcePageUrl:
        'https://new.kenyalaw.org/akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24',
    });
  });

  it('sets isSupplement to true when passed to parseGazetteRow', () => {
    const result = parseGazetteRow(validRaw, 'https://new.kenyalaw.org', true);
    expect(result.error).toBeUndefined();
    expect(result.row?.isSupplement).toBe(true);
  });

  it('parses a special issue correctly', () => {
    const raw: RawGazetteRow = {
      ...validRaw,
      titleText: 'Kenya Gazette Vol. CXXVII-No. 265',
      relativeHref: '/akn/ke/officialGazette/2025-12-23/265/eng@2025-12-23',
      issueTypeText: 'Special Issue',
      issueNumberText: '265',
    };
    const result = parseGazetteRow(raw, 'https://new.kenyalaw.org');
    expect(result.error).toBeUndefined();
    expect(result.row?.issueType).toBe('special');
    expect(result.row?.issueNumber).toBe(265);
    expect(result.row?.gazetteDate).toBe('2025-12-23');
  });

  it('returns an error for an unrecognised href pattern', () => {
    const raw: RawGazetteRow = {
      ...validRaw,
      relativeHref: '/some/other/path',
    };
    const result = parseGazetteRow(raw, 'https://new.kenyalaw.org');
    expect(result.row).toBeUndefined();
    expect(result.error).toMatch(/could not parse AKN path/);
  });

  it('returns an error for an empty title', () => {
    const raw: RawGazetteRow = {
      ...validRaw,
      titleText: '   ', // whitespace-only
    };
    const result = parseGazetteRow(raw, 'https://new.kenyalaw.org');
    expect(result.row).toBeUndefined();
    expect(result.error).toBeTruthy();
  });

  it('correctly constructs the PDF URL from the AKN detail URL', () => {
    const result = parseGazetteRow(validRaw, 'https://new.kenyalaw.org');
    expect(result.row?.pdfUrl).toBe(
      'https://new.kenyalaw.org/akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24/source.pdf',
    );
  });

  it('handles "special issue" (case-insensitive / trailing whitespace)', () => {
    const raw: RawGazetteRow = {
      ...validRaw,
      issueTypeText: '  Special Issue  ',
    };
    const result = parseGazetteRow(raw, 'https://new.kenyalaw.org');
    expect(result.row?.issueType).toBe('special');
  });

  it('treats any non-"Special Issue" label as weekly', () => {
    const raw: RawGazetteRow = { ...validRaw, issueTypeText: 'Weekly' };
    const result = parseGazetteRow(raw, 'https://new.kenyalaw.org');
    expect(result.row?.issueType).toBe('weekly');
  });
});

// ─── deriveBackfillYears ────────────────────────────────────────────────────

describe('deriveBackfillYears', () => {
  it('returns correct years for a date in the second half of the calendar year (post-June)', () => {
    // 2026-07-22: month=7 ≥ 7, so currentFyStartYear = 2026 (FY 2026/2027 just began)
    // prior 2 FYs = FY 2025/2026 (start 2025), FY 2024/2025 (start 2024)
    // → earliestFyStartYear = 2024; calendar years 2024..2026 + end year 2027
    const years = deriveBackfillYears(new Date('2026-07-22'), 2);
    expect(years).toContain(2024);
    expect(years).toContain(2025);
    expect(years).toContain(2026);
    // Should also include the FY end year (2027) for forward running
    expect(years).toContain(2027);
    // 2023 is outside the 3-FY window
    expect(years).not.toContain(2023);
  });

  it('returns correct years for a date in the first half of the calendar year (pre-July)', () => {
    // 2026-03-15: current FY = 2025/2026 (started July 2025, ends June 2026)
    // prior 2 FYs = 2024/2025, 2023/2024
    const years = deriveBackfillYears(new Date('2026-03-15'), 2);
    expect(years).toContain(2023);
    expect(years).toContain(2024);
    expect(years).toContain(2025);
    expect(years).toContain(2026);
  });

  it('returns years in ascending order', () => {
    const years = deriveBackfillYears(new Date('2026-07-22'), 2);
    const sorted = [...years].sort((a, b) => a - b);
    expect(years).toEqual(sorted);
  });

  it('does not include duplicate years', () => {
    const years = deriveBackfillYears(new Date('2026-07-22'), 2);
    expect(years.length).toBe(new Set(years).size);
  });
});

// ─── download helpers ────────────────────────────────────────────────────────

describe('slugifyGazetteIssue', () => {
  it('produces a stable, date-and-number based slug', () => {
    const row: ScrapedGazetteRow = {
      title: 'Kenya Gazette Vol. CXXVII-No. 266',
      issueNumber: 266,
      gazetteDate: '2025-12-24',
      issueType: 'weekly',
      isSupplement: false,
      pdfUrl: 'https://example.com/source.pdf',
      sourcePageUrl: 'https://example.com/page',
    };
    expect(slugifyGazetteIssue(row)).toBe('2025-12-24-issue-266');
  });
});

describe('buildStoragePath', () => {
  it('builds a path under gazette/{year}/', () => {
    const row: ScrapedGazetteRow = {
      title: 'Kenya Gazette Vol. CXXVII-No. 266',
      issueNumber: 266,
      gazetteDate: '2025-12-24',
      issueType: 'special',
      isSupplement: false,
      pdfUrl: 'https://example.com/source.pdf',
      sourcePageUrl: 'https://example.com/page',
    };
    const p = buildStoragePath('/storage', row);
    expect(p).toBe('/storage/gazette/2025/2025-12-24-issue-266.pdf');
  });
});

// ─── downloadPdf ────────────────────────────────────────────────────────────

import { downloadPdf } from '../download.js';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
}));

describe('downloadPdf', () => {
  const mockRow: ScrapedGazetteRow = {
    title: 'Kenya Gazette Vol. CXXVII-No. 1',
    issueNumber: 1,
    gazetteDate: '2025-01-03',
    issueType: 'weekly',
    isSupplement: false,
    pdfUrl:
      'https://new.kenyalaw.org/akn/ke/officialGazette/2025-01-03/1/eng@2025-01-03/source.pdf',
    sourcePageUrl:
      'https://new.kenyalaw.org/akn/ke/officialGazette/2025-01-03/1/eng@2025-01-03',
  };

  it('rejects responses missing the %PDF- header', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () =>
        Promise.resolve(
          new TextEncoder().encode('<html><body>Not a PDF</body></html>'),
        ),
    });
    await expect(downloadPdf(mockRow, '/storage')).rejects.toThrow(
      /missing %PDF- header/,
    );
  });

  it('downloads and hashes a valid PDF', async () => {
    const pdfContent = '%PDF-1.4\n%gazette-mock-content';
    const expectedHash = createHash('sha256').update(pdfContent).digest('hex');

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(pdfContent)),
    });

    const result = await downloadPdf(mockRow, '/storage');
    expect(result.contentHash).toBe(expectedHash);
    expect(result.byteLength).toBe(pdfContent.length);
    expect(fs.writeFile).toHaveBeenCalled();
    expect(result.filePath).toBe(
      '/storage/gazette/2025/2025-01-03-issue-1.pdf',
    );
  });

  it('rejects a non-OK HTTP response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });
    await expect(downloadPdf(mockRow, '/storage')).rejects.toThrow(/404/);
  });
});

// ─── Live scrape test (gated) ────────────────────────────────────────────────

describe('Gazette Live Scrape Test', () => {
  it.runIf(process.env.GAZETTE_LIVE_SCRAPE_TEST === '1')(
    'can load the live 2025 gazette listing and parse at least one row',
    async () => {
      const { chromium } = await import('playwright');
      const { scrapeYear } = await import('../scrape.js');

      const browser = await chromium.launch({ headless: true });
      try {
        const page = await browser.newPage();
        const result = await scrapeYear(page, 2025);

        // Should scrape a large number of issues without catastrophic errors
        expect(result.rows.length).toBeGreaterThan(100);

        // Spot-check the first row
        const first = result.rows[0];
        expect(first?.title).toMatch(/Kenya Gazette/i);
        expect(first?.gazetteDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(first?.issueNumber).toBeGreaterThan(0);
        expect(['special', 'weekly']).toContain(first?.issueType);
        expect(first?.pdfUrl).toContain('/source.pdf');
        expect(first?.sourcePageUrl).toContain('new.kenyalaw.org');

        // Error rate should be very low for a well-structured page
        expect(result.errors.length).toBeLessThan(10);
      } finally {
        await browser.close();
      }
    },
    90_000, // 90 second timeout for live test
  );
});
