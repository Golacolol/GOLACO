import {expect,it} from "vitest";
import {renderRatio,RenderBudget} from "./RenderBudget";

it("caps retina and mobile buffers without supersampling standard displays",()=>{
  expect(renderRatio("MEDIUM",1280,720,1)).toBe(1);
  expect(renderRatio("VERY_HIGH",390,844,3)).toBe(2.5);
  expect(3840*2160*renderRatio("LOW",3840,2160,2)**2).toBeLessThanOrEqual(1600001);
  for(const [w,h] of [[1920,1080],[2560,1440],[3840,2160]])
    expect(w*h*renderRatio("VERY_HIGH",w,h,2)**2).toBeLessThanOrEqual(8300001);
});

it("ignores brief hitches, slows gradually, then restores resolution with headroom",()=>{
  const budget=new RenderBudget();
  budget.reset(2);
  let time=0;
  const frames=(n:number,ms:number)=>{for(let i=0;i<n;i++) budget.sample(time+=ms,true);};
  frames(60,16.67); frames(1,130); frames(120,16.67);
  expect(budget.ratio).toBe(2);
  frames(180,34);
  expect(budget.ratio).toBeLessThan(2);
  frames(300,34);
  expect(budget.ratio).toBeCloseTo(1.3);
  frames(1,1500); frames(300,16.67);
  expect(budget.ratio).toBeCloseTo(1.3);
  frames(600,16.67);
  expect(budget.ratio).toBeGreaterThan(1.3);
  budget.sample(time+20,false);
  expect(budget.ratio).toBe(2);
});
