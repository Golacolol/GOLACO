import { recoveryRun } from "./LooseBall";
import { passingLaneQuality } from "./PassingLane";
import { boxCover, boxMarkTarget, markBoxRunners, pickUpRuns } from "./DefensiveAI";
import { buildUpShape, pressExit } from "./BuildUp";
import { organiseLine } from "./BackLine";
import { transitionRead, turnoverPress, recoveryLane, pressingArc, regainOutletRun } from "./Transition";
import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import type { PlayerAttributes } from "../../data/schema";
import { coordinateRuns, lineStep, runTarget } from "./OffBallRuns";
import { Ball } from "../ball/Ball";
import { bendAroundMarker, updateTeamAI } from "./TeamAI";

const attrs: PlayerAttributes = {
  pace: 70,
  passing: 70,
  longPassing: 70,
  vision: 70,
  control: 70,
  dribbling: 70,
  shooting: 50,
  finishing: 50,
  shotPower: 60,
  longShots: 50,
  defending: 60,
  strength: 70,
  stamina: 80,
  composure: 70,
};

function make(id: string, x: number, z: number, slot: string, side: "home" | "away" = "home"): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 8,
    position: slot === "GK" ? "GK" : slot.includes("ST") ? "ST" : "CM",
    slot,
    side,
    attrs:{...attrs},
    overall: 70,
  });
  p.x = x;
  p.z = z;
  p.anchorX = slot === "GK" ? x : -10;
  p.anchorZ = 0;
  return p;
}

describe("team shape when the keeper has the ball", () => {
  it("sends outfield players back toward their default positions", () => {
    const gk = make("gk", -50, 0, "GK");
    gk.hasBall = true;
    const st = make("st", 36, 4, "LST");
    const ball = new Ball();
    ball.x = gk.x;
    ball.z = gk.z;
    ball.ownerId = gk.id;
    const before = st.x;
    updateTeamAI([gk, st], "home", ball, "home", 0.2, new Set(), { keeperHold: true });
    expect(st.desiredX).toBe(st.anchorX);
    expect(st.x).toBeLessThan(before);
  });

  it("keeps opposition attackers clear of the keeper instead of hunting him", () => {
    const gk = make("gk", -50, 0, "GK", "home");
    gk.hasBall = true;
    const st = make("st", -40, 2, "RST", "away");
    st.anchorX = 20;
    st.anchorZ = 4;
    const ball = new Ball();
    ball.x = gk.x;
    ball.z = gk.z;
    ball.ownerId = gk.id;
    updateTeamAI([gk, st], "away", ball, "home", 0.16, new Set(), { keeperHold: true });
    expect(st.desiredX).toBeGreaterThan(gk.x + 14);
    expect(Math.hypot(st.desiredX - ball.x, st.desiredZ - ball.z)).toBeGreaterThan(15);
  });
});

describe("team width after kick-off", () => {
  it("does not collapse both CMs onto the ball after the opening pass", () => {
    const carrier = make("cm", 2, 0, "RCM");
    carrier.hasBall = true;
    carrier.anchorX = 0;
    carrier.anchorZ = 6;
    const lcm = make("lcm", -2, -12, "LCM");
    lcm.anchorX = 0;
    lcm.anchorZ = -12;
    const rcm = make("rcm", -1, 12, "RCM");
    rcm.anchorX = 0;
    rcm.anchorZ = 12;
    const ball = new Ball();
    ball.x = carrier.x;
    ball.z = carrier.z;
    ball.ownerId = carrier.id;
    updateTeamAI([carrier, lcm, rcm], "home", ball, "home", 0.2, new Set());
    expect(Math.abs(lcm.desiredZ)).toBeGreaterThan(7);
    expect(Math.abs(rcm.desiredZ)).toBeGreaterThan(7);
    expect(Math.abs(lcm.desiredZ - rcm.desiredZ)).toBeGreaterThan(12);
  });

  it("stores kick-off desires on formation anchors", () => {
    const st = make("st", 8, 4, "LST");
    st.anchorX = 12;
    st.anchorZ = 6;
    const ball = new Ball();
    updateTeamAI([st], "home", ball, null, 0.16, new Set(), { kickOff: true });
    expect(st.desiredX).toBe(st.anchorX);
    expect(st.desiredZ).toBe(st.anchorZ);
  });
});

describe("support after the winger cuts inside", () => {
  it.each([-1, 1])("keeps distinct onside runs from flank %i", side => {
    const winger = make("wing", 42, side * 11, side > 0 ? "RW" : "LW");
    const striker = make("striker", 38, 0, "ST");
    const far = make("far", 36, -side * 15, side > 0 ? "LW" : "RW");
    const late = make("late", 33, 0, "CAM");
    const keeper = make("keeper", 50, 0, "GK", "away");
    const defender = make("back", 44, 0, "CB", "away");
    far.anchorZ = -side * 21;
    winger.hasBall = true;
    const ball = new Ball();
    ball.x = winger.x;
    ball.z = winger.z;
    ball.ownerId = winger.id;
    updateTeamAI([winger, striker, far, late, keeper, defender], "home", ball, "home", 1/60, new Set());
    expect(striker.desiredZ * side).toBeGreaterThan(2);
    expect(far.desiredZ * side).toBeLessThan(-3);
    expect(Math.abs(far.desiredZ)).toBeLessThan(8);
    expect(striker.desiredX).toBeLessThan(defender.x);
    expect(far.desiredX).toBeLessThan(defender.x);
    expect(late.desiredX).toBeLessThan(winger.x - 2);
    expect(Math.abs(late.desiredZ)).toBeLessThan(2);
  });
});

describe("live offside line and marking", () => {
  it.each([1, -1])("brings a stranded striker back onside before release, direction %i", dir => {
    const passer = make("cm", 14*dir, 1, "CM");
    const striker = make("nine", 34*dir, 3, "ST");
    const back = make("cb", 29*dir, 2, "CB", "away");
    const keeper = make("gk", 50*dir, 0, "GK", "away");
    passer.attackSign = striker.attackSign = dir;
    keeper.attackSign = back.attackSign = -dir;
    const ball = new Ball();
    passer.hasBall = true;
    ball.ownerId = passer.id;
    ball.x = passer.x;
    ball.z = passer.z;
    for (let i=0; i<120; i++) {
      updateTeamAI([passer,striker,back,keeper],"home",ball,"home",1/60,new Set([passer.id]));
    }
    expect(striker.x * dir).toBeLessThan(29);
  });

  it("splits central runners between backs while the midfielder presses", () => {
    const ball = new Ball();
    const cm = make("cm", 15, 0, "CM");
    ball.x = cm.x;
    cm.hasBall = true;
    ball.ownerId = cm.id;
    const press = make("dm", 19, 1, "DM", "away");
    const left = make("l", 30, -3, "LCB", "away");
    const right = make("r", 30, 3, "RCB", "away");
    const keeper = make("gk", 50, 0, "GK", "away");
    const a = make("a", 28, -9, "LST"), b = make("b", 28, 9, "RST");
    left.anchorX = right.anchorX = 28;
    updateTeamAI([cm,a,b,right,left,keeper,press],"away",ball,"home",1/60,new Set(),{forceClosers:[press]});
    expect(left.desiredZ).toBeLessThan(-5);
    expect(right.desiredZ).toBeGreaterThan(5);
    expect(left.desiredX).toBeGreaterThan(a.x);
    expect(right.desiredX).toBeGreaterThan(b.x);
  });
});

describe("coordinated defending", () => {
  it.each([1,-1])("tracks a legal midfield run beyond the line after release, direction %i", dir => {
    const runner = make("runner",34*dir,7,"CAM");
    runner.vx = 6*dir;
    const cb = make("cb",29*dir,5,"CB","away");
    const keeper = make("keeper",50*dir,0,"GK","away");
    cb.attackSign = keeper.attackSign = -dir;
    cb.anchorX = cb.x;
    runner.attackSign = dir;
    const ball = Object.assign(new Ball(),{x:17*dir,z:15,vx:15*dir,lastTouchSide:"home" as const});
    const run = (flagged:boolean) => {
      updateTeamAI([cb,keeper,runner],"away",ball,null,1/60,new Set(),{
        activeDelivery:true, receiverId:runner.id, autoClosers:false,
        offsideAtRelease:new Set(flagged?[runner.id]:[]),
      });
      return cb.desiredX*dir;
    };
    const legal = run(false);
    expect(legal).toBeGreaterThan(34);
    expect(run(true)).toBeLessThan(legal-2);
    // A reachable ball through the inside channel should be cut out instead.
    ball.z = 6;
    const cut = run(false);
    expect(cut).toBeGreaterThan(21);
    expect(cut).toBeLessThan(30);
    expect(cb.desiredZ).toBeCloseTo(6);
  });

  it("holds cover on a missed square pass while respecting an explicit press",()=>{
    const back=make("back",25,10,"LB","away");
    const winger=make("winger",21,17,"RW");
    const keeper=make("keeper",50,0,"GK","away");
    const ball=Object.assign(new Ball(),{x:21,z:5,vz:19,lastTouchSide:"home"});
    const tick=(forceClosers:Player[])=>updateTeamAI([back,keeper,winger],"away",ball,null,1/60,new Set(),{
      activeDelivery:true,receiverId:winger.id,forceClosers});
    expect(tick([]).primaryPursuerId).toBeNull();
    expect(back.trackedRunnerId).toBe(winger.id);
    expect(back.desiredZ).toBeGreaterThan(back.z);
    expect(tick([back]).primaryPursuerId).toBe(back.id);
    const mid=make("mid",24.5,13,"CM","away");
    const res=updateTeamAI([mid,back,keeper,winger],"away",ball,null,1/60,new Set(),{
      activeDelivery:true,receiverId:winger.id});
    expect(res.primaryPursuerId).toBe(mid.id);
    expect(mid.desiredX).toBeGreaterThan(winger.x);
    expect(mid.desiredZ).toBeGreaterThan(mid.z);
    expect(back.trackedRunnerId).toBe(winger.id);
  });

  it("leaves a central covering back and a midfield screen after a turnover", () => {
    const front = make("front",22,8,"RCB","away");
    const cover = make("cover",23,-7,"LCB","away");
    const dm = make("dm",13,0,"DM","away");
    const carrier = make("carrier",21,8,"ST");
    carrier.hasBall = true;
    const ball = Object.assign(new Ball(),{x:21,z:8,ownerId:carrier.id});
    updateTeamAI([front,cover,dm,carrier],"away",ball,"home",1/60,new Set(),
      {forceClosers:[front],possessionChangeAge:0});
    expect(cover.desiredX-front.x).toBeCloseTo(3,1);
    expect(Math.abs(cover.desiredZ)).toBeLessThan(7);
    expect(dm.desiredX).toBeCloseTo(28);
    expect(dm.desiredZ).toBeCloseTo(4.4);
  });
});

it("supports a progressive pass and abandons the run after a turnover", () => {
  const cm = make("passer",6,-3,"CM");
  const forward = make("receiver",21,0,"ST");
  const cb = make("cb",32,-2,"CB","away"), keeper = make("keeper",50,0,"GK","away");
  const ball = Object.assign(new Ball(),{x:13,z:0,lastTouchSide:"home" as const});
  cm.followPass = {x:6,z:-3,remaining:2};
  const players = [cm,forward,cb,keeper];
  updateTeamAI(players,"home",ball,null,1/60,new Set(),{activeDelivery:true,receiverId:forward.id});
  expect(cm.desiredX).toBeGreaterThan(12);
  updateTeamAI(players,"home",ball,"away",1/60,new Set());
  expect(cm.followPass).toBeNull();
});

