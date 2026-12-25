import { describe, expect, it } from "vitest";
import { chooseSpecialFinish, finesseProfile } from "./TimedStrike";
import { Player } from "../players/Player";
import { Ball } from "./Ball";
import { kickBall, motionCopy, stepBall } from "./BallPhysics";
import { finishContact, finishImpulse, meetsSwing, planFinish, type FinishPose } from "./AerialFinish";

function forward(foot:"R"|"L"="R", skill=85) {
  const p=new Player({id:"9",name:"Forward",displayName:"Forward",shirtNumber:9,
    side:"home",slot:"ST",position:"ST",preferredFoot:foot,overall:skill,
    attrs:{pace:78,passing:72,longPassing:60,vision:75,control:skill,dribbling:70,
      shooting:skill,finishing:skill,shotPower:83,longShots:65,defending:40,strength:70,
      stamina:80,composure:skill,agility:skill,balance:skill,jumping:skill,reactions:skill}});
  p.x=p.oppGoalX()-10;
  p.facing=Math.PI/2;
  return p;
}

describe("aerial finishing",()=>{
  it("distinguishes a real bounce from a rising pass and resets on a new kick",()=>{
    const p=forward(), b=new Ball();
    Object.assign(b,{x:p.x+.55,y:.16,vy:-6});
    stepBall(b,1/60);
    expect(finishContact(p,b)).toBe("half-volley");
    expect(motionCopy(b).bounceAge).toBe(0);
    kickBall(b,2,0,3);
    expect(finishContact(p,b)).toBeUndefined();
    b.y=.8; b.vy=-1;
    expect(finishContact(p,b)).toBe("volley");
    b.reset(0,0);
    expect(b.bounceAge).toBe(Infinity);
  });

  it("predicts the bounce without changing the live ball",()=>{
    const p=forward(), b=new Ball();
    Object.assign(b,{x:p.x+.51,z:1.4,y:.36,vy:-5,vz:-11});
    expect(planFinish(p,b,[p],true,false)?.kind).toBe("half-volley");
    expect(b.bounceAge).toBe(Infinity);
    expect(b.y).toBe(.36);
  });

  it("requires space, time and the right body orientation for an overhead",()=>{
    const p=forward(), other=forward(), b=new Ball();
    Object.assign(b,{x:p.x-.18,z:2.65,y:2.44,vy:-1,vz:-9});
    expect(planFinish(p,b,[p],true,true)).toBeUndefined();
    p.facing=-Math.PI/2;
    expect(planFinish(p,b,[p],true,false)).toBeUndefined();
    expect(planFinish(p,b,[p,other],true,true)).toBeUndefined();
    expect(planFinish(p,b,[p],true,true)?.kind).toBe("overhead");
    expect(planFinish(p,b,[p],false,false)?.kind).toBe("overhead");
    b.z=0; b.y=1.56;
    expect(planFinish(p,b,[p],true,true)).toBeUndefined();
  });

  it("rewards technique, preferred foot, timing and an open body",()=>{
    const p=forward(), b=new Ball();
    Object.assign(b,{x:p.x+.53,z:-.2,y:.78,vy:-1,vz:-8});
    const pose:FinishPose={kind:"volley",time:0,height:.78,right:true,
      preparation:.15,recovery:.4,source:"10",resolved:false};
    const contact=(q:Player,age=.25,pressure=0,charge=.47)=>
      finishImpulse(q,b,pose,charge,2,1,pressure,0,age,.87);
    const clean=contact(p);
    expect(clean.quality).toBeGreaterThan(contact(forward("L")).quality);
    expect(clean.speed).toBeGreaterThan(contact(forward("R",42)).speed);
    expect(clean.quality).toBeGreaterThan(contact(p,1.4,.7).quality);
    expect(contact(p,.25,0,.95).vy).toBeGreaterThan(clean.vy);
    p.facing+=1;
    expect(contact(p).quality).toBeLessThan(clean.quality);
  });
});

it("uses the Special preparation window for a difficult descending delivery",()=>{
  const p=forward(), b=new Ball();
  p.facing=-Math.PI/2;
  Object.assign(b,{x:p.x-.18,z:4.1,y:3.5,vy:-1,vz:-9});
  expect(planFinish(p,b,[p],true,true)).toBeUndefined();
  expect(planFinish(p,b,[p],true,true,1,0,true)?.kind).toBe("overhead");
  expect(planFinish(p,b,[p],false,false,1,0,true)?.kind).toBe("overhead");
  expect(planFinish(p,b,[p,forward()],true,true,1,0,true)).toBeUndefined();
});

