// Exports every gallery route to screenshots/<width>-ui<size>/ from a running dev server
// (BASE_URL, default http://localhost:5199). Uses the installed Edge, so no browser download is needed.
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:5199';
const OUT = fileURLToPath(new URL('../screenshots/', import.meta.url));
const VARIANTS = [
  { preset: '1366', width: 1366, height: 768, uiSize: 12 },
  { preset: '1366', width: 1366, height: 768, uiSize: 13 },
  { preset: '1920', width: 1920, height: 1080, uiSize: 12 },
  { preset: '1920', width: 1920, height: 1080, uiSize: 13 },
];
// Room around the window for the state bar and padding, so the frame is never scaled down.
const CHROME_W = 64;
const CHROME_H = 96;
const SETTLE_MS = 300;

async function trackNetwork(page) {
  let pending = 0;
  page.on('request', () => pending++);
  page.on('requestfinished', () => pending--);
  page.on('requestfailed', () => pending--);
  return async () => {
    for (let quiet = 0; quiet < 3; quiet = pending === 0 ? quiet + 1 : 0) await page.waitForTimeout(SETTLE_MS / 3);
  };
}

const browser = await chromium.launch({ channel: 'msedge' });
await rm(OUT, { recursive: true, force: true });
let shots = 0;
const failures = [];

for (const variant of VARIANTS) {
  const dir = `${OUT}${variant.preset}-ui${variant.uiSize}/`;
  await mkdir(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: variant.width + CHROME_W, height: variant.height + CHROME_H } });
  let route = '';
  page.on('pageerror', (error) => failures.push(`${variant.preset}-ui${variant.uiSize} ${route}: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') failures.push(`${variant.preset}-ui${variant.uiSize} ${route}: ${msg.text()}`);
  });
  const settled = await trackNetwork(page);

  await page.goto(`${BASE}/#/`);
  const routes = await page.evaluate(
    async ({ preset, uiSize }) => {
      const [{ SCREENS }, { useDesign }] = await Promise.all([import('/src/app/routes.tsx'), import('/src/app/store.ts')]);
      useDesign.getState().reset();
      useDesign.getState().set({ toolbarOpen: false, windowPreset: preset });
      useDesign.getState().setSetting(['window.uiFontSize'], uiSize);
      return SCREENS.flatMap((s) => (s.states ? Object.keys(s.states).map((state) => `${s.id}/${state}`) : [s.id]));
    },
    { preset: variant.preset, uiSize: variant.uiSize },
  );

  for (route of routes) {
    await page.evaluate((hash) => (location.hash = hash), `#/${route}`);
    await settled();
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-fake-window]').screenshot({ path: `${dir}${route.replace('/', '--')}.png`, animations: 'disabled' });
    shots++;
  }
  await page.close();
}

await browser.close();
console.log(`${shots} screenshots in ${OUT}`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
