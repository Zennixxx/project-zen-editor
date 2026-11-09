// Usage: node scripts/shot-drag.mjs <out.png>
// Drags the README.md tab over the lower edge of the first editor group and captures the drop overlay.
import { chromium } from 'playwright';

const [out] = process.argv.slice(2);
const base = process.env.BASE_URL ?? 'http://localhost:5199';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1420, height: 840 } });
await page.goto(`${base}/#/workbench`);
await page.evaluate(() => localStorage.setItem('zen-design', JSON.stringify({ state: { toolbarOpen: false }, version: 5 })));
await page.reload();
await page.waitForTimeout(1500);

const tab = page.locator('.dv-tab', { hasText: 'README.md' });
const target = page.locator('.dv-groupview').filter({ has: page.locator('.dv-tab', { hasText: 'models.py' }) });
const from = await tab.boundingBox();
const box = await target.boundingBox();
if (!from || !box) throw new Error('drag source or target not found');

// Synthetic HTML5 drag events: pauses mid-drag so the drop overlay can be captured.
const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height * 0.85, dataTransfer };
await tab.dispatchEvent('dragstart', { dataTransfer });
const content = target.locator('.dv-content-container');
await content.dispatchEvent('dragenter', at);
await content.dispatchEvent('dragover', at);
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
