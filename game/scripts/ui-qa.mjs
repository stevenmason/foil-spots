import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
for(const w of [320,390,412]){
 const page=await browser.newPage({viewport:{width:w,height:w>600?800:844},isMobile:w<=600,hasTouch:w<=600});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil);
 // seed gear so wing/motor + gear row show like Steven screenshot
 await page.click('#surfStart');await page.click('#goBtn');await page.waitForTimeout(2000);
 for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(600);}
 const m=await page.evaluate(()=>{
   const r=id=>{const e=document.getElementById(id);if(!e)return null;const b=e.getBoundingClientRect();return{left:Math.round(b.left),right:Math.round(b.right),top:Math.round(b.top),bottom:Math.round(b.bottom),w:Math.round(b.width),vis:b.width>0&&getComputedStyle(e).display!=='none'};};
   return{iw:innerWidth,stats:r('stats'),sys:r('sysBtns'),cam:r('camSeg'),info:r('infoStack'),meters:r('meters'),gear:r('gearCol'),pump:r('pumpBtn'),joy:r('joystick'),fs:!!document.getElementById('fsBtn')};
 });
 const clipped=Object.entries(m).filter(([,v])=>v&&typeof v==='object'&&v.vis&&(v.right>m.iw+1||v.left<-1)).map(([k])=>k);
 console.log(w,JSON.stringify(m),'CLIPPED',clipped,'errors',errors);
 await page.screenshot({path:`game/qa/ui-${w}.png`});
 await page.close();
}
await browser.close();
