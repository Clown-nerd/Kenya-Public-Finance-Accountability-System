/**
 * Configuration for the COB (Office of the Controller of Budget, Kenya) scraper.
 *
 * The COB site (cob.go.ke) organises audit reports as:
 *
 *   National Government Budget Implementation Review Reports
 *   County Governments Budget Implementation Review Reports
 *
 * NOTE: verified against the live site on 2026-07-22.
 */

export const COB_BASE_URL = 'https://cob.go.ke';

export type CobGovernmentLevel = 'national' | 'county';

export interface CobCategoryConfig {
  governmentLevel: CobGovernmentLevel;
  /** Human-readable label, stored alongside the report for reference/debugging. */
  label: string;
  /** Path (relative to COB_BASE_URL) of the landing page that lists the paginated reports. */
  landingPath: string;
}

export const COB_CATEGORIES: readonly CobCategoryConfig[] = [
  {
    governmentLevel: 'national',
    label: 'National Government',
    landingPath:
      '/publications/national-government-budget-implementation-review-reports/',
  },
  {
    governmentLevel: 'county',
    label: 'County Governments',
    landingPath:
      '/reports/consolidated-county-budget-implementation-review-reports/',
  },
] as const;

export const COB_SCRAPER_CONFIG = {
  /** Polite delay between page navigations, in ms. */
  navigationDelayMs: 1500,
  /** Playwright navigation timeout, in ms. */
  navigationTimeoutMs: 30_000,
  /** Where downloaded PDFs are written, relative to the configured storage root. */
  storageSubdir: 'cob',
  /** Max retries for a single page navigation before giving up on that page. */
  maxRetriesPerPage: 2,
};