describe("recovering after a save", () => {
  it.each(["home","away"] as const)("splits pursuit from goal cover for %s", side => {
    const s = side === "home" ? 1 : -1;
    const keeper = make("keeper",-50*s,3,"GK",side);
    keeper.keeperReset = 1.2;
    const near = make("near",-45*s,5,"RCB",side);
    const cover = make("cover",-46*s,-2,"LCB",side);
    const ball = Object.assign(new Ball(), {x:-45*s, y:.12, z:5.4, lastTouchId:keeper.id, lastTouchSide:side});
    const team = [keeper, near, cover];
    updateTeamAI(team, side, ball, null, 1/60, new Set());
    expect(near.desiredZ).toBeCloseTo(ball.z);
    expect(cover.desiredX).toBeCloseTo(keeper.ownGoalX()+s*1.65);
    expect(Math.abs(cover.desiredZ)).toBeLessThan(3);
    updateTeamAI(team, side, ball, side === "home" ? "away" : "home", 1/60, new Set());
    expect(near.desiredX).toBeCloseTo(ball.x-s*.42);
    expect(cover.desiredX).toBeCloseTo(keeper.ownGoalX()+s*1.65);
  });
});

it("marks the second striker while teammates chase the parry and cover the line",()=>{
  const keeper=make("keeper",-50,3,"GK");
  keeper.keeperReset=1;
  const chase=make("near",-45,5,"RCB");
  const cover=make("cover",-50,1,"LCB");
  const marker=make("marker",-43,-5,"LB");
  const runner=make("second",-46,-4,"ST","away");
  const ball=Object.assign(new Ball(),{x:-45,y:.12,z:5.4,lastTouchId:keeper.id,lastTouchSide:"home" as const});
  updateTeamAI([keeper,chase,cover,marker,runner],"home",ball,null,1/60,new Set());
  expect(marker.desiredX).toBeCloseTo(-46.7);
  expect(marker.desiredZ).toBeCloseTo(-3.4);
  expect(chase.desiredZ).toBeCloseTo(5.4);
  expect(cover.desiredX).toBeCloseTo(keeper.ownGoalX()+1.65);
});

it("bends a forward run away from a close marker and leaves clear runs alone", () => {
  const forward = make("nine",24,1,"ST");
  const marker = make("back",26,0,"CB","away");
  expect(bendAroundMarker(forward,[marker],0,.9)).toBeGreaterThan(3);
  marker.z = 2;
  expect(bendAroundMarker(forward,[marker],0,.9)).toBeLessThan(0);
  marker.x = 10;
  expect(bendAroundMarker(forward,[marker],0,.9)).toBe(0);
});

describe("coordinated movement in open play",()=>{
  it.each([1,-1])("opens sideways, then attacks the free channel in direction %i",dir=>{
    const carrier=make("passer",4*dir,0,"CM"), nine=make("nine",13*dir,0,"ST");
    const back=make("back",17*dir,3,"CB","away");
    carrier.attackSign=nine.attackSign=dir;
    carrier.facing=nine.facing=dir*Math.PI/2;
    carrier.firstTouchTimer=.25;
    const tick=(dt:number)=>coordinateRuns([carrier,nine],[back],carrier,new Set(),30,dt);
    tick(1/60);
    expect(nine.supportRun?.kind).toBe("channel");
    expect(runTarget(nine,30).z).toBeLessThan(0);
    tick(.2);
    expect(runTarget(nine,30).x*dir).toBe(13);
    tick(.6);
    expect(runTarget(nine,30).x*dir).toBeGreaterThan(18);
    nine.vx=dir*5;
    expect(runTarget(nine,17).x*dir).toBeLessThan(16);
    back.z=-3;
    tick(1/60);
    expect(nine.supportRun).toBeNull();
  });

  it("takes a sideways step during the first touch and accelerates forward on release",()=>{
    const carrier=make("passer",4,0,"CM"), nine=make("nine",13,0,"ST");
    const back=make("back",30,0,"CB","away"), keeper=make("keeper",50,0,"GK","away");
    carrier.hasBall=true;
    carrier.firstTouchTimer=.35;
    carrier.facing=nine.facing=Math.PI/2;
    const ball=new Ball();
    ball.ownerId=carrier.id;
    ball.x=carrier.x;
    const tick=()=>{
      updateTeamAI([carrier,nine,back,keeper],"home",ball,"home",1/60,new Set([carrier.id]));
      carrier.firstTouchTimer=Math.max(0,carrier.firstTouchTimer-1/60);
    };
    for (let i=0;i<18;i++) tick();
    expect(nine.x).toBeCloseTo(13,1);
    expect(Math.abs(nine.z)).toBeGreaterThan(.1);
    expect(nine.sprinting).toBe(false);
    for (let i=0;i<60;i++) tick();
    expect(nine.x).toBeGreaterThan(14);
    expect(nine.vx).toBeGreaterThan(2);
  });

  it("favours alert runners, respects manual control and waits longer for a closed passer",()=>{
    const carrier=make("passer",3,0,"CM"), slow=make("slow",12,-7,"ST"), fast=make("fast",12,7,"ST");
    for (const p of [carrier,slow,fast]) {
      p.attackSign=1;
      p.facing=Math.PI/2;
    }
    Object.assign(fast,{attrs:{...attrs,attackingAwareness:96,reactions:94,acceleration:90}});
    const tick=(skip:string[]=[])=>coordinateRuns([carrier,slow,fast],[],carrier,new Set(skip),32,1/60);
    tick();
    expect(slow.supportRun).toBeNull();
    const early=fast.supportRun!.delay!;
    tick([fast.id]);
    expect(fast.supportRun).toBeNull();
    carrier.runScan=0;
    tick([fast.id]);
    expect(slow.supportRun!.delay!).toBeGreaterThan(early);
    carrier.facing=-Math.PI/2;
    carrier.runScan=0;
    tick([slow.id]);
    expect(fast.supportRun!.delay!).toBeGreaterThan(early+.2);
  });

  it.each([1,-1])("checks short while a midfielder goes beyond in direction %i",dir=>{
    const carrier=make("carrier",7*dir,0,"CM");
    const nine=make("nine",20*dir,0,"ST");
    const mid=make("mid",13*dir,5,"CAM");
    const back=make("back",22*dir,0,"CB","away");
    const keeper=make("keeper",50*dir,0,"GK","away");
    const players=[carrier,nine,mid,back,keeper];
    for(const p of players) p.attackSign=p.side==="home"?dir:-dir;
    const ball=new Ball();
    carrier.hasBall=true;
    ball.ownerId=carrier.id;
    ball.x=carrier.x;
    const tick=()=>updateTeamAI(players,"home",ball,"home",1/60,new Set([carrier.id]));
    tick();
    expect(nine.supportRun?.kind).toBe("check");
    expect(nine.desiredX*dir).toBeLessThan(20);
    expect(mid.supportRun?.kind).toBe("beyond");
    expect(mid.desiredZ).toBeGreaterThan(0);
    expect(mid.desiredX*dir).toBeGreaterThan(20);
    back.x=18*dir;
    tick();
    expect(mid.desiredX*dir).toBeLessThan(18);
    carrier.hasBall=false;
    updateTeamAI(players,"home",ball,"away",1/60,new Set());
    expect(mid.supportRun).toBeNull();
    expect(nine.supportRun).toBeNull();
  });

  it.each([1,-1])("cuts inside the winger when the outside lane is blocked on flank %i",side=>{
    const winger=make("wing",10,22*side,"RW"), fb=make("fb",6,21*side,"RB");
    const block=make("block",17,25*side,"LB","away"), cb=make("cb",32,1,"CB","away");
    const keeper=make("keeper",50,0,"GK","away");
    winger.hasBall=true;
    const ball=new Ball();
    ball.x=winger.x; ball.z=winger.z; ball.ownerId=winger.id;
    const players=[winger,fb,block,cb,keeper];
    updateTeamAI(players,"home",ball,"home",1/60,new Set([winger.id]));
    expect(fb.supportRun?.kind).toBe("underlap");
    expect(fb.desiredZ*side).toBeLessThan(winger.z*side);
    updateTeamAI(players,"home",ball,"home",1/60,new Set([winger.id,fb.id]));
    expect(fb.supportRun).toBeNull();
  });

  it("tracks a bursting wide runner without pulling a centre-back away or commandeering a user",()=>{
    const winger=make("carrier",18,22,"RW"), runner=make("fb",21,24,"RB");
    const marker=make("marker",25,23,"LB","away"), cb=make("cb",28,0,"CB","away");
    const keeper=make("keeper",50,0,"GK","away");
    const ball=new Ball();
    winger.hasBall=true;
    ball.x=winger.x; ball.z=winger.z; ball.ownerId=winger.id;
    const tick=(skip=new Set<string>())=>updateTeamAI([winger,runner,marker,cb,keeper],"away",ball,"home",1/60,skip,{autoClosers:false});
    tick();
    expect(marker.trackedRunnerId).toBeNull();
    runner.vx=6;
    tick();
    expect(marker.trackedRunnerId).toBe(runner.id);
    expect(cb.trackedRunnerId).toBeNull();
    tick(new Set([marker.id]));
    expect(marker.trackedRunnerId).toBeNull();
  });
});

it.each(["LB","RB"])("%s stays with the rebound carrier after the keeper recovers",slot=>{
  for (const side of ["home","away"] as const) {
    const s=side==="home"?1:-1, flank=slot==="LB"?s:-s;
    const opp=side==="home"?"away":"home";
    const keeper=make("keeper",-50*s,0,"GK",side);
    keeper.keeperReset=1.1;
    const back=make("back",-40*s,flank*8,slot,side);
    const cover=make("cover",-50*s,0,"CB",side);
    const striker=make("nine",-42*s,flank*7,"ST",opp);
    const ball:Ball=Object.assign(new Ball(),{x:striker.x,z:striker.z,lastTouchId:keeper.id,lastTouchSide:side});
    const players=[keeper,back,cover,striker];
    let previousPressingId=updateTeamAI(players,side,ball,null,1/60,new Set(),{autoClosers:false}).pressingId;
    expect(previousPressingId).toBe(back.id);
    Object.assign(striker,{vx:-s*5,vz:-flank*2,hasBall:true});
    ball.ownerId=ball.reboundOwnerId=striker.id;
    function tick(){
      previousPressingId=updateTeamAI(players,side,ball,opp,1/60,new Set(),{autoClosers:false,previousPressingId}).pressingId;
      return previousPressingId;
    }
    expect(tick()).toBe(back.id);
    keeper.keeperReset=0;
    for(let i=0;i<20;i++){
      ball.x=striker.x+=striker.vx/60;
      ball.z=striker.z+=striker.vz/60;
      expect(tick()).toBe(back.id);
      expect(back.desiredX*s).toBeLessThan(striker.x*s);
      expect(Math.abs(back.desiredZ)).toBeLessThan(Math.abs(striker.z));
    }
    cover.x=striker.x-.3*s;
    cover.z=striker.z;
    expect(tick()).toBe(cover.id);
    ball.reboundOwnerId=null;
    expect(tick()).toBeNull();
  }
});

