import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildStoragePath, downloadPdf, slugify } from '../download.js';
import type { ScrapedReportRow } from '../types.js';

const sampleRow: ScrapedReportRow = {
  title: "Auditor-General's Report on National Government 2024/2025",
  pdfUrl: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
  entityType: 'ministries_departments_agencies',
  entityLabel: 'Ministries, Departments and Agencies',
  financialYearLabel: '2024/2025',
  sourcePageUrl:
    'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
};

describe('slugify', () => {
  it('lowercases, strips punctuation, and hyphenates', () => {
    expect(
      slugify("Auditor-General's Report on National Government 2024/2025"),
    ).toBe('auditor-general-s-report-on-national-government-2024-2025');
  });

  it('falls back to a placeholder for empty input', () => {
    expect(slugify('   ')).toBe('untitled-report');
  });
});

describe('buildStoragePath', () => {
  it('nests by entity type and financial year, with a slugified filename', () => {
    const result = buildStoragePath('/storage', sampleRow);
    expect(result).toBe(
      path.join(
        '/storage',
        'oag',
        'ministries_departments_agencies',
        '2024-2025',
        'auditor-general-s-report-on-national-government-2024-2025.pdf',
      ),
    );
  });
});

describe('downloadPdf', () => {
  let storageRoot: string;
  const originalFetch = global.fetch;

  beforeEach(() => {
    storageRoot = path.join(
      tmpdir(),
      `oag-scraper-test-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    await rm(storageRoot, { recursive: true, force: true });
  });

  it('writes a valid PDF to disk and returns its sha256 hash', async () => {
    const pdfBytes = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.from('fake pdf body'),
    ]);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () =>
        pdfBytes.buffer.slice(
          pdfBytes.byteOffset,
          pdfBytes.byteOffset + pdfBytes.byteLength,
        ),
    }) as unknown as typeof fetch;

    const result = await downloadPdf(sampleRow, storageRoot);

    expect(result.byteLength).toBe(pdfBytes.length);
    expect(result.contentHash).toMatch(/^[a-f0-9]{64}$/);
    const written = await readFile(result.filePath);
    expect(written.equals(pdfBytes)).toBe(true);
  });

  it('throws when the HTTP response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      arrayBuffer: async () => new ArrayBuffer(0),
    }) as unknown as typeof fetch;

    await expect(downloadPdf(sampleRow, storageRoot)).rejects.toThrow('404');
  });

  it('throws when the response body is not actually a PDF', async () => {
    const htmlBytes = Buffer.from('<html>oops, an error page</html>');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () =>
        htmlBytes.buffer.slice(
          htmlBytes.byteOffset,
          htmlBytes.byteOffset + htmlBytes.byteLength,
        ),
    }) as unknown as typeof fetch;

    await expect(downloadPdf(sampleRow, storageRoot)).rejects.toThrow(
      'does not look like a PDF',
    );
  });

  it('throws on a 0-byte response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      arrayBuffer: async () => new ArrayBuffer(0),
    }) as unknown as typeof fetch;

    await expect(downloadPdf(sampleRow, storageRoot)).rejects.toThrow(
      '0 bytes',
    );
  });
});
