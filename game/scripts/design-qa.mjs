// Design-system QA: menu tabs, shop, HUD, pause, crash at phone
// (320/390), landscape and desktop sizes; fails on clipped chrome,
// horizontal overflow, missing Start button or page errors.
// Usage: npm run build && npx vite preview --port 4173 &
//        node game/scripts/design-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });

async function clipped(page) {
  return page.evaluate(() => {
    const bad = [];
    const check = (el, name) => {
      if (!el || el.classList.contains('hidden')) return;
      const b = el.getBoundingClientRect();
      if (b.width && (b.left < -1 || b.right > innerWidth + 1)) bad.push(name);
    };
    for (const id of ['stats','sysBtns','camSeg','infoStack','meters','gearCol',
      'pumpBtn','joystick','menuHead','menuFoot','goBtn','pointsPill'])
      check(document.getElementById(id), id);
    document.querySelectorAll('#menuTabs button').forEach((b, i) => check(b, 'tab' + i));
    const card = document.querySelector('.overlay:not(.hidden) .card');
    if (card) {
      const b = card.getBoundingClientRect();
      if (b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1)
        bad.push('card');
    }
    if (document.documentElement.scrollWidth > innerWidth) bad.push('h-overflow');
    return bad;
  });
}

async function run(name, viewport, isMobile) {
  const page = await browser.newPage({ viewport, isMobile, hasTouch: isMobile });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const report = { name };
  await page.screenshot({ path: `game/qa/design-${name}-menu.png` });
  report.menuClip = await clipped(page);

  // every tab: panel shows, Start stays reachable, nothing clips
  for (const tab of ['upgrades', 'explore', 'more', 'ride']) {
    await page.click(`#menuTabs button[data-tab="${tab}"]`);
    await page.waitForTimeout(250);
    const state = await page.evaluate(t => ({
      panel: !document.querySelector(`[data-panel="${t}"]`).classList.contains('hidden'),
      goVisible: (() => { const b = document.getElementById('goBtn').getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight + 1; })(),
    }), tab);
    report[tab] = { ...state, clip: await clipped(page) };
    if (tab === 'upgrades' || tab === 'more')
      await page.screenshot({ path: `game/qa/design-${name}-${tab}.png` });
  }
  // settings collapsible inside More
  await page.click('#menuTabs button[data-tab="more"]');
  await page.evaluate(() => { const c = document.querySelector('#menuOverlay .card'); c.scrollTop = c.scrollHeight; });
  await page.waitForTimeout(200);
  await page.click('#settingsBox summary');
  await page.waitForTimeout(250);
  report.settingsClip = await clipped(page);
  if (name === 'phone-390')
    await page.screenshot({ path: `game/qa/design-${name}-settings.png` });

  // ride: HUD, pause, crash, then crash -> Upgrades lands on shop tab
  await page.click('#menuTabs button[data-tab="ride"]');
  await page.click('#surfStart');
  await page.click('#goBtn');
  await page.waitForTimeout(2200);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__foil.pump()); await page.waitForTimeout(620); }
  report.mode = await page.evaluate(() => window.__foil.state().mode);
  report.hudClip = await clipped(page);
  await page.screenshot({ path: `game/qa/design-${name}-hud.png` });
  await page.click('#pauseBtn');
  await page.waitForTimeout(400);
  report.pauseClip = await clipped(page);
  await page.screenshot({ path: `game/qa/design-${name}-pause.png` });
  await page.click('#resumeBtn');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__foil.crash('QA crash'));
  await page.waitForFunction(() =>
    !document.getElementById('crashOverlay').classList.contains('hidden'),
    null, { timeout: 90000 });
  await page.waitForTimeout(300);
  report.crashClip = await clipped(page);
  await page.screenshot({ path: `game/qa/design-${name}-crash.png` });
  await page.click('#changeBtn', { timeout: 60000 });
  await page.waitForTimeout(400);
  report.crashToShop = await page.evaluate(() =>
    !document.querySelector('[data-panel="upgrades"]').classList.contains('hidden'));
  report.errors = errors;
  console.log(JSON.stringify(report));
  const bad = errors.length || report.mode !== 'riding' || !report.crashToShop ||
    ['menuClip','settingsClip','hudClip','pauseClip','crashClip'].some(k => report[k].length) ||
    ['upgrades','explore','more','ride'].some(k => !report[k].panel || !report[k].goVisible || report[k].clip.length);
  if (bad) process.exitCode = 1;
  await page.close();
}

const only = (process.env.QA_ONLY || '').split(',').filter(Boolean);
const runs = [
  ['phone-320', { width: 320, height: 568 }, true],
  ['phone-390', { width: 390, height: 844 }, true],
  ['landscape-844', { width: 844, height: 390 }, true],
  ['desktop-1280', { width: 1280, height: 800 }, false],
];
for (const [name, viewport, isMobile] of runs)
  if (!only.length || only.includes(name)) await run(name, viewport, isMobile);
await browser.close();
