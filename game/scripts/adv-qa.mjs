// Adversarial QA: landscape + narrow-320 menu/riding, Eyes transitions,
// long HUD states, bottom-cluster overlap, fullscreen presence.
// Seeded state (labelled): progress in localStorage = gear owned, 6/7
// islands (Paradise compass), swell reversed, all areas; big score/time
// injected into DOM text only to measure layout at long values.
// Usage: npm run build && npx vite preview --port 4173 & node game/scripts/adv-qa.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exe=`${process.env.HOME}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
fs.mkdirSync('game/qa',{recursive:true});
const browser=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader']});
const SEED={points:99999,upgrades:{speed:2,glide:2,turn:2,motor:2,parawing:2},
 stats:{runs:9,foilTime:900,distance:9000,links:9,pocketCarves:9,bigTurns:9,jumps:9,airTime:9,perfectPumps:9,stallSaves:9,topSpeed:14,pointsEarned:99999,bestScore:54321,motorBoosts:9,parawingDeploys:9,parawingTime:90},
 discovered:['tui-cay','koru-isle','mako-rock','paua-bay','whaleback','storm-island'],
 checkpoint:null,areas:['storm-island','sunset-reef','harbour','lake','foil-paradise'],swellReversed:true};

const MEASURE=`(()=>{
 const ids=['stats','sysBtns','camSeg','infoStack','mastGauge','stall','prompt','feedback','joystick','carveCluster','meters','gearCol','pumpBtn','pitchCol','controls','hud'];
 const out={iw:innerWidth,ih:innerHeight,docScrollW:document.documentElement.scrollWidth,els:{}};
 for(const id of ids){const e=document.getElementById(id);if(!e)continue;
  const b=e.getBoundingClientRect(),cs=getComputedStyle(e);
  out.els[id]={l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),b:Math.round(b.bottom),
   w:Math.round(b.width),h:Math.round(b.height),
   vis:cs.display!=='none'&&cs.visibility!=='hidden'&&b.width>0&&parseFloat(cs.opacity)>0.05};}
 out.rows=[...document.querySelectorAll('#infoStack .infoRow')].map(e=>{
   const b=e.getBoundingClientRect();
   return{id:e.id,txt:e.textContent.trim(),l:Math.round(b.left),r:Math.round(b.right),
     scrollW:e.scrollWidth,clientW:e.clientWidth,
     hidden:e.classList.contains('hidden')};});
 out.statsScroll={scrollW:document.getElementById('stats').scrollWidth,clientW:document.getElementById('stats').clientWidth};
 out.texts={score:document.getElementById('scoreVal').textContent,
   combo:document.getElementById('comboVal').textContent,
   wing:document.getElementById('wingBtn').textContent.trim(),
   motor:document.getElementById('motorBtn').textContent.trim(),
   stall:document.getElementById('stall').textContent,
   prompt:document.getElementById('prompt').textContent};
 // hit test: is each control the topmost element at its centre?
 out.hit={};
 for(const sel of ['#stickBtn','#muteBtn','#pauseBtn','#resetBtn','#camSeg [data-cam=chase]','#camSeg [data-cam=eyes]','#fsBtn','#goBtn','#pumpBtn','#wingBtn','#motorBtn']){
   const e=document.querySelector(sel);if(!e){out.hit[sel]='missing';continue;}
   const b=e.getBoundingClientRect(),cs=getComputedStyle(e);
   if(cs.display==='none'||cs.visibility==='hidden'||b.width===0||b.bottom<0||b.top>innerHeight){out.hit[sel]='hidden';continue;}
   const top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
   out.hit[sel]=(top===e||e.contains(top))?'ok':'covered-by:'+(top?(top.id||top.className||top.tagName):'none');}
 const card=document.querySelector('.overlay:not(.hidden) .card');
 if(card){const b=card.getBoundingClientRect();
   out.card={l:Math.round(b.left),r:Math.round(b.right),t:Math.round(b.top),b:Math.round(b.bottom),
     scrollH:card.scrollHeight,clientH:card.clientHeight};}
 return out;})()`;

