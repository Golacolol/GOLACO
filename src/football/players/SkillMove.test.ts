import { finishingPoise, reboundFinish, sellFinish } from "../ai/Finishing";
import { roundKeeper, finishPressure } from "../ai/KeeperDuel";
import { expect, it } from "vitest";
import { Ball } from "../ball/Ball";
import { stepDribble } from "../ball/DribbleModel";
import { InputIntent } from "../controls/InputIntent";
import { Player } from "./Player";
import { movePlayer } from "./PlayerMovement";
import { advanceSkill, readDummy, startSkill, exitDrive } from "./SkillMove";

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

it.each([-1,1])("respects the chosen rounding side at either end (%i)",dir=>{
  const {p,b}=setup(90), k=setup().p;
  p.attackSign=dir;
  p.x=p.oppGoalX()-9*dir;
  p.facing=dir*Math.PI/2;
  p.vx=3*dir;
  b.x=p.x+.43*dir;
  b.z=0;
  k.x=p.x+4*dir;
  k.vz=2;
  expect(roundKeeper(p,b,k,[k],.1,stick(dir,1))?.roundSide).toBe(1);
  for(let i=0;i<20;i++) {
    advanceSkill(p,b,1/60,.1,stick(dir,1));
    movePlayer(p,1/60,dir,1,false,true,{hasBall:true});
    stepDribble(b,p,{dt:1/60,pressure:.1,opponents:[],rng:()=>1});
  }
  expect(b.z).toBeGreaterThan(.6);
  expect(p.distTo(b.x,b.z)).toBeLessThan(1.5);
});

it("rewards composure and a settled finish and removes pressure after rounding",()=>{
  const {p,b}=setup(94), k=setup().p;
  p.x=p.oppGoalX()-8;
  b.x=p.x+.42;
  k.x=p.x+3;
  k.vx=-4;
  const calm=finishPressure(p,k,b,1);
  expect(calm).toBeGreaterThan(0);
  p.attrs.composure=32;
  expect(finishPressure(p,k,b,1)).toBeGreaterThan(calm);
  const balanced=finishPressure(p,k,b,1);
  b.x+=.84;
  expect(finishPressure(p,k,b,.4)).toBeGreaterThan(balanced);
  k.x=p.x-.12;
  expect(finishPressure(p,k,b,.4)).toBe(0);
});

it("favours a timed, controlled touch and refuses a blocked AI exit",()=>{
  const attempt=(rating:number,gap:number,blocked=false)=>{
    const {p,b}=setup(rating);
    const k=setup().p;
    p.x=p.oppGoalX()-10;
    p.vx=3;
    p.facing=Math.PI/2;
    p.touchTimer=.01;
    b.x=p.x+.43;
    b.z=0;
    k.x=p.x+gap;
    const defenders=[-1,1].map(side=>{
      const d=setup().p;
      d.x=p.x+2.35;
      d.z=side*2.8;
      return d;
    });
    return roundKeeper(p,b,k,blocked?defenders:[],.1,blocked?undefined:stick(1,-1));
  };
  const best=attempt(94,3.75)!.quality;
  expect(best).toBeGreaterThan(attempt(94,2.3)!.quality);
  expect(best).toBeGreaterThan(attempt(48,3.75)!.quality);
  expect(attempt(94,3.75,true)).toBeUndefined();
  expect(attempt(94,1.5)).toBeUndefined();
});

it("makes a cut against momentum harder and anchors the opposite boot",()=>{
  const cut=(vx:number)=>{
    const {p,b}=setup(75);
    p.vx=vx;
    const move=startSkill(p,b,1,0,0)!;
    expect(move.support?.foot).toBe(-move.foot);
    const anchor={...move.support};
    movePlayer(p,1/60,1,0,false,true);
    expect(move.support).toEqual(anchor);
    return move;
  };
  expect(cut(-3).quality).toBeLessThan(cut(3).quality);
});

it.each([30,60,120])("hooks diagonally back around either boot at %i Hz",hz=>{
  for(const side of [-1,1]){
    const {p,b}=setup();
    const input=stick(side,-1);
    const move=startSkill(p,b,side,-1,0)!;
    expect(move.kind).toBe("hook");
    expect(move.support?.foot).toBe(-side);
    while(move.age+1/hz<move.duration){
      const x=b.x,z=b.z;
      advanceSkill(p,b,1/hz,0,input);
      movePlayer(p,1/hz,side,-1,false,true);
      expect(stepDribble(b,p,{dt:1/hz,pressure:0,rng:()=>1})).toBe("keep");
      expect(Math.hypot(b.x-x,b.z-z)).toBeLessThan(11/hz);
      if(b.z<p.z) expect((b.x-p.x)*side).toBeGreaterThan(.24);
    }
    expect(b.z).toBeLessThan(p.z);
  }
});

