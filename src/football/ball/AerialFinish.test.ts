import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import { Ball } from "./Ball";
import { kickBall, motionCopy, stepBall } from "./BallPhysics";
import { finishContact, finishImpulse, planFinish, type FinishPose } from "./AerialFinish";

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
