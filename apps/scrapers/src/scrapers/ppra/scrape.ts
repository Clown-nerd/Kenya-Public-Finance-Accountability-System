/**
 * Verified against the live site on 2026-07-22:
 * (a) The PPRA contracts portal is a Vue SPA.
 * (b) The data is populated via a JSON API endpoint: /api/get/all/published-contracts
 * (c) This implementation follows Branch A (Usable JSON API) and bypasses Playwright/DOM scraping.
 */

import { PPRA_BASE_URL, PPRA_SCRAPER_CONFIG } from './config.js';
import { ScrapedProcurementRowSchema, type ScrapedProcurementRow } from './types.js';

export interface PpraScrapeResult {
  rows: ScrapedProcurementRow[];
  /** Non-fatal problems encountered while scraping */
  errors: Array<{ context: string; message: string }>;
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= PPRA_SCRAPER_CONFIG.maxRetriesPerPage; attempt++) {
    try {
      const response = await fetch(url, init);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < PPRA_SCRAPER_CONFIG.maxRetriesPerPage) {
        await delay(PPRA_SCRAPER_CONFIG.navigationDelayMs);
      }
    }
  }
  throw new Error(
    `Failed to fetch ${url} after ${PPRA_SCRAPER_CONFIG.maxRetriesPerPage + 1} attempts: ${String(lastError)}`,
  );
}

/**
 * Pure extraction logic outside of fetch wrapper for testability.
 */
export function extractRowFromApiItem(item: any): ScrapedProcurementRow | null {
  const ppra_reference = item.contract_number;
  const ministry_id = item.pe_id;
  const supplier_name = item.supplier?.name;
  const contract_value = item.amount;
  const award_date = item.award_date ? new Date(item.award_date) : undefined;

  const parsed = ScrapedProcurementRowSchema.safeParse({
    ppra_reference,
    ministry_id,
    supplier_name,
    contract_value,
    award_date,
  });

  if (parsed.success) {
    return parsed.data;
  } else {
    throw new Error(parsed.error.message);
  }
}

export async function fetchPpraContractsPage(pageNumber: number, perPage: number = 100): Promise<{ rawItems: any[], nextPageUrl?: string, totalPages: number }> {
  const url = `${PPRA_BASE_URL}/api/get/all/published-contracts?perpage=${perPage}&page=${pageNumber}`;
  const response = await fetchWithRetry(url, {
    headers: {
      'Accept': 'application/json',
      'X-Requested-With': 'XMLHttpRequest'
    }
  });

  const data = await response.json();
  const rawItems = data.data || [];
  const nextPageUrl = data.next_page_url;
  const totalPages = data.last_page;

  return { rawItems, nextPageUrl, totalPages };
}

export async function runPpraScraper(maxPages?: number): Promise<PpraScrapeResult> {
  const result: PpraScrapeResult = { rows: [], errors: [] };
  let currentPage = 1;
  let hasNext = true;

  while (hasNext) {
    if (maxPages && currentPage > maxPages) {
      break;
    }

    try {
      const { rawItems, nextPageUrl } = await fetchPpraContractsPage(currentPage);
      
      for (const raw of rawItems) {
        try {
          const row = extractRowFromApiItem(raw);
          if (row) {
            result.rows.push(row);
          }
        } catch (err) {
          result.errors.push({
            context: `validate row "${raw.contract_number}" on page ${currentPage}`,
            message: String(err instanceof Error ? err.message : err),
          });
        }
      }

      hasNext = !!nextPageUrl;
      currentPage++;
      
      if (hasNext) {
        await delay(PPRA_SCRAPER_CONFIG.navigationDelayMs);
      }
    } catch (err) {
      result.errors.push({ context: `fetch page ${currentPage}`, message: String(err instanceof Error ? err.message : err) });
      break; 
    }
  }

  return result;
}
