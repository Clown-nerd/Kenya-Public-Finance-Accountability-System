import 'dotenv/config';
import path from 'node:path';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import { runCobScraper } from '../apps/scrapers/src/scrapers/cob/run.js';
import { runGazetteScraper } from '../apps/scrapers/src/scrapers/gazette/run.js';
import { runOagScraper } from '../apps/scrapers/src/scrapers/oag/run.js';
import { runPpraScraper } from '../apps/scrapers/src/scrapers/ppra/scrape.js';

type ScraperName = 'oag' | 'cob' | 'ppra' | 'gazette';

function isScraperName(value: string | undefined): value is ScraperName {
  return (
    value === 'oag' ||
    value === 'cob' ||
    value === 'ppra' ||
    value === 'gazette'
  );
}

async function main(): Promise<void> {
  const scraper = process.argv[2];
  if (!isScraperName(scraper)) {
    throw new Error('Usage: npm run scrape:<oag|cob|ppra|gazette>');
  }

  if (scraper === 'ppra') {
    const result = await runPpraScraper();
    console.log(
      JSON.stringify(
        { recordsExtracted: result.rows.length, errors: result.errors },
        null,
        2,
      ),
    );
    if (result.errors.length > 0) process.exitCode = 1;
    return;
  }

  const sql = postgres(env.DATABASE_URL);
  try {
    const storageRoot = path.resolve(
      process.env['STORAGE_ROOT'] ?? './storage',
    );
    const summary =
      scraper === 'oag'
        ? await runOagScraper({ sql, storageRoot })
        : scraper === 'cob'
          ? await runCobScraper({ sql, storageRoot })
          : await runGazetteScraper({ sql, storageRoot });

    console.log(JSON.stringify(summary, null, 2));
    if (summary.errors.length > 0) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

try {
  await main();
} catch (error) {
  console.error('Scraper run failed:', error);
  process.exitCode = 1;
}
