import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const url='http://localhost:4173/game/';
fs.mkdirSync('game/qa',{recursive:true});
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
async function run(name,viewport,isMobile){
 const page=await browser.newPage({viewport,isMobile,hasTouch:isMobile});
 const errors=[];page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url,{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil,null,{timeout:15000});
 await page.waitForTimeout(1200);
 // open islands box, screenshot menu/map
 await page.evaluate(()=>{document.getElementById('islandsBox').open=true;
   document.getElementById('islandsBox').scrollIntoView();});
 await page.waitForTimeout(500);
 await page.screenshot({path:`game/qa/${name}-islands-menu.png`});
 const menuText=await page.evaluate(()=>document.getElementById('islandList').innerText);
 await page.click('#goBtn');await page.waitForTimeout(1500);
 const compass=await page.evaluate(()=>({text:document.getElementById('compassText').textContent,
   hidden:document.getElementById('compassTag').classList.contains('hidden'),
   state:window.__foil.state()}));
 await page.evaluate(()=>window.__foil.teleport(0,60,Math.atan2(1250,1550)));
 await page.waitForTimeout(1800);
 await page.screenshot({path:`game/qa/${name}-storm-landmark.png`});
 // teleport near Tui Cay (430,-380) heading toward it
 await page.evaluate(()=>window.__foil.teleport(430-160,-380+140,Math.atan2(160,-140)));
 await page.waitForTimeout(2500);
 for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(500);}
 const near=await page.evaluate(()=>window.__foil.state());
 await page.screenshot({path:`game/qa/${name}-tui-cay.png`});
 // teleport onto island centre -> beaching crash (discovery first)
 await page.evaluate(()=>window.__foil.teleport(430,-380,0));
 await page.waitForTimeout(2500);
 const after=await page.evaluate(()=>({state:window.__foil.state(),
   progress:window.__foil.progress(),
   crash:document.getElementById('crashTitle').textContent,
   counts:document.getElementById('runCounts').innerText}));
 await page.screenshot({path:`game/qa/${name}-beached.png`});
 // reload persistence + checkpoint start
 await page.reload({waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__foil,null,{timeout:15000});
 await page.waitForTimeout(1000);
 const persisted=await page.evaluate(()=>window.__foil.progress());
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 console.log(name,JSON.stringify({compass:compass.text,compassHidden:compass.hidden,
   compassId:compass.state.compassId,nearDiscovered:near.discovered,
   afterMode:after.state.mode,crash:after.crash,counts:after.counts,
   discovered:after.progress.discovered,checkpoint:after.progress.checkpoint,
   points:after.progress.points,persisted:persisted.discovered,overflow,errors,
   menuHasUnknown:menuText.includes('???')}));
 if(errors.length||overflow>0||!after.progress.discovered.includes('tui-cay'))process.exitCode=1;
 await page.close();
}
await run('phone-390',{width:390,height:844},true);
await run('desktop-1280',{width:1280,height:800},false);
await browser.close();
