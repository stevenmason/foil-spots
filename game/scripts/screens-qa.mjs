// Screen-by-screen phone review QA: every menu tab + collapsible,
// HUD, tutorial, pause and crash card at 390px (320 crash/menu too).
// Seeds mid-game progress (5/7 islands, points, upgrades, records)
// so screens show realistic content, not first-run empties.
// Usage: npm run build && npx vite preview --port 4173 &
//        node game/scripts/screens-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });

const SEED = () => {
  localStorage.setItem('foil-game:progress-v1', JSON.stringify({
    points: 15786,
    upgrades: { speed: 3, glide: 2, turn: 4, stamina: 2, motor: 2, parawing: 1 },
    stats: { runs: 64, foilTime: 3720, distance: 48200, links: 31, pocketCarves: 58,
      bigTurns: 112, jumps: 19, airTime: 41.2, perfectPumps: 340, stallSaves: 12,
      sharkNearMisses: 1, topSpeed: 11.4, pointsEarned: 52140, bestScore: 4200,
      motorBoosts: 9, parawingDeploys: 6, parawingTime: 54 },
    discovered: ['tui-cay', 'koru-isle', 'mako-rock', 'paua-bay', 'storm-island'],
    checkpoint: 'koru-isle', areas: ['sunset-reef', 'harbour'], swellReversed: false }));
  localStorage.setItem('foil-game:prefs-v1', JSON.stringify({
    bestTime: 184, bestDist: 2310, tutorialDone: true }));
  const board = Array.from({ length: 7 }, (_, i) => ({
    id: 'seed-' + i,
    score: 4200 - i * 480, start: ['Surf', 'Dock', 'Koru Isle dock'][i % 3],
    foil: ['Surf', 'Mid', 'Glide'][i % 3], foilTime: 184 - i * 17,
    distance: 2310 - i * 240, date: Date.now() - i * 86400000 }));
  localStorage.setItem('foil-game:records-v1', JSON.stringify({ leaderboard: board, ghosts: {} }));
};

async function overflow(page) {
  return page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth) bad.push('h-overflow');
    for (const el of document.querySelectorAll(
      '#stats,#sysBtns,#camSeg,#infoStack,#meters,#gearCol,#pumpBtn,#joystick,' +
      '#menuHead,#menuFoot,#crashStats,#crashOverlay .card,#pauseOverlay .card')) {
      if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
      if (el.classList.contains('hidden')) continue;
      const b = el.getBoundingClientRect();
      if (b.width && (b.left < -1 || b.right > innerWidth + 1)) bad.push(el.id || el.className);
    }
    return bad;
  });
}

async function shot(page, name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `game/qa/screens-${name}.png` });
  console.log(name, JSON.stringify(await overflow(page)));
}

const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(SEED);
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await page.waitForTimeout(1000);
await shot(page, '390-ride');

await page.click('#tab-upgrades');
await shot(page, '390-upgrades-top');
await page.evaluate(() => {
  const c = document.querySelector('#menuOverlay .card');
  c.scrollTop = c.scrollHeight;
});
await shot(page, '390-upgrades-bottom');

await page.click('#tab-explore');
await shot(page, '390-explore-top');
await page.evaluate(() => {
  const c = document.querySelector('#menuOverlay .card');
  c.scrollTop = c.scrollHeight * 0.55;
});
await shot(page, '390-explore-mid');
await page.evaluate(() => { document.getElementById('areasBox').open = true; });
await page.evaluate(() => {
  const c = document.querySelector('#menuOverlay .card');
  c.scrollTop = c.scrollHeight;
});
await shot(page, '390-explore-areas');

await page.click('#tab-more');
await shot(page, '390-more-top');
for (const [id, name] of [['recordsBox', 'records'], ['statsBox', 'stats'],
                          ['settingsBox', 'settings'], ['howto', 'howto']]) {
  await page.evaluate((boxId) => {
    document.querySelectorAll('#panel-more details').forEach(d => { d.open = d.id === boxId; });
    document.getElementById(boxId).scrollIntoView({ block: 'start' });
  }, id);
  await shot(page, `390-more-${name}`);
}

