import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
const samples=Array.from({length:300},(_,i)=>[+(i*0.1).toFixed(1),+(14+Math.sin(0.55)*i*0.72+Math.sin(i*0.02)*3).toFixed(2),1.1,+(68+Math.cos(0.55)*i*0.72).toFixed(2),0.55,12,2,i*4]);
const seed={leaderboard:[{id:'seed1',score:1200,foilTime:95,distance:1500,topSpeed:9,foil:'Mid',start:'Dock start',links:3,pocketCarves:4,bigTurns:2,jumps:1,date:Date.now()}],
 ghosts:{'dock|std':{context:'dock|std',label:'Dock start',score:1200,foilTime:95,distance:1500,date:Date.now(),samples}}};
for(const w of [390]){
 const page=await browser.newPage({viewport:{width:w,height:w>600?800:844},isMobile:w<=600,hasTouch:w<=600});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(s=>localStorage.setItem('foil-game:records-v1',JSON.stringify(s)),seed);
 await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil);
 await page.evaluate(()=>document.querySelector('#recordsBox summary').click());
 await page.waitForTimeout(400);
 const menu=await page.evaluate(()=>({board:document.getElementById('leaderboard').textContent,
   count:document.getElementById('recordsCount').textContent,
   ghostOn:document.getElementById('ghostOn').className}));
 await page.screenshot({path:`game/qa/ghost-menu-${w}.png`});
 await page.evaluate(()=>document.getElementById('goBtn').click());
 for(let i=0;i<4;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(700);}
 const st=await page.evaluate(()=>window.__foil.state());
 const hud=await page.evaluate(()=>({ghost:document.getElementById('ghostText').textContent,
   ghostHidden:document.getElementById('ghostTag').classList.contains('hidden'),
   overflow:document.documentElement.scrollWidth>innerWidth+1}));
 await page.screenshot({path:`game/qa/ghost-riding-${w}.png`});
 console.log(w,JSON.stringify({menu,hud,mode:st.mode,ghost:st.ghost,ghostVisible:st.ghostVisible,
   ghostDelta:st.ghostDelta,recordedSamples:st.recordedSamples,leaderboard:st.leaderboard,errors}));
 await page.close();
}
await browser.close();
