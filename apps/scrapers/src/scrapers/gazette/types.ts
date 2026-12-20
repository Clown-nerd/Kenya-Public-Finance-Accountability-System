import { z } from 'zod';

/**
 * A single row scraped off a yearly gazette listing page, before any
 * download or DB work has happened.  Validate with ScrapedGazetteRowSchema
 * before passing downstream.
 */
export const ScrapedGazetteRowSchema = z.object({
  /** e.g. "Kenya Gazette Vol. CXXVII-No. 266" */
  title: z.string().trim().min(1, 'gazette title must not be empty'),
  /** Parsed from the URL path: e.g. 266 */
  issueNumber: z
    .number()
    .int()
    .positive('issue number must be a positive integer'),
  /** ISO date string: e.g. "2025-12-24" */
  gazetteDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected an ISO date like "2025-12-24"'),
  /** "special" | "weekly" -- derived from the second <td> on the row */
  issueType: z.enum(['special', 'weekly']),
  /** Whether this issue is tagged as a Supplement */
  isSupplement: z.boolean(),
  /** Direct URL to the issue's source.pdf */
  pdfUrl: z.string().url(),
  /** URL of the issue detail page on new.kenyalaw.org */
  sourcePageUrl: z.string().url(),
});
export type ScrapedGazetteRow = z.infer<typeof ScrapedGazetteRowSchema>;

/**
 * A row after a download attempt, ready to be persisted (or already known
 * to be a duplicate, in which case filePath/contentHash are undefined).
 */
export const ScrapeStatusSchema = z.enum([
  'downloaded',
  'duplicate_skipped',
  'failed',
]);
export type ScrapeStatus = z.infer<typeof ScrapeStatusSchema>;

export const ProcessedGazetteIssueSchema = z.object({
  row: ScrapedGazetteRowSchema,
  status: ScrapeStatusSchema,
  /** Absolute path on disk where the PDF was saved. Only set when status === 'downloaded'. */
  filePath: z.string().optional(),
  /** sha256 hex digest of the downloaded file content. Only set when status === 'downloaded'. */
  contentHash: z.string().length(64).optional(),
  /** Populated when status === 'failed'. */
  errorMessage: z.string().optional(),
});
export type ProcessedGazetteIssue = z.infer<typeof ProcessedGazetteIssueSchema>;

/** Summary returned by a full scraper run, for logging / job status / alerting. */
export interface ScrapeRunSummary {
  startedAt: Date;
  finishedAt: Date;
  yearsScraped: number;
  yearsFailed: number;
  issuesFound: number;
  issuesDownloaded: number;
  issuesSkippedDuplicate: number;
  issuesFailed: number;
  errors: Array<{ context: string; message: string }>;
}
