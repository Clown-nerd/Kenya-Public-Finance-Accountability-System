/**
 * Verified against the live site on 2026-07-22:
 *
 * (a) https://new.kenyalaw.org/gazettes/{year} is server-rendered with all
 *     issues for that year in a single HTML response -- no pagination observed
 *     (254 issues rendered for 2025 in one fetch).
 * (b) Each issue row is a <tr> in a <table> with the following cells:
 *       td.cell-title > a  : title text + relative href
 *       td (no class)      : "Special Issue" (or empty = Weekly Issue)
 *       td (no class)      : issue number (integer string)
 *       td.cell-date       : date text, e.g. "24 December 2025"
 * (c) The Supplement flag is resolved by querying
 *     new.kenyalaw.org/gazettes/{year}?type=supplements on the same page instance
 *     to extract all supplement issue relative hrefs into a Set, then matching
 *     each row from the main listing against this Set during scrapeYear().
 * (d) The PDF is at the issue detail URL + "/source.pdf", served from
 *     new.kenyalaw.org.
 */

import type { Page } from 'playwright';
import { GAZETTE_BASE_URL, GAZETTE_SCRAPER_CONFIG } from './config.js';
import { ScrapedGazetteRowSchema, type ScrapedGazetteRow } from './types.js';

export interface YearScrapeResult {
  year: number;
  rows: ScrapedGazetteRow[];
  /** Non-fatal problems encountered while scraping this year's listing page. */
  errors: Array<{ context: string; message: string }>;
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Navigate to a URL, retrying a couple of times on transient failure.
 * Throws only after all retries are exhausted -- callers decide whether
 * that should abort the whole year or just be recorded as an error.
 */
export async function gotoWithRetry(page: Page, url: string): Promise<void> {
  let lastError: unknown;
  for (
    let attempt = 0;
    attempt <= GAZETTE_SCRAPER_CONFIG.maxRetriesPerPage;
    attempt++
  ) {
    try {
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: GAZETTE_SCRAPER_CONFIG.navigationTimeoutMs,
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < GAZETTE_SCRAPER_CONFIG.maxRetriesPerPage) {
        await delay(GAZETTE_SCRAPER_CONFIG.navigationDelayMs);
      }
    }
  }
  throw new Error(
    `Failed to load ${url} after ${GAZETTE_SCRAPER_CONFIG.maxRetriesPerPage + 1} attempts: ${String(lastError)}`,
  );
}

/**
 * Minimal serializable snapshot of a listing row, safe to pass out of the
 * browser context (no DOM node references).
 */
export interface RawGazetteRow {
  /** Link text, e.g. "Kenya Gazette Vol. CXXVII-No. 266" */
  titleText: string;
  /** Relative href from the anchor, e.g. "/akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24" */
  relativeHref: string;
  /** Content of the second <td> (no class): "Special Issue" or "" */
  issueTypeText: string;
  /** Content of the third <td> (no class): issue number as string */
  issueNumberText: string;
}

/**
 * Pure extraction logic, deliberately kept outside page.$$eval so it can
 * be unit-tested without a browser.
 *
 * Parses a single RawGazetteRow into a validated ScrapedGazetteRow.
 * Returns null (with an error message) if the row cannot be parsed.
 */
export function parseGazetteRow(
  raw: RawGazetteRow,
  baseUrl: string = GAZETTE_BASE_URL,
  isSupplement: boolean = false,
):
  | { row: ScrapedGazetteRow; error?: undefined }
  | { row?: undefined; error: string } {
  // Extract date + issue number from the AKN URL path:
  // /akn/ke/officialGazette/2025-12-24/266/eng@2025-12-24
  const aknPathMatch = raw.relativeHref.match(
    /\/akn\/ke\/officialGazette\/(\d{4}-\d{2}-\d{2})\/(\d+)\/eng@(\d{4}-\d{2}-\d{2})/,
  );
  if (!aknPathMatch) {
    return {
      error: `could not parse AKN path from href "${raw.relativeHref}"`,
    };
  }

  const gazetteDate = aknPathMatch[1]!;
  const issueNumberRaw = aknPathMatch[2]!;
  const issueNumber = parseInt(issueNumberRaw, 10);

  if (isNaN(issueNumber) || issueNumber <= 0) {
    return {
      error: `invalid issue number "${issueNumberRaw}" in href "${raw.relativeHref}"`,
    };
  }

  const sourcePageUrl = `${baseUrl}${raw.relativeHref}`;
  const pdfUrl = `${sourcePageUrl}/source.pdf`;

  const issueTypeText = raw.issueTypeText.trim().toLowerCase();
  const issueType: 'special' | 'weekly' =
    issueTypeText === 'special issue' ? 'special' : 'weekly';

  const parsed = ScrapedGazetteRowSchema.safeParse({
    title: raw.titleText,
    issueNumber,
    gazetteDate,
    issueType,
    isSupplement,
    pdfUrl,
    sourcePageUrl,
  });

  if (parsed.success) {
    return { row: parsed.data };
  }
  return { error: parsed.error.message };
}

