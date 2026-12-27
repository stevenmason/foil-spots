// Areas check: menu list, teleport into sunset/harbour/lake/storm,
// discovery + scoring multiplier + weather, lake gate, persistence and
// area start after reload. Phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/areas-qa.mjs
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
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.getElementById('areasBox').open = true;
    document.getElementById('areasBox').scrollIntoView();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `game/qa/areas-${name}-menu.png` });
  const menuText = await page.evaluate(() => document.getElementById('areaList').innerText);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#goBtn');
  await page.waitForTimeout(1500);
  const stops = [
    ['sunset', -720, 250, Math.PI],
    ['harbour', 700, 660, Math.atan2(0.66, 0.75)],
    ['lake', -180, 912, 0],
    ['storm', -1090, -1280, Math.atan2(-0.55, -0.83)],
  ];
  const seen = {};
  for (const [id, x, z, h] of stops) {
    await page.evaluate(([x, z, h]) => window.__foil.teleport(x, z, h), [x, z, h]);
    await page.waitForTimeout(id === 'storm' ? 4500 : 2800);
    for (let i = 0; i < 2; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(500); }
    seen[id] = await page.evaluate(() => {
      const s = window.__foil.state();
      return { mode: s.mode, area: s.currentArea, mult: +s.areaMult.toFixed(2),
        areas: s.areas, discovered: s.discovered, gates: s.gates,
        weatherStorm: +s.weather.storm.toFixed(2), weatherSunset: +s.weather.sunset.toFixed(2),
        tag: document.getElementById('areaText').textContent };
    });
    await page.screenshot({ path: `game/qa/areas-${name}-${id}.png` });
    if (seen[id].mode !== 'riding') { // crashed in the big stuff: restart, keep discoveries
      await page.evaluate(() => window.__foil.start());
      await page.waitForTimeout(1200);
    }
  }
  // persistence + lake area start from the menu
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(900);
  const persisted = await page.evaluate(() => window.__foil.progress());
  await page.evaluate(() => {
    document.getElementById('areasBox').open = true;
    document.getElementById('areasBox').scrollIntoView();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `game/qa/areas-${name}-menu-unlocked.png` });
  const lakeBtn = await page.evaluateHandle(() => {
    const rows = [...document.querySelectorAll('#areaList .islandRow')];
    const row = rows.find(r => r.innerText.includes('Lake'));
    return row ? row.querySelector('button') : null;
  });
  let lakeStart = null;
  if (lakeBtn) {
    await lakeBtn.asElement().evaluate(el => el.click()); // swiftshader click can hang on the blurred card
    await page.waitForTimeout(600);
    await page.evaluate(() => document.getElementById('goBtn').scrollIntoView());
    await page.evaluate(() => document.getElementById('goBtn').click());
    await page.waitForTimeout(2200);
    lakeStart = await page.evaluate(() => {
      const s = window.__foil.state();
      return { mode: s.mode, start: s.start, x: Math.round(s.x), z: Math.round(s.z), area: s.currentArea };
    });
    await page.screenshot({ path: `game/qa/areas-${name}-lake-start.png` });
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, JSON.stringify({ menuUnknown: menuText.includes('???'), seen,
    persistedAreas: persisted.areas, persistedDiscovered: persisted.discovered,
    lakeStart, overflow, errors }));
  const ok = !errors.length && overflow <= 0 &&
    persisted.areas.includes('sunset-reef') && persisted.areas.includes('harbour') &&
    persisted.areas.includes('lake') && persisted.discovered.includes('storm-island') &&
    seen.storm.mult > 1.8 && seen.lake.gates >= 1 && lakeStart && lakeStart.mode === 'riding';
  if (!ok) process.exitCode = 1;
  await ctx.close();
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
