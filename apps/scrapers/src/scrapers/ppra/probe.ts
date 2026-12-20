import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('request', (request) => {
    if (
      request.resourceType() === 'xhr' ||
      request.resourceType() === 'fetch'
    ) {
      console.log('REQUEST:', request.url(), request.method());
    }
  });

  page.on('response', async (response) => {
    const request = response.request();
    if (
      request.resourceType() === 'xhr' ||
      request.resourceType() === 'fetch'
    ) {
      console.log('RESPONSE:', response.url(), response.status());
      try {
        const json = await response.json();
        console.log(
          'RESPONSE JSON:',
          JSON.stringify(json).substring(0, 500) + '...',
        );
      } catch {
        // Not JSON
      }
    }
  });

  console.log('Navigating to https://tenders.go.ke/Contracts...');
  await page.goto('https://tenders.go.ke/Contracts', {
    waitUntil: 'networkidle',
  });

  // Wait a bit to ensure all background XHRs finish
  await page.waitForTimeout(5000);

  await browser.close();
})();