/**
 * Extract all raw issue rows from the current page's DOM.
 * Returns a flat array of RawGazetteRow -- one per non-header, non-group <tr>.
 *
 * Table structure:
 *   <tr class="">           ← month-group row, td has class="cell-group"
 *   <tr class="">           ← issue rows (td.cell-title has the link)
 *
 * We skip any row whose first <td> has class "cell-group" (it's a month header).
 */
export async function extractRawRowsFromPage(
  page: Page,
): Promise<RawGazetteRow[]> {
  return page.$$eval('table.doc-table tbody tr, table.doc-table tr', (trs) => {
    const results: Array<{
      titleText: string;
      relativeHref: string;
      issueTypeText: string;
      issueNumberText: string;
    }> = [];

    for (const tr of trs) {
      const cells = Array.from(tr.querySelectorAll('td'));

      // Skip month-group header rows (first td has class "cell-group")
      if (cells.length === 0) continue;
      const firstCell = cells[0];
      if (!firstCell) continue;
      if (firstCell.classList.contains('cell-group')) continue;

      // The title cell must contain an anchor with a relative /akn/ href
      const titleCell = tr.querySelector('td.cell-title');
      if (!titleCell) continue;
      const anchor = titleCell.querySelector('a');
      if (!anchor) continue;

      const titleText = anchor.textContent?.trim() ?? '';
      // Use getAttribute to get the raw relative path, not the browser-absolutised href
      const relativeHref = anchor.getAttribute('href') ?? '';
      if (!relativeHref.startsWith('/akn/ke/officialGazette/')) continue;

      // Remaining cells (no class): issueTypeText, issueNumberText
      // We find the two <td>s that are NOT td.cell-title and NOT td.cell-date
      const otherCells = cells.filter(
        (td) =>
          !td.classList.contains('cell-title') &&
          !td.classList.contains('cell-date'),
      );

      const issueTypeText = otherCells[0]?.textContent?.trim() ?? '';
      const issueNumberText = otherCells[1]?.textContent?.trim() ?? '';

      results.push({ titleText, relativeHref, issueTypeText, issueNumberText });
    }

    return results;
  });
}

/**
 * Full scrape of one calendar year's gazette listing page.
 * Loads the page, extracts all rows, validates each, and returns them.
 * Per-row errors are collected rather than thrown.
 */
export async function scrapeYear(
  page: Page,
  year: number,
): Promise<YearScrapeResult> {
  const result: YearScrapeResult = { year, rows: [], errors: [] };
  const url = `${GAZETTE_BASE_URL}/gazettes/${year}`;
  const supplementUrl = `${GAZETTE_BASE_URL}/gazettes/${year}?type=supplements`;

  const supplementHrefs = new Set<string>();

  // First, query the supplements view on the same page instance to identify supplement rows
  try {
    await gotoWithRetry(page, supplementUrl);
    const rawSupplements = await extractRawRowsFromPage(page);
    for (const s of rawSupplements) {
      if (s.relativeHref) {
        supplementHrefs.add(s.relativeHref);
      }
    }
  } catch (err) {
    result.errors.push({
      context: `load supplements view ${supplementUrl}`,
      message: String(err),
    });
  }

  // Then, load the full year listing
  try {
    await gotoWithRetry(page, url);
  } catch (err) {
    result.errors.push({ context: `load ${url}`, message: String(err) });
    return result;
  }

  let rawRows: RawGazetteRow[];
  try {
    rawRows = await extractRawRowsFromPage(page);
  } catch (err) {
    result.errors.push({
      context: `extract rows from ${url}`,
      message: String(err),
    });
    return result;
  }

  for (const raw of rawRows) {
    const isSupplement = supplementHrefs.has(raw.relativeHref);
    const parsed = parseGazetteRow(raw, GAZETTE_BASE_URL, isSupplement);
    if (parsed.row) {
      result.rows.push(parsed.row);
    } else {
      result.errors.push({
        context: `parse row "${raw.titleText}" on ${url}`,
        message: parsed.error,
      });
    }
  }

  return result;
}