it("keeps the support boot anchored and delays a cut off the loaded foot",()=>{
  function plant(foot:number) {
    const {p,b}=setup();
    p.stride.support={foot,x:.12*foot,z:.03,load:1,cut:0};
    return startSkill(p,b,1,0,.25)!;
  }
  const free=plant(1),loaded=plant(-1);
  expect(free.support).toEqual({foot:1,x:.12,z:.03});
  expect(loaded.duration).toBeGreaterThan(free.duration);
  expect(loaded.quality).toBeLessThan(free.quality);
});

it("circles the existing ball position and commits to one timed exit",()=>{
  const {p,b}=setup();
  b.x=.18;
  const m=startSkill(p,b,0,1,0)!;
  advanceSkill(p,b,m.duration*.36,0,stick(-1,0));
  stepDribble(b,p,{dt:1/60,pressure:0});
  expect(b.x).toBeCloseTo(.18);
  advanceSkill(p,b,m.duration*.3,0,stick(1,0));
  movePlayer(p,1/60,1,0,false,true);
  stepDribble(b,p,{dt:1/60,pressure:0});
  expect(m.exitX).toBe(-1);
  expect(p.vx).toBeLessThan(0);
  expect(b.vx).toBeLessThan(0);
});

it("reads lateral commitment and chooses a quicker cut if the marker closes fast",()=>{
  function ai(vx:number,vz:number){
    const {p,b}=setup(92),d=setup().p;
    p.vz=2; d.x=.1; d.z=2.4; d.vx=vx; d.vz=vz;
    advanceSkill(p,b,1/60,.2,undefined,d);
    return p.skillMove!;
  }
  expect(ai(2,-1).kind).toBe("stepover");
  expect(ai(2,-1).exitX).toBeLessThan(0);
  expect(ai(-2,-1).exitX).toBeGreaterThan(0);
  expect(ai(2,-5).kind).toBe("cut");
});

it("wrong-foots a defender already leaning into the dummy more than a square defender",()=>{
  const {p,b}=setup(),d=setup(70).p;
  const m=startSkill(p,b,0,1,.3)!;
  m.age=m.duration*.35;
  d.facing=Math.PI;
  const square=readDummy(d,m);
  d.vx=3; d.facing=Math.PI/2;
  expect(readDummy(d,m)).toBeGreaterThan(square);
});

it("leaves the AI free to pass if cover is arriving in the exit lane",()=>{
  const {p,b}=setup(92),marker=setup().p,cover=setup().p;
  p.facing=Math.PI/2; p.vx=2;
  b.x=.43; b.z=0;
  Object.assign(marker,{x:2.4,z:.15,vx:-1});
  Object.assign(cover,{x:1.8,z:-5,vz:4});
  advanceSkill(p,b,1/60,.2,undefined,marker,[marker,cover]);
  expect(p.skillMove).toBeUndefined();
  cover.vz=-4;
  advanceSkill(p,b,1/60,.2,undefined,marker,[marker,cover]);
  expect(p.skillMove?.kind).toBe("stepover");
});

it("composure limits finishing error while a rushed turn increases it",()=>{
  const calm=setup(92).p, nervous=setup(40).p;
  expect(finishingPoise(calm,1,0,0)).toBe(1);
  expect(finishingPoise(calm,.8,.8,.3)).toBeLessThan(finishingPoise(nervous,.8,.8,.3));
  expect(finishingPoise(nervous,.4,.8,.7)).toBeGreaterThan(finishingPoise(nervous,.9,.8,.1));
});

it.each([-1,1])("reads a rebound on the free foot at end %i",dir=>{
  const {p,b}=setup(92);
  p.attackSign=dir;
  p.x=p.oppGoalX()-6*dir;
  p.facing=dir*Math.PI/2;
  Object.assign(b,{x:p.x+.42*dir,z:-.15*dir,vx:-6*dir,y:.15});
  expect(reboundFinish(p,b,.02,.1)).toBeUndefined();
  expect(reboundFinish(p,b,.12,.1)).toBeDefined();
  p.facing*=-1;
  expect(reboundFinish(p,b,.4,.1)).toBeUndefined();
  p.facing*=-1;
  b.z=.95;
  expect(reboundFinish(p,b,.4,.1)).toBeUndefined();
  b.z=0;
  Object.assign(p.attrs,{reactions:30,attackingAwareness:30,finishing:35,composure:30});
  expect(reboundFinish(p,b,.12,.1)).toBeUndefined();
});