function analyse(tag,m){
  const flags=[];
  for(const [id,e] of Object.entries(m.els)){
    if(!e.vis)continue;
    if(e.l<-1||e.r>m.iw+1||e.t<-1||e.b>m.ih+1)flags.push(`CLIP ${id} [${e.l},${e.t}]-[${e.r},${e.b}] vs ${m.iw}x${m.ih}`);
  }
  const pairs=[['stats','sysBtns'],['stats','camSeg'],['infoStack','camSeg'],['infoStack','sysBtns'],
    ['infoStack','stall'],['infoStack','prompt'],['stall','camSeg'],['mastGauge','camSeg'],
    ['mastGauge','gearCol'],['mastGauge','pumpBtn'],['joystick','meters'],['carveCluster','meters'],
    ['meters','gearCol'],['meters','pumpBtn'],['joystick','gearCol'],['carveCluster','pumpBtn'],
    ['infoStack','joystick'],['infoStack','meters'],['prompt','gearCol'],['prompt','pumpBtn'],['prompt','joystick']];
  for(const [a,b] of pairs){const A=m.els[a],B=m.els[b];if(!A||!B||!A.vis||!B.vis)continue;
    const ox=Math.min(A.r,B.r)-Math.max(A.l,B.l),oy=Math.min(A.b,B.b)-Math.max(A.t,B.t);
    if(ox>2&&oy>2)flags.push(`OVERLAP ${a}~${b} ${ox}x${oy}px`);}
  for(const r of m.rows){if(r.hidden)continue;
    if(r.scrollW>r.clientW+1)flags.push(`ROW-OVERFLOW ${r.id} scrollW=${r.scrollW} clientW=${r.clientW} "${r.txt}" r=${r.r}`);}
  for(const [sel,h] of Object.entries(m.hit))if(h.startsWith('covered'))flags.push(`HIT ${sel} ${h}`);
  if(m.statsScroll&&m.statsScroll.scrollW>m.statsScroll.clientW+1)flags.push(`STATS-OVERFLOW scrollW=${m.statsScroll.scrollW} clientW=${m.statsScroll.clientW}`);
  if(m.docScrollW>m.iw+1)flags.push(`DOC-HSCROLL ${m.docScrollW}>${m.iw}`);
  console.log(`\n== ${tag} ${m.iw}x${m.ih} ==`);
  console.log(' els',Object.entries(m.els).filter(([,e])=>e.vis).map(([k,e])=>`${k}[${e.l},${e.t}-${e.r},${e.b}]`).join(' '));
  console.log(' rows',m.rows.filter(r=>!r.hidden).map(r=>`${r.id}:"${r.txt}"`).join(' | '));
  console.log(' texts',JSON.stringify(m.texts),'hit',JSON.stringify(m.hit));
  if(m.card)console.log(' card',JSON.stringify(m.card));
  console.log(flags.length?' FLAGS:\n  '+flags.join('\n  '):' FLAGS: none');
  return flags;
}

async function newPage(w,h,seed=SEED,prefs=null){
  const page=await browser.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  if(seed)await page.addInitScript(s=>{localStorage.setItem('foil-game:progress-v1',JSON.stringify(s));},seed);
  if(prefs)await page.addInitScript(s=>{localStorage.setItem('foil-game:prefs-v1',JSON.stringify(s));},prefs);
  await page.goto('http://localhost:4173/game/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__foil,null,{timeout:60000});
  await page.waitForTimeout(700);
  return {page,errors};
}
const ONLY=process.argv[2]||'';
const tap=async(page,sel)=>{const b=await page.evaluate(s=>{const e=document.querySelector(s);const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};},sel);await page.mouse.click(b.x,b.y);};
const tapCard=async(page,sel)=>{await page.evaluate(s=>document.querySelector(s).scrollIntoView({block:'center'}),sel);await page.waitForTimeout(350);await tap(page,sel);};
const shot=(page,name)=>page.screenshot({path:`game/qa/adv-${name}.png`});

