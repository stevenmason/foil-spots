// Gear QA: seeded motor+parawing, harbour downwind under wing, motor
// thrust + battery drain, stall rescue second life. Phone + desktop.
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
  const start = { mode: st.mode, battery: +st.battery.toFixed(1), windKn: +(st.wind.speed * 1.944).toFixed(0), windRel: +st.windRel.toFixed(2) };
  /* deploy parawing in the harbour: heading is downwind at start */
  await page.evaluate(() => window.__foil.toggleParawing());
  await page.waitForTimeout(9000); /* headless sim runs slow */
  st = await page.evaluate(() => window.__foil.state());
  const wing = { wingUp: st.wingUp, wingK: +st.wingK.toFixed(2), visible: st.wingVisible,
    speedKn: +st.speedKn.toFixed(1), powered: st.powered, parawingTime: +st.parawingTime.toFixed(1) };
  await page.screenshot({ path: `game/qa/${name}-gear-wing.png` });
  /* stow, then hold motor: thrust + battery drain */
  await page.evaluate(() => window.__foil.toggleParawing());
  const battBefore = st.battery;
  await page.evaluate(() => window.__foil.setMotorHeld(true));
  await page.waitForTimeout(3000);
  st = await page.evaluate(() => window.__foil.state());
  const motor = { motorOn: st.motorOn, battBefore: +battBefore.toFixed(1),
    battery: +st.battery.toFixed(1), speedKn: +st.speedKn.toFixed(1), powered: st.powered };
  await page.evaluate(() => window.__foil.setMotorHeld(false));
  await page.screenshot({ path: `game/qa/${name}-gear-motor.png` });
  /* stall rescue: force stall speed touching water; motor should
     spend battery and relaunch instead of crashing */
  const battPreRescue = (await page.evaluate(() => window.__foil.state())).battery;
  await page.evaluate(() => window.__foil.forceStall());
  await page.waitForTimeout(2500);
  st = await page.evaluate(() => window.__foil.state());
  const rescue = { mode: st.mode, rescuesUsed: st.rescuesUsed,
    battPre: +battPreRescue.toFixed(1), battery: +st.battery.toFixed(1),
    speedKn: +st.speedKn.toFixed(1) };
  await page.screenshot({ path: `game/qa/${name}-gear-rescue.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const gearBtns = await page.evaluate(() => ({
    motor: !!document.getElementById('motorBtn'),
    wing: !!document.getElementById('wingBtn'),
    batteryRowVisible: !document.getElementById('batteryRow').classList.contains('hidden'),
  }));
  console.log(name, JSON.stringify({ shopCards: shop, start, wing, motor,
    rescue, gearBtns, overflow, errors }));
  await page.close();
  if (errors.length || shop !== 5 || !wing.wingUp || wing.wingK < 0.3 || !wing.visible
      || !motor.motorOn || motor.battery >= motor.battBefore || overflow > 0
      || !gearBtns.batteryRowVisible || rescue.mode !== 'riding' || rescue.rescuesUsed !== 1
      || rescue.battery >= rescue.battPre) process.exitCode = 1;
}
await run('phone-390', { width: 390, height: 844 }, true);
await run('desktop-1280', { width: 1280, height: 800 }, false);
await browser.close();
