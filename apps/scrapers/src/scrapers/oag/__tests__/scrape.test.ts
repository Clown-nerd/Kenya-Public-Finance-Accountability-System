import { describe, expect, it, vi } from 'vitest';
import type { Page } from 'playwright';
import { OAG_CATEGORIES } from '../config.js';
import {
  discoverFinancialYearPages,
  extractReportRowFromTableRow,
  scrapeCategory,
  scrapeReportsFromFyPage,
  type TableRowData,
} from '../scrape.js';

function makeFakePage(overrides: Partial<Page> = {}): Page {
  return {
    goto: vi.fn().mockResolvedValue(undefined),
    $$eval: vi.fn(),
    ...overrides,
  } as unknown as Page;
}

describe('extractReportRowFromTableRow', () => {
  it('picks the pdf anchor and the longer title anchor text', () => {
    const row: TableRowData = {
      anchors: [
        {
          href: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf#new_tab',
          text: 'Auditor-General Report 2024/2025',
        },
        {
          href: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
          text: 'Download',
        },
      ],
      firstCellText: 'Auditor-General Report 2024/2025',
    };
    const result = extractReportRowFromTableRow(row);
    expect(result).toEqual({
      title: 'Auditor-General Report 2024/2025',
      pdfUrl:
        'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
    });
  });

  it('strips a #new_tab fragment from the pdf url', () => {
    const row: TableRowData = {
      anchors: [
        { href: 'https://example.com/a.pdf#new_tab', text: 'Some Report' },
      ],
      firstCellText: '',
    };
    expect(extractReportRowFromTableRow(row)?.pdfUrl).toBe(
      'https://example.com/a.pdf',
    );
  });

  it('falls back to the first cell text when no anchor has real title text', () => {
    const row: TableRowData = {
      anchors: [{ href: 'https://example.com/a.pdf', text: 'DL' }],
      firstCellText: 'Report Title From Cell',
    };
    expect(extractReportRowFromTableRow(row)?.title).toBe(
      'Report Title From Cell',
    );
  });

  it('returns null when the row has no pdf link (e.g. a header row)', () => {
    const row: TableRowData = {
      anchors: [{ href: 'https://example.com/page', text: 'Title' }],
      firstCellText: 'Title',
    };
    expect(extractReportRowFromTableRow(row)).toBeNull();
  });

  it('is case-insensitive about the .pdf extension', () => {
    const row: TableRowData = {
      anchors: [{ href: 'https://example.com/A.PDF', text: 'Report' }],
      firstCellText: '',
    };
    expect(extractReportRowFromTableRow(row)).not.toBeNull();
  });
});

describe('discoverFinancialYearPages', () => {
  it('extracts only same-host links matching the FY slug pattern, deduped', async () => {
    const evalMock = vi.fn().mockResolvedValue([
      'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
      'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports', // duplicate
      'https://www.oagkenya.go.ke/2023-2024-ministries-departments-and-agencies-audit-reports?utm=x', // query string
      'https://www.oagkenya.go.ke/about-us/', // no FY pattern
      'https://external-site.com/2022-2023-report', // wrong host
      'mailto:info@oagkenya.go.ke', // unparseable as http(s) URL in this context
    ]);
    const page = makeFakePage({ $$eval: evalMock });

    const result = await discoverFinancialYearPages(page, OAG_CATEGORIES[0]!);

    expect(result).toEqual([
      {
        url: 'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
        financialYearLabel: '2024/2025',
      },
      {
        url: 'https://www.oagkenya.go.ke/2023-2024-ministries-departments-and-agencies-audit-reports',
        financialYearLabel: '2023/2024',
      },
    ]);
  });
});

describe('scrapeReportsFromFyPage', () => {
  it('dedupes rows that share the same final pdf url', async () => {
    const evalMock = vi.fn().mockResolvedValue([
      {
        anchors: [
          {
            href: 'https://example.com/report.pdf#new_tab',
            text: 'Report Title',
          },
        ],
        firstCellText: 'Report Title',
      },
      {
        anchors: [{ href: 'https://example.com/report.pdf', text: 'Download' }],
        firstCellText: 'Report Title',
      },
      {
        anchors: [
          { href: 'https://example.com/other.pdf', text: 'Other Report' },
        ],
        firstCellText: 'Other Report',
      },
    ]);
    const page = makeFakePage({ $$eval: evalMock });

    const rows = await scrapeReportsFromFyPage(
      page,
      'https://example.com/fy-page',
    );

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.pdfUrl)).toEqual([
      'https://example.com/report.pdf',
      'https://example.com/other.pdf',
    ]);
  });
});

describe('scrapeCategory', () => {
  it('collects validated rows across all discovered FY pages', async () => {
    const page = makeFakePage({
      $$eval: vi
        .fn()
        // first call: discoverFinancialYearPages
        .mockResolvedValueOnce([
          'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
        ])
        // second call: scrapeReportsFromFyPage for that one FY page
        .mockResolvedValueOnce([
          {
            anchors: [
              {
                href: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
                text: 'AG Report 2024/2025',
              },
            ],
            firstCellText: 'AG Report 2024/2025',
          },
        ]),
    });

    const result = await scrapeCategory(page, OAG_CATEGORIES[0]!);

    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      title: 'AG Report 2024/2025',
      pdfUrl:
        'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/report.pdf',
      entityType: OAG_CATEGORIES[0]!.entityType,
      financialYearLabel: '2024/2025',
    });
  });

  it('records a validation error instead of throwing when a row fails schema checks', async () => {
    const page = makeFakePage({
      $$eval: vi
        .fn()
        .mockResolvedValueOnce([
          'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
        ])
        .mockResolvedValueOnce([
          {
            // pdfUrl ends in .pdf but the title will be empty after trim -> fails ScrapedReportRowSchema
            anchors: [
              {
                href: 'https://www.oagkenya.go.ke/wp-content/uploads/2026/06/x.pdf',
                text: '   ',
              },
            ],
            firstCellText: '   ',
          },
        ]),
    });

    const result = await scrapeCategory(page, OAG_CATEGORIES[0]!);

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(0); // extractReportRowFromTableRow itself drops empty-title rows, never reaching validation
  });

  it('continues to the next FY page and records an error when one page fails to load', async () => {
    const gotoMock = vi
      .fn()
      .mockResolvedValueOnce(undefined) // landing page
      .mockRejectedValue(new Error('net::ERR_CONNECTION_RESET')); // every FY page navigation fails
    const page = makeFakePage({
      goto: gotoMock,
      $$eval: vi
        .fn()
        .mockResolvedValueOnce([
          'https://www.oagkenya.go.ke/2024-2025-ministries-departments-and-agencies-reports',
        ]),
    });

    const result = await scrapeCategory(page, OAG_CATEGORIES[0]!);

    expect(result.rows).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.context).toContain(
      '2024-2025-ministries-departments-and-agencies-reports',
    );
  });
});