it.each(["home","away"] as const)("keeps one %s runner outside the first rebound challenge",side=>{
  const s=side==="home"?1:-1;
  const striker=make("first",40*s,0,"ST",side);
  const outlet=make("outlet",36*s,4,"CM",side);
  const manual=make("manual",37*s,3,"CM",side);
  const b=Object.assign(new Ball(),{x:40*s,z:0,y:.14,parriedBy:"keeper"});
  const run=updateTeamAI([striker,outlet,manual],side,b,null,1/60,new Set([manual.id]),{looseAge:.5});
  expect(run.primaryPursuerId).toBe(striker.id);
  expect(outlet.desiredX*s).toBeCloseTo(37.2);
  expect(outlet.desiredZ).toBeCloseTo(3.1);
  expect(manual.speed).toBe(0);
});

it("carries a runner's momentum while reading a sudden change of direction",()=>{
  const p=make("chaser",0,0,"CM");
  p.vx=5;
  p.facing=Math.PI/2;
  const b=Object.assign(new Ball(),{x:-3,y:.12,z:0,vx:-2});
  updateTeamAI([p],"home",b,null,1/60,new Set(),{looseAge:0});
  expect(p.vx).toBeGreaterThan(4.9);
  expect(p.desiredX).toBeLessThan(0);
  for(let i=0;i<20;i++) updateTeamAI([p],"home",b,null,1/60,new Set(),{looseAge:.5+i/60});
  expect(p.vx).toBeLessThan(0);
});

describe("turnover movement",()=>{
  it.each(["home","away"] as const)("selects the %s defender moving into the break and closes the inside lane",side=>{
    const sign=side==="home"?1:-1;
    const other=side==="home"?"away":"home";
    const runner=make("runner",0,12,"ST",other);
    runner.hasBall=true;
    runner.vx=-5*sign;
    const b=Object.assign(new Ball(),{x:0,z:12,ownerId:runner.id});
    const beaten=make("beaten",2*sign,12,"RB",side);
    beaten.vx=6*sign;
    beaten.facing=sign*Math.PI/2;
    const set=make("set",-4*sign,12,"CM",side);
    set.vx=2*sign;
    set.facing=sign*Math.PI/2;
    const manual=make("manual",0,12,"DM",side);
    const team=[runner,beaten,set,manual];
    const result=updateTeamAI(team,side,b,other,1/60,new Set([manual.id]),{turnoverAge:.6});
    expect(result.pressingId).toBe(set.id);
    expect(set.desiredZ).toBeLessThan(12);
    expect(set.desiredX*sign).toBeLessThan(0);
    expect(manual.speed).toBe(0);
    expect(beaten.desiredX*sign).toBeLessThan(0);
    expect(recoveryLane(beaten,runner,b,.9)!.x*sign).toBeLessThan(recoveryLane(beaten,runner,b,.3)!.x*sign);
    expect(updateTeamAI(team,side,b,other,1/60,new Set([manual.id]),
      {turnoverAge:.6,autoClosers:false}).pressingId).toBeNull();
  });

  it("turns sooner with a clear view, good reactions and momentum in the new direction",()=>{
    const p=make("reader",0,0,"CM");
    const b=Object.assign(new Ball(),{x:6,z:0});
    p.facing=Math.PI/2;
    const forward=transitionRead(p,b,.26,false);
    p.facing=-Math.PI/2;
    p.vx=-6;
    const wrongWay=transitionRead(p,b,.26,false);
    expect(forward.drive).toBeGreaterThan(wrongWay.drive);
    expect(forward.pivot).toBeLessThan(wrongWay.pivot);
    const alert=new Player({id:"alert",name:"alert",displayName:"alert",shirtNumber:6,slot:"CM",
      position:"CM",side:"home",overall:85,attrs:{...attrs,reactions:98,concentration:98,defensiveAwareness:95}});
    alert.facing=p.facing;
    expect(transitionRead(alert,b,.3,true).delay).toBeLessThan(transitionRead(p,b,.3,true).delay);
    expect(transitionRead(p,b,1,false).drive).toBe(1);
  });

  it("releases a tired presser earlier and respects an explicit double press",()=>{
    const p=make("first",1,1,"CM"), mate=make("second",2,-1,"DM");
    const runner=make("carrier",0,0,"ST","away");
    runner.hasBall=true;
    const b=Object.assign(new Ball(),{x:0,z:0,ownerId:runner.id});
    const pick=()=>turnoverPress([p],runner,b,new Set(),2.6,3.4)?.id;
    expect(pick()).toBe(p.id);
    p.energy.value=.08;
    expect(pick()).toBeUndefined();
    updateTeamAI([p,mate,runner],"home",b,"away",1/60,new Set(),{turnoverAge:.2,forceClosers:[p,mate]});
    expect(p.desiredZ).toBeCloseTo(.65);
    expect(mate.desiredZ).toBeCloseTo(-.65);
  });
});

it.each([-1,1])("holds the last shoulder and reads a stepping line in direction %i",dir=>{
  const passer=make("passer",6*dir,0,"CM"), nine=make("nine",18*dir,0,"ST");
  const back=make("back",19*dir,3,"CB","away"), keeper=make("keeper",49*dir,0,"GK","away");
  const opponents=[back,keeper];
  passer.attackSign=nine.attackSign=dir;
  passer.facing=nine.facing=dir*Math.PI/2;
  coordinateRuns([passer,nine],opponents,passer,new Set(),19,1/60);
  expect(nine.supportRun?.kind).toBe("channel");
  expect(nine.supportRun!.x*dir).toBeGreaterThan(19);
  nine.supportRun!.delay=0;
  const hold=runTarget(nine,19,passer);
  expect(hold.x*dir).toBeLessThan(19);
  expect(hold.z).toBeLessThan(0);
  back.vx=-5*dir;
  const step=lineStep(opponents,dir,19);
  expect(runTarget(nine,19,passer,step).x*dir).toBeLessThan(hold.x*dir);
  const cover=make("cover",19*dir,-13,"LB","away");
  expect(lineStep([...opponents,cover],dir,19)).toBeCloseTo(0);
  passer.facing=-dir*Math.PI/2;
  expect(runTarget(nine,19,passer).x*dir).toBeLessThan(hold.x*dir);
});

describe("holding the line and turning after release",()=>{
  function setup(count:number,dir=1) {
    const slots=count===3 ? ["LCB","CB","RCB"] : count===4 ? ["LB","LCB","RCB","RB"]
      : ["LWB","LCB","CB","RCB","RWB"];
    const backs=slots.map((slot,i)=>{
      const p=make(slot,28*dir,(i-(count-1)/2)*7,slot,"away");
      p.anchorX=p.x;
      p.anchorZ=p.z;
      return p;
    });
    const carrier=make("passer",14*dir,0,"CM");
    carrier.hasBall=true;
    const runner=make("run",26*dir,9,"ST");
    runner.vx=6*dir;
    const press=make("press",16*dir,0,"DM","away");
    const us=[...backs,press,make("keeper",50*dir,0,"GK","away")];
    for (const p of us) p.attackSign=-dir;
    const ball=Object.assign(new Ball(),{x:carrier.x,ownerId:carrier.id});
    const plan=(flight=false,skip=new Set<string>(),dt=.1)=>organiseLine(us,[carrier,runner],ball,dir,
      flight ? undefined : carrier,flight ? runner : undefined,skip,new Set([press.id]),dt);
    return {us,backs,press,ball,runner,carrier,plan};
  }
  for (const dir of [-1,1]) {
    it("delays the wrong-footed defender on a shared call, direction "+dir,()=>{
      const {backs,plan}=setup(4,dir);
      for(const p of backs) {
        p.attrs.reactions=p.attrs.balance=p.attrs.defensiveAwareness=80;
        p.facing=-dir*Math.PI/2;
      }
      const [ready,turning]=backs;
      turning.facing=dir*Math.PI/2;
      turning.stumbleWeight=.9;
      plan();
      const targets=plan(false,new Set(),.14)!;
      expect(targets.get(ready)!.x*dir).toBeLessThan(28);
      expect(targets.get(turning)!.x*dir).toBe(28);
      expect(plan(false,new Set(),.2)!.get(turning)!.x*dir).toBeLessThan(28);
    });
    it.each([3,4,5])("steps a back %i together towards the passer, attack direction "+dir,count=>{
      const {us,backs,ball,carrier,runner}=setup(count,dir);
      const tick=()=>updateTeamAI([...us,carrier,runner],"away",ball,"home",1/60,new Set(),{autoClosers:false});
      tick();
      expect(backs.every(p=>p.desiredX*dir===28)).toBe(true);
      for(let i=0;i<30;i++) tick();
      for(const p of backs) {
        expect(p.desiredX*dir).toBeLessThan(27);
        expect(p.x*dir).toBeLessThan(28);
      }
    });
    it("turns one defender into the channel with central cover, direction "+dir,()=>{
      const {backs,ball,runner,plan}=setup(3,dir);
      plan();
      ball.vx=17*dir;
      ball.vz=8;
      const moves=plan(true)!;
      expect(backs[2]!.lineCall?.kind).toBe("recover");
      expect(moves.get(backs[2]!)!.x*dir).toBeGreaterThan(28);
      expect(moves.get(backs[2]!)!.z).toBeGreaterThan(moves.get(backs[1]!)!.z!);
      ball.x=runner.x+dir*2;
      expect(plan(true)!.get(backs[2]!)!.x*dir).toBeGreaterThan(29);
    });
  }
  it("allows a high wing-back but vetoes a trap when a manual defender sits deep",()=>{
    const {backs,plan}=setup(5);
    const wing=backs[0]!;
    const skip=new Set([wing.id]);
    wing.x=19;
    expect(plan(false,skip)?.has(wing)).toBe(false);
    expect(backs[2]!.lineCall?.kind).toBe("step");
    wing.x=31;
    expect(plan(false,skip)?.has(wing)).toBe(false);
    expect(backs[2]!.lineCall?.age).toBeGreaterThanOrEqual(.65);
    expect(plan(false,skip)?.get(backs[2]!)?.x).toBe(28);
  });
  it("lets a tired defender miss the cue and a wrong-footed one turn late",()=>{
    const {backs,plan,ball}=setup(3);
    const [quick,late,turned]=backs as [Player,Player,Player];
    Object.assign(quick,{attrs:{...attrs,reactions:95,defensiveAwareness:96}});
    late.energy.value=.1;
    turned.facing=-Math.PI/2;
    turned.vx=-4;
    plan();
    const step=plan(false,new Set(),.16)!;
    expect(step.get(quick)!.x).toBeLessThan(step.get(late)!.x);
    ball.vx=18;
    const recovery=plan(true,new Set(),.17)!;
    expect(recovery.get(quick)!.drive).toBeGreaterThan(recovery.get(turned)!.drive!);
  });
  it("drops when the pressure disappears and does not chase a flagged pass",()=>{
    const {us,backs,plan,press,ball,runner,carrier}=setup(4);
    plan();
    press.z=9;
    carrier.facing=Math.PI/2;
    expect(plan()!.get(backs[0]!)!.x).toBeGreaterThan(28);
    ball.vx=17;
    carrier.hasBall=false;
    updateTeamAI([...us,carrier,runner],"away",ball,null,1/60,new Set(),{
      activeDelivery:true,receiverId:runner.id,offsideAtRelease:new Set([runner.id])});
    expect(backs.every(p=>!p.lineCall)).toBe(true);
  });
});

