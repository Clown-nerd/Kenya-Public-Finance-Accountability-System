import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fetchWithPoliteness, scraperPolicy } from '../../shared/politeness.js';
import { GAZETTE_SCRAPER_CONFIG } from './config.js';
import type { ScrapedGazetteRow } from './types.js';

export interface DownloadedFile {
  filePath: string;
  contentHash: string;
  byteLength: number;
}

/** Filesystem-safe, stable slug derived from a gazette issue -- used as the saved filename. */
export function slugifyGazetteIssue(row: ScrapedGazetteRow): string {
  // Use date + issue number for a stable, collision-free filename independent of title
  // e.g. "2025-12-24-issue-266"
  return `${row.gazetteDate}-issue-${row.issueNumber}`;
}

/**
 * Build the storage path for a gazette PDF.
 * Layout: {storageRoot}/gazette/{year}/{date}-issue-{N}.pdf
 */
export function buildStoragePath(
  storageRoot: string,
  row: ScrapedGazetteRow,
): string {
  const year = row.gazetteDate.slice(0, 4);
  const filename = `${slugifyGazetteIssue(row)}.pdf`;
  return path.join(
    storageRoot,
    GAZETTE_SCRAPER_CONFIG.storageSubdir,
    year,
    filename,
  );
}

/**
 * Download a single gazette issue PDF to disk and return its storage path +
 * sha256 content hash (the hash feeds the append-only audit_log per project
 * convention). Throws on any failure -- callers decide whether that fails
 * the whole run or is recorded as a per-issue error.
 */
export async function downloadPdf(
  row: ScrapedGazetteRow,
  storageRoot: string,
): Promise<DownloadedFile> {
  const response = await fetchWithPoliteness(
    row.pdfUrl,
    scraperPolicy({
      delayMs: GAZETTE_SCRAPER_CONFIG.navigationDelayMs,
      maxRetries: GAZETTE_SCRAPER_CONFIG.maxRetriesPerPage,
      timeoutMs: GAZETTE_SCRAPER_CONFIG.navigationTimeoutMs,
    }),
  );

  const buffer = Buffer.from(await response.arrayBuffer());

  if (buffer.length === 0) {
    throw new Error(`Downloaded 0 bytes for ${row.pdfUrl}`);
  }
  // Government PDF links occasionally return an HTML error/redirect page with a 200 status.
  // Catch that here rather than silently writing garbage into /storage.
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error(
      `Response for ${row.pdfUrl} does not look like a PDF (missing %PDF- header)`,
    );
  }

  const contentHash = createHash('sha256').update(buffer).digest('hex');
  const filePath = buildStoragePath(storageRoot, row);

  await mkdir(path.dirname(filePath), { recursive: true });
  try {
    await writeFile(filePath, buffer, { flag: 'wx' });
  } catch (error) {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('code' in error) ||
      error.code !== 'EEXIST'
    ) {
      await rm(filePath, { force: true });
    }
    throw error;
  }

  return { filePath, contentHash, byteLength: buffer.length };
}
