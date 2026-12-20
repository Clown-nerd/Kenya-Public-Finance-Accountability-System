export const PPRA_BASE_URL = 'https://tenders.go.ke';

export interface PpraScraperConfig {
  maxRetriesPerPage: number;
  navigationTimeoutMs: number;
  navigationDelayMs: number;
  userAgent: string;
}

const envDelay = Number(process.env['SCRAPER_DELAY_MS'] ?? 2000);
const envRetries = Number(process.env['SCRAPER_MAX_RETRIES'] ?? 3);

if (!Number.isInteger(envDelay) || envDelay < 0) {
  throw new Error('SCRAPER_DELAY_MS must be a non-negative integer');
}
if (!Number.isInteger(envRetries) || envRetries < 0 || envRetries > 10) {
  throw new Error('SCRAPER_MAX_RETRIES must be an integer from 0 to 10');
}

export const PPRA_SCRAPER_CONFIG: PpraScraperConfig = {
  maxRetriesPerPage: envRetries,
  navigationTimeoutMs: 30000,
  navigationDelayMs: envDelay,
  userAgent:
    process.env['SCRAPER_USER_AGENT'] ??
    'KPFAS public-finance research scraper (+https://github.com/Clown-nerd/Kenya-Public-Finance-Accountability-System)',
};
