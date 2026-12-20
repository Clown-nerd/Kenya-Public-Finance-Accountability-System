export const PPRA_BASE_URL = 'https://tenders.go.ke';

export interface PpraScraperConfig {
  maxRetriesPerPage: number;
  navigationTimeoutMs: number;
  navigationDelayMs: number;
}

export const PPRA_SCRAPER_CONFIG: PpraScraperConfig = {
  maxRetriesPerPage: 3,
  navigationTimeoutMs: 30000,
  navigationDelayMs: 2000,
};