it.each([-1,1])("sells a covered finish only with space for the exit at end %i",dir=>{
  const {p,b}=setup(90),k=setup().p,q=setup().p;
  p.attackSign=dir;
  p.x=p.oppGoalX()-10*dir;
  p.facing=dir*Math.PI/2;
  b.x=p.x+.43*dir; b.z=0;
  k.x=p.x+dir*5;
  q.x=p.x+dir; q.z=dir*1.55;
  expect(sellFinish(p,b,k,[q],.1,.4)).toBeUndefined();
  k.z=2.4;
  expect(sellFinish(p,b,k,[],.1,.4)).toBeUndefined();
  k.z=0;
  expect(sellFinish(p,b,k,[],.1,.1)).toBeUndefined();
  const move=sellFinish(p,b,k,[],.1,.4);
  expect(move?.kind).toBe("fakeShot");
  expect(move!.exitZ*dir).toBeGreaterThan(.5);
  expect(p.hasBall).toBe(true);
});

it.each([30,60,120])("checks the approach before changing direction at %i Hz",hz=>{
  for(const sign of [-1,1]){
    const {p,b}=setup(90);
    p.vz=3;
    p.touchAge=0;
    const m=startSkill(p,b,sign,0,0)!;
    const input=stick(sign,0);
    for(let i=0;i<Math.floor(hz*m.duration*.2);i++){
      advanceSkill(p,b,1/hz,0,input);
      movePlayer(p,1/hz,sign,0,false,true);
      stepDribble(b,p,{dt:1/hz,pressure:0});
    }
    expect(p.vx).toBeCloseTo(0);
    expect(p.vz).toBeLessThan(3);
    expect(b.x).toBeCloseTo(0);
    while(m.age<m.duration*.8){
      advanceSkill(p,b,1/hz,0,input);
      movePlayer(p,1/hz,sign,0,false,true);
      stepDribble(b,p,{dt:1/hz,pressure:0});
    }
    expect(p.vx*sign).toBeGreaterThan(0);
    expect((b.x-p.x)*sign).toBeGreaterThan(0);
  }
});

it("rewards a timed shoulder drop, acceleration and fresh legs on the first step",()=>{
  function burst(phase:number,acceleration=92,energy=1){
    const {p,b}=setup(82);
    p.attrs.acceleration=acceleration;
    p.energy.value=energy;
    const m=startSkill(p,b,0,0,.08)!;
    advanceSkill(p,b,m.duration*phase,0,stick(-1,0));
    m.age=m.duration*.65;
    movePlayer(p,1/60,-1,0,false,true);
    return {drive:exitDrive(m),speed:-p.vx};
  }
  const good=burst(.36);
  for(const weaker of [burst(.09),burst(.36,45),burst(.36,92,.25)]){
    expect(good.drive).toBeGreaterThan(weaker.drive);
    expect(good.speed).toBeGreaterThan(weaker.speed);
  }
});

it("lets a defender push back sooner off the boot on the dummy side",()=>{
  const {p,b}=setup(88),d=setup(65).p;
  const m=startSkill(p,b,0,0,.1)!;
  advanceSkill(p,b,m.duration*.36,0,stick(-1,0));
  d.facing=Math.PI;
  d.stride.support={foot:-1,x:0,z:0,load:1,cut:0};
  const balanced=readDummy(d,m);
  d.stride.support.foot=1;
  expect(readDummy(d,m)).toBeGreaterThan(balanced);
  m.age=m.duration;
  expect(Math.abs(readDummy(d,m))).toBeLessThan(.001);
});

it("checks the AI stride against a marker drifting across the open lane",()=>{
  const {p,b}=setup(90),d=setup().p;
  p.vz=2;
  d.x=.64; d.z=2.25; d.vx=2; d.vz=-1;
  advanceSkill(p,b,1/60,.15,undefined,d);
  expect(p.skillMove?.kind).toBe("feint");
  expect(p.skillMove!.exitX).toBeLessThan(0);
  expect(p.skillMove!.foot).toBe(1);
});