describe("playing out under pressure", () => {
  it.each(["home","away"] as const)("stages a back five and a pivot for %s", side => {
    const dir=side==="home"?1:-1;
    const keeper=make("k",-49*dir,0,"GK",side);
    const group=["LB","LCB","CB","RCB","RB","DM"].map((slot,i)=>{
      const p=make(slot,-34*dir,(i-2)*6,slot,side);
      p.anchorZ=p.z;
      return p;
    });
    const ball=new Ball();
    keeper.hasBall=true;
    ball.ownerId=keeper.id;
    ball.x=keeper.x;
    updateTeamAI([keeper,...group],side,ball,side,.05,new Set(),{keeperHold:true});
    const [lb,l,c,r,rb,dm]=group;
    expect(lb!.desiredZ).toBeLessThan(l!.desiredZ);
    expect(l!.desiredZ).toBeLessThan(c!.desiredZ);
    expect(c!.desiredZ).toBeLessThan(r!.desiredZ);
    expect(r!.desiredZ).toBeLessThan(rb!.desiredZ);
    expect(c!.desiredX*dir).toBeLessThan(l!.desiredX*dir);
    expect(dm!.desiredX*dir).toBeGreaterThan(rb!.desiredX*dir);
  });

  it("splits two centre backs and adjusts a screened outlet",()=>{
    const k=make("k",-49,0,"GK"), l=make("l",-38,-11,"LCB"), r=make("r",-38,11,"RCB");
    const us=[k,l,r];
    const clear=buildUpShape(k,us,[])!;
    expect(clear.get(l)!.z).toBe(-11);
    expect(clear.get(r)!.z).toBe(11);
    const marked=buildUpShape(k,us,[make("op",-40,9,"ST","away")])!;
    expect(marked.get(r)!.z).not.toBe(11);
    expect(marked.get(l)!.z).toBe(-11);
    k.x=-10;
    expect(buildUpShape(k,us,[])).toBeUndefined();
  });

  it("reads an approaching press sooner with vision, composure and an open stance",()=>{
    const cb=make("cb",-36,0,"CB"), dm=make("dm",-23,0,"DM");
    const op=make("op",-36,7,"ST","away");
    const release=()=>pressExit(cb,[cb,dm],[op],[],.26);
    cb.facing=Math.PI/2;
    Object.assign(cb,{attrs:{...attrs,vision:95,composure:95,reactions:95,passing:95}});
    expect(release()).toBeUndefined();
    op.vz=-6;
    expect(release()?.target).toBe(dm);
    cb.facing=-Math.PI/2;
    expect(release()).toBeUndefined();
    cb.facing=Math.PI/2;
    Object.assign(cb.attrs,{vision:35,composure:35,reactions:35,passing:35});
    expect(release()).toBeUndefined();
  });

  it("bypasses a screened pivot only with room to lift and a free receiver",()=>{
    const cb=make("cb",-38,0,"CB"), dm=make("dm",-22,0,"DM"), wing=make("wing",-9,5,"RW");
    cb.facing=Math.PI/2;
    const us=[cb,dm,wing], press=[make("a",-38,3,"ST","away"),make("b",-30,0,"ST","away")];
    const exit=()=>pressExit(cb,us,press,[],1);
    expect(exit()?.target).toBe(wing);
    expect(exit()?.long).toBe(true);
    expect(pressExit(cb,us,press,[wing.id],1)).toBeUndefined();
    press.push(make("c",-10,5,"LB","away"));
    expect(exit()).toBeUndefined();
    press.pop();
    press.push(make("d",-36,0,"ST","away"));
    expect(exit()).toBeUndefined();
  });
});

it.each([-1,1])("adjusts once for a teammate arriving in the receiving lane towards end %i",dir=>{
  const passer=make("pass",2*dir,0,"CM"),nine=make("nine",11*dir,0,"ST"),mate=make("mate",21*dir,11,"CM");
  passer.attackSign=nine.attackSign=mate.attackSign=dir;
  nine.facing=-dir*Math.PI/2;
  mate.vz=-5;
  const tick=()=>coordinateRuns([passer,nine,mate],[],passer,new Set(),24,1/60);
  function plan(skill:number){
    Object.assign(nine,{attrs:{...attrs,vision:skill,reactions:skill,attackingAwareness:skill,concentration:skill}});
    nine.supportRun={kind:"channel",carrierId:passer.id,x:21*dir,z:5,remaining:1.6};
    tick();
    return nine.supportRun.z;
  }
  expect(plan(38)).toBe(5);
  const lane=plan(94);
  expect(lane).toBeLessThan(5);
  expect(nine.supportRun!.remaining).toBeCloseTo(1.6-1/60);
  mate.z=lane;
  for(let i=0;i<24;i++) tick();
  expect(nine.supportRun!.z).toBe(lane);
  expect(runTarget(nine,18,passer).x*dir).toBeLessThan(18);
});

describe("emergency goal cover",()=>{
  it.each(["home","away"] as const)("protects the far side of a grounded %s keeper and follows the next shot",side=>{
    const s=side==="home"?1:-1;
    const keeper=make("keeper",-51*s,3,"GK",side);
    const goal=keeper.ownGoalX();
    Object.assign(keeper,{keeperReset:1,getUpTimer:.3,getUpDuration:.5});
    const press=make("press",goal+6*s,3,"RB",side);
    const back=make("back",goal+s,-1,"CB",side);
    const b=Object.assign(new Ball(),{x:press.x,z:3.1,lastTouchId:keeper.id,lastTouchSide:side,parriedBy:keeper.id});
    const players=[keeper,press,back];
    const tick=()=>updateTeamAI(players,side,b,null,1/60,new Set());
    expect(tick().pressingId).toBe(press.id);
    expect(back.desiredZ).toBeLessThan(0);
    expect((back.desiredX-goal)*s).toBeLessThan(1);
    Object.assign(b,{vx:-15*s,vz:-14,lastTouchId:"striker",lastTouchSide:side==="home"?"away":"home"});
    updateTeamAI(players,side,b,null,1/60,new Set([press.id]),{incomingShot:true,activeDelivery:true});
    expect(back.desiredZ).toBeCloseTo(b.z+b.vz*(back.desiredX-b.x)/b.vx);
  });

  it("prefers a covering defender already moving into the lane and respects manual control",()=>{
    const k=make("keeper",-51,0,"GK"), goal=k.ownGoalX();
    k.keeperReset=1;
    const close=make("close",goal+3,0,"CB"), moving=make("moving",goal+3.4,0,"LB");
    close.vx=4; moving.vx=-5;
    const chase=make("chase",goal+7,0,"RB");
    const b=Object.assign(new Ball(),{x:chase.x,z:0,lastTouchId:k.id,parriedBy:k.id});
    const tick=(skip=new Set<string>())=>updateTeamAI([k,chase,close,moving],"home",b,null,1/60,skip);
    tick();
    expect(moving.desiredX).toBeCloseTo(goal+1.65);
    moving.desiredX=10;
    tick(new Set([moving.id]));
    expect(moving.desiredX).toBe(10);
    expect(close.desiredX).toBeCloseTo(goal+1.65);
  });

  it("drops behind a keeper who has been rounded without a save",()=>{
    const k=make("keeper",-46,3,"GK"), back=make("cover",-49,-1,"CB");
    const chase=make("press",-47,2,"RB"), runner=make("nine",-48,2,"ST","away");
    runner.hasBall=true;
    const b=Object.assign(new Ball(),{x:runner.x,z:2,ownerId:runner.id});
    updateTeamAI([k,back,chase,runner],"home",b,"away",1/60,new Set(),{autoClosers:false});
    expect(back.desiredX-k.ownGoalX()).toBeLessThan(1);
    expect(back.desiredZ).toBeLessThan(0);
  });
});

it.each(["LCB","RB","DM"])("uses a spare %s to cover inside a beaten teammate",slot=>{
  const k=make("keeper",-51,0,"GK"), back=make("cover",-42,-1,slot);
  const beaten=make("beaten",-39,6,"LB"), runner=make("nine",-40,6,"ST","away");
  Object.assign(runner,{hasBall:true,vx:-5,vz:-2});
  beaten.pressPose={opponent:runner.id,carrying:false,side:1,front:0,weight:1,lead:0,
    recovering:.3,duration:.4,wrongFoot:.8,turnSide:1};
  const b=Object.assign(new Ball(),{x:runner.x,z:6,ownerId:runner.id});
  updateTeamAI([k,back,beaten,runner],"home",b,"away",1/60,new Set(),{forceClosers:[beaten]});
  expect(back.desiredX).toBeCloseTo(-43.5);
  expect(back.desiredZ).toBeCloseTo(4.0848);
  expect(beaten.desiredX).toBeGreaterThan(back.desiredX);
});

it("meets a routine drive ahead of a set keeper before dropping to cover a parry",()=>{
  const k=make("keeper",-51,0,"GK"), p=make("cover",-48,1,"CB");
  const b=Object.assign(new Ball(),{x:-39,z:0,vx:-20,lastTouchSide:"away" as const});
  const tick=()=>updateTeamAI([k,p],"home",b,null,1/60,new Set(),{activeDelivery:true,incomingShot:true});
  tick();
  expect(p.desiredX).toBeGreaterThan(k.x+2);
  k.keeperReset=1;
  tick();
  expect(p.desiredX).toBeLessThan(k.x);
});

describe("off-ball anticipation",()=>{
  it.each([30,60,120])("contests a drifting corner from both flanks at %i Hz",hz=>{
    for(const sign of [-1,1]){
      const runner=make("runner",43*sign,0,"ST");
      const far=make("far",42*sign,5*sign,"CM");
      const back=make("back",45*sign,0,"CB","away");
      const marker=make("marker",44*sign,5*sign,"CB","away");
      const manual=make("manual",44*sign,0,"ST");
      const all=[runner,far,back,marker,manual];
      for(const p of all) p.attackSign=p.side==="home"?sign:-sign;
      const ball=Object.assign(new Ball(),{x:44*sign,z:-3*sign,y:2.8,vy:-3,vz:10*sign,lastTouchSide:"home"});
      const tick=(side:"home"|"away")=>updateTeamAI(all,side,ball,null,1/hz,new Set([manual.id]),{
        autoClosers:false,activeDelivery:true,receiverId:far.id,
        setPiece:{kind:"CORNER",phase:"delivery",takingSide:"home",ballX:52*sign,ballZ:-34*sign,
          landing:{x:38*sign,z:-9*sign}}});
      expect(tick("home").primaryPursuerId).toBe(runner.id);
      expect(tick("away").primaryPursuerId).toBe(back.id);
      expect(runner.vx*sign).toBeGreaterThan(0);
      expect(back.vx*sign).toBeLessThan(0);
      expect(Math.abs(runner.desiredZ)).toBeLessThan(3);
      expect((far.desiredZ-runner.desiredZ)*sign).toBeGreaterThan(3);
      expect(marker.trackedRunnerId).toBe(far.id);
      expect((marker.desiredX-far.x)*sign).toBeGreaterThan(0);
      expect(manual.speed).toBe(0);
      runner.fallTime=.5;
      expect(tick("home").primaryPursuerId).toBe(far.id);
    }
  });

  it("steps after a rolling ball instead of waiting on the old contact point",()=>{
    const p=make("mid",0,0,"CM");
    const b=Object.assign(new Ball(),{x:.1,y:.12,z:0,vx:3});
    const result=updateTeamAI([p],"home",b,null,1/60,new Set(),{autoClosers:false});
    expect(result.primaryPursuerId).toBe(p.id);
    expect(p.desiredX).toBeGreaterThan(b.x);
    expect(p.vx).toBeGreaterThan(0);
  });

  it("bends a run around a blocker even when the destination is open",()=>{
    const p=make("runner",10,0,"ST"),carrier=make("carrier",5,-12,"CM");
    const blocker=make("blocker",15,0,"CB","away");
    p.facing=Math.PI/2;
    Object.assign(p.attrs,{attackingAwareness:94,reactions:94,vision:94,concentration:94});
    p.supportRun={kind:"channel",carrierId:carrier.id,x:20,z:0,remaining:1};
    coordinateRuns([p,carrier],[blocker],carrier,new Set(),30,1/60);
    expect(p.supportRun?.adjusted).toBe(true);
    expect(Math.abs(p.supportRun!.z)).toBeGreaterThan(3);
    expect(p.supportRun!.remaining).toBeLessThan(1);
  });
});

