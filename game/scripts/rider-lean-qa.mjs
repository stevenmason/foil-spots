// Rider lean/model check: phone menu, chase carves both ways (normal
// counter-lean + big committed), Eyes hiding. Logs pose lean numbers.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/rider-lean-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: 'game/qa/rider-lean-phone-menu.png' });
await page.click('#surfStart');
await page.click('#goBtn');
await page.waitForTimeout(1800);
for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(650); }
async function carve(key, target, shot) {
  await page.keyboard.down(key);
  let st;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(350);
    st = await page.evaluate(() => window.__foil.state());
    if ((target > 0 && st.roll >= target) || (target < 0 && st.roll <= target)) break;
    if (i % 5 === 4) await page.evaluate(() => window.__foil.pump());
    if (st.mode !== 'riding') break;
  }
  const info = await page.evaluate(() => ({ state: window.__foil.state(), pose: window.__foil.pose() }));
  await page.screenshot({ path: shot });
  await page.keyboard.up(key);
  const r = info.state.roll * Math.PI / 180;
  const wx = v => +(v.x * Math.cos(r) - v.y * Math.sin(r)).toFixed(2);
  console.log(shot, JSON.stringify({
    mode: info.state.mode, roll: +info.state.roll.toFixed(1),
    bodyLeanDeg: +info.pose.bodyLeanDeg.toFixed(1),
    commit: +info.pose.carveCommit.toFixed(2),
    hipLocalX: +info.pose.hipC.x.toFixed(2), shoulderLocalX: +info.pose.shoulderC.x.toFixed(2),
    hipWorldX: wx(info.pose.hipC), shoulderWorldX: wx(info.pose.shoulderC),
    speedKn: +info.state.speedKn.toFixed(1),
  }));
  return info;
}
await carve('ArrowRight', 19, 'game/qa/rider-lean-phone-carve-right.png');
await page.evaluate(() => window.__foil.pump());
await carve('ArrowRight', 33, 'game/qa/rider-lean-phone-carve-right-big.png');
await page.evaluate(() => window.__foil.pump());
await carve('ArrowLeft', -19, 'game/qa/rider-lean-phone-carve-left.png');
await page.evaluate(() => { window.__foil.setCamMode('board'); window.__foil.pump(); });
await page.waitForTimeout(900);
await page.screenshot({ path: 'game/qa/rider-lean-phone-board.png' });
await page.evaluate(() => { window.__foil.setCamMode('eyes'); window.__foil.pump(); });
await page.waitForTimeout(900);
const eyes = await page.evaluate(() => window.__foil.state());
await page.screenshot({ path: 'game/qa/rider-lean-phone-eyes.png' });
console.log('eyes', JSON.stringify({ camMode: eyes.camMode, headVisible: eyes.headVisible, mode: eyes.mode, errors }));
if (errors.length) process.exitCode = 1;
await browser.close();
