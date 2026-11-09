// Usage: node scripts/shot.mjs <route> <out.png> [width] [height]
// Screenshots one gallery route from a running dev server (BASE_URL, default http://localhost:5199).
// Uses the installed Edge, so no browser download is needed.
import { chromium } from 'playwright';

const [route, out, width = '1500', height = '900'] = process.argv.slice(2);
if (!route || !out) {
  console.error('Usage: node scripts/shot.mjs <route> <out.png> [width] [height]');
  process.exit(1);
}

const base = process.env.BASE_URL ?? 'http://localhost:5199';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
page.on('pageerror', (error) => console.error('pageerror:', error.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') console.error('console error:', msg.text());
});
await page.goto(`${base}/#/${route}`);
const preset = process.env.PRESET ?? '1366';
await page.evaluate(
  (windowPreset) => localStorage.setItem('zen-design', JSON.stringify({ state: { toolbarOpen: false, windowPreset }, version: 5 })),
  preset,
);
await page.reload();
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
await browser.close();
