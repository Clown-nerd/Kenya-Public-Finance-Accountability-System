export { OAG_BASE_URL, OAG_CATEGORIES, OAG_SCRAPER_CONFIG } from './config.js';
export type { OagCategoryConfig, OagEntityType } from './config.js';

export {
  discoverFinancialYearPages,
  scrapeCategory,
  scrapeReportsFromFyPage,
} from './scrape.js';
export type { CategoryScrapeResult, DiscoveredFyPage } from './scrape.js';

export { buildStoragePath, downloadPdf, slugify } from './download.js';
export type { DownloadedFile } from './download.js';

export {
  findExistingSourceUrls,
  insertAuditReport,
  writeAuditLogEntry,
} from './persist.js';
export type { AuditReportInsert } from './persist.js';

export { runOagScraper } from './run.js';
export type { RunOagScraperOptions } from './run.js';

export {
  ProcessedReportSchema,
  ScrapedReportRowSchema,
  ScrapeStatusSchema,
} from './types.js';
export type {
  ProcessedReport,
  ScrapedReportRow,
  ScrapeRunSummary,
  ScrapeStatus,
} from './types.js';