it("anticipates a lateral run across the box when the marker can see it",async()=>{
  const {pickUpRuns}=await import("./DefensiveAI");
  const back=make("mid",40,3,"DM","away"),runner=make("nine",39,3,"ST");
  Object.assign(back.attrs,{defensiveAwareness:92,reactions:95,concentration:94});
  back.attackSign=-1;
  runner.vz=-3;
  const ball=Object.assign(new Ball(),{x:37,z:-12});
  const marks=new Map<Player,Player>();
  back.facing=Math.PI/2;
  pickUpRuns(marks,[back],[runner],43,ball);
  expect(marks.size).toBe(0);
  back.facing=-Math.PI/2;
  pickUpRuns(marks,[back],[runner],43,ball);
  expect(marks.get(back)).toBe(runner);
});

it.each([-1,1])("follows a spill across the box and covers goal-side on flank %i",flank=>{
  const first=make("first",43,0,"ST"), second=make("next",41,-flank,"CM");
  const back=make("firstBack",43.5,0,"CB","away"), cover=make("nextBack",46,0,"CB","away");
  const b=Object.assign(new Ball(),{x:43,z:0,y:.14,vz:6*flank});
  for (const side of ["home","away"] as const) {
    const run=updateTeamAI([first,second,back,cover],side,b,null,1/60,new Set(),{looseAge:.6});
    expect(run.primaryPursuerId).toBe(side==="home" ? first.id : back.id);
  }
  expect(second.desiredZ*flank).toBeGreaterThan(3);
  expect(cover.desiredZ*flank).toBeGreaterThan(2);
  expect(cover.desiredX).toBeGreaterThan(back.desiredX+2);
  expect(first.spillStep?.load).toBeGreaterThan(0);
  expect(second.spillStep).toBeUndefined();
});

describe("full-back movement after a defensive regain",()=>{
  it.each(["home","away"] as const)("releases both %s backs from settled build-up positions",side=>{
    const dir=side==="home" ? 1 : -1;
    const centre=make("centre",-36*dir,6,"CB",side);
    const near=make("near",-27*dir,25,"RB",side);
    const far=make("far",-27*dir,-25,"LB",side);
    near.anchorZ=25;
    far.anchorZ=-25;
    centre.hasBall=true;
    const team=[centre,near,far];
    const ball=Object.assign(new Ball(),{x:centre.x,z:centre.z,ownerId:centre.id});
    const tick=(age:number)=>updateTeamAI(team,side,ball,side,1/60,new Set([centre.id]),{turnoverAge:age});
    tick(Infinity);
    expect(near.speed+far.speed).toBe(0);
    for(let i=0;i<48;i++) tick(i/60);
    expect(near.z).toBeGreaterThan(25.5);
    expect(Math.abs(far.z)).toBeLessThan(24.5);
    expect(near.desiredX*dir).toBeGreaterThan(far.desiredX*dir+3);
    expect(near.speed).toBeGreaterThan(.5);
    expect(far.speed).toBeGreaterThan(.5);
  });
});

it("checks short under a marker and keeps the other outlet moving through the first pass",()=>{
  const back=make("back",-27,25,"RWB"), far=make("far",-27,-25,"LWB");
  const b=Object.assign(new Ball(),{x:-36,z:7,vx:9,lastTouchSide:"home" as const});
  const open=regainOutletRun(back,b,[],.8)!;
  const marker=make("wing",open.x,open.z,"LW","away");
  expect(regainOutletRun(back,b,[marker],.8)!.x).toBeLessThan(open.x-3);
  expect(regainOutletRun(back,b,[],4)).toBeUndefined();
  updateTeamAI([back,far,marker],"home",b,null,1/60,new Set([back.id]),
    {turnoverAge:.8,activeDelivery:true,receiverId:back.id});
  expect(back.speed).toBe(0);
  expect(far.desiredZ).toBeCloseTo(-20);
  expect(far.speed).toBeGreaterThan(0);
});

it("loads the correct shoulder for a lateral press and brakes before overrunning it",()=>{
  const p=make("press",0,8,"CM"), carrier=make("carrier",0,10,"ST","away");
  const b=Object.assign(new Ball(),{x:0,z:10});
  p.facing=0;
  p.vz=7;
  const forward=transitionRead(p,b,.27,true,b);
  const fast=pressingArc(p,carrier,b,.9);
  p.vz=-7;
  const wrongWay=transitionRead(p,b,.27,true,b);
  expect(wrongWay.drive).toBeLessThan(forward.drive);
  expect(fast.x).toBeLessThan(pressingArc(p,carrier,b,.9).x);
});

it.each([-1,1])("recovers on the inside shoulder and protects the far post on flank %i",flank=>{
  const near=make("near",8,22*flank,"RB"),far=make("far",7,-22*flank,"LB");
  near.anchorZ=near.z;
  far.anchorZ=far.z;
  const carrier=make("wing",0,21*flank,"LW","away");
  const ball=Object.assign(new Ball(),{x:0,z:carrier.z});
  const inside=recoveryLane(near,carrier,ball,.9)!,cover=recoveryLane(far,carrier,ball,.9)!;
  expect(inside.z*flank).toBeLessThan(21);
  expect(inside.z*flank).toBeGreaterThan(15);
  expect(cover.z*flank).toBeLessThan(0);
  expect(Math.abs(cover.z)).toBeLessThan(11);
  expect(cover.x).toBeLessThan(0);
});

describe("defending wide deliveries",()=>{
  it.each([[1,1],[1,-1],[-1,1],[-1,-1]])("splits the near post, far post and late cutback at end %i flank %i",(dir,flank)=>{
    const winger=make("wing",48*dir,15*flank,"RW");
    const near=make("nine",45*dir,4*flank,"ST");
    const far=make("far",43*dir,-6*flank,"LW");
    const late=make("late",37*dir,1,"CAM");
    const cb=make("centre",46*dir,2*flank,"CB","away");
    const fb=make("back",44*dir,-10*flank,"LB","away");
    const dm=make("screen",39*dir,-2,"DM","away");
    const manual=make("manual",37*dir,1,"CM","away");
    const team=[winger,near,far,late,cb,fb,dm,manual];
    for(const q of team) {
      q.attackSign=q.side==="home"?dir:-dir;
      q.anchorZ=q.z;
    }
    winger.hasBall=true;
    late.vx=-dir;
    const b=Object.assign(new Ball(),{x:winger.x,z:winger.z,ownerId:winger.id});
    updateTeamAI(team,"away",b,"home",1/60,new Set([manual.id]),{autoClosers:false});
    expect(cb.trackedRunnerId).toBe(near.id);
    expect(fb.trackedRunnerId).toBe(far.id);
    expect(dm.trackedRunnerId).toBe(late.id);
    expect(cb.desiredX*dir).toBeGreaterThan(near.x*dir);
    expect(fb.desiredZ*flank).toBeGreaterThan(far.z*flank);
    expect((dm.desiredZ-late.z)*flank).toBeGreaterThan(0);
    expect(manual.speed).toBe(0);
    winger.hasBall=false;
    Object.assign(b,{ownerId:null,lastTouchId:winger.id,lastTouchSide:"home",y:4,vy:1,vz:-14*flank});
    updateTeamAI(team,"away",b,null,1/60,new Set([manual.id]),{autoClosers:false,activeDelivery:true,
      receiverId:far.id,fromZ:winger.z,offsideAtRelease:new Set([late.id])});
    expect(team.every(q=>q.trackedRunnerId!==late.id)).toBe(true);
    expect(manual.speed).toBe(0);
  });
});

it.each(["home","away"] as const)("follows the projected glove for an onside %s runner",side=>{
  const dir=side==="home"?1:-1;
  const shooter=make("shooter",34*dir,0,"ST",side);
  const runner=make("runner",41*dir,1,"ST",side);
  const keeper=make("keeper",48*dir,0,"GK",side==="home"?"away":"home");
  const ball=Object.assign(new Ball(),{x:38*dir,z:0,vx:20*dir,vz:4,
    lastTouchSide:side,lastTouchId:shooter.id});
  const trailer=make("trailer",39*dir,-2,"CM",side);
  const tick=()=>updateTeamAI([shooter,runner,keeper,trailer],side,ball,null,1/60,new Set(),
    {incomingShot:true,activeDelivery:true});
  tick();
  expect(trailer.desiredZ).toBeCloseTo(-2.65);
  expect(trailer.desiredX*dir).toBeLessThan(runner.desiredX*dir);
  expect(runner.desiredX*dir).toBeCloseTo(45);
  expect(runner.desiredZ).toBeCloseTo(5);
  ball.vz=-4;
  trailer.z=6;
  tick();
  expect(runner.desiredZ).toBeCloseTo(-5);
  expect(trailer.desiredZ).toBeCloseTo(2.65);
});

it.each(["home","away"] as const)("keeps a second %s runner going during a cross without chasing the receiver",side=>{
  const dir=side==="home"?1:-1;
  const wing=make("wing",39*dir,17,"RW",side);
  const nine=make("nine",40*dir,3,"ST",side);
  const far=make("far",33*dir,-9,"LW",side);
  const late=make("late",31*dir,-1,"CM",side);
  const back=make("back",46*dir,0,"CB",side==="home"?"away":"home");
  const keeper=make("keeper",51*dir,0,"GK",back.side);
  const players=[wing,nine,far,late,back,keeper];
  const b=Object.assign(new Ball(),{x:wing.x,z:wing.z,ownerId:wing.id,lastTouchId:wing.id,lastTouchSide:side});
  wing.hasBall=true;
  updateTeamAI(players,side,b,side,1/60,new Set([wing.id]));
  expect(nine.desiredZ).toBeGreaterThan(0);
  expect(far.desiredZ).toBeLessThan(0);
  expect(late.desiredX*dir).toBeLessThan(nine.desiredX*dir);
  wing.hasBall=false;
  Object.assign(b,{ownerId:null,vz:-14,y:2});
  const tick=(offside:string[])=>updateTeamAI(players,side,b,null,1/60,new Set([nine.id]),
    {activeDelivery:true,receiverId:nine.id,fromZ:17,offsideAtRelease:new Set(offside)});
  tick([]);
  expect(far.desiredX*dir).toBeGreaterThan(43);
  expect(far.desiredZ).toBe(-4);
  expect(late.desiredX*dir).toBeGreaterThan(36);
  expect(late.desiredX*dir).toBeLessThan(far.desiredX*dir);
  expect(Math.abs(late.desiredZ)).toBeLessThan(2);
  tick([far.id]);
  expect(far.desiredZ).not.toBe(-4);
});

