import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader','--autoplay-policy=no-user-gesture-required']});
for(const [name,w,h] of [['phone',390,844],['desktop',1280,800]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600});
  const page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('http://localhost:4173/game/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__foil);
  const banner=await page.evaluate(()=>!document.getElementById('tutorialBanner').classList.contains('hidden'));
  await page.evaluate(()=>document.querySelector('#tutorialStart').click());
  await page.waitForTimeout(1200);
  const riding=await page.evaluate(()=>window.__foil.state());
  const promptVisible=await page.evaluate(()=>document.getElementById('prompt').classList.contains('show'));
  await page.screenshot({path:`game/qa/settings-${name}-tutorial.png`});
  await page.evaluate(()=>document.querySelector('#tutorialSkip').click());
  await page.waitForTimeout(300);
  const afterSkip=await page.evaluate(()=>window.__foil.state());
  // pause quick sliders
  await page.evaluate(()=>document.querySelector('#pauseBtn').click()); await page.waitForTimeout(300);
  await page.evaluate(()=>{
    const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));};
    set('pauseMusicVol','35'); set('pauseSfxVol','55');
  });
  await page.evaluate(()=>document.querySelector('#resumeBtn').click()); await page.waitForTimeout(300);
  await page.evaluate(()=>{document.getElementById('pauseBtn').click();document.getElementById('quitBtn').click();}); await page.waitForTimeout(500);
  await page.evaluate(()=>{document.getElementById('settingsBox').open=true;
    document.getElementById('settingsBox').scrollIntoView();});
  await page.evaluate(()=>{document.querySelector('[data-graphics="battery"]').click();document.getElementById('musicOff').click();document.getElementById('hapticsOff').click();});
  await page.waitForTimeout(400);
  const menu=await page.evaluate(()=>({state:window.__foil.state(),
    musicVol:document.getElementById('musicVol').value,
    sfxVol:document.getElementById('sfxVol').value,
    overflow:document.documentElement.scrollWidth-innerWidth,
    prefs:JSON.parse(localStorage.getItem('foil-game:prefs-v1'))}));
  await page.screenshot({path:`game/qa/settings-${name}-menu.png`});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__foil);
  const reloaded=await page.evaluate(()=>window.__foil.state());
  console.log(name,JSON.stringify({banner,prompt:riding.prompt,promptVisible,
    tutorialActive:riding.tutorialActive,afterSkipDone:afterSkip.tutorialDone,
    menuState:{graphics:menu.state.graphics,pixelRatio:menu.state.pixelRatio,
      waterDetail:menu.state.waterDetail,music:menu.state.music,
      musicVol:menu.musicVol,sfxVol:menu.sfxVol,overflow:menu.overflow},
    prefs:{musicVol:menu.prefs.musicVol,sfxVol:menu.prefs.sfxVol,
      graphics:menu.prefs.graphics,haptics:menu.prefs.haptics,tutorialDone:menu.prefs.tutorialDone},
    reloaded:{graphics:reloaded.graphics,pixelRatio:reloaded.pixelRatio,music:reloaded.music},
    errors}));
  await ctx.close();
}
await browser.close();