// ---------- A.
if(!ONLY||ONLY.includes('A')){
for(const [w,h] of [[844,390],[740,360],[320,844],[320,568]]){
  const {page,errors}=await newPage(w,h);
  analyse(`menu`,await page.evaluate(MEASURE));
  await shot(page,`menu-${w}x${h}`);
  // Eyes selected in menu preview, then start into Eyes
  await tap(page,'#camSeg [data-cam=eyes]');
  await page.waitForTimeout(600);
  console.log(' menu-eyes state',JSON.stringify(await page.evaluate(()=>{const s=window.__foil.state();return{mode:s.mode,cam:s.camMode,head:s.headVisible,fov:Math.round(s.fov)};})));
  await shot(page,`menu-eyes-${w}x${h}`);
  await page.evaluate(()=>window.__foil.setCamMode('chase'));
  await tapCard(page,'#surfStart');await tapCard(page,'#goBtn');await page.waitForTimeout(1800);
  for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(600);}
  // long HUD values (DOM-text injection, layout only)
  analyse(`riding joystick (long score/time DOM-seeded)`,await page.evaluate(`(()=>{document.getElementById('scoreVal').textContent='128,450';
    document.getElementById('comboVal').textContent='combo ×2.6';
    document.getElementById('timeVal').textContent='12:34';return ${MEASURE};})()`));
  await shot(page,`riding-${w}x${h}`);
  // buttons control mode (carve + pitch columns)
  await tap(page,'#stickBtn');await page.waitForTimeout(400);
  analyse(`riding buttons-mode`,await page.evaluate(MEASURE));
  await shot(page,`riding-buttons-${w}x${h}`);
  await tap(page,'#stickBtn');await page.waitForTimeout(300);
  console.log(' errors',errors);
  await page.close();
}

}
// ---------- B.
if(!ONLY||ONLY.includes('B')){
for(const [w,h] of [[320,844],[844,390]]){
  const {page,errors}=await newPage(w,h);
  await tapCard(page,'#surfStart');await tapCard(page,'#goBtn');await page.waitForTimeout(1500);
  // harbour area + both gear firing = longest gear row
  await page.evaluate(()=>{window.__foil.teleport(760,720,0.6);window.__foil.deployParawing();window.__foil.fireMotorBoost();});
  await page.waitForTimeout(900);
  analyse(`harbour+gear-active`,await page.evaluate(MEASURE));
  await shot(page,`harbour-gear-${w}x${h}`);
  await page.waitForTimeout(4200); // motor spent -> USED, wing counting
  analyse(`gear-used/counting`,await page.evaluate(MEASURE));
  await shot(page,`gear-used-${w}x${h}`);
  await page.evaluate(()=>window.__foil.teleport(1250,1180,0.6));await page.waitForTimeout(800);
  analyse(`storm-area`,await page.evaluate(MEASURE));
  await page.evaluate(()=>window.__foil.teleport(-1450,1380,0.6));await page.waitForTimeout(800);
  analyse(`paradise-area`,await page.evaluate(MEASURE));
  await shot(page,`paradise-${w}x${h}`);
  console.log(' state',JSON.stringify(await page.evaluate(()=>{const s=window.__foil.state();return{area:s.currentArea,compass:s.compassId,swellRev:s.swellReversed,wingUsed:s.wingUsed,motorUsed:s.motorUsed};})),'errors',errors);
  await page.close();
}

}
// ---------- C.
if(!ONLY||ONLY.includes('C')){
for(const [w,h] of [[844,390],[320,844]]){
  // Eyes + grape suit via persisted prefs (returning player; menu camSeg
  // itself is covered by the card — section A evidence)
  const {page,errors}=await newPage(w,h,SEED,{camMode:'eyes',suitIdx:4,startType:'surf',tutorialDone:true});
  console.log(' menu state',JSON.stringify(await page.evaluate(()=>{const s=window.__foil.state();return{mode:s.mode,cam:s.camMode,head:s.headVisible};})));
  await shot(page,`menu-eyes-prefs-${w}x${h}`);
  await page.evaluate(()=>document.getElementById('goBtn').scrollIntoView({block:'center'}));
  await page.waitForTimeout(400);
  await tap(page,'#goBtn');await page.waitForTimeout(1600);
  for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(600);}
  const st=async tag=>console.log(' ',tag,JSON.stringify(await page.evaluate(()=>{const s=window.__foil.state();return{mode:s.mode,paused:s.paused,cam:s.camMode,head:s.headVisible,fov:Math.round(s.fov),speedKn:+s.speedKn.toFixed(1),stall:s.stallLevel};})));
  await st('eyes-start');await shot(page,`eyes-start-${w}x${h}`);
  analyse(`eyes riding`,await page.evaluate(MEASURE));
  // pause in Eyes, switch cam in pause card, resume
  await tap(page,'#pauseBtn');await page.waitForTimeout(500);await st('paused-eyes');
  await shot(page,`eyes-pause-${w}x${h}`);
  await tap(page,'#pauseOverlay [data-cam=board]');await page.waitForTimeout(300);
  await tap(page,'#resumeBtn');await page.waitForTimeout(900);await st('resumed-board');
  await shot(page,`board-after-pause-${w}x${h}`);
  // cycle Board->Eyes->Chase via real seg buttons
  await tap(page,'#camSeg [data-cam=eyes]');await page.waitForTimeout(900);await st('eyes-again');
  await tap(page,'#camSeg [data-cam=chase]');await page.waitForTimeout(900);await st('chase-after-eyes');
  await shot(page,`chase-after-eyes-${w}x${h}`);
  // stall warning in Eyes
  await tap(page,'#camSeg [data-cam=eyes]');await page.waitForTimeout(800);
  await page.evaluate(()=>window.__foil.forceStall());
  for(let i=0;i<20;i++){await page.waitForTimeout(150);
    const s=await page.evaluate(()=>window.__foil.state());
    if(s.stallLevel>0&&s.mode==='riding')break;
    if(s.mode!=='riding')break;}
  await st('eyes-stall');analyse(`eyes stall`,await page.evaluate(MEASURE));
  await shot(page,`eyes-stall-${w}x${h}`);
  // crash in Eyes -> chase flail, torso/head restored?
  await page.evaluate(()=>{if(window.__foil.state().mode==='riding')window.__foil.crash('Off foil!','QA crash from Eyes.');});
  await page.waitForTimeout(500);await st('crashed-from-eyes');
  await shot(page,`crash-from-eyes-${w}x${h}`);
  await page.waitForTimeout(900);await st('crash-card');
  analyse(`crash card`,await page.evaluate(MEASURE));
  await shot(page,`crash-card-${w}x${h}`);
  // go again: cam mode persists (eyes), head hides again
  await tap(page,'#againBtn');await page.waitForTimeout(1400);await st('again');
  await shot(page,`again-${w}x${h}`);
  console.log(' errors',errors);
  await page.close();
}

}
// ---------- D.
if(!ONLY||ONLY.includes('D')){
{
  const {page,errors}=await newPage(844,390);
  console.log('\n== fullscreen ==');
  console.log(' fsBtn visible:',await page.evaluate(()=>{const b=document.getElementById('fsBtn');return !b.classList.contains('hidden');}),
    'requestFullscreen:',await page.evaluate(()=>typeof document.documentElement.requestFullscreen));
  await tap(page,'#fsBtn');await page.waitForTimeout(800);
  console.log(' after click fullscreenElement:',await page.evaluate(()=>!!document.fullscreenElement),
    'fsBtn hidden:',await page.evaluate(()=>document.getElementById('fsBtn').classList.contains('hidden')),'errors',errors);
  await page.evaluate(()=>document.exitFullscreen&&document.exitFullscreen()).catch(()=>{});
  await page.waitForTimeout(500);
  console.log(' after exit fsBtn hidden:',await page.evaluate(()=>document.getElementById('fsBtn').classList.contains('hidden')));
  await page.close();
  // unsupported: strip requestFullscreen before app code runs (iPhone Safari shape)
  const page2=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const err2=[];page2.on('pageerror',e=>err2.push(String(e)));
  await page2.addInitScript(()=>{delete Element.prototype.requestFullscreen;});
  await page2.goto('http://localhost:4173/game/',{waitUntil:'domcontentloaded'});
  await page2.waitForFunction(()=>window.__foil,null,{timeout:60000});await page2.waitForTimeout(500);
  console.log(' unsupported: fsBtn hidden:',await page2.evaluate(()=>document.getElementById('fsBtn').classList.contains('hidden')),'errors',err2);
  await shot(page2,'menu-no-fullscreen-390');
  await page2.close();
}
}

