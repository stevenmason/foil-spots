// Swell-reversal QA: seed 5 down-swell islands discovered, discover
// the 6th (Storm Island) -> swell auto-reverses toward Foil Paradise,
// persists across reload (applied instantly at boot), menu toggle
// flips it back. Phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/swell-qa.mjs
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
        points: 5000, upgrades: { speed: 0, glide: 0, turn: 0, motor: 0, parawing: 0 },
        stats: {}, discovered: ['tui-cay', 'koru-isle', 'mako-rock', 'paua-bay', 'whaleback'],
        checkpoint: 'tui-cay', areas: [], swellReversed: false,
      }));
    }
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  let st = await page.evaluate(() => window.__foil.state());
  const before = { swellReversed: st.swellReversed, swellAngle: +st.swellAngle.toFixed(2) };
  await page.click('#goBtn');
  await page.waitForTimeout(1200);
  /* approach Storm Island (1250,1550) inside discovery radius, in water */
  await page.evaluate(() => window.__foil.teleport(1250, 1290, Math.atan2(0, 1)));
  await page.waitForTimeout(6000); /* headless sim runs slow; turn is ~6 s sim */
  st = await page.evaluate(() => window.__foil.state());
  const feedback = await page.evaluate(() => document.getElementById('feedback').textContent);
  const afterFifth = { discovered: st.discovered, swellReversed: st.swellReversed,
    swellAngle: +st.swellAngle.toFixed(2), mode: st.mode, feedback };
  await page.screenshot({ path: `game/qa/${name}-swell-reversing.png` });
  /* reload: persisted direction applies instantly at boot */
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  st = await page.evaluate(() => window.__foil.state());
  const persisted = { swellReversed: st.swellReversed,
    swellAngle: +st.swellAngle.toFixed(2),
    progressReversed: (await page.evaluate(() => window.__foil.progress())).swellReversed };
  /* menu toggle back toward the islands */
  await page.evaluate(() => {
    document.getElementById('islandsBox').open = true;
    document.getElementById('islandsBox').scrollIntoView();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `game/qa/${name}-swell-menu.png` });
  const toggleBtns = await page.evaluate(() =>
    [...document.querySelectorAll('#swellBox button')].map(b => b.textContent));
  await page.evaluate(() =>
    document.querySelector('#swellBox button[data-swell="default"]').click());
  await page.waitForTimeout(2500);
  st = await page.evaluate(() => window.__foil.state());
  const toggledBack = { swellReversed: st.swellReversed,
    swellAngle: +st.swellAngle.toFixed(2),
    progressReversed: (await page.evaluate(() => window.__foil.progress())).swellReversed };
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, JSON.stringify({ before, afterFifth, persisted, toggleBtns,
    toggledBack, overflow, errors }));
  await ctx.close();
  if (errors.length || overflow > 0 || before.swellReversed
      || !afterFifth.discovered.includes('storm-island') || !afterFifth.swellReversed
      || afterFifth.swellAngle < 0.03
      || !persisted.swellReversed || !persisted.progressReversed
      || Math.abs(persisted.swellAngle - Math.PI) > 0.05
      || toggleBtns.length !== 2
      || toggledBack.swellReversed || toggledBack.progressReversed
      || toggledBack.swellAngle > Math.PI - 0.02) process.exitCode = 1;
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