it("chooses finesse across goal, a chip over a rush and an ordinary shot under pressure",()=>{
  const p=forward(), k=forward();
  k.x=p.oppGoalX()-1;
  p.z=5;
  const finesse=chooseSpecialFinish(p,k,.15,.92);
  expect(finesse?.aim).toBeLessThan(0);
  expect(finesse?.charge).toBeGreaterThan(.25);
  p.x=p.oppGoalX()-12;
  k.x=p.oppGoalX()-7;
  k.z=3;
  expect(chooseSpecialFinish(p,k,.15,.92)).toBeNull();
  k.vx=3;
  expect(chooseSpecialFinish(p,k,.15,.92)).toBeNull();
  k.vx=-3;
  k.z=-2;
  expect(chooseSpecialFinish(p,k,.15,.92)).toBeNull();
  k.z=3;
  expect(chooseSpecialFinish(p,k,.15,.92)?.charge).toBeLessThan(.25);
  expect(chooseSpecialFinish(p,k,.85,.92)).toBeNull();
  const good=finesseProfile(p.attrs,.95,.05,.1,.95,.44,"R",true);
  const forced=finesseProfile(p.attrs,.55,.5,.6,.6,.29,"R",false);
  expect(good.curl).toBeGreaterThan(forced.curl);
  expect(good.spread).toBeLessThan(forced.spread);
});

describe("committed aerial swings",()=>{
  it.each(["L","R"] as const)("selects the %s foot centrally but uses the reachable boot out wide",foot=>{
    const p=forward(foot);
    const b=Object.assign(new Ball(),{x:p.x+.53,y:.78,vy:-1});
    const plan=()=>planFinish(p,b,[p],true,false)!;
    expect(plan().right).toBe(foot==="R");
    b.z=foot==="R"?.38:-.38;
    expect(plan().right).toBe(foot!=="R");
    expect(plan().setup.across).toBeCloseTo(-b.z);
  });

  it("misses a deflection across the planted leg even at the same volley height",()=>{
    const p=forward(), b=Object.assign(new Ball(),{x:p.x+.53,y:.78,vy:-1,z:-.3});
    const plan=planFinish(p,b,[p],true,false)!;
    const pose={...plan,time:0,preparation:plan.lead,recovery:.4,source:"10",resolved:true};
    b.y=plan.height;
    expect(meetsSwing(p,b,pose)).toBe(true);
    b.z=.29;
    expect(finishContact(p,b)).toBe("volley");
    expect(meetsSwing(p,b,pose)).toBe(false);
  });

  it("penalises reversing across the swing and recovers some control with agility",()=>{
    const attempt=(speed:number,agility:number)=>{
      const p=forward();
      p.attrs.agility=agility;
      p.vz=speed;
      const b=Object.assign(new Ball(),{x:p.x+.53,y:.37,vy:-6,z:-.31});
      return planFinish(p,b,[p],true,false)!.setup.strain;
    };
    expect(attempt(4,40)).toBeGreaterThan(attempt(4,90));
    expect(attempt(4,90)).toBeGreaterThan(attempt(-4,90));
  });

  it("sends late half-volleys higher and rewards meeting the bounce",()=>{
    const p=forward();
    const b=Object.assign(new Ball(),{x:p.x+.53,y:.32,vy:2,z:-.16,bounceAge:.075});
    const pose:FinishPose={kind:"half-volley",right:true,time:0,preparation:.15,recovery:.4,
      source:"10",resolved:true,height:.32};
    const strike=()=>finishImpulse(p,b,pose,.45,1,.7,0,0,.2,.5);
    const clean=strike();
    b.bounceAge=.158;
    expect(strike().quality).toBeLessThan(clean.quality);
    expect(strike().vy).toBeGreaterThan(clean.vy);
  });
});

it("declines a diagonal stretch outside the leg's reach",()=>{
  const p=forward();
  const b=Object.assign(new Ball(),{x:p.x+.91,y:.36,z:-.56,vy:-1,vx:4});
  expect(finishContact(p,b)).toBe("volley");
  expect(planFinish(p,b,[p],true,false)).toBeUndefined();
});

it("rewards a clean overhead and reduces quality after a small change of flight",()=>{
  const p=forward("R",90);
  p.facing=-Math.PI/2;
  const b=Object.assign(new Ball(),{x:p.x-.22,z:2.65,y:2.44,vy:-1,vz:-9});
  const plan=planFinish(p,b,[p],true,true,1,0,true)!;
  const pose={...plan,time:0,preparation:plan.lead,recovery:.9,source:"10",resolved:true};
  expect(pose.kind).toBe("overhead");
  for(let i=0;i<Math.round(plan.lead*60);i++) stepBall(b,1/60);
  const hit=()=>finishImpulse(p,b,pose,.42,1,.8,0,0,.2,.5);
  const clean=hit();
  b.x-=.13;
  expect(meetsSwing(p,b,pose)).toBe(true);
  expect(hit().quality).toBeLessThan(clean.quality);
  b.x+=.13;
  p.attrs.agility=p.attrs.balance=p.attrs.jumping=40;
  expect(hit().quality).toBeLessThan(clean.quality);
});