// ---------- E. stall over full stack, USED gear, ??? compass, long stats ----------
if(!ONLY||ONLY.includes('E')){
for(const [w,h] of [[320,844],[740,360]]){
  const {page,errors}=await newPage(w,h);
  await tapCard(page,'#surfStart');await tapCard(page,'#goBtn');await page.waitForTimeout(1500);
  await page.evaluate(()=>{window.__foil.teleport(760,720,0.6);window.__foil.deployParawing();window.__foil.fireMotorBoost();});
  await page.waitForTimeout(700);
  // stall warning while all 5 info rows show
  for(let i=0;i<16;i++){await page.evaluate(()=>window.__foil.forceStall());await page.waitForTimeout(200);
    const st=await page.evaluate(()=>window.__foil.state());
    if(st.stallLevel>0&&st.mode==='riding')break;}
  analyse(`stall-over-stack`,await page.evaluate(MEASURE));
  await shot(page,`stall-stack-${w}x${h}`);
  // recover + wait for gear to expire -> USED labels (sim runs slow headless)
  await page.evaluate(()=>window.__foil.teleport(760,720,0.6));
  for(let i=0;i<40;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(900);
    const st=await page.evaluate(()=>window.__foil.state());
    if(st.mode!=='riding')break;
    if(st.motorUsed&&st.motorBoostT<=0&&st.wingUsed&&!st.wingUp)break;}
  analyse(`gear-USED`,await page.evaluate(MEASURE));
  await shot(page,`gear-USED-${w}x${h}`);
  console.log(' state',JSON.stringify(await page.evaluate(()=>{const s=window.__foil.state();return{mode:s.mode,motorUsed:s.motorUsed,wingUsed:s.wingUsed,wingUp:s.wingUp};})),'errors',errors);
  await page.close();
}
// fresh progress: ??? compass + locked gear at 320
{
  const {page,errors}=await newPage(320,844,null);
  await tapCard(page,'#surfStart');await tapCard(page,'#goBtn');await page.waitForTimeout(1500);
  for(let i=0;i<3;i++){await page.evaluate(()=>window.__foil.pump());await page.waitForTimeout(600);}
  analyse(`fresh ??? compass`,await page.evaluate(MEASURE));
  await shot(page,`fresh-320x844`);
  console.log(' errors',errors);
  await page.close();
}
}
await browser.close();
console.log('\nDONE');
