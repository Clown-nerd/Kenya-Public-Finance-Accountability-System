import { describe, expect, it, vi } from 'vitest';
import { downloadPdf, buildStoragePath } from '../download.js';
import type { ScrapedCobReportRow } from '../types.js';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
}));

describe('COB download logic', () => {
  it('builds a clean storage path', () => {
    const row: ScrapedCobReportRow = {
      title:
        'National Government Budget Implementation Review Report for First Nine months FY 2025/26',
      pdfUrl: 'https://cob.go.ke/download/test/?wpdmdl=123',
      governmentLevel: 'national',
      financialYearLabel: '2025/2026',
      quarterLabel: 'Q3',
      sourcePageUrl: 'https://cob.go.ke/test',
    };

    const storagePath = buildStoragePath('/tmp/storage', row);
    expect(storagePath).toBe(
      '/tmp/storage/cob/national/2025-2026/national-government-budget-implementation-review-report-for-first-nine-months-fy-2025-26.pdf',
    );
  });

  it('rejects responses missing %PDF- header', async () => {
    const row: ScrapedCobReportRow = {
      title: 'Bad Report',
      pdfUrl: 'https://cob.go.ke/fake',
      governmentLevel: 'national',
      financialYearLabel: '2024/2025',
      quarterLabel: 'Q1',
      sourcePageUrl: 'https://cob.go.ke/test',
    };

    // Mock fetch returning HTML instead of PDF
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () =>
        Promise.resolve(
          new TextEncoder().encode('<html><body>Fake PDF!</body></html>'),
        ),
    });

    await expect(downloadPdf(row, '/tmp/storage')).rejects.toThrow(
      /missing %PDF- header/,
    );
  });

  it('downloads and hashes a valid PDF', async () => {
    const row: ScrapedCobReportRow = {
      title: 'Good Report',
      pdfUrl: 'https://cob.go.ke/good',
      governmentLevel: 'national',
      financialYearLabel: '2024/2025',
      quarterLabel: 'Q1',
      sourcePageUrl: 'https://cob.go.ke/test',
    };

    const pdfContent = '%PDF-1.4\n%mock-pdf-content';
    const expectedHash = createHash('sha256').update(pdfContent).digest('hex');

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(pdfContent)),
    });

    // fs methods are already mocked via vi.mock

    const result = await downloadPdf(row, '/tmp/storage');

    expect(result.contentHash).toBe(expectedHash);
    expect(result.byteLength).toBe(pdfContent.length);
    expect(fs.writeFile).toHaveBeenCalled();
  });
});