it.each(["home","away"] as const)("uses an arriving %s winger only when midfield cannot fill the second wave",side=>{
  const d=side==="home"?1:-1, other=side==="home"?"away":"home";
  const attack=(midfield:boolean)=>{
    const carrier=make("carrier",37*d,0,"ST",side);
    const nine=make("nine",43*d,2*d,"ST",side);
    const wing=make("wing",33*d,5*d,"RW",side);
    const mid=make("eight",32*d,-5*d,"CM",side);
    const back=make("back",45*d,0,"CB",other);
    const keeper=make("keeper",51*d,0,"GK",other);
    wing.vx=mid.vx=5*d;
    carrier.hasBall=true;
    const ball=Object.assign(new Ball(),{x:carrier.x,z:0,ownerId:carrier.id});
    updateTeamAI([carrier,nine,wing,back,keeper,...(midfield?[mid]:[])],side,ball,side,1/60,new Set([carrier.id]));
    return {wing,mid};
  };
  const {wing}=attack(false);
  expect(wing.desiredX*d).toBeCloseTo(38);
  expect(wing.desiredZ*d).toBeCloseTo(5);
  const staffed=attack(true);
  expect(staffed.mid.desiredX*d).toBeCloseTo(38);
  expect(staffed.mid.desiredZ*d).toBeCloseTo(-5);
  expect(staffed.wing.desiredX*d).not.toBeCloseTo(38);
});

it.each([1,-1])("starts a complementary run while a progressive wing pass is in flight at end %i",dir=>{
  const passer=make("passer",6*dir,1,"CM"), wing=make("wing",19*dir,14,"RW");
  const nine=make("nine",17*dir,0,"ST");
  const keeper=make("keeper",50*dir,0,"GK","away"), back=make("back",32*dir,4,"CB","away");
  const team=[passer,wing,nine,keeper,back];
  for(const p of team) p.attackSign=p.side==="home"?dir:-dir;
  wing.vx=4*dir;
  const ball=Object.assign(new Ball(),{x:12*dir,z:7,vx:15*dir,lastTouchSide:"home",lastTouchId:passer.id});
  updateTeamAI(team,"home",ball,null,1/60,new Set([wing.id]),{activeDelivery:true,receiverId:wing.id});
  expect(nine.desiredX*dir).toBeGreaterThan(26);
  expect(nine.desiredZ).toBeLessThan(-3);
  expect(nine.sprinting).toBe(true);
});

it.each([-1,1])("keeps an inside run clear of the ball carrier on flank %i",side=>{
  const carrier=make("carrier",30,side*8,"CAM");
  const runner=make("runner",28,side*3,"ST");
  const keeper=make("keeper",50,0,"GK","away"), back=make("back",39,0,"CB","away");
  carrier.hasBall=true;
  carrier.vx=6;
  const ball=Object.assign(new Ball(),{x:30,z:carrier.z,ownerId:carrier.id});
  updateTeamAI([carrier,runner,back,keeper],"home",ball,"home",1/60,new Set([carrier.id]));
  expect((carrier.z-runner.desiredZ)*side).toBeGreaterThan(3);
  expect(runner.desiredX).toBeGreaterThan(carrier.x);
  expect(runner.desiredX).toBeLessThan(back.x);
});

describe("support on the break",()=>{
  it.each([1,-1])("starts two runs on opposite shoulders before the final third (%i)",dir=>{
    const owner=make("carrier",16*dir,0,"CM");
    const nine=make("nine",13*dir,5,"ST");
    const wing=make("wing",11*dir,-12,"LW");
    const back=make("back",31*dir,2,"CB","away");
    const keeper=make("keeper",50*dir,0,"GK","away");
    const team=[owner,nine,wing,back,keeper];
    for(const p of team) {
      p.attackSign=p.side==="home"?dir:-dir;
      p.anchorZ=p.z;
      p.facing=dir*Math.PI/2;
    }
    Object.assign(owner,{hasBall:true,vx:6*dir});
    const ball=Object.assign(new Ball(),{x:owner.x,z:0,ownerId:owner.id});
    updateTeamAI(team,"home",ball,"home",1/60,new Set([owner.id]));
    expect(nine.desiredX*dir).toBeGreaterThan(19);
    expect(wing.desiredX*dir).toBeGreaterThan(16);
    expect(wing.desiredX*dir).toBeLessThan(nine.desiredX*dir);
    expect(wing.desiredZ).toBeLessThan(-3);
    expect(nine.desiredZ).toBeGreaterThan(3);
  });

  it.each([[1,1],[1,-1],[-1,1],[-1,-1]])("tracks a delayed far run and cutback without pulling both backs across (%i,%i)",(dir,flank)=>{
    const ball=Object.assign(new Ball(),{x:32*dir,z:11*flank});
    const far=make("far",26*dir,-7*flank,"LW");
    const late=make("late",24*dir,1*flank,"CM");
    const fb=make("weak",29*dir,-10*flank,flank>0?"LB":"RB","away");
    const near=make("strong",30*dir,9*flank,flank>0?"RB":"LB","away");
    const dm=make("dm",26*dir,2*flank,"DM","away");
    for(const p of [fb,near,dm]) {
      p.attackSign=-dir;
      p.facing=-dir*Math.PI/2;
    }
    far.vx=late.vx=5*dir;
    const marks=new Map<Player,Player>();
    pickUpRuns(marks,[near,fb,dm],[far,late],36*dir,ball);
    expect(marks.get(fb)).toBe(far);
    expect(marks.get(dm)).toBe(late);
    expect(marks.has(near)).toBe(false);
    marks.clear();
    late.vx=0;
    pickUpRuns(marks,[near,fb,dm],[far,late],36*dir,ball,{receiverId:"other",offside:new Set([far.id])});
    expect(marks.size).toBe(0);
  });
});

it.each([[1,1],[-1,-1]])("keeps three distinct runs through a wide break (%i,%i)",(dir,flank)=>{
  const wing=make("wing",16*dir,19*flank,"RW");
  const near=make("nine",13*dir,6*flank,"ST");
  const far=make("far",12*dir,-13*flank,"LW");
  const late=make("eight",9*dir,2*flank,"CM");
  const team=[wing,near,far,late,make("cb",44*dir,0,"CB","away"),make("gk",50*dir,0,"GK","away")];
  for(const p of team){
    p.attackSign=p.side==="home"?dir:-dir;
    p.anchorZ=p.z;
    p.facing=dir*Math.PI/2;
  }
  Object.assign(wing,{hasBall:true,vx:6*dir});
  const ball=Object.assign(new Ball(),{ownerId:wing.id,z:wing.z,vx:wing.vx});
  const skip=new Set([wing.id]);
  for(let frame=0;frame<240;frame++){
    ball.x=wing.x=(16+frame/10)*dir;
    updateTeamAI(team,"home",ball,"home",1/60,skip);
    if(frame===59){
      expect(near.x*dir).toBeGreaterThan(17);
      expect(far.x*dir).toBeGreaterThan(16);
      expect(late.x*dir).toBeGreaterThan(13);
    }
  }
  expect(near.x*dir).toBeGreaterThan(36);
  expect(far.x*dir).toBeGreaterThan(36);
  expect(near.z*flank).toBeGreaterThan(1);
  expect(far.z*flank).toBeLessThan(-3);
  expect(late.x*dir).toBeGreaterThan(30);
  expect(late.x*dir).toBeLessThan(near.x*dir-2);
});

it.each([1,-1])("offers a second lane while the through ball is travelling (%i)",dir=>{
  const receiver=make("receiver",22*dir,2,"ST");
  const first=make("first",18*dir,-6,"LW");
  const eight=make("eight",16*dir,5,"CM");
  const holding=make("holding",15*dir,4,"DM");
  const team=[receiver,first,eight,holding];
  for(const p of team) p.attackSign=dir;
  receiver.vx=5*dir;
  const ball=Object.assign(new Ball(),{x:14*dir,z:0,vx:17*dir,lastTouchId:"passer",lastTouchSide:"home"});
  updateTeamAI(team,"home",ball,null,1/60,new Set([receiver.id]),{
    activeDelivery:true,receiverId:receiver.id
  });
  expect(first.desiredZ).toBeLessThan(0);
  expect(eight.desiredZ).toBeGreaterThan(receiver.z+3);
  expect(eight.desiredX*dir).toBeGreaterThan(24);
  expect(eight.desiredX*dir).toBeLessThan(first.desiredX*dir);
  expect(holding.desiredX*dir).toBeLessThan(eight.desiredX*dir);
});

it.each([-1,1])("requires a look back for a blind-side midfield run (%i)",dir=>{
  const ball=Object.assign(new Ball(),{x:31*dir,z:10});
  const runner=make("eight",25*dir,2,"CM");
  const screen=make("screen",29*dir,2,"DM","away");
  runner.vx=5*dir;
  screen.attackSign=-dir;
  screen.facing=dir*Math.PI/2;
  const marks=new Map<Player,Player>();
  pickUpRuns(marks,[screen],[runner],39*dir,ball);
  expect(marks.size).toBe(0);
  screen.lookYaw=Math.PI;
  pickUpRuns(marks,[screen],[runner],39*dir,ball);
  expect(marks.get(screen)).toBe(runner);
});

it.each([-1,1])("leaves a short diagonal behind two advancing forwards (%i)",dir=>{
  const owner=make("carrier",28*dir,0,"AM");
  const nine=make("nine",33*dir,5,"ST");
  const winger=make("wide",32*dir,-7,"LW");
  const eight=make("link",20*dir,4,"CM");
  const pivot=make("pivot",18*dir,-3,"DM");
  const back=make("back",39*dir,3,"CB","away");
  const keeper=make("keeper",49*dir,0,"GK","away");
  const team=[owner,nine,winger,eight,pivot,back,keeper];
  for(const p of team) p.attackSign=p.side==="home"?dir:-dir;
  Object.assign(owner,{hasBall:true,vx:6*dir});
  const ball=Object.assign(new Ball(),{x:owner.x,z:0,ownerId:owner.id});
  const tick=()=>updateTeamAI(team,"home",ball,"home",1/60,new Set([owner.id]));
  tick();
  expect(eight.desiredX*dir).toBeGreaterThan(25);
  expect(eight.desiredX*dir).toBeLessThan(28);
  expect(eight.desiredZ).toBeGreaterThan(3);
  expect(pivot.desiredX*dir).toBeLessThan(eight.desiredX*dir);
  eight.x=24*dir;
  tick();
  expect(eight.desiredX*dir).toBeGreaterThan(25);
  expect(eight.desiredZ).toBeGreaterThan(3);
});

