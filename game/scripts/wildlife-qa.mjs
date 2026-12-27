// Wildlife + stamina shop QA: seed points, check shop card, ride,
// force fish school + shark, screenshot both.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => {
  const raw = localStorage.getItem('foil-game:progress-v1');
  const p = raw ? JSON.parse(raw) : {};
  p.points = 5000;
  localStorage.setItem('foil-game:progress-v1', JSON.stringify(p));
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await page.waitForTimeout(1200);
const shopText = await page.evaluate(() =>
  document.getElementById('shop')?.textContent || document.body.textContent);
await page.click('#surfStart');
await page.click('#goBtn');
await page.waitForTimeout(2000);
for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(680); }
const riding = await page.evaluate(() => window.__foil.state());
await page.evaluate(() => window.__foil.forceFish());
await page.waitForTimeout(700);
const fish = await page.evaluate(() => window.__foil.state().wildlife);
await page.screenshot({ path: 'game/qa/wildlife-fish-390.png' });
await page.evaluate(() => window.__foil.forceShark());
await page.waitForTimeout(1600);
const shark = await page.evaluate(() => window.__foil.state().wildlife);
await page.screenshot({ path: 'game/qa/wildlife-shark-390.png' });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
console.log(JSON.stringify({
  staminaCard: /Pump Stamina/.test(shopText),
  mode: riding.mode, speedKn: +riding.speedKn.toFixed(1),
  clearance: +riding.clearance.toFixed(2), submersion: +riding.submersion.toFixed(2),
  fish, shark, overflow, errors }));
if (errors.length || riding.mode !== 'riding' || !/Pump Stamina/.test(shopText)
  || fish.fish === 0 || !shark.shark || overflow > 0) process.exitCode = 1;
await browser.close();
