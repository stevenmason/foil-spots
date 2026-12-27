/* Music audibility QA: attach analysers to the music/sfx buses and
   measure RMS/peak in menu, riding and pause at default settings.
   Music must be clearly present but under the waves while riding. */
import { chromium } from 'playwright-core';
const exe = `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe,
  args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 },
  isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:4173/game/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__foil);
/* real tap on a foil card: the autoplay-unlock path a player uses */
await page.evaluate(() => document.querySelector('#foilRow > *').click());
await page.waitForTimeout(400);
await page.evaluate(() => {
  const a = window.__foil.audio();
  const mk = node => { const an = a.ctx.createAnalyser(); an.fftSize = 2048;
    node.connect(an); return an; };
  window.__an = { music: mk(a.musicGain), sfx: mk(a.sfxGain) };
  window.__sample = ms => new Promise(res => {
    const buf = new Float32Array(2048);
    const acc = { music: [], sfx: [] };
    const iv = setInterval(() => {
      for (const k of ['music', 'sfx']) {
        window.__an[k].getFloatTimeDomainData(buf);
        let s = 0, peak = 0;
        for (const v of buf) { s += v * v; peak = Math.max(peak, Math.abs(v)); }
        acc[k].push({ rms: Math.sqrt(s / buf.length), peak });
      }
    }, 100);
    setTimeout(() => { clearInterval(iv);
      const stat = arr => ({ rmsMean: +(arr.reduce((t, x) => t + x.rms, 0) / arr.length).toFixed(4),
        rmsMax: +Math.max(...arr.map(x => x.rms)).toFixed(4),
        peak: +Math.max(...arr.map(x => x.peak)).toFixed(4) });
      const a2 = window.__foil.audio();
      res({ music: stat(acc.music), sfx: stat(acc.sfx),
        ctxState: a2.ctx.state, musicGain: +a2.musicGain.gain.value.toFixed(4),
        musicLevel: +a2.musicLevel.toFixed(3), musicBar: a2.musicBar,
        mode: window.__foil.state().mode, paused: window.__foil.state().paused,
        prefs: { music: window.__foil.state().music,
          musicVol: window.__foil.state().musicVol,
          sfxVol: window.__foil.state().sfxVol } });
    }, ms);
  });
});
const menu = await page.evaluate(() => window.__sample(5000));
await page.evaluate(() => document.getElementById('goBtn').click());
await page.waitForTimeout(1500);
const riding = await page.evaluate(() => window.__sample(7000));
await page.evaluate(() => document.getElementById('pauseBtn').click());
await page.waitForTimeout(600);
const paused = await page.evaluate(() => window.__sample(4000));
console.log(JSON.stringify({ menu, riding, paused, errors }, null, 1));
await browser.close();