it.each([1,-1])("keeps a square pass available as the carrier crosses the box line (%i)",dir=>{
  const carrier=make("carrier",32*dir,0,"ST");
  const runner=make("runner",28*dir,7,"CM");
  const screen=make("screen",30*dir,3.5,"DM","away");
  const back=make("back",41*dir,-8,"CB","away");
  const keeper=make("keeper",50*dir,0,"GK","away");
  const team=[carrier,runner,screen,back,keeper];
  for(const p of team){
    p.attackSign=p.side==="home"?dir:-dir;
    p.facing=dir*Math.PI/2;
    p.anchorZ=p.z;
  }
  carrier.hasBall=true;
  carrier.vx=runner.vx=6*dir;
  const ball=Object.assign(new Ball(),{ownerId:carrier.id,vx:carrier.vx,z:0});
  const skip=new Set([carrier.id]);
  expect(passingLaneQuality(carrier,runner.x,runner.z,[screen])).toBeLessThan(.1);
  for(let frame=0;frame<=40;frame++){
    carrier.x=ball.x=(32+frame/10)*dir;
    updateTeamAI(team,"home",ball,"home",1/60,skip);
  }
  expect(runner.x*dir).toBeGreaterThan(30);
  expect(runner.x*dir).toBeLessThan(38);
  expect(runner.z).toBeGreaterThan(3);
  expect(passingLaneQuality(carrier,runner.x,runner.z,[screen,back,keeper],.35)).toBeGreaterThan(.6);
});

it.each([[1,1],[1,-1],[-1,1],[-1,-1]])("starts both post runs and a trailing run ten metres before entry at end %i flank %i",(dir,flank)=>{
  const wing=make("wing",26*dir,11*flank,"RW");
  const near=make("nine",26*dir,0,"ST");
  const far=make("far",24*dir,-16*flank,"LW");
  const late=make("late",20*dir,2*flank,"CM");
  const cb=make("back",39*dir,-9*flank,"CB","away");
  const keeper=make("keeper",50*dir,0,"GK","away");
  const team=[wing,near,far,late,cb,keeper];
  for(const p of team) p.attackSign=p.side==="home"?dir:-dir;
  wing.hasBall=true;
  wing.vx=6*dir;
  const ball=Object.assign(new Ball(),{x:wing.x,z:wing.z,ownerId:wing.id});
  updateTeamAI(team,"home",ball,"home",1/60,new Set([wing.id]));
  for(const p of [near,far,late]){
    expect(p.sprinting,p.id).toBe(true);
    expect(p.desiredX*dir).toBeLessThan(39);
  }
  expect(near.desiredZ*flank).toBeGreaterThan(1);
  expect(far.desiredZ*flank).toBeLessThan(-3);
  expect(far.desiredZ*flank).toBeGreaterThan(-9);
  expect(Math.abs(late.desiredZ)).toBeLessThan(5);
  expect(late.desiredX*dir).toBeGreaterThan(21);
  expect(late.desiredX*dir+3).toBeLessThan(Math.min(near.desiredX*dir,far.desiredX*dir));

  // Just before entry, the passing option must still trail the ball.
  ball.x=wing.x=35*dir;
  near.x=34*dir;
  far.x=33*dir;
  late.x=30*dir;
  updateTeamAI(team,"home",ball,"home",1/60,new Set([wing.id]));
  expect(late.desiredX*dir).toBeGreaterThan(30);
  expect(late.desiredX*dir).toBeLessThanOrEqual(33);
  expect(near.desiredX*dir).toBeGreaterThan(35);
  expect(far.desiredX*dir).toBeGreaterThan(35);
  expect(near.desiredZ*flank).toBeGreaterThan(1);
  expect(far.desiredZ*flank).toBeLessThan(-3);

  // Crossing the line should not turn a free cutback into a third post run.
  ball.x=wing.x=38*dir;
  late.x=33*dir;
  late.z=0;
  late.vx=5*dir;
  updateTeamAI(team,"home",ball,"home",1/60,new Set([wing.id]));
  expect(late.desiredX*dir).toBeGreaterThan(33);
  expect(late.desiredX*dir).toBeLessThanOrEqual(35);
  expect(late.sprinting).toBe(false);

  // A defender screening the pass frees the midfielder to push on.
  cb.z=9*flank;
  updateTeamAI(team,"home",ball,"home",1/60,new Set([wing.id]));
  expect(late.desiredX*dir).toBeGreaterThan(35);
});

describe.each([[1,1],[1,-1],[-1,1],[-1,-1]])("box defence at end %i flank %i",(dir,side)=>{
  function setup(){
    const wing=make("wing",43*dir,14*side,"RW");
    const near=make("near",43*dir,3*side,"ST");
    const far=make("far",42*dir,-6*side,"LW");
    const late=make("late",38*dir,0,"CM");
    const cb=make("cb",44*dir,4*side,"CB","away");
    const fb=make("fb",43*dir,-7*side,"LB","away");
    const dm=make("dm",39*dir,1*side,"DM","away");
    const spare=make("spare",42*dir,8*side,"CB","away");
    const press=make("press",43*dir,14*side,"RB","away");
    const ball:Ball=Object.assign(new Ball(),{x:wing.x,z:wing.z,ownerId:wing.id});
    const us=[cb,fb,dm,spare,press], them=[wing,near,far,late];
    for(const p of [...us,...them]) p.attackSign=p.side==="home"?dir:-dir;
    wing.hasBall=true;
    fb.facing=Math.atan2(far.x-fb.x,far.z-fb.z);
    return {near,far,late,cb,fb,dm,spare,press,ball,us,them};
  }

  it("hands the far run to the full-back and keeps a spare behind the press",()=>{
    const {near,far,late,cb,fb,dm,spare,press,ball,us,them}=setup();
    const marks=new Map([[cb,far]]);
    markBoxRunners(marks,us.filter(p=>p!==press),them,ball,44*dir,ball.z);
    expect(marks.get(fb)).toBe(far);
    expect(marks.get(cb)).toBe(near);
    expect(marks.get(dm)).toBe(late);
    const cover=boxCover(us,marks,ball,press)!;
    expect(cover.player).toBe(spare);
    expect(cover.z*side).toBeGreaterThan(4);
    expect(cover.z*side).toBeLessThan(12);
    expect(boxCover([cb,fb,dm,press],marks,ball,press)).toBeUndefined();
  });

  it("tracks the arriving midfielder before entry and through a check",()=>{
    const {late,dm,ball,them}=setup();
    ball.x=34*dir;
    Object.assign(late,{x:28*dir,vx:6*dir});
    const tick=()=>updateTeamAI([dm,...them],"away",ball,"home",1/60,new Set(),{autoClosers:false});
    tick();
    expect(dm.trackedRunnerId).toBe(late.id);
    Object.assign(late,{x:36*dir,vx:0});
    ball.x=42*dir;
    tick();
    expect(dm.trackedRunnerId).toBe(late.id);
    expect(dm.desiredX*dir).toBeGreaterThan(36);
  });

  it("keeps pace with a visible run even when the marker is already close",()=>{
    const {far,fb,ball,them}=setup();
    Object.assign(far,{x:38*dir,vx:6*dir});
    Object.assign(fb,{x:39*dir,z:far.z,facing:-dir*Math.PI/2,
      trackedRunnerId:far.id,runnerMotion:{vx:6*dir,vz:0}});
    updateTeamAI([fb,...them],"away",ball,"home",1/60,new Set(),{autoClosers:false});
    expect(fb.trackedRunnerId).toBe(far.id);
    expect(fb.sprinting).toBe(true);
  });

  it("reserves midfield cover for an arrival near the spot with both posts threatened",()=>{
    const {near,far,late,cb,fb,dm,ball,them}=setup();
    ball.x=47*dir;
    Object.assign(near,{x:46*dir});
    Object.assign(far,{x:45*dir});
    Object.assign(late,{x:38*dir,vx:6*dir});
    Object.assign(dm,{x:42*dir,z:1*side,facing:-dir*Math.PI/2});
    const marks=new Map<Player,Player>();
    markBoxRunners(marks,[dm,cb,fb],them,ball,46*dir,ball.z);
    expect(marks.get(dm)).toBe(late);
    expect(marks.get(cb)).toBe(near);
    expect(marks.get(fb)).toBe(far);
    const single=new Map<Player,Player>();
    markBoxRunners(single,[dm],them,ball,46*dir,ball.z);
    expect(single.get(dm)).toBe(late);
    const released=new Map<Player,Player>();
    markBoxRunners(released,[dm],them,ball,46*dir,ball.z,{receiverId:near.id});
    expect(released.get(dm)).toBe(near);
  });

  it("moves across the lane as the late runner reaches the spot",()=>{
    const {dm,late,ball,them}=setup();
    const wing=them[0];
    wing.x=ball.x=47*dir;
    wing.z=ball.z=10*side;
    Object.assign(dm,{x:42*dir,z:-1*side,facing:side>0 ? 0 : Math.PI});
    Object.assign(late,{x:37*dir,vx:5*dir});
    const lane=()=>passingLaneQuality(wing,late.x,late.z,[dm],0);
    const before=lane();
    for(let i=0;i<60;i++){
      late.vx=i<48 ? 5*dir : 0;
      late.x+=late.vx/60;
      updateTeamAI([dm,wing,late],"away",ball,"home",1/60,new Set(),{autoClosers:false});
      expect(dm.trackedRunnerId).toBe(late.id);
    }
    expect((dm.x-late.x)*dir).toBeGreaterThan(0);
    expect(dm.z*side).toBeGreaterThan(0);
    expect(lane()).toBeLessThan(before);
  });

  it("screens the return lane while the winger still has control",()=>{
    const {dm,late,ball}=setup();
    Object.assign(late,{x:41*dir,vx:0});
    Object.assign(dm,{x:42*dir,z:0,facing:side>0 ? 0 : Math.PI});
    Object.assign(ball,{x:47*dir,z:9*side});
    const shade=boxMarkTarget(dm,late,ball,false);
    ball.ownerId=null;
    const hold=boxMarkTarget(dm,late,ball,false);
    expect(shade.z*side).toBeGreaterThan(hold.z*side+.2);
    expect((shade.x-late.x)*dir).toBeGreaterThan(.7);
    Object.assign(ball,{vx:-10*dir,vz:-15*side});
    expect(boxMarkTarget(dm,late,ball,true).z*side).toBeGreaterThan(shade.z*side);
    dm.x=39*dir;
    ball.ownerId="wing";
    const recovering=boxMarkTarget(dm,late,ball,false);
    ball.ownerId=null;
    expect(recovering).toEqual(boxMarkTarget(dm,late,ball,false));
  });

  it("holds the goal-side shoulder as a midfielder checks away from goal",()=>{
    const {dm,late,ball}=setup();
    Object.assign(late,{vx:-6*dir});
    Object.assign(dm,{x:37.5*dir,facing:dir*Math.PI/2});
    const hold=boxMarkTarget(dm,late,ball,false);
    expect((hold.x-late.x)*dir).toBeGreaterThan(.6);
    expect(hold.z*side).toBeGreaterThan(0);
    Object.assign(ball,{vx:-11*dir,vz:-14*side});
    const screen=boxMarkTarget(dm,late,ball,true);
    expect((screen.x-late.x)*dir).toBeGreaterThan(.25);
    expect(screen.z*side).toBeGreaterThan(hold.z*side);
  });

  it.each([0,-10])("spots a brief interception window before first touch (vx %i)",vx=>{
    const {cb,near,ball}=setup();
    Object.assign(ball,{ownerId:null,x:43*dir,z:4.6*side,y:.11,vx:vx*dir,vz:-22*side});
    Object.assign(near,{x:(43+vx*1.6/22)*dir,z:3*side});
    // The ball passes the defender's shoulder about 30 ms after release.
    Object.assign(cb,{x:(43+.03*vx+.55)*dir,z:(3.94+.55*vx/22)*side});
    const read=()=>recoveryRun([cb],ball,new Set(),null,1,0,1,{receiver:near,wide:true,through:false});
    const meet=read();
    expect(meet?.player).toBe(cb);
    expect(meet!.z*side).toBeLessThan(4.6);
    expect(meet!.z*side).toBeGreaterThan(3.65);
    cb.z=2*side;
    expect(read()).toBeNull();
  });

  it("leaves the far-post marker goal-side when a cutback goes behind the runner",()=>{
    const {far,fb,ball}=setup();
    Object.assign(ball,{vx:-10*dir,vz:-14*side});
    expect(boxMarkTarget(fb,far,ball,true)).toEqual(boxMarkTarget(fb,far,ball,false));
    ball.vx=-.7*dir;
    expect(boxMarkTarget(fb,far,ball,true).z*side).toBeGreaterThan(boxMarkTarget(fb,far,ball,false).z*side);
  });
});

