import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
for(const w of [320,390]){
 const page=await browser.newPage({viewport:{width:w,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil);
 await page.click('#surfStart');await page.click('#goBtn');await page.waitForTimeout(1500);
 for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(500);}
 await page.evaluate(()=>{document.querySelector('[data-cam="eyes"]').click();});
 await page.waitForTimeout(1200);
 const m=await page.evaluate(()=>{
   const r=id=>{const e=document.getElementById(id);if(!e)return null;const b=e.getBoundingClientRect();return{left:Math.round(b.left),right:Math.round(b.right),top:Math.round(b.top),bottom:Math.round(b.bottom),vis:b.width>0&&getComputedStyle(e).display!=='none'};};
   const overlap=(a,b)=>a&&b&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
   const info=r('infoStack'),cam=r('camSeg'),stats=r('stats'),sys=r('sysBtns'),score=r('scoreStat');
   return{iw:innerWidth,stats,sys,cam,info,score,infoOverlapsCam:overlap(info,cam),statsOverlapsSys:overlap(stats,sys),
     gearTag:!!document.getElementById('gearTag'),ghostTag:!!document.getElementById('ghostTag'),
     rows:[...document.querySelectorAll('#infoStack .infoRow')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.textContent.trim())};
 });
 console.log(w,JSON.stringify(m),'errors',errors);
 await page.screenshot({path:`game/qa/hud-simplify-${w}.png`});
 await page.close();
}
await browser.close();
