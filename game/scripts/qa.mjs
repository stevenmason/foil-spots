// Headless playability check: menu -> surf start -> pump -> cameras, phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node scripts/qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
async function run(name, viewport, isMobile) {
  const page = await browser.newPage({ viewport, isMobile, hasTouch: isMobile });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `game/qa/${name}-menu.png` });
  const menu = await page.evaluate(() => window.__foil.state());
  await page.click('#surfStart');
  await page.click('#goBtn');
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(680); }
  const riding = await page.evaluate(() => window.__foil.state());
  await page.screenshot({ path: `game/qa/${name}-riding.png` });
  await page.evaluate(() => window.__foil.setCamMode('board'));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `game/qa/${name}-board.png` });
  await page.evaluate(() => window.__foil.setCamMode('eyes'));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `game/qa/${name}-eyes.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, JSON.stringify({ menuMode: menu.mode, mode: riding.mode, speedKn: +riding.speedKn.toFixed(1),
    foilTime: +riding.foilTime.toFixed(1), distance: Math.round(riding.distance), pumpCount: riding.pumpCount,
    overflow, errors }));
  await page.close();
  if (errors.length || riding.mode !== 'riding' || overflow > 0) process.exitCode = 1;
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
