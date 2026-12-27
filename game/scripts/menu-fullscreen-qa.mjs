import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
for(const [w,h] of [[390,844],[1280,800]]){
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:w<=600,hasTouch:w<=600});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil);
 await page.waitForTimeout(800);
 const m=await page.evaluate(()=>{
   const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return{l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),b:Math.round(b.bottom),disp:getComputedStyle(e).display}};
   return{iw:innerWidth,ih:innerHeight,title:document.title,h1:document.querySelector('h1').textContent,
     hud:r('#hud'),card:r('#menuOverlay .card'),head:r('#menuHead'),foot:r('#menuFoot'),
     settingsBtn:r('#menuSettingsBtn'),overflow:document.documentElement.scrollWidth-innerWidth};
 });
 console.log(w,JSON.stringify(m),'errors',errors);
 await page.screenshot({path:`game/qa/menu-full-${w}.png`});
 if(w===390){
   await page.click('#menuSettingsBtn'); await page.waitForTimeout(600);
   const s=await page.evaluate(()=>({open:document.getElementById('settingsBox').open,
     controls:document.getElementById('controlsJoystick').className,
     sound:document.getElementById('soundOn').className,
     cam:[...document.querySelectorAll('#settingsBox [data-cam]')].map(b=>b.dataset.cam+':'+b.className)}));
   console.log('settings',JSON.stringify(s));
   await page.click('#controlsButtons'); await page.click('#soundOff');
   await page.click('#settingsBox [data-cam="board"]'); await page.waitForTimeout(300);
   const s2=await page.evaluate(()=>({mode:window.__foil.state().controlMode,cam:window.__foil.state().camMode||window.__foil.state().camera,
     stick:document.getElementById('stickBtn').textContent,mute:document.getElementById('muteBtn').textContent,
     hudCam:[...document.querySelectorAll('#camSeg [data-cam]')].map(b=>b.dataset.cam+':'+b.className)}));
   console.log('after setup taps',JSON.stringify(s2));
   await page.screenshot({path:'game/qa/menu-setup-390.png'});
 }
 await page.close();
}
await browser.close();
