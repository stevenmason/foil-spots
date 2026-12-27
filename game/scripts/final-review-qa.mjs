// Final review QA: tabbed menu (incl. keyboard pattern + tap size),
// riding/carve pose numbers, Board/Eyes, pause, crash -> Upgrades,
// at phone 320/390, landscape and desktop. Fails on clipping,
// horizontal overflow, broken tabs or page errors.
// Usage: npm run build && npx vite preview --port 4173 &
//        node game/scripts/final-review-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });

async function clipped(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const id of ['stats', 'sysBtns', 'camSeg', 'infoStack', 'meters',
      'gearCol', 'pumpBtn', 'joystick', 'menuHead', 'menuFoot', 'goBtn']) {
      const el = document.getElementById(id);
      if (!el || el.classList.contains('hidden') || !el.offsetParent) continue;
      const b = el.getBoundingClientRect();
      if (b.width && (b.left < -1 || b.right > innerWidth + 1)) bad.push(id);
    }
    if (document.documentElement.scrollWidth > innerWidth) bad.push('h-overflow');
    return bad;
  });
}

async function run(name, viewport, isMobile, full) {
  const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const report = { name, errors };
  await page.screenshot({ path: `game/qa/final-${name}-menu.png` });
  report.menuClip = await clipped(page);
  report.tabs = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('#menuTabs button')];
    return {
      heights: btns.map(b => Math.round(b.getBoundingClientRect().height)),
      roving: btns.map(b => b.tabIndex),
      controls: btns.every(b =>
        document.getElementById(b.getAttribute('aria-controls'))?.getAttribute('role') === 'tabpanel'),
      stallEmpty: document.getElementById('stall').textContent === '',
      title: document.title,
    };
  });
  // keyboard tab pattern: focus Ride, ArrowRight -> Upgrades, End -> More
  await page.focus('#tab-ride');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  report.keyTab = await page.evaluate(() => ({
    selected: document.querySelector('#menuTabs button[aria-selected="true"]').dataset.tab,
    focused: document.activeElement.id,
    panel: !document.getElementById('panel-upgrades').classList.contains('hidden'),
    note: document.getElementById('difficultyNote').textContent.slice(0, 40),
  }));
  await page.screenshot({ path: `game/qa/final-${name}-upgrades.png` });
  await page.keyboard.press('End');
  await page.waitForTimeout(250);
  report.keyEnd = await page.evaluate(() =>
    document.querySelector('#menuTabs button[aria-selected="true"]').dataset.tab);
  if (!full) {
    console.log(JSON.stringify(report));
    if (errors.length || report.menuClip.length || !report.tabs.controls ||
        report.keyTab.selected !== 'upgrades' || report.keyEnd !== 'more')
      process.exitCode = 1;
    await ctx.close();
    return;
  }
  await page.click('#tab-ride');
  await page.click('#surfStart');
  await page.click('#goBtn');
  await page.waitForTimeout(2000);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.__foil.pump());
    await page.waitForTimeout(620);
  }
  report.mode = await page.evaluate(() => window.__foil.state().mode);
  report.hudClip = await clipped(page);
  await page.screenshot({ path: `game/qa/final-${name}-riding.png` });
  // normal carve: counter-lean numbers from the live pose
  await page.keyboard.down('ArrowRight');
  let pose = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => ({
      state: window.__foil.state(), pose: window.__foil.pose() }));
    pose = s;
    if (s.state.roll >= 19 || s.state.mode !== 'riding') break;
    if (i % 5 === 4) await page.evaluate(() => window.__foil.pump());
  }
  await page.screenshot({ path: `game/qa/final-${name}-carve.png` });
  await page.keyboard.up('ArrowRight');
  report.carve = {
    roll: +pose.state.roll.toFixed(1),
    bodyLeanDeg: +pose.pose.bodyLeanDeg.toFixed(1),
    commit: +pose.pose.carveCommit.toFixed(2),
    mode: pose.state.mode,
  };
  await page.evaluate(() => { window.__foil.setCamMode('board'); window.__foil.pump(); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `game/qa/final-${name}-board.png` });
  await page.evaluate(() => { window.__foil.setCamMode('eyes'); window.__foil.pump(); });
  await page.waitForTimeout(800);
  report.eyes = await page.evaluate(() => {
    const s = window.__foil.state();
    return { camMode: s.camMode, headVisible: s.headVisible, mode: s.mode };
  });
  await page.screenshot({ path: `game/qa/final-${name}-eyes.png` });
  await page.click('#pauseBtn');
  await page.waitForTimeout(400);
  report.pauseClip = await clipped(page);
  await page.screenshot({ path: `game/qa/final-${name}-pause.png` });
  await page.click('#resumeBtn');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__foil.crash('QA crash', 'final review'));
  await page.waitForFunction(() =>
    !document.getElementById('crashOverlay').classList.contains('hidden'),
    null, { timeout: 60000 });
  await page.waitForTimeout(300);
  report.crashClip = await clipped(page);
  await page.screenshot({ path: `game/qa/final-${name}-crash.png` });
  await page.click('#changeBtn');
  await page.waitForTimeout(400);
  report.crashToShop = await page.evaluate(() =>
    !document.getElementById('panel-upgrades').classList.contains('hidden'));
  console.log(JSON.stringify(report));
  if (errors.length || report.mode !== 'riding' || !report.crashToShop ||
      report.menuClip.length || report.hudClip.length ||
      report.pauseClip.length || report.crashClip.length ||
      !report.tabs.controls || report.keyTab.selected !== 'upgrades' ||
      report.keyEnd !== 'more' || report.eyes.headVisible)
    process.exitCode = 1;
  await ctx.close();
}

await run('phone-320', { width: 320, height: 568 }, true, false);
await run('phone-390', { width: 390, height: 844 }, true, true);
await run('landscape-844', { width: 844, height: 390 }, true, false);
await run('desktop-1280', { width: 1280, height: 800 }, false, true);
await browser.close();
