import type { Page } from 'playwright';
import {
  OAG_BASE_URL,
  OAG_SCRAPER_CONFIG,
  type OagCategoryConfig,
} from './config.js';
import { ScrapedReportRowSchema, type ScrapedReportRow } from './types.js';

/** Matches FY sub-page URL slugs like "/2024-2025-ministries-...-reports". */
const FY_SLUG_PATTERN = /\/(\d{4})-(\d{4})-/;

export interface DiscoveredFyPage {
  url: string;
  financialYearLabel: string;
}

export interface CategoryScrapeResult {
  category: OagCategoryConfig;
  rows: ScrapedReportRow[];
  /** Non-fatal problems encountered while scraping this category (bad row, one FY page down, etc). */
  errors: Array<{ context: string; message: string }>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Navigate to a URL, retrying a couple of times on transient failure.
 * Throws only after all retries are exhausted -- callers decide whether
 * that should abort the whole category or just be recorded as an error.
 */
export async function gotoWithRetry(page: Page, url: string): Promise<void> {
  let lastError: unknown;
  for (
    let attempt = 0;
    attempt <= OAG_SCRAPER_CONFIG.maxRetriesPerPage;
    attempt++
  ) {
    try {
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: OAG_SCRAPER_CONFIG.navigationTimeoutMs,
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < OAG_SCRAPER_CONFIG.maxRetriesPerPage) {
        await delay(OAG_SCRAPER_CONFIG.navigationDelayMs);
      }
    }
  }
  throw new Error(
    `Failed to load ${url} after ${OAG_SCRAPER_CONFIG.maxRetriesPerPage + 1} attempts: ${String(lastError)}`,
  );
}

/**
 * From a category landing page, find every financial-year sub-page.
 * Relies on OAG's URL slug convention (e.g. "/2024-2025-...-reports") rather
 * than CSS classes or link text, since that convention has stayed constant
 * across FYs 2016/17 through 2024/25 even as page markup/wording changed.
 */
export async function discoverFinancialYearPages(
  page: Page,
  category: OagCategoryConfig,
): Promise<DiscoveredFyPage[]> {
  const landingUrl = new URL(category.landingPath, OAG_BASE_URL).toString();
  await gotoWithRetry(page, landingUrl);

  const hrefs = await page.$$eval('a[href]', (anchors) =>
    anchors.map((a) => (a as HTMLAnchorElement).href),
  );

  const baseHostname = new URL(OAG_BASE_URL).hostname;
  const seen = new Set<string>();
  const fyPages: DiscoveredFyPage[] = [];

  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      continue; // skip malformed hrefs (mailto:, tel:, javascript:void(0), etc.)
    }
    if (url.hostname !== baseHostname) continue;

    const match = FY_SLUG_PATTERN.exec(url.pathname);
    if (!match) continue;
    const startYear = match[1];
    const endYear = match[2];
    if (!startYear || !endYear) continue;

    const normalizedUrl = `${url.origin}${url.pathname}`;
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);

    fyPages.push({
      url: normalizedUrl,
      financialYearLabel: `${startYear}/${endYear}`,
    });
  }

  return fyPages;
}

export interface RawReportRow {
  title: string;
  pdfUrl: string;
}

/** Minimal, serializable snapshot of a <tr>'s contents, safe to pass out of browser context. */
export interface TableRowData {
  anchors: Array<{ href: string; text: string }>;
  firstCellText: string;
}

/**
 * Pure extraction logic, deliberately kept outside of page.$$eval so it can
 * be unit tested without a browser. OAG's WordPress Download Manager tables
 * put the report title in one cell/anchor and a "Download" anchor pointing
 * at the same (or an equivalent) PDF in another; this picks the PDF link and
 * the best available title text for a single row.
 */
export function extractReportRowFromTableRow(
  row: TableRowData,
): RawReportRow | null {
  const pdfAnchor = row.anchors.find((a) =>
    a.href.toLowerCase().split('#')[0]?.endsWith('.pdf'),
  );
  if (!pdfAnchor) return null;

  const pdfUrl = pdfAnchor.href.split('#')[0] ?? pdfAnchor.href;
  // Prefer an anchor with real descriptive text (rules out things like a bare "Download"
  // link); fall back to the row's first cell, then finally to the pdf anchor's own text.
  const descriptiveAnchor = row.anchors.find((a) => a.text.trim().length > 3);
  const title = (
    descriptiveAnchor?.text ||
    row.firstCellText ||
    pdfAnchor.text
  ).trim();

  if (!title || !pdfUrl) return null;
  return { title, pdfUrl };
}

/**
 * From a single financial-year page, extract every report row that links to
 * a PDF. De-dupes by final PDF URL so a title+download-link pair (common in
 * OAG's tables) doesn't produce two rows for the same report.
 */
export async function scrapeReportsFromFyPage(
  page: Page,
  fyUrl: string,
): Promise<RawReportRow[]> {
  await gotoWithRetry(page, fyUrl);

  const tableRows = await page.$$eval('table tr', (trs) =>
    trs.map((tr) => ({
      anchors: Array.from(tr.querySelectorAll('a[href]')).map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: a.textContent ?? '',
      })),
      firstCellText: tr.querySelector('td')?.textContent ?? '',
    })),
  );

  const uniqueByUrl = new Map<string, RawReportRow>();
  for (const tableRow of tableRows) {
    const extracted = extractReportRowFromTableRow(tableRow);
    if (extracted && !uniqueByUrl.has(extracted.pdfUrl)) {
      uniqueByUrl.set(extracted.pdfUrl, extracted);
    }
  }
  return [...uniqueByUrl.values()];
}

/**
 * Full scrape of one OAG category: discover its financial-year pages, then
 * pull every report row off each. Errors on an individual FY page or row are
 * collected rather than thrown, so one bad page doesn't abort the category.
 */
export async function scrapeCategory(
  page: Page,
  category: OagCategoryConfig,
): Promise<CategoryScrapeResult> {
  const result: CategoryScrapeResult = { category, rows: [], errors: [] };

  let fyPages: DiscoveredFyPage[];
  try {
    fyPages = await discoverFinancialYearPages(page, category);
  } catch (err) {
    result.errors.push({
      context: `discover FY pages for ${category.label}`,
      message: String(err),
    });
    return result;
  }

  for (const fyPage of fyPages) {
    await delay(OAG_SCRAPER_CONFIG.navigationDelayMs);

    let rawRows: RawReportRow[];
    try {
      rawRows = await scrapeReportsFromFyPage(page, fyPage.url);
    } catch (err) {
      result.errors.push({
        context: `scrape ${fyPage.url}`,
        message: String(err),
      });
      continue;
    }

    for (const raw of rawRows) {
      const parsed = ScrapedReportRowSchema.safeParse({
        title: raw.title,
        pdfUrl: raw.pdfUrl,
        entityType: category.entityType,
        entityLabel: category.label,
        financialYearLabel: fyPage.financialYearLabel,
        sourcePageUrl: fyPage.url,
      });
      if (parsed.success) {
        result.rows.push(parsed.data);
      } else {
        result.errors.push({
          context: `validate row "${raw.title}" on ${fyPage.url}`,
          message: parsed.error.message,
        });
      }
    }
  }

  return result;
}