// HUD riding (surf start, pumped up to speed)
await page.click('#tab-ride');
await page.click('#surfStart');
await page.click('#goBtn');
await page.waitForTimeout(1800);
for (let i = 0; i < 4; i++) {
  await page.evaluate(() => window.__foil.pump());
  await page.waitForTimeout(620);
}
await shot(page, '390-hud');
console.log('hud state', JSON.stringify(await page.evaluate(() => {
  const s = window.__foil.state();
  return { mode: s.mode, speedKn: +s.speedKn.toFixed(1), score: Math.floor(s.score) };
})));

// pause
await page.click('#pauseBtn');
await shot(page, '390-pause');
await page.click('#resumeBtn');
await page.waitForTimeout(300);

// crash card with Steven's screenshot values (0:42 / 509 m / 21.1 kn)
await page.evaluate(() => window.__foil.crash(
  'Swallowed by a wave',
  'A crest closed over the board. More speed before the section, or turn off earlier.'));
await page.waitForFunction(() =>
  !document.getElementById('crashOverlay').classList.contains('hidden'),
  null, { timeout: 30000 });
await page.evaluate(() => {
  document.getElementById('cTime').textContent = '0:42';
  document.getElementById('cDist').textContent = '509 m';
  document.getElementById('cTop').textContent = '21.1 kn';
});
await shot(page, '390-crash');
console.log('crash stat widths', JSON.stringify(await page.evaluate(() =>
  [...document.querySelectorAll('#crashStats .stat')].map(el => ({
    text: el.textContent.trim(), h: Math.round(el.getBoundingClientRect().height),
    bH: Math.round(el.querySelector('b').getBoundingClientRect().height) })))));
await ctx.close();

// tutorial: fresh profile, guided start prompt
const ctx2 = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p2 = await ctx2.newPage();
p2.on('pageerror', e => errors.push(String(e)));
await p2.goto(url, { waitUntil: 'networkidle' });
await p2.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await p2.waitForTimeout(800);
await shot(p2, '390-fresh-ride');
const hasBanner = await p2.evaluate(() =>
  !document.getElementById('tutorialBanner').classList.contains('hidden'));
console.log('tutorial banner', hasBanner);
if (hasBanner) await p2.click('#tutorialStart'); else await p2.click('#goBtn');
await p2.waitForTimeout(2200);
for (let i = 0; i < 3; i++) {
  await p2.evaluate(() => window.__foil.pump());
  await p2.waitForTimeout(620);
}
await shot(p2, '390-tutorial');
console.log('prompt', JSON.stringify(await p2.evaluate(() => ({
  prompt: document.getElementById('prompt').textContent,
  skip: !document.getElementById('tutorialSkip').classList.contains('hidden'),
}))));
await ctx2.close();

// 320px: menu + crash (narrowest supported)
const ctx3 = await browser.newContext({
  viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true });
const p3 = await ctx3.newPage();
p3.on('pageerror', e => errors.push(String(e)));
await p3.addInitScript(SEED);
await p3.goto(url, { waitUntil: 'networkidle' });
await p3.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await p3.waitForTimeout(800);
await shot(p3, '320-ride');
await p3.click('#tab-upgrades');
await shot(p3, '320-upgrades');
await p3.click('#tab-ride');
await p3.click('#goBtn');
await p3.waitForTimeout(1500);
await p3.evaluate(() => window.__foil.crash(
  'Swallowed by a wave',
  'A crest closed over the board. More speed before the section, or turn off earlier.'));
await p3.waitForFunction(() =>
  !document.getElementById('crashOverlay').classList.contains('hidden'),
  null, { timeout: 30000 });
await p3.evaluate(() => {
  document.getElementById('cTime').textContent = '12:42';
  document.getElementById('cDist').textContent = '12.51 km';
  document.getElementById('cTop').textContent = '28.4 kn';
});
await shot(p3, '320-crash');
await ctx3.close();

console.log('errors', JSON.stringify(errors));
await browser.close();
