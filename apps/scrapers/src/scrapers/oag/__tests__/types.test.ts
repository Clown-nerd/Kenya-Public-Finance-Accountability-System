import { describe, expect, it } from 'vitest';
import { ScrapedReportRowSchema } from '../types.js';

const validRow = {
  title: "Auditor-General's Report on National Government 2024/2025",
  pdfUrl: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
  entityType: 'ministries_departments_agencies',
  entityLabel: 'Ministries, Departments and Agencies',
  financialYearLabel: '2024/2025',
  sourcePageUrl:
    'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
};

describe('ScrapedReportRowSchema', () => {
  it('accepts a well-formed row', () => {
    expect(ScrapedReportRowSchema.safeParse(validRow).success).toBe(true);
  });

  it('rejects an empty title', () => {
    const result = ScrapedReportRowSchema.safeParse({
      ...validRow,
      title: '   ',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a pdfUrl that does not end in .pdf', () => {
    const result = ScrapedReportRowSchema.safeParse({
      ...validRow,
      pdfUrl: 'https://www.oagkenya.go.ke/some-page',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed pdfUrl', () => {
    const result = ScrapedReportRowSchema.safeParse({
      ...validRow,
      pdfUrl: 'not-a-url.pdf',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a financial year label in the wrong format', () => {
    const result = ScrapedReportRowSchema.safeParse({
      ...validRow,
      financialYearLabel: '2024-2025',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-URL sourcePageUrl', () => {
    const result = ScrapedReportRowSchema.safeParse({
      ...validRow,
      sourcePageUrl: 'not a url',
    });
    expect(result.success).toBe(false);
  });
});
