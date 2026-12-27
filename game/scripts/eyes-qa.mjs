// Eyes camera framing: pink/grape suit, surf start, settled Eyes screenshot
// (wait for FOV so the camera blend has finished), pump, chase-after.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/eyes-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
fs.mkdirSync('game/qa',{recursive:true});
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
await page.waitForFunction(()=>window.__foil,null,{timeout:15000});
// grape/pink suit like Steven's screenshot (5th swatch)
await page.click('#suitRow .suitBtn:nth-child(5)');
await page.click('#surfStart');await page.click('#goBtn');await page.waitForTimeout(1800);
for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(650);}
await page.evaluate(()=>window.__foil.setCamMode('eyes'));
await page.waitForFunction(()=>window.__foil.state().fov>83,null,{timeout:30000});await page.waitForTimeout(600);
console.log('eyes',JSON.stringify(await page.evaluate(()=>window.__foil.state())),'errors',errors);
await page.screenshot({path:'game/qa/eyes-phone-390.png'});
// stall warning: pill must sit under the info stack, centre clear
await page.evaluate(()=>{const s=document.getElementById('stall');
  const hold=()=>{if(s.textContent!=='Speed fading — pump soon')
      s.textContent='Speed fading — pump soon';
    if(s.className!=='show')s.className='show';};
  window.__stallQa=new MutationObserver(hold);
  window.__stallQa.observe(s,{childList:true,attributes:true});hold();});
await page.waitForTimeout(300);
console.log('stall pill',JSON.stringify(await page.evaluate(()=>{
  const r=document.getElementById('stall').getBoundingClientRect();
  return {x:r.x,y:r.y,w:r.width,h:r.height};})));
await page.screenshot({path:'game/qa/eyes-phone-390-stall.png'});
await page.evaluate(()=>{window.__stallQa.disconnect();
  document.getElementById('stall').className='';});
// pump mid-stroke in eyes
await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(350);
await page.screenshot({path:'game/qa/eyes-phone-390-pump.png'});
console.log('pump',JSON.stringify(await page.evaluate(()=>window.__foil.state())));
// back to chase: torso must return
await page.evaluate(()=>window.__foil.setCamMode('chase'));await page.waitForTimeout(900);
await page.screenshot({path:'game/qa/eyes-phone-390-chase-after.png'});
await browser.close();
