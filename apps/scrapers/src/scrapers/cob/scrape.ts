/**
 * Verified against the live site on 2026-07-22:
 * (a) The reports are rendered in the DOM upfront under the "All" tab view.
 * (b) Pagination is server-rendered via URLs (e.g. `?cp_national-government=2`).
 * (c) The download link is hidden in an `onclick` attribute of `a.wpdm-download-link`.
 */

import type { Page } from 'playwright';
import {
  COB_BASE_URL,
  COB_SCRAPER_CONFIG,
  type CobCategoryConfig,
} from './config.js';
import {
  ScrapedCobReportRowSchema,
  type ScrapedCobReportRow,
} from './types.js';

export interface CategoryScrapeResult {
  category: CobCategoryConfig;
  rows: ScrapedCobReportRow[];
  /** Non-fatal problems encountered while scraping this category. */
  errors: Array<{ context: string; message: string }>;
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function gotoWithRetry(page: Page, url: string): Promise<void> {
  let lastError: unknown;
  for (
    let attempt = 0;
    attempt <= COB_SCRAPER_CONFIG.maxRetriesPerPage;
    attempt++
  ) {
    try {
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: COB_SCRAPER_CONFIG.navigationTimeoutMs,
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < COB_SCRAPER_CONFIG.maxRetriesPerPage) {
        await delay(COB_SCRAPER_CONFIG.navigationDelayMs);
      }
    }
  }
  throw new Error(
    `Failed to load ${url} after ${COB_SCRAPER_CONFIG.maxRetriesPerPage + 1} attempts: ${String(lastError)}`,
  );
}

export interface RawCobItem {
  title: string;
  onclickAttr: string;
}

/** Pure extraction logic outside of page.$$eval for testability. */
export function parseCobReportTitle(title: string): {
  financialYearLabel: string;
  quarterLabel: string;
} {
  const fyMatch = title.match(/FY\s*(\d{4})[/-](\d{2,4})/i);
  let financialYearLabel = 'Unknown';
  if (fyMatch) {
    const startYear = fyMatch[1];
    let endYear = fyMatch[2];
    if (endYear.length === 2) {
      endYear = startYear.substring(0, 2) + endYear;
    }
    financialYearLabel = `${startYear}/${endYear}`;
  }

  const t = title.toLowerCase();
  let quarterLabel = 'Annual';
  if (
    t.includes('first three months') ||
    t.includes('first quarter') ||
    t.includes('q1')
  ) {
    quarterLabel = 'Q1';
  } else if (
    t.includes('first six months') ||
    t.includes('half year') ||
    t.includes('first half') ||
    t.includes('q2')
  ) {
    quarterLabel = 'Q2';
  } else if (
    t.includes('first nine months') ||
    t.includes('third quarter') ||
    t.includes('q3')
  ) {
    quarterLabel = 'Q3';
  } else if (
    t.includes('annual') ||
    (!t.includes('first') &&
      !t.includes('half') &&
      !t.includes('q1') &&
      !t.includes('q2') &&
      !t.includes('q3'))
  ) {
    quarterLabel = 'Annual';
  }

  return { financialYearLabel, quarterLabel };
}

export function extractDownloadUrlFromOnclick(
  onclickAttr: string,
): string | null {
  const urlMatch = onclickAttr.match(/location\.href='([^']+)'/);
  return urlMatch ? urlMatch[1] : null;
}

export async function scrapeReportsFromCobPage(
  page: Page,
  url: string,
): Promise<{ rawItems: RawCobItem[]; nextPageUrl?: string }> {
  await gotoWithRetry(page, url);

  const rawItems = await page.$$eval('.wpdm-download-link', (els) => {
    return els.map((el) => {
      const container = el.closest('.media-body');
      const title = container
        ? container.querySelector('.ptitle')?.textContent?.trim() || ''
        : '';
      const onclickAttr = el.getAttribute('onclick') || '';
      return { title, onclickAttr };
    });
  });

  const nextPageUrl = await page
    .$$eval('.pagination .next', (els) => {
      const a = els[0] as HTMLAnchorElement;
      return a ? a.href : undefined;
    })
    .catch(() => undefined);

  return { rawItems, nextPageUrl };
}

export async function scrapeCategory(
  page: Page,
  category: CobCategoryConfig,
): Promise<CategoryScrapeResult> {
  const result: CategoryScrapeResult = { category, rows: [], errors: [] };

  let currentUrl: string | undefined = new URL(
    category.landingPath,
    COB_BASE_URL,
  ).toString();

  while (currentUrl) {
    let pageResult;
    try {
      pageResult = await scrapeReportsFromCobPage(page, currentUrl);
    } catch (err) {
      result.errors.push({
        context: `scrape ${currentUrl}`,
        message: String(err),
      });
      break;
    }

    const { rawItems, nextPageUrl } = pageResult;

    for (const raw of rawItems) {
      const pdfUrl = extractDownloadUrlFromOnclick(raw.onclickAttr);
      if (!pdfUrl) {
        result.errors.push({
          context: `extract URL for "${raw.title}"`,
          message: 'Could not find location.href in onclick',
        });
        continue;
      }

      const { financialYearLabel, quarterLabel } = parseCobReportTitle(
        raw.title,
      );

      const parsed = ScrapedCobReportRowSchema.safeParse({
        title: raw.title,
        pdfUrl,
        governmentLevel: category.governmentLevel,
        financialYearLabel,
        quarterLabel,
        sourcePageUrl: currentUrl,
      });

      if (parsed.success) {
        result.rows.push(parsed.data);
      } else {
        result.errors.push({
          context: `validate row "${raw.title}" on ${currentUrl}`,
          message: parsed.error.message,
        });
      }
    }

    currentUrl = nextPageUrl;
    if (currentUrl) {
      await delay(COB_SCRAPER_CONFIG.navigationDelayMs);
    }
  }

  return result;
}
