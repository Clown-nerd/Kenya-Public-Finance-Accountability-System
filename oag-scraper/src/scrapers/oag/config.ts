/**
 * Configuration for the OAG (Office of the Auditor-General, Kenya) scraper.
 *
 * The OAG site (oagkenya.go.ke) organises audit reports as:
 *
 *   Financial Audit Reports
 *     -> National Government
 *          -> [entity_type landing page, e.g. "Ministries, Departments and Agencies"]
 *               -> [financial year page, e.g. "2024/2025"]
 *                    -> individual report rows (title + direct PDF link)
 *
 * Each financial-year page lists CONSOLIDATED reports (one PDF can cover many
 * ministries/entities at once) -- there is no one-PDF-per-ministry structure.
 * Per-ministry attribution happens later, in Layer 3 (AI extraction reads the
 * PDF contents). This scraper only needs to detect and download the PDFs and
 * record where they came from.
 *
 * entity_type landing pages are hardcoded below because the site's top-level
 * taxonomy (ministries vs funds vs NG-CDF vs state corporations, etc.) rarely
 * changes. Financial-year sub-pages ARE discovered dynamically per category,
 * so a new financial year appearing on the site is picked up automatically
 * without a code change.
 *
 * NOTE: verified against the live site on 2026-07-22. If OAG restructures
 * their site, `entityTypeLandingPage` selectors and paths below are the first
 * thing to check.
 */

export const OAG_BASE_URL = 'https://www.oagkenya.go.ke';

export type OagEntityType =
  | 'ministries_departments_agencies'
  | 'national_government_funds'
  | 'ng_cdf'
  | 'state_corporations_sagas'
  | 'universities'
  | 'tvets_polytechnics'
  | 'political_parties'
  | 'schools'
  | 'county_governments';

export interface OagCategoryConfig {
  entityType: OagEntityType;
  /** Human-readable label, stored alongside the report for reference/debugging. */
  label: string;
  /** Path (relative to OAG_BASE_URL) of the landing page that lists FY sub-pages. */
  landingPath: string;
}

export const OAG_CATEGORIES: readonly OagCategoryConfig[] = [
  {
    entityType: 'ministries_departments_agencies',
    label: 'Ministries, Departments and Agencies',
    landingPath: '/ministries-departments-and-agencies',
  },
  {
    entityType: 'national_government_funds',
    label: 'National Government Funds',
    landingPath: '/national-funds-audit-reports',
  },
  {
    entityType: 'ng_cdf',
    label: 'NG-CDF',
    landingPath: '/cdf-audit-reports',
  },
  {
    entityType: 'state_corporations_sagas',
    label: 'State Corporations and SAGAs',
    landingPath: '/state-corporations-and-sagas-audit-reports',
  },
  {
    entityType: 'universities',
    label: 'Universities and Universities Enterprises',
    landingPath: '/universities',
  },
  {
    entityType: 'tvets_polytechnics',
    label: 'TVETs and National Polytechnics',
    landingPath: '/tvets-and-national-polytechnics',
  },
  {
    entityType: 'political_parties',
    label: 'Political Parties',
    landingPath: '/political-parties-audit-reports',
  },
  {
    entityType: 'schools',
    label: 'Schools',
    landingPath: '/schools',
  },
  {
    entityType: 'county_governments',
    label: 'County Governments',
    landingPath: '/county-governments-reports',
  },
] as const;

export const OAG_SCRAPER_CONFIG = {
  /** Polite delay between page navigations, in ms. Don't hammer a government site. */
  navigationDelayMs: 1500,
  /** Playwright navigation timeout, in ms. */
  navigationTimeoutMs: 30_000,
  /** Where downloaded PDFs are written, relative to the configured storage root. */
  storageSubdir: 'oag',
  /** Max retries for a single page navigation before giving up on that page. */
  maxRetriesPerPage: 2,
};
