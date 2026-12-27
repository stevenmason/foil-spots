/* Riding-HUD cog QA: one ⚙️ top-right, glance-only stats, unowned
   gear hidden, pause carries camera/controls/sound/restart. */
import { chromium } from 'playwright-core';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
const fail=[];
const check=(name,ok)=>{console.log((ok?'PASS ':'FAIL ')+name);if(!ok)fail.push(name);};

const only=process.argv[2];
for(const [w,h,label] of [[390,844,'390'],[320,700,'320'],[844,390,'landscape']].filter(x=>!only||x[2]===only)){
  const page=await browser.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://localhost:4173/game/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__foil);
  await page.click('#surfStart');await page.click('#goBtn');await page.waitForTimeout(1600);
  for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(450);}
  const m=await page.evaluate(()=>{
    const r=id=>{const e=document.getElementById(id);if(!e)return null;
      const b=e.getBoundingClientRect();
      return{left:Math.round(b.left),right:Math.round(b.right),top:Math.round(b.top),
        bottom:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height),
        vis:b.width>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'};};
    const overlap=(a,b)=>a&&b&&a.vis&&b.vis&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
    const stats=r('stats'),cog=r('pauseBtn'),info=r('infoStack'),meters=r('meters'),
      joy=r('joystick'),pump=r('pumpBtn');
    return{iw:innerWidth,ih:innerHeight,stats,cog,info,meters,joy,pump,
      gone:['stickBtn','muteBtn','resetBtn','camSeg','sysBtns'].every(id=>!document.getElementById(id)),
      cogText:document.getElementById('pauseBtn').textContent,
      statsText:document.getElementById('stats').textContent.replace(/\s+/g,' ').trim(),
      wingHidden:document.getElementById('wingBtn').classList.contains('hidden'),
      motorHidden:document.getElementById('motorBtn').classList.contains('hidden'),
      overlaps:{statsCog:overlap(stats,cog),infoCog:overlap(info,cog),
        statsInfo:overlap(stats,info),joyMeters:overlap(joy,meters),metersPump:overlap(meters,pump)},
      overflowX:document.documentElement.scrollWidth>innerWidth};
  });
  console.log(label,JSON.stringify(m),'errors',errors);
  check(label+' old HUD buttons gone',m.gone);
  check(label+' cog is ⚙️ 44px',m.cogText.includes('⚙️')&&m.cog.w>=44&&m.cog.h>=44);
  check(label+' unowned gear hidden',m.wingHidden&&m.motorHidden);
  check(label+' no overlaps',!Object.values(m.overlaps).some(Boolean));
  check(label+' no h-overflow / errors',!m.overflowX&&errors.length===0);
  await page.screenshot({path:`game/qa/hud-cog-${label}.png`});

  /* cog pauses into settings; change camera+controls+sound there */
  await page.click('#pauseBtn');await page.waitForTimeout(500);
  const paused=await page.evaluate(()=>({
    overlay:!document.getElementById('pauseOverlay').classList.contains('hidden'),
    stats:document.getElementById('pauseStats').textContent.replace(/\s+/g,' ').trim(),
    resume:(()=>{const b=document.getElementById('resumeBtn').getBoundingClientRect();
      return{top:Math.round(b.top),bottom:Math.round(b.bottom),ih:innerHeight};})(),
  }));
  console.log(label,'pause',JSON.stringify(paused));
  check(label+' cog opens pause + run stats',paused.overlay&&/on foil/.test(paused.stats));
  check(label+' Resume in viewport',paused.resume.bottom<=paused.resume.ih&&paused.resume.top>=0);
  await page.screenshot({path:`game/qa/hud-cog-${label}-pause.png`});
  await page.click('#pauseOverlay [data-cam="eyes"]');
  await page.click('#pauseControlsButtons');
  await page.click('#pauseSoundOff');
  const synced=await page.evaluate(()=>({
    menuCam:document.querySelector('#settingsBox [data-cam="eyes"]').classList.contains('on'),
    menuControls:document.getElementById('controlsButtons').classList.contains('on'),
    menuSound:document.getElementById('soundOff').classList.contains('on'),
    carveVisible:!document.getElementById('carveCluster').classList.contains('hidden'),
  }));
  check(label+' pause settings sync to menu + controls',Object.values(synced).every(Boolean));
  await page.click('#resumeBtn');await page.waitForTimeout(900);
  const resumed=await page.evaluate(()=>({
    overlayHidden:document.getElementById('pauseOverlay').classList.contains('hidden'),
    gauge:!document.getElementById('mastGauge').classList.contains('hidden'),
  }));
  check(label+' resume into Eyes + gauge',resumed.overlayHidden&&resumed.gauge);
  await page.screenshot({path:`game/qa/hud-cog-${label}-eyes.png`});
  await page.close();
}
await browser.close();
console.log(fail.length?('FAILURES: '+fail.join(', ')):'ALL PASS');
process.exit(fail.length?1:0);
