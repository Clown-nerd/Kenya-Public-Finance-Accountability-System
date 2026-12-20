import { chromium } from 'playwright';
import postgres from 'postgres';
import { COB_CATEGORIES, type CobCategoryConfig } from './config.js';
import { downloadPdf } from './download.js';
import {
  findExistingSourceUrls,
  insertCobReport,
  writeAuditLogEntry,
} from './persist.js';
import { scrapeCategory } from './scrape.js';
import type { ScrapeRunSummary } from './types.js';

export interface RunCobScraperOptions {
  sql: postgres.Sql;
  /** Root directory for downloaded PDFs, e.g. "/storage" per the project convention. */
  storageRoot: string;
  /** Restrict the run to specific categories. Defaults to all. */
  categories?: readonly CobCategoryConfig[];
}

export async function runCobScraper(
  options: RunCobScraperOptions,
): Promise<ScrapeRunSummary> {
  const startedAt = new Date();
  const categories = options.categories ?? COB_CATEGORIES;

  const summary: ScrapeRunSummary = {
    startedAt,
    finishedAt: startedAt,
    categoriesScraped: 0,
    categoriesFailed: 0,
    reportsFound: 0,
    reportsDownloaded: 0,
    reportsSkippedDuplicate: 0,
    reportsFailed: 0,
    errors: [],
  };

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();

    for (const category of categories) {
      const categoryResult = await scrapeCategory(page, category);
      summary.reportsFound += categoryResult.rows.length;

      if (categoryResult.errors.length > 0) {
        summary.categoriesFailed += 1;
        summary.errors.push(...categoryResult.errors);
      } else {
        summary.categoriesScraped += 1;
      }

      if (categoryResult.rows.length === 0) continue;

      const existingUrls = await findExistingSourceUrls(
        options.sql,
        categoryResult.rows.map((r) => r.pdfUrl),
      );

      for (const row of categoryResult.rows) {
        if (existingUrls.has(row.pdfUrl)) {
          summary.reportsSkippedDuplicate += 1;
          continue;
        }

        try {
          const downloaded = await downloadPdf(row, options.storageRoot);
          const inserted = await insertCobReport(options.sql, {
            financialYearLabel: row.financialYearLabel,
            sourceUrl: row.pdfUrl,
            rawPdfPath: downloaded.filePath,
            quarterLabel: row.quarterLabel,
            governmentLevel: row.governmentLevel,
            title: row.title,
            contentHash: downloaded.contentHash,
          });
          await writeAuditLogEntry(
            options.sql,
            inserted.id,
            downloaded.contentHash,
          );
          summary.reportsDownloaded += 1;
        } catch (err) {
          summary.reportsFailed += 1;
          summary.errors.push({
            context: `download/persist ${row.pdfUrl}`,
            message: String(err),
          });
        }
      }
    }
  } finally {
    await browser.close();
  }

  summary.finishedAt = new Date();
  return summary;
}
