import { chromium } from 'playwright';
import postgres from 'postgres';
import { rm } from 'node:fs/promises';
import { scraperPolicy } from '../../shared/politeness.js';
import { deriveBackfillYears } from './config.js';
import { downloadPdf } from './download.js';
import {
  findExistingSourceUrls,
  persistGazetteIssueWithLog,
} from './persist.js';
import { delay, scrapeYear } from './scrape.js';
import type { ScrapeRunSummary } from './types.js';

export interface RunGazetteScraperOptions {
  sql: postgres.Sql;
  /** Root directory for downloaded PDFs, e.g. "/storage" per the project convention. */
  storageRoot: string;
  /**
   * Restrict the run to specific calendar years. Defaults to the computed
   * backfill window (current FY + prior 2 FYs per Nick's decision 2026-07-22).
   */
  years?: readonly number[];
}

/**
 * Full Kenya Gazette scrape-and-ingest run: for every year in the configured
 * window, load the yearly listing page, scrape all issue rows, skip any
 * already in gazette_issues (dedup by source_url), download the rest as PDFs,
 * and persist + audit-log each new issue.
 *
 * Designed to be called from a BullMQ job (weekly schedule) -- retry/backoff/
 * dead-letter-queue wiring belongs in that job definition, not here.  This
 * function never throws for a partial failure; individual errors are collected
 * into the returned summary so one bad page or one bad PDF doesn't abort the
 * run.
 */
export async function runGazetteScraper(
  options: RunGazetteScraperOptions,
): Promise<ScrapeRunSummary> {
  const startedAt = new Date();
  const years = options.years ?? deriveBackfillYears();

  const summary: ScrapeRunSummary = {
    startedAt,
    finishedAt: startedAt,
    yearsScraped: 0,
    yearsFailed: 0,
    issuesFound: 0,
    issuesDownloaded: 0,
    issuesSkippedDuplicate: 0,
    issuesFailed: 0,
    errors: [],
  };

  const browser = await chromium.launch({ headless: true });
  try {
    const policy = scraperPolicy({
      delayMs: 1500,
      maxRetries: 2,
      timeoutMs: 30_000,
    });
    const page = await browser.newPage({ userAgent: policy.userAgent });

    for (const year of years) {
      const yearResult = await scrapeYear(page, year);
      summary.issuesFound += yearResult.rows.length;

      if (yearResult.errors.length > 0) {
        summary.yearsFailed += 1;
        summary.errors.push(...yearResult.errors);
      } else {
        summary.yearsScraped += 1;
      }

      if (yearResult.rows.length === 0) {
        await delay(policy.delayMs);
        continue;
      }

      // Dedup against existing DB records before downloading anything
      const existingUrls = await findExistingSourceUrls(
        options.sql,
        yearResult.rows.map((r) => r.sourcePageUrl),
      );

      for (const row of yearResult.rows) {
        if (existingUrls.has(row.sourcePageUrl)) {
          summary.issuesSkippedDuplicate += 1;
          continue;
        }

        let downloadedFilePath: string | undefined;
        try {
          const downloaded = await downloadPdf(row, options.storageRoot);
          downloadedFilePath = downloaded.filePath;
          await persistGazetteIssueWithLog(options.sql, {
            title: row.title,
            issueNumber: row.issueNumber,
            gazetteDate: row.gazetteDate,
            issueType: row.issueType,
            isSupplement: row.isSupplement,
            sourceUrl: row.sourcePageUrl,
            rawPdfPath: downloaded.filePath,
            contentHash: downloaded.contentHash,
          });
          summary.issuesDownloaded += 1;
        } catch (err) {
          summary.issuesFailed += 1;
          if (downloadedFilePath) {
            try {
              await rm(downloadedFilePath);
            } catch (cleanupError) {
              summary.errors.push({
                context: `cleanup ${downloadedFilePath}`,
                message: String(cleanupError),
              });
            }
          }
          summary.errors.push({
            context: `download/persist ${row.sourcePageUrl}`,
            message: String(err),
          });
        }
      }

      // Polite delay between year pages
      await delay(policy.delayMs);
    }
  } finally {
    await browser.close();
  }

  summary.finishedAt = new Date();
  return summary;
}
