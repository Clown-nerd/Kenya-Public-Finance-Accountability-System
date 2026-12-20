/**
 * Configuration for the Kenya Gazette scraper.
 *
 * The Kenya Gazette is published at new.kenyalaw.org/gazettes/{year} with one
 * page per calendar year listing all issues for that year (254 issues
 * confirmed on the 2025 page in a single server-rendered fetch -- no
 * client-side pagination observed).
 *
 * Site structure (verified 2026-07-22):
 *   Yearly listing:  https://new.kenyalaw.org/gazettes/{year}
 *   Issue detail:    https://new.kenyalaw.org/akn/ke/officialGazette/{date}/{issue}/eng@{date}
 *   PDF source:      https://new.kenyalaw.org/akn/ke/officialGazette/{date}/{issue}/eng@{date}/source.pdf
 *                    (new.kenyalaw.org confirmed to serve PDFs; kenyalaw.org is
 *                    a legacy mirror that also redirects but less reliably --
 *                    always prefer new.kenyalaw.org)
 *
 * Backfill window (decided by Nick on 2026-07-22):
 *   Current financial year + prior 2 FYs.
 *   Kenya FY runs 1 July – 30 June, so the active backfill covers calendar
 *   years {currentFyStartYear - 2} through the current calendar year.
 *   The scraper calculates this at runtime so it stays correct without a
 *   code change each year.
 *
 * Filtering (decided by Nick on 2026-07-22):
 *   Download every issue within the backfill window -- no pre-filtering by
 *   issue type or Supplement tag. This is the safest approach; it ensures no
 *   Presidential Warrant published in an ordinary weekly issue is missed.
 *   Revisit pre-filtering only if storage/parsing costs become a real problem.
 *
 * NOTE: The Supplement flag appears only in the site's HTMX filter facet,
 * not as a column in the plain server-rendered table HTML. To detect it, we
 * use the `?supplement=true` query string which returns a filtered
 * server-rendered page. Because we are downloading everything anyway, we
 * still record is_supplement=false as a conservative fallback for any issue
 * where detection fails; a future targeted run can re-query with the filter.
 */

export const GAZETTE_BASE_URL = 'https://new.kenyalaw.org';

export const GAZETTE_SCRAPER_CONFIG = {
  /** Polite delay between page navigations, in ms. */
  navigationDelayMs: 1500,
  /** Playwright navigation timeout, in ms. */
  navigationTimeoutMs: 30_000,
  /** Where downloaded PDFs are written, relative to the configured storage root. */
  storageSubdir: 'gazette',
  /** Max retries for a single page navigation before giving up on that page. */
  maxRetriesPerPage: 2,
} as const;

/**
 * Derive the set of calendar years to scrape.
 *
 * Kenya FY = 1 July – 30 June.  The current FY started on 1 July of the
 * lower year in the FY label.  We include `priorFyCount` additional prior
 * financial years, then return the set of calendar years that span them.
 *
 * For priorFyCount=2 and today = 2026-07-22:
 *   current FY = 2025/2026 (started July 2025)
 *   prior FYs  = 2024/2025 (July 2024), 2023/2024 (July 2023)
 *   → calendar years: 2023, 2024, 2025, 2026
 */
export function deriveBackfillYears(
  now: Date = new Date(),
  priorFyCount: number = 2,
): number[] {
  const month = now.getMonth() + 1; // 1-indexed
  const year = now.getFullYear();

  // FY start year: if we're past June, the new FY started this year; otherwise last year
  const currentFyStartYear = month >= 7 ? year : year - 1;

  // Earliest FY start year in the window
  const earliestFyStartYear = currentFyStartYear - priorFyCount;

  // Collect every calendar year from earliestFyStartYear through the current year
  // (the current year is always the upper end, since the current FY ends June 30 of year+1)
  const calendarYears: number[] = [];
  for (let y = earliestFyStartYear; y <= year; y++) {
    calendarYears.push(y);
  }

  // Also include the FY end year of the current FY (e.g. 2027 in FY 2026/2027)
  // if it's in the future (so forward runs pick up Jan–June gazettes of that year)
  const currentFyEndYear = currentFyStartYear + 1;
  if (!calendarYears.includes(currentFyEndYear)) {
    calendarYears.push(currentFyEndYear);
  }

  return calendarYears.sort((a, b) => a - b);
}
