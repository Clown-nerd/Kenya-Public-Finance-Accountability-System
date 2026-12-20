import { z } from 'zod';
import type { CobGovernmentLevel } from './config.js';

/**
 * A single row scraped off a financial-year listing page, before any
 * download or DB work has happened. This is the raw, untrusted shape --
 * validate with ScrapedCobReportRowSchema before using it anywhere else.
 */
export const ScrapedCobReportRowSchema = z.object({
  title: z.string().trim().min(1, 'report title must not be empty'),
  pdfUrl: z
    .string()
    .url()
    .refine((u) => u.toLowerCase().endsWith('.pdf') || u.includes('download'), {
      message: 'expected a direct link to a PDF download',
    }),
  governmentLevel: z.custom<CobGovernmentLevel>(
    (v) => typeof v === 'string' && (v === 'national' || v === 'county'),
  ),
  /** Financial year label as it appears on the site, e.g. "2024/2025" or extracted from title. */
  financialYearLabel: z
    .string()
    .regex(/^\d{4}\/\d{4}$/, 'expected a financial year like "2024/2025"'),
  /** Quarter label, e.g., "Q1", "Q2", "Q3", "Annual", "Half Year" */
  quarterLabel: z.string().min(1),
  sourcePageUrl: z.string().url(),
});
export type ScrapedCobReportRow = z.infer<typeof ScrapedCobReportRowSchema>;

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

export const ProcessedCobReportSchema = z.object({
  row: ScrapedCobReportRowSchema,
  status: ScrapeStatusSchema,
  /** Absolute path on disk where the PDF was saved. Only set when status === 'downloaded'. */
  filePath: z.string().optional(),
  /** sha256 hex digest of the downloaded file content. Only set when status === 'downloaded'. */
  contentHash: z.string().length(64).optional(),
  /** Populated when status === 'failed'. */
  errorMessage: z.string().optional(),
});
export type ProcessedCobReport = z.infer<typeof ProcessedCobReportSchema>;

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
