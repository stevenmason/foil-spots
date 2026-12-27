// Review-fixes QA (27 Dec): mobile shop columns, sticky Start at
// 320/landscape, plain Start prompt-free vs Guided prompts + slim
// bar, pause modal (scrim, hidden controls/prompt, restart),
// crash Upgrades -> shop scroll, keyboard focus guard, tap targets.
// Usage: npm run build && npx vite preview --port 4173 &
//        node game/scripts/review-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
fs.mkdirSync('game/qa',{recursive:true});
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
let failures=0;
function check(name,ok,detail=''){
  console.log((ok?'PASS ':'FAIL ')+name+(detail?' — '+detail:''));
  if(!ok)failures++;
}
async function newPage(w,h){
  const page=await browser.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://localhost:4173/game/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__foil&&document.getElementById('goBtn'));
  await page.waitForTimeout(600);
  return {page,errors};
}
const shot=(page,name)=>page.screenshot({path:`game/qa/reviewfix-${name}.png`});
const rect=(page,sel)=>page.evaluate((s)=>{
  const e=document.querySelector(s);if(!e)return null;
  const b=e.getBoundingClientRect(),cs=getComputedStyle(e);
  return {l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),
    b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height),
    vis:cs.display!=='none'&&cs.visibility!=='hidden'&&b.width>0,
    cols:cs.gridTemplateColumns,bg:cs.backgroundColor};
},sel);
const state=(page)=>page.evaluate(()=>window.__foil.state());

/* ---- fresh menu 390: shop 2 cols, Start visible, targets ---- */
{
  const {page,errors}=await newPage(390,844);
  const go=await rect(page,'#goBtn');
  check('390 menu Start in viewport',go.vis&&go.t>=0&&go.b<=844,JSON.stringify(go));
  const shop=await rect(page,'#shopRow');
  const cards=await page.evaluate(()=>
    [...document.querySelectorAll('.shopCard')].slice(0,3)
      .map(e=>Math.round(e.getBoundingClientRect().left)));
  check('390 shop is 2 columns',cards[0]===cards[2]&&cards[1]>cards[0],
    'card lefts '+cards.join(',')+' cols '+shop.cols);
  const targets=await page.evaluate(()=>{
    const h=(s)=>{const e=document.querySelector(s);
      return e?Math.round(e.getBoundingClientRect().height):-1;};
    const w=(s)=>{const e=document.querySelector(s);
      return e?Math.round(e.getBoundingClientRect().width):-1;};
    return {mute:[w('#muteBtn'),h('#muteBtn')],cam:h('#camSeg button'),
      summary:h('#recordsBox summary'),buy:h('.buyBtn'),
      tutorial:h('#tutorialStart')};
  });
  check('390 tap targets >=44 (mute/cam/summary/buy/tutorial)',
    targets.mute[0]>=44&&targets.mute[1]>=44&&targets.cam>=44&&
    targets.summary>=44&&targets.buy>=44&&targets.tutorial>=44,
    JSON.stringify(targets));
  await page.evaluate(()=>document.querySelector('#menuOverlay .card')
    .scrollTo(0,document.querySelector('#menuOverlay .card').scrollHeight));
  await page.waitForTimeout(300);
  await shot(page,'menu-390-shop');
  check('390 no page errors',errors.length===0,errors.join('; '));

  /* plain Start: prompt-free for a fresh rider */
  await page.evaluate(()=>document.querySelector('#menuOverlay .card').scrollTo(0,0));
  await page.click('#goBtn');
  await page.waitForTimeout(900);
  const st=await state(page);
  check('plain Start prompt-free fresh',st.mode==='riding'&&
    st.tutorialActive===false&&st.prompt==='',JSON.stringify(
    {mode:st.mode,tut:st.tutorialActive,prompt:st.prompt}));
  await shot(page,'riding-390-plain');
  await page.close();
}

/* ---- 320 + landscape menus: sticky Start visible ---- */
for(const [w,h,label] of [[320,568,'320x568'],[844,390,'844x390'],[740,360,'740x360']]){
  const {page,errors}=await newPage(w,h);
  const go=await rect(page,'#goBtn');
  check(label+' menu Start visible on open',go.vis&&go.b<=h&&go.t>=0,
    JSON.stringify(go));
  const overflow=await page.evaluate(()=>
    document.documentElement.scrollWidth-innerWidth);
  check(label+' no horizontal overflow',overflow<=0,'overflow '+overflow);
  await shot(page,'menu-'+label);
  check(label+' no page errors',errors.length===0,errors.join('; '));
  await page.close();
}

