import { describe,it,expect } from 'vitest';
import { FOILS,railCatch } from '../src/config';
import { effectiveFoil } from '../src/progress';
import { turnBlend,yawVelocity,turnHeightDrop } from '../src/turn';
describe('yaw+lean turn blend',()=>{
 it('normal turn: meaningful yaw, small roll, no rail on any foil/upgrade',()=>{
  for(const base of FOILS)for(const lv of [0,5]){
   const f=effectiveFoil(base,{speed:0,glide:0,turn:lv,stamina:0,motor:0,parawing:0});
   for(const inp of [0.4,0.6,0.75]){
    const t=turnBlend(inp,f.maxRoll,f.yawRate,8);
    expect(Math.abs(t.yawRateRad)).toBeGreaterThan(0.12);
    expect(Math.abs(t.rollTargetDeg)).toBeLessThan(24);
    expect(railCatch(t.rollTargetDeg,f.maxRoll,-3)).toBe(false);
   }
  }
 });
 it('full input is big carve lean',()=>{
  const t=turnBlend(1,44,0.62,8);expect(t.rollTargetDeg).toBeCloseTo(44);
  expect(turnBlend(-1,44,0.62,8).rollTargetDeg).toBeCloseTo(-44);
  expect(turnBlend(1,44,0.62,8).yawRateRad).toBeLessThan(0);
  expect(turnBlend(-1,44,0.62,8).yawRateRad).toBeGreaterThan(0);
 });
 it('turn upgrade raises yaw not roll',()=>{
  const base=FOILS[0];const up=effectiveFoil(base,{speed:0,glide:0,turn:5,stamina:0,motor:0,parawing:0});
  expect(up.maxRoll).toBe(base.maxRoll);expect(up.yawRate).toBeGreaterThan(base.yawRate*1.4);
  const a=turnBlend(0.7,base.maxRoll,base.yawRate,8),b=turnBlend(0.7,up.maxRoll,up.yawRate,8);
  expect(b.rollTargetDeg).toBeCloseTo(a.rollTargetDeg);
  expect(Math.abs(b.yawRateRad)).toBeGreaterThan(Math.abs(a.yawRateRad)*1.4);
 });
 it('yaw rotates velocity preserving speed, radius widens with speed',()=>{
  const v=yawVelocity(0,8,-0.5);expect(Math.hypot(v.x,v.z)).toBeCloseTo(8);
  expect(Math.atan2(v.x,v.z)).toBeCloseTo(-0.5);
  const slow=Math.abs(turnBlend(0.7,38,0.5,5).yawRateRad);
  const fast=Math.abs(turnBlend(0.7,38,0.5,12).yawRateRad);
  expect(5/slow).toBeLessThan(12/fast);
 });
 it('ride height lowers in turn',()=>{
  expect(turnHeightDrop(0,0)).toBe(0);
  expect(turnHeightDrop(0.7,15)).toBeGreaterThan(0.06);
  expect(turnHeightDrop(1,44)).toBeCloseTo(0.14);
 });
});
