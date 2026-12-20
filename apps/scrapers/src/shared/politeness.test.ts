import { describe, expect, it } from 'vitest';
import {
  isAllowedByRobots,
  parseRobotsTxt,
  scraperPolicy,
} from './politeness.js';

describe('robots.txt policy', () => {
  const groups = parseRobotsTxt(`
    User-agent: *
    Disallow: /private
    Allow: /private/public
    Disallow: /files/*.pdf$

    User-agent: KPFAS
    Disallow: /
  `);

  it('uses the most specific user-agent group', () => {
    expect(isAllowedByRobots(groups, 'KPFAS/1.0', '/public')).toBe(false);
  });

  it('uses the longest matching path rule and allows equal-length allow rules', () => {
    const wildcardGroups = parseRobotsTxt(`
      User-agent: *
      Disallow: /private
      Allow: /private/public
    `);
    expect(
      isAllowedByRobots(wildcardGroups, 'KPFAS/1.0', '/private/public'),
    ).toBe(true);
    expect(isAllowedByRobots(wildcardGroups, 'KPFAS/1.0', '/private')).toBe(
      false,
    );
  });

  it('supports wildcard and end-anchored rules', () => {
    expect(isAllowedByRobots(groups, 'OtherBot/1.0', '/files/report.pdf')).toBe(
      false,
    );
    expect(
      isAllowedByRobots(groups, 'OtherBot/1.0', '/files/report.pdf?raw'),
    ).toBe(true);
  });
});

describe('scraperPolicy', () => {
  it('uses the configured delay, retry count, and user agent', () => {
    const previous = {
      delay: process.env['SCRAPER_DELAY_MS'],
      retries: process.env['SCRAPER_MAX_RETRIES'],
      userAgent: process.env['SCRAPER_USER_AGENT'],
    };
    process.env['SCRAPER_DELAY_MS'] = '40';
    process.env['SCRAPER_MAX_RETRIES'] = '4';
    process.env['SCRAPER_USER_AGENT'] = 'KPFAS-test/1.0';

    try {
      expect(
        scraperPolicy({ delayMs: 100, maxRetries: 2, timeoutMs: 500 }),
      ).toEqual({
        delayMs: 40,
        maxRetries: 4,
        timeoutMs: 500,
        userAgent: 'KPFAS-test/1.0',
      });
    } finally {
      if (previous.delay === undefined) delete process.env['SCRAPER_DELAY_MS'];
      else process.env['SCRAPER_DELAY_MS'] = previous.delay;
      if (previous.retries === undefined)
        delete process.env['SCRAPER_MAX_RETRIES'];
      else process.env['SCRAPER_MAX_RETRIES'] = previous.retries;
      if (previous.userAgent === undefined)
        delete process.env['SCRAPER_USER_AGENT'];
      else process.env['SCRAPER_USER_AGENT'] = previous.userAgent;
    }
  });
});
