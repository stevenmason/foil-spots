// Foil Paradise QA: seed 6 islands (incl. Storm) + reversed swell,
// discover Paradise down-swell -> +3000, rainbow/dolphins/weather,
// Rainbow drop-in start unlocks and previews north-east of the island
// facing south-west (reversed). Phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/paradise-qa.mjs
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
  await page.addInitScript(() => {
    if (!localStorage.getItem('foil-game:progress-v1')) {
      localStorage.setItem('foil-game:progress-v1', JSON.stringify({
        points: 9000, upgrades: { speed: 0, glide: 0, turn: 0, motor: 0, parawing: 0 },
        stats: {}, discovered: ['tui-cay', 'koru-isle', 'mako-rock', 'paua-bay',
          'whaleback', 'storm-island'],
        checkpoint: 'storm-island', areas: [], swellReversed: true,
      }));
    }
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  const before = await page.evaluate(() => {
    const st = window.__foil.state();
    return { swellReversed: st.swellReversed, discovered: st.discovered.length,
      points: window.__foil.progress().points };
  });
  await page.click('#goBtn');
  await page.waitForTimeout(1200);
  /* approach Paradise (-1450,1750) from the north-east, down the
     reversed swell, inside discovery radius but in open water */
  await page.evaluate(() => window.__foil.teleport(-1330, 1620, Math.atan2(-0.68, 0.73)));
  await page.waitForTimeout(5000);
  const st = await page.evaluate(() => window.__foil.state());
  const feedback = await page.evaluate(() => document.getElementById('feedback').textContent);
  const after = { discovered: st.discovered, mode: st.mode, feedback,
    area: st.currentArea, weatherParadise: +(st.weather.paradise || 0).toFixed(2),
    points: (await page.evaluate(() => window.__foil.progress())).points };
  await page.screenshot({ path: `game/qa/${name}-paradise.png` });
  /* reload (persistence): Rainbow drop-in unlocked, preview NE facing SW */
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.getElementById('areasBox').open = true;
    document.getElementById('areasBox').scrollIntoView();
  });
  await page.waitForTimeout(500);
  const areaRows = await page.evaluate(() =>
    [...document.querySelectorAll('#areaList .islandRow')].map(r => r.textContent.trim()));
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#areaList .islandRow')];
    const row = rows.find(r => r.textContent.includes('Foil Paradise'));
    row.querySelector('button').click();
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1500);
  const preview = await page.evaluate(() => {
    const st2 = window.__foil.state();
    return { x: Math.round(st2.x), z: Math.round(st2.z),
      headingDeg: Math.round(st2.heading * 180 / Math.PI) };
  });
  await page.screenshot({ path: `game/qa/${name}-paradise-start.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, JSON.stringify({ before, after, areaRows, preview, overflow, errors }));
  await ctx.close();
  if (errors.length || overflow > 0 || !before.swellReversed
      || !after.discovered.includes('foil-paradise')
      || after.points - before.points < 3000
      || after.weatherParadise < 0.3
      || !areaRows.some(r => r.includes('Rainbow drop-in'))
      /* reversed drop-in: north-east of island, heading south-west */
      || !(preview.x > -1450 && preview.z < 1750)
      || !(Math.sin(preview.headingDeg * Math.PI / 180) < -0.2
           && Math.cos(preview.headingDeg * Math.PI / 180) > 0.5)) process.exitCode = 1;
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
