import { z } from 'zod';
import type { OagEntityType } from './config.js';

/**
 * A single row scraped off a financial-year listing page, before any
 * download or DB work has happened. This is the raw, untrusted shape --
 * validate with ScrapedReportRowSchema before using it anywhere else.
 */
export const ScrapedReportRowSchema = z.object({
  title: z.string().trim().min(1, 'report title must not be empty'),
  pdfUrl: z
    .string()
    .url()
    .refine((u) => u.toLowerCase().endsWith('.pdf'), {
      message: 'expected a direct link to a .pdf file',
    }),
  entityType: z.custom<OagEntityType>(
    (v) => typeof v === 'string' && v.length > 0,
  ),
  entityLabel: z.string().min(1),
  /** Financial year label as it appears on the site, e.g. "2024/2025". */
  financialYearLabel: z
    .string()
    .regex(/^\d{4}\/\d{4}$/, 'expected a financial year like "2024/2025"'),
  sourcePageUrl: z.string().url(),
});
export type ScrapedReportRow = z.infer<typeof ScrapedReportRowSchema>;

/**
 * A report row after a download attempt, ready to be persisted (or already
 * known to be a duplicate, in which case downloadedAt/filePath/contentHash
 * will be undefined and `status` explains why).
 */
export const ScrapeStatusSchema = z.enum([
  'downloaded',
  'duplicate_skipped',
  'failed',
]);
export type ScrapeStatus = z.infer<typeof ScrapeStatusSchema>;

export const ProcessedReportSchema = z.object({
  row: ScrapedReportRowSchema,
  status: ScrapeStatusSchema,
  /** Absolute path on disk where the PDF was saved. Only set when status === 'downloaded'. */
  filePath: z.string().optional(),
  /** sha256 hex digest of the downloaded file content. Only set when status === 'downloaded'. */
  contentHash: z.string().length(64).optional(),
  /** Populated when status === 'failed'. */
  errorMessage: z.string().optional(),
});
export type ProcessedReport = z.infer<typeof ProcessedReportSchema>;

/** Summary returned by a full scraper run, for logging / job status / alerting. */
export interface ScrapeRunSummary {
  startedAt: Date;
  finishedAt: Date;
  categoriesScraped: number;
  categoriesFailed: number;
  reportsFound: number;
  reportsDownloaded: number;
  reportsSkippedDuplicate: number;
  reportsFailed: number;
  errors: Array<{ context: string; message: string }>;
}
