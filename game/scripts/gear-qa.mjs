// Gear QA: seeded motor+parawing, one extra-life wing deploy (second
// tap must not refill), one 4 s motor boost tap (second tap spent),
// powered seconds pay 0, and a later stall crashes — nothing
// auto-rescues. Phone + desktop.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/gear-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = process.env.QA_URL || 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });

async function run(name, viewport, isMobile) {
  const page = await browser.newPage({ viewport, isMobile, hasTouch: isMobile });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('foil-game:progress-v1', JSON.stringify({
      points: 5000,
      upgrades: { speed: 0, glide: 0, turn: 0, motor: 3, parawing: 3 },
      stats: {}, discovered: [], checkpoint: null, areas: ['harbour'],
    }));
    localStorage.setItem('foil-game:prefs-v1', JSON.stringify({
      foilIdx: 1, startType: 'area:harbour', camMode: 'chase',
      comfort: 'dynamic', controlMode: 'joystick', muted: true,
    }));
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__foil, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const shop = await page.evaluate(() => document.getElementById('shopRow').children.length);
  await page.screenshot({ path: `game/qa/${name}-gear-menu.png` });
  await page.click('#goBtn');
  await page.waitForTimeout(1500);
  let st = await page.evaluate(() => window.__foil.state());
  const start = { mode: st.mode, motorUsed: st.motorUsed, wingUsed: st.wingUsed,
    windKn: +(st.wind.speed * 1.944).toFixed(0), windRel: +st.windRel.toFixed(2) };
  /* deploy the one parawing in the harbour: heading is downwind */
  const scoreBeforeWing = st.score;
  await page.evaluate(() => window.__foil.deployParawing());
  await page.waitForTimeout(9000); /* headless sim runs slow */
  st = await page.evaluate(() => window.__foil.state());
  const wing = { wingUp: st.wingUp, wingUsed: st.wingUsed, wingK: +st.wingK.toFixed(2),
    wingTimeLeft: +st.wingTimeLeft.toFixed(1), visible: st.wingVisible,
    speedKn: +st.speedKn.toFixed(1), powered: st.powered,
    scoreDelta: +(st.score - scoreBeforeWing).toFixed(1) };
  await page.screenshot({ path: `game/qa/${name}-gear-wing.png` });
  /* second tap must NOT refill the wing clock */
  const wingLeftBefore = st.wingTimeLeft;
  await page.evaluate(() => window.__foil.deployParawing());
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__foil.state());
  const wingSecondTap = { wingTimeLeft: +st.wingTimeLeft.toFixed(1),
    refilled: st.wingTimeLeft > wingLeftBefore + 0.5 };
  /* fire the one motor boost tap */
  await page.evaluate(() => window.__foil.fireMotorBoost());
  await page.waitForTimeout(2500);
  st = await page.evaluate(() => window.__foil.state());
  const motor = { motorUsed: st.motorUsed, motorOn: st.motorOn,
    motorBoostT: +st.motorBoostT.toFixed(1), speedKn: +st.speedKn.toFixed(1),
    powered: st.powered };
  await page.screenshot({ path: `game/qa/${name}-gear-motor.png` });
  /* second tap must NOT refill the boost */
  const boostBefore = st.motorBoostT;
  await page.evaluate(() => window.__foil.fireMotorBoost());
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__foil.state());
  const motorSecondTap = { motorBoostT: +st.motorBoostT.toFixed(1),
    refilled: st.motorBoostT > boostBefore + 0.5 };
  /* no auto-rescue any more: force a stall with gear spent (or still
     counting down — either way nothing relaunches automatically;
     wing drive may keep it alive, so only assert when unpowered) */
  await page.evaluate(() => window.__foil.forceStall());
  await page.waitForTimeout(4000);
  st = await page.evaluate(() => window.__foil.state());
  const stall = { mode: st.mode, powered: st.powered, speedKn: +st.speedKn.toFixed(1) };
  await page.screenshot({ path: `game/qa/${name}-gear-stall.png` });
  /* fresh run, stall with gear untouched: crashes (no auto-rescue) */
  await page.evaluate(() => window.__foil.start());
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__foil.forceStall());
  await page.waitForTimeout(2500);
  st = await page.evaluate(() => window.__foil.state());
  const stallNoSave = { mode: st.mode };
  /* fresh run, stall + manual wing tap in the same beat: extra life */
  await page.evaluate(() => window.__foil.start());
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__foil.forceStall(); window.__foil.deployParawing(); });
  await page.waitForTimeout(3000);
  st = await page.evaluate(() => window.__foil.state());
  const stallWingSave = { mode: st.mode, wingUsed: st.wingUsed, wingUp: st.wingUp,
    speedKn: +st.speedKn.toFixed(1), stallKn: +(st.stallSpeed * 1.944).toFixed(1) };
  await page.screenshot({ path: `game/qa/${name}-gear-wingsave.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const gearBtns = await page.evaluate(() => ({
    motor: !!document.getElementById('motorBtn'),
    wing: !!document.getElementById('wingBtn'),
    batteryRowGone: !document.getElementById('batteryRow'),
  }));
  console.log(name, JSON.stringify({ shopCards: shop, start, wing, wingSecondTap,
    motor, motorSecondTap, stall, stallNoSave, stallWingSave, gearBtns, overflow, errors }));
  await page.close();
  if (errors.length || shop !== 5 || start.motorUsed || start.wingUsed
      || !wing.wingUp || !wing.wingUsed || wing.wingK < 0.3 || !wing.visible
      || !wing.powered || wing.scoreDelta > 1 || wingSecondTap.refilled
      || !motor.motorUsed || !motor.powered || motorSecondTap.refilled
      || stallNoSave.mode !== 'crashed'
      || stallWingSave.mode !== 'riding' || !stallWingSave.wingUp
      || stallWingSave.speedKn <= stallWingSave.stallKn
      || !gearBtns.batteryRowGone || overflow > 0) process.exitCode = 1;
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
