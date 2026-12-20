import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fetchWithPoliteness, scraperPolicy } from '../../shared/politeness.js';
import { COB_SCRAPER_CONFIG } from './config.js';
import type { ScrapedCobReportRow } from './types.js';

export interface DownloadedFile {
  filePath: string;
  contentHash: string;
  byteLength: number;
}

/** Filesystem-safe, stable slug for a report title -- used as the saved filename. */
export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-+|-+$)/g, '')
      .slice(0, 150) || 'untitled-report'
  );
}

export function buildStoragePath(
  storageRoot: string,
  row: ScrapedCobReportRow,
): string {
  const fyDir = row.financialYearLabel.replace('/', '-');
  const filename = `${slugify(row.title)}.pdf`;
  return path.join(
    storageRoot,
    COB_SCRAPER_CONFIG.storageSubdir,
    row.governmentLevel,
    fyDir,
    filename,
  );
}

/**
 * Download a single report PDF to disk and return its storage path + sha256
 * content hash (the hash feeds the append-only audit_log per project
 * convention). Throws on any failure -- callers decide whether that fails
 * the whole run or is recorded as a per-report error.
 */
export async function downloadPdf(
  row: ScrapedCobReportRow,
  storageRoot: string,
): Promise<DownloadedFile> {
  const response = await fetchWithPoliteness(
    row.pdfUrl,
    scraperPolicy({
      delayMs: COB_SCRAPER_CONFIG.navigationDelayMs,
      maxRetries: COB_SCRAPER_CONFIG.maxRetriesPerPage,
      timeoutMs: COB_SCRAPER_CONFIG.navigationTimeoutMs,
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
