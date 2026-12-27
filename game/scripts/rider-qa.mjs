// Rider model/animation check: suit picker + persistence, pump/carve in
// Chase, Board and Eyes cameras, stall crouch, crash flail. Phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/rider-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
async function run(name, viewport, isMobile) {
  const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  // pick the grape suit, check label + persistence across reload
  await page.click('#suitRow .suitBtn:nth-child(5)');
  await page.waitForTimeout(400);
  const suitName = await page.evaluate(() => document.getElementById('suitName').textContent);
  await page.screenshot({ path: `game/qa/rider-${name}-menu.png` });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  const persisted = await page.evaluate(() => ({
    suitIdx: window.__foil.state().suitIdx,
    name: document.getElementById('suitName').textContent,
    pressed: document.querySelector('#suitRow .suitBtn:nth-child(5)').getAttribute('aria-pressed'),
  }));
  // surf start, pump, carve right with keyboard, chase screenshot mid-carve
  await page.click('#surfStart');
  await page.click('#goBtn');
  await page.waitForTimeout(1800);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(650); }
  await page.keyboard.down('ArrowRight');
  // headless SwiftShader runs sim time slowly: hold until actually banked
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => window.__foil.state().roll);
    if (Math.abs(r) > 18) break;
    if (i % 6 === 5) await page.evaluate(() => window.__foil.pump());
  }
  const carve = await page.evaluate(() => ({ state: window.__foil.state(), pose: window.__foil.pose() }));
  await page.screenshot({ path: `game/qa/rider-${name}-carve.png` });
  await page.keyboard.up('ArrowRight');
  await page.evaluate(() => window.__foil.pump());
  await page.waitForTimeout(220); // mid pump drive
  await page.screenshot({ path: `game/qa/rider-${name}-pump.png` });
  await page.evaluate(() => window.__foil.setCamMode('board'));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `game/qa/rider-${name}-board.png` });
  await page.evaluate(() => window.__foil.setCamMode('eyes'));
  await page.evaluate(() => window.__foil.pump());
  await page.waitForTimeout(700);
  await page.screenshot({ path: `game/qa/rider-${name}-eyes.png` });
  // stall: teleport slow and let speed fade without pumping
  await page.evaluate(() => { window.__foil.setCamMode('chase'); window.__foil.teleport(0, 150, 0); });
  let stall = null;
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(500);
    stall = await page.evaluate(() => window.__foil.state());
    if (stall.stallLevel > 0 || stall.mode !== 'riding') break;
  }
  await page.screenshot({ path: `game/qa/rider-${name}-stall.png` });
  // crash flail (restart first if the stall already ended the run)
  if (stall.mode !== 'riding') {
    await page.evaluate(() => window.__foil.start());
    await page.waitForTimeout(1200);
  }
  await page.evaluate(() => window.__foil.crash('QA crash', 'checking the flail'));
  await page.waitForTimeout(650);
  await page.screenshot({ path: `game/qa/rider-${name}-crash.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, JSON.stringify({
    suitName, persisted, carveRoll: +carve.state.roll.toFixed(1),
    shoulderX: +carve.pose.shoulderC.x.toFixed(2),
    wristLeadY: +carve.pose.wristLead.y.toFixed(2),
    wristTrailY: +carve.pose.wristTrail.y.toFixed(2),
    stallLevel: stall.stallLevel, stallMode: stall.mode, overflow, errors,
  }));
  if (errors.length || overflow > 0 || persisted.suitIdx !== 4 || persisted.pressed !== 'true')
    process.exitCode = 1;
  await ctx.close();
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
