import 'dotenv/config';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import cron from 'node-cron';

const expression = process.env['SCRAPER_SCHEDULE_CRON'];
if (!expression || !cron.validate(expression)) {
  throw new Error(
    'Set SCRAPER_SCHEDULE_CRON to a valid cron expression before starting the scraper scheduler',
  );
}

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const scraperScripts = [
  'scrape:oag',
  'scrape:cob',
  'scrape:ppra',
  'scrape:gazette',
] as const;
let running = false;

cron.schedule(expression, async () => {
  if (running) {
    console.warn('Skipping scheduled scrape: previous run has not finished');
    return;
  }

  running = true;
  try {
    for (const script of scraperScripts) {
      await new Promise<void>((resolve, reject) => {
        const child = spawn('npm', ['run', script], {
          cwd: repositoryRoot,
          stdio: 'inherit',
        });
        child.once('error', reject);
        child.once('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`${script} exited with code ${code}`));
        });
      });
    }
    console.info('Scheduled scraper batch completed');
  } catch (error) {
    console.error('Scheduled scraper batch failed:', error);
  } finally {
    running = false;
  }
});

console.info(`Scraper scheduler active with cron: ${expression}`);