it.each(["home","away"] as const)("finds a clear inside lane on either wing after a wide save for %s",side=>{
  const dir=side==="home"?1:-1;
  const other=side==="home"?"away":"home";
  for (const flank of [1,-1]) {
    const first=make("first",46*dir,9*flank,"ST",side);
    const outlet=make("outlet",42*dir,5*flank,"CM",side);
    const manual=make("manual",45*dir,1*flank,"ST",side);
    const marker=make("marker",43.2*dir,5.9*flank,"CB",other);
    const players=[first,outlet,manual,marker];
    const b=Object.assign(new Ball(),{x:first.x,z:first.z,y:.14,parriedBy:"keeper",lastTouchSide:other});
    const skip=new Set([manual.id]);
    const run=updateTeamAI(players,side,b,null,1/60,skip,{looseAge:.6});
    expect(run.primaryPursuerId).toBe(first.id);
    const {desiredX:x,desiredZ:z}=outlet;
    expect(marker.distTo(x,z)).toBeGreaterThan(1.8);
    expect(passingLaneQuality(b,x,z,[marker],.35)).toBeGreaterThan(.5);
    expect(Math.abs(z)).toBeLessThan(6);
    expect(x*dir).toBeLessThan(46);
    expect(manual.speed).toBe(0);
    first.hasBall=true;
    Object.assign(b,{ownerId:first.id,lastTouchSide:side,parriedBy:null,reboundOwnerId:first.id});
    updateTeamAI(players,side,b,side,1/60,skip,{possessionTime:.2});
    expect(Math.hypot(outlet.desiredX-x,outlet.desiredZ-z)).toBeLessThan(.5);
  }
});

it("holds a free cutback position, then moves when a defender steps into the lane",()=>{
  const first=make("first",46,9,"ST");
  const outlet=make("outlet",43,3,"CM");
  const defender=make("cover",47,6,"CB","away");
  first.hasBall=true;
  const b=Object.assign(new Ball(),{x:46,z:9,y:.14,ownerId:first.id,lastTouchSide:"home",reboundOwnerId:first.id});
  const tick=(possessionTime:number)=>updateTeamAI([first,outlet,defender],"home",b,"home",1/60,new Set(),{possessionTime});
  tick(.1);
  expect(outlet.distTo(outlet.desiredX,outlet.desiredZ)).toBeLessThan(.1);
  defender.vx=-8;
  tick(.3);
  expect(outlet.distTo(outlet.desiredX,outlet.desiredZ)).toBeGreaterThan(1);
  expect(passingLaneQuality(first,outlet.desiredX,outlet.desiredZ,[defender],.4))
    .toBeGreaterThan(passingLaneQuality(first,outlet.x,outlet.z,[defender],.4));
});

describe("defending a break towards goal",()=>{
  for (const side of ["home","away"] as const) for (const flank of [-1,1]) {
    const dir=side==="home"?-1:1;
    const other=side==="home"?"away":"home";
    const slot=flank===1?"RB":"LB";
    function setup(wide=false) {
      const z=wide?14*flank:0;
      const carrier=make("carrier",37*dir,z,"ST",other);
      Object.assign(carrier,{hasBall:true,vx:6*dir,vz:wide?-3*flank:0});
      const beaten=make("behind",35*dir,z,"CM",side);
      const cb=make("centre",41*dir,2*flank,"CB",side);
      const fb=make("back",40*dir,11*flank,slot,side);
      const runner=make("runner",37*dir,4*flank,"ST",other);
      const b=Object.assign(new Ball(),{x:carrier.x,z,ownerId:carrier.id,lastTouchSide:other});
      const tick=(skip=new Set<string>(),autoClosers=true,forceClosers?:Player[])=>updateTeamAI(
        [carrier,beaten,cb,fb,runner],side,b,other,1/60,skip,{previousPressingId:beaten.id,autoClosers,forceClosers});
      return {tick,cb,fb,runner,beaten,carrier};
    }
    it(`releases the ${side} centre-back and hands the striker to the ${slot}`,()=>{
      const {tick,cb,fb,runner}=setup();
      cb.trackedRunnerId=runner.id;
      cb.runnerMemory=.5;
      expect(tick().pressingId).toBe(cb.id);
      expect(cb.desiredX*dir).toBeGreaterThan(38);
      expect(Math.abs(cb.desiredZ)).toBeLessThan(1);
      expect(fb.trackedRunnerId).toBe(runner.id);
      expect(Math.abs(fb.desiredZ)).toBeLessThan(7);
    });
    it(`steps the ${side} ${slot} inside a driving winger while the centre-back covers`,()=>{
      const {tick,cb,fb,runner}=setup(true);
      expect(tick().pressingId).toBe(fb.id);
      expect(fb.desiredX*dir).toBeGreaterThan(38);
      expect(fb.desiredZ*flank).toBeLessThan(13);
      expect(cb.trackedRunnerId).toBe(runner.id);
    });
    it(`respects manual control and explicit pressure for ${side} ${slot}`,()=>{
      const {tick,cb,beaten}=setup();
      expect(tick(new Set([cb.id]),false).pressingId).toBeNull();
      expect(cb.speed).toBe(0);
      expect(tick(new Set(),false).pressingId).toBeNull();
      expect(Math.abs(cb.desiredZ)).toBeLessThan(1);
      expect(tick(new Set(),true,[beaten]).pressingId).toBe(beaten.id);
    });
  }
});

it("brings one spare full-back across behind the stopper on an exposed central break",()=>{
  const striker=make("nine",36,1,"ST");
  Object.assign(striker,{hasBall:true,vx:6});
  const cb=make("cb",39,1,"CB","away");
  const right=make("right",36,12,"RB","away");
  const left=make("left",34,-16,"LB","away");
  const b=Object.assign(new Ball(),{x:36,z:1,ownerId:striker.id,lastTouchSide:"home"});
  const result=updateTeamAI([striker,cb,right,left],"away",b,"home",1/60,new Set());
  expect(result.pressingId).toBe(cb.id);
  expect(right.desiredX).toBeGreaterThan(cb.desiredX);
  expect(Math.abs(right.desiredZ)).toBeLessThan(2);
  expect(Math.abs(left.desiredZ)).toBeGreaterThan(6);
});

it.each([-1,1])("arcs across the line until the passer opens up in direction %i",dir=>{
  const p=make("mid",8*dir,0,"CM"), q=make("nine",18*dir,0,"ST");
  p.attackSign=q.attackSign=dir;
  p.facing=Math.atan2(14*dir,-5);
  q.supportRun={kind:"channel",carrierId:p.id,x:25*dir,z:-5,remaining:1.5};
  p.firstTouchTimer=.4;
  const drift=runTarget(q,22,p);
  expect(drift.x).toBeCloseTo(q.x);
  expect(drift.z).toBeLessThan(q.z);
  expect(drift.checking).toBe(true);
  p.firstTouchTimer=0;
  const burst=runTarget(q,22,p);
  expect(burst.x*dir).toBeGreaterThan(20);
  expect(burst.x*dir).toBeLessThan(22);
  expect(burst.checking).toBe(false);
  expect(runTarget(q,22,p,1.2).x*dir).toBeLessThan(burst.x*dir);
});

describe("losing a marker on the diagonal",()=>{
  it.each([[1,1,30],[1,-1,60],[-1,1,60],[-1,-1,30]])("checks short and bursts off the opposite shoulder (%i,%i,%i)",(dir,flank,hz)=>{
    const passer=make("pass",5*dir,0,"CM"), nine=make("nine",15*dir,0,"ST");
    const mark=make("marker",16*dir,2*flank,"CB","away");
    const cover=make("cover",30*dir,-14,"RB","away"), keeper=make("keeper",50*dir,0,"GK","away");
    passer.attackSign=nine.attackSign=dir;
    passer.facing=nine.facing=dir*Math.PI/2;
    passer.hasBall=true;
    const ball=Object.assign(new Ball(),{x:passer.x,ownerId:passer.id});
    const tick=()=>updateTeamAI([passer,nine,mark,cover,keeper],"home",ball,"home",1/hz,new Set([passer.id]));
    for(let i=0;i<hz/5;i++) tick();
    expect(nine.supportRun?.checkAway?.markerId).toBe(mark.id);
    expect(nine.x*dir).toBeLessThan(15);
    expect(nine.z*flank).toBeGreaterThan(0);
    expect(nine.sprinting).toBe(false);
    const before=nine.speed;
    mark.vx=-2*dir;
    tick();
    expect(nine.supportRun?.delay).toBe(0);
    expect(nine.sprinting).toBe(true);
    for(let i=0;i<hz*.8;i++) tick();
    expect(nine.speed).toBeGreaterThan(before+1);
    expect(nine.x*dir).toBeGreaterThan(15);
    expect(nine.z*flank).toBeLessThan(-1);
    expect(nine.distTo(mark.x,mark.z)).toBeGreaterThan(3);
    expect(passingLaneQuality(passer,nine.x,nine.z,[mark])).toBeGreaterThan(.65);
  });

  it("keeps a forward already sprinting in stride and cancels the run on turnover",()=>{
    const p=make("pass",5,0,"CM"), q=make("nine",15,0,"ST"), mark=make("marker",16,2,"CB","away");
    p.facing=q.facing=Math.PI/2;
    q.vx=5;
    coordinateRuns([p,q],[mark],p,new Set(),30,1/60);
    expect(q.supportRun?.kind).toBe("channel");
    expect(q.supportRun?.checkAway).toBeUndefined();
    coordinateRuns([p,q],[mark],null,new Set(),30,1/60);
    expect(q.supportRun).toBeNull();
  });
});
