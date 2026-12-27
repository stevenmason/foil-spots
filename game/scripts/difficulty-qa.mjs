// Difficulty QA: fresh vs seeded-endgame menu label + live pressure, phone + desktop, storm/paradise water.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/difficulty-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url = 'http://localhost:4173/game/';
fs.mkdirSync('game/qa', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=swiftshader'] });
const endgame = { points: 5000,
  upgrades:{speed:4,glide:4,turn:4,stamina:4,motor:3,parawing:3},
  stats:{runs:40,foilTime:3600,distance:30000,links:50,pocketCarves:40,bigTurns:30,jumps:10,airTime:20,perfectPumps:60,stallSaves:15,sharkNearMisses:1,topSpeed:12,pointsEarned:20000,bestScore:2500,motorBoosts:10,parawingDeploys:8,parawingTime:80},
  discovered:['tui-cay','koru-isle','mako-rock','paua-bay','whaleback','storm-island','foil-paradise'],
  checkpoint:'tui-cay', areas:['sunset-reef','harbour','lake'], swellReversed:true };
async function run(name, viewport, isMobile, seed){
  const ctx = await browser.newContext({ viewport, isMobile, hasTouch:isMobile });
  const page = await ctx.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  if(seed) await page.addInitScript(v=>localStorage.setItem('foil-game:progress-v1',v), JSON.stringify(endgame));
  await page.goto(url,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__foil,null,{timeout:15000});
  await page.waitForTimeout(1200);
  await page.click('#menuTabs [data-tab="upgrades"]');
  await page.waitForTimeout(500);
  const note = await page.textContent('#difficultyNote');
  const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  await page.screenshot({path:`game/qa/${name}-upgrades.png`});
  // start a run, check live difficulty + pump stamina cost
  await page.click('#goBtn');
  await page.waitForTimeout(1500);
  const st1 = await page.evaluate(()=>window.__foil.state());
  await page.evaluate(()=>window.__foil.pump());
  await page.waitForTimeout(300);
  const st2 = await page.evaluate(()=>window.__foil.state());
  await page.screenshot({path:`game/qa/${name}-riding.png`});
  console.log(name, JSON.stringify({note, overflow, mode:st1.mode,
    pressure:st1.difficulty&&+st1.difficulty.pressure.toFixed(3),
    comboWindow:st1.difficulty&&+st1.difficulty.comboWindow.toFixed(2),
    pumpCost:st1.difficulty&&+st1.difficulty.pumpCost.toFixed(3),
    staminaBefore:+st1.stamina.toFixed(1), staminaAfterPump:+st2.stamina.toFixed(1),
    score:+st2.score.toFixed(1), errors}));
  await ctx.close();
}
if(process.env.QA_ONLY!=='areas'){
await run('difficulty-fresh-phone-390',{width:390,height:844},true,false);
await run('difficulty-endgame-phone-390',{width:390,height:844},true,true);
await run('difficulty-endgame-desktop-1280',{width:1280,height:800},false,true);
}
// storm + paradise water at endgame
{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await ctx.newPage(); const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(v=>localStorage.setItem('foil-game:progress-v1',v),JSON.stringify(endgame));
  await page.goto(url,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__foil,null,{timeout:15000});
  await page.waitForTimeout(1000);
  await page.click('#goBtn'); await page.waitForTimeout(800);
  await page.evaluate(()=>window.__foil.teleport(1040,1290,Math.atan2(0.55,0.83)));
  await page.waitForTimeout(2500);
  let st=await page.evaluate(()=>window.__foil.state());
  await page.screenshot({path:'game/qa/difficulty-storm-phone-390.png'});
  console.log('storm',JSON.stringify({mode:st.mode,area:st.currentArea,mult:+st.areaMult.toFixed(2),
    pumpCost:+st.difficulty.pumpCost.toFixed(3),speedKn:+st.speedKn.toFixed(1),errors}));
  await page.evaluate(()=>{window.__foil.start();});
  await page.waitForTimeout(800);
  await page.evaluate(()=>window.__foil.teleport(-1300,1450,Math.atan2(-0.45,0.89)));
  await page.waitForTimeout(2500);
  st=await page.evaluate(()=>window.__foil.state());
  await page.screenshot({path:'game/qa/difficulty-paradise-phone-390.png'});
  console.log('paradise',JSON.stringify({mode:st.mode,area:st.currentArea,mult:+st.areaMult.toFixed(2),
    pumpCost:+st.difficulty.pumpCost.toFixed(3),speedKn:+st.speedKn.toFixed(1),errors}));
  await ctx.close();
}
await browser.close();