/* ---- guided: slim prompt bar, pause modal, restart ---- */
{
  const {page,errors}=await newPage(390,844);
  await page.click('#tutorialStart');
  await page.waitForTimeout(900);
  const st=await state(page);
  const prompt=await rect(page,'#prompt');
  check('Guided start shows prompts',st.tutorialActive===true&&
    st.prompt.length>0,JSON.stringify(st.prompt));
  check('tutorial bar is slim',prompt.h<=52&&prompt.w<=390,
    JSON.stringify(prompt));
  await shot(page,'guided-390');
  await page.click('#pauseBtn');
  await page.waitForTimeout(400);
  const paused=await page.evaluate(()=>{
    const vis=(s)=>{const cs=getComputedStyle(document.querySelector(s));
      return cs.display!=='none'&&cs.visibility!=='hidden';};
    return {controls:vis('#controls'),prompt:vis('#prompt'),
      skip:vis('#tutorialSkip'),
      scrim:getComputedStyle(document.getElementById('pauseOverlay')).backgroundColor,
      restart:vis('#pauseRestartBtn')};
  });
  check('pause hides controls/prompt/skip',!paused.controls&&
    !paused.prompt&&!paused.skip,JSON.stringify(paused));
  check('pause has scrim + restart',paused.restart&&
    paused.scrim!=='rgba(0, 0, 0, 0)',paused.scrim);
  await shot(page,'pause-390');
  await page.click('#pauseRestartBtn');
  await page.waitForTimeout(700);
  const st2=await state(page);
  check('pause Restart starts a fresh run',st2.mode==='riding'&&
    st2.paused===false,JSON.stringify({mode:st2.mode,paused:st2.paused}));
  check('guided/pause no page errors',errors.length===0,errors.join('; '));
  await page.close();
}

/* ---- crash Upgrades scrolls to the shop ---- */
{
  const {page,errors}=await newPage(390,844);
  await page.click('#goBtn');
  await page.waitForTimeout(800);
  await page.evaluate(()=>window.__foil.crash('Off foil','QA crash'));
  /* swiftshader runs sim time slower than real time: wait for the
     card itself, not a fixed delay */
  await page.waitForFunction(()=>
    !document.getElementById('crashOverlay').classList.contains('hidden'),
    null,{timeout:60000});
  await shot(page,'crash-390');
  await page.click('#changeBtn');
  await page.waitForTimeout(600);
  const shop=await rect(page,'#shopLabel');
  const firstCard=await rect(page,'.shopCard');
  check('crash Upgrades lands on shop',shop.vis&&shop.t>=0&&shop.t<300&&
    firstCard.t<844,JSON.stringify({shop,firstCard}));
  await shot(page,'crash-upgrades-390');
  check('crash flow no page errors',errors.length===0,errors.join('; '));
  await page.close();
}

/* ---- keyboard guard: summary / slider / button focus ---- */
{
  const {page,errors}=await newPage(390,844);
  await page.focus('#recordsBox summary');
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  let st=await state(page);
  const recordsOpen=await page.evaluate(()=>
    document.getElementById('recordsBox').open);
  check('Space on summary toggles it, does not start',recordsOpen&&
    st.mode==='menu',JSON.stringify({recordsOpen,mode:st.mode}));
  await page.evaluate(()=>{document.getElementById('settingsBox').open=true;});
  await page.focus('#musicVol');
  const before=await page.evaluate(()=>
    Number(document.getElementById('musicVol').value));
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const after=await page.evaluate(()=>
    Number(document.getElementById('musicVol').value));
  st=await state(page);
  check('ArrowRight on slider adjusts it, no carve/start',after>before&&
    st.mode==='menu',before+' -> '+after);
  /* Space on a focused button presses it (native), once */
  await page.focus('#goBtn');
  await page.keyboard.press(' ');
  await page.waitForTimeout(800);
  st=await state(page);
  check('Space on focused Start starts once',st.mode==='riding',st.mode);
  /* Space with mute focused toggles mute, does not pump */
  const pumpsBefore=(await state(page)).pumpCount;
  await page.focus('#muteBtn');
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  const pumpsAfter=(await state(page)).pumpCount;
  check('Space with button focused does not pump',pumpsAfter===pumpsBefore,
    pumpsBefore+' -> '+pumpsAfter);
  check('keyboard flow no page errors',errors.length===0,errors.join('; '));
  await page.close();
}

await browser.close();
console.log(failures?`\n${failures} FAILURES`:'\nALL PASS');
process.exit(failures?1:0);
