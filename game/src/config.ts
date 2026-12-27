/* ============================== CONFIG ============================== */
export const G=9.81, RHO=1000, MASS=88, WEIGHT=MASS*G;
export interface Foil { id:string; name:string; desc:string; area:number; clMax:number; cd0:number;
  ar:number; maxRoll:number; rollRate:number; pumpThrust:number; pumpInterval:number; trimPitch:number;
  mastDrag:number; wingSpan:number; wingChord:number; color:number;
  bars:{turn:number;glide:number;speed:number}; stallSpeed:number; }
export const FOILS = [
 {id:'surf', name:'Surf', desc:'Turny & lifty. Forgiving stall, draggy at speed.',
  area:0.125, clMax:1.18, cd0:0.015, ar:5.5, maxRoll:44, rollRate:2.6,
  pumpThrust:425, pumpInterval:0.58, trimPitch:4.0, mastDrag:0.80,
  wingSpan:0.92, wingChord:0.24, color:0xff5a4e,
  bars:{turn:95,glide:45,speed:50}},
 {id:'mid', name:'Mid', desc:'All-rounder. Balanced lift, glide and carve.',
  area:0.098, clMax:1.08, cd0:0.014, ar:7.5, maxRoll:38, rollRate:2.1,
  pumpThrust:357, pumpInterval:0.68, trimPitch:4.2, mastDrag:0.76,
  wingSpan:1.05, wingChord:0.19, color:0xffb020,
  bars:{turn:70,glide:70,speed:70}},
 {id:'glide', name:'Glide', desc:'High-aspect glider. Fast & efficient, stalls sooner, lazy turns.',
  area:0.076, clMax:0.98, cd0:0.011, ar:10.5, maxRoll:30, rollRate:1.6,
  pumpThrust:324, pumpInterval:0.80, trimPitch:4.4, mastDrag:0.58,
  wingSpan:1.22, wingChord:0.135, color:0x2dd4bf,
  bars:{turn:42,glide:95,speed:92}}
] as Foil[];
FOILS.forEach(function(f){ f.stallSpeed=Math.sqrt(2*WEIGHT/(RHO*f.area*f.clMax)); });