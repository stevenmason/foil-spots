/* Navigation arrow QA: compass/home arrows must be screen-relative
   and unmirrored in every camera mode. Headless software WebGL runs
   sim/camera time far slower than wall time, so each case re-teleports
   (holding position/heading) until the camera view settles near the
   heading, then reads the arrows. */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
await page.waitForTimeout(1000);
await page.click('#goBtn');
await page.waitForTimeout(1500);

const read = () => page.evaluate(() => {
  const s = window.__foil.state();
  return {
    mode: s.mode, camMode: s.camMode, x: s.x, z: s.z, heading: s.heading,
    viewHeading: s.viewHeading, compassId: s.compassId, compassDist: s.compassDist,
    compassArrowDeg: s.compassArrowDeg, homeArrowDeg: s.homeArrowDeg,
    compassText: document.getElementById('compassText').textContent,
    compassTransform: document.getElementById('compassArrow').style.transform,
    homeText: document.getElementById('homeDist').textContent,
    homeTransform: document.getElementById('homeArrow').style.transform,
    homeHidden: document.getElementById('homeTag').classList.contains('hidden'),
  };
});
const wrapDeg = d => ((d + 540) % 360) - 180;
const wrapRad = a => Math.atan2(Math.sin(a), Math.cos(a));
let failures = 0;
const check = (name, cond, detail) => {
  console.log(name, cond ? 'OK' : 'FAIL', JSON.stringify(detail));
  if (!cond) failures++;
};
async function settle(cam, x, z, heading) {
  await page.evaluate(c => window.__foil.setCamMode(c), cam);
  let s = null;
  for (let i = 0; i < 80; i++) {
    await page.evaluate(([px, pz, h]) => window.__foil.teleport(px, pz, h), [x, z, heading]);
    await page.waitForTimeout(500);
    s = await read();
    if (s.mode === 'riding' && Math.abs(wrapRad(s.viewHeading - heading)) < 0.4) break;
  }
  return s;
}

/* NE of home (300,-300) riding north: home is south-west =
   behind-left (~-135); nearest land Tui Cay (430,-380) is
   north-east = ahead-right (~+58). */
for (const cam of ['chase', 'board', 'eyes']) {
  const s = await settle(cam, 300, -300, Math.PI);
  check(cam + ' home-behind-left', !s.homeHidden && Math.abs(wrapDeg(s.homeArrowDeg) + 135) < 40, s);
  check(cam + ' compass-ahead-right', s.compassId === 'tui-cay' && s.compassArrowDeg > 15 && s.compassArrowDeg < 95, s);
  await page.screenshot({ path: `game/qa/navigation-${cam}-390.png` });
}

/* NW of home (-300,-300) riding north: home south-east =
   behind-right (~+135); Koru Isle (-520,-260) west =
   behind-left (~-100). */
const west = await settle('chase', -300, -300, Math.PI);
check('chase home-behind-right', Math.abs(wrapDeg(west.homeArrowDeg) - 135) < 40, west);
check('chase compass-behind-left', west.compassId === 'koru-isle' && west.compassArrowDeg < -60, west);

/* North of home riding south: home straight ahead (~0). */
const south = await settle('chase', 0, -300, 0);
check('chase home-ahead', Math.abs(wrapDeg(south.homeArrowDeg)) < 40, south);

console.log('errors', errors);
if (errors.length) failures++;
await browser.close();
process.exit(failures ? 1 : 0);
