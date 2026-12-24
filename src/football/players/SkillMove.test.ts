import { expect, it } from "vitest";
import { Ball } from "../ball/Ball";
import { stepDribble } from "../ball/DribbleModel";
import { InputIntent } from "../controls/InputIntent";
import { Player } from "./Player";
import { movePlayer } from "./PlayerMovement";
import { advanceSkill, readDummy, startSkill } from "./SkillMove";

function setup(rating=85){
  const p=new Player({id:"10",name:"Test",displayName:"Test",shirtNumber:10,
    side:"home",slot:"CM",position:"CM",preferredFoot:"R",overall:rating,
    attrs:{pace:78,passing:72,longPassing:60,vision:75,control:rating,dribbling:rating,
      shooting:70,finishing:70,shotPower:83,longShots:65,defending:rating,strength:70,
      stamina:80,composure:rating,agility:rating,balance:rating,reactions:rating}});
  p.hasBall=true;
  p.x=p.z=p.facing=0;
  const b=Object.assign(new Ball(),{x:0,z:.43});
  return {p,b};
}
const stick=(moveX:number,moveZ:number)=>Object.assign(new InputIntent(),{jockey:true,moveX,moveZ});

it.each([[0,0,"feint"],[0,1,"stepover"],[1,0,"cut"],[0,-1,"drag"]] as const)(
  "uses the stick relative to the player's hips (%s,%s) for a %s", (x,z,kind)=>{
    const {p,b}=setup();
    p.facing=Math.PI/2;
    b.x=.43; b.z=0;
    advanceSkill(p,b,.016,0,stick(z,-x));
    expect(p.skillMove?.kind).toBe(kind);
  });

it("rewards early foot contact, balance and technique",()=>{
  function cut(rating:number,age:number,pressure=0,energy=1){
    const {p,b}=setup(rating);
    p.vz=3; p.touchAge=age; p.touchTimer=.2; p.energy.value=energy;
    return startSkill(p,b,1,0,pressure)!;
  }
  const clean=cut(90,.01);
  expect(clean.duration).toBeLessThan(cut(50,.01).duration);
  expect(clean.quality).toBeGreaterThan(cut(90,.18).quality);
  expect(clean.quality).toBeGreaterThan(cut(90,.01,.8).quality);
  expect(clean.quality).toBeGreaterThan(cut(90,.01,0,.2).quality);
  expect(readDummy(setup(92).p,{...clean,age:clean.duration*.3})**2)
    .toBeLessThan(readDummy(setup(40).p,{...clean,age:clean.duration*.3})**2);
});

it("keeps Close held without repeating, then accepts a new exit",()=>{
  const {p,b}=setup();
  for(let i=0;i<90;i++) advanceSkill(p,b,1/60,0,stick(0,1));
  expect(p.skillMove).toBeUndefined();
  advanceSkill(p,b,1/60,0,stick(1,0));
  expect(p.skillMove?.kind).toBe("cut");
  advanceSkill(p,b,1/60,0,Object.assign(stick(0,0),{attemptDive:true}));
  expect(p.skillMove).toBeUndefined();
});

it("keeps full sprint, shielding and distant balls out of trick range",()=>{
  const {p,b}=setup();
  p.vz=7;
  expect(startSkill(p,b,0,-1,0)).toBeUndefined();
  p.vz=0; p.shieldSide=.6;
  expect(startSkill(p,b,0,-1,0)).toBeUndefined();
  p.shieldSide=0; b.z=1.25;
  expect(startSkill(p,b,0,-1,0)).toBeUndefined();
});

it.each([30,60,120])("rolls around the planted foot on a drag-back at %i Hz",hz=>{
  const {p,b}=setup();
  let widest=0;
  for(let i=0;i<hz*.55;i++){
    const z=b.z;
    advanceSkill(p,b,1/hz,0,stick(0,-1));
    movePlayer(p,1/hz,0,-1,false,true);
    expect(stepDribble(b,p,{dt:1/hz,pressure:0,rng:()=>1})).toBe("keep");
    widest=Math.max(widest,Math.abs(b.x-p.x));
    expect(Math.abs(b.z-z)).toBeLessThan(10/hz);
  }
  expect(widest).toBeGreaterThan(.27);
  expect(b.z).toBeLessThan(p.z);
});

it("only commits an AI cut against an approaching marker",()=>{
  const {p,b}=setup();
  const d=setup().p;
  p.vz=2; d.x=.45; d.z=2; d.vz=3;
  advanceSkill(p,b,.016,.3,undefined,d);
  expect(p.skillMove).toBeUndefined();
  d.vz=-2;
  advanceSkill(p,b,.016,.3,undefined,d);
  expect(p.skillMove?.automatic).toBe(true);
  expect(p.skillMove!.exitX).toBeLessThan(0);
});

it("rewards the opposite exit at peak weight shift only once",()=>{
  function change(phase:number){
    const {p,b}=setup(70);
    const move=startSkill(p,b,0,1,.3)!;
    advanceSkill(p,b,phase*move.duration,.3,stick(-1,0));
    const quality=move.quality;
    advanceSkill(p,b,.01,.3,stick(1,0));
    expect(move.quality).toBe(quality);
    return quality;
  }
  expect(change(.36)).toBeGreaterThan(change(.08));
  expect(change(.36)).toBeGreaterThan(change(.57));
});

it("allows a pressured off-balance cut to spill without granting an instant reclaim",()=>{
  const {p,b}=setup(45);
  const m=startSkill(p,b,-1,0,.95)!;
  m.age=.67*m.duration;
  expect(stepDribble(b,p,{dt:1/60,pressure:.95,rng:()=>0})).toBe("loose");
  expect(b.vx).toBeLessThan(0);
  expect(p.ballControlLockout).toBeGreaterThan(0);
});
