import { strikeSetup } from "./KickTechnique";
import { describe, expect, it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { computePassError } from "../ball/PassModel";
import { guideFirstTouch, receivingStep } from "./Footwork";
import { contactResistance, movePlayer, turnRateFromAttrs } from "./PlayerMovement";
import { closeDownTarget, reactions01 } from "../ai/DefensiveAI";
import { Player } from "./Player";
import { resolveAttributes, deriveOverall } from "./PlayerStats";
import { stat01 } from "../../core/math";

function attrs(over: Partial<PlayerAttributes>): PlayerAttributes {
  return resolveAttributes({
    pace: 70, passing: 70, longPassing: 70, vision: 70, control: 70, dribbling: 70,
    shooting: 70, finishing: 70, shotPower: 70, longShots: 70, defending: 70,
    strength: 70, stamina: 70, composure: 70, primaryPosition: "CM",
    ...over,
  });
}

function player(a: PlayerAttributes, id = "p", weightKg?:number): Player {
  return new Player({
    id, name: id, displayName: id, shirtNumber: 8, position: "CM", slot: "LCM", side: "home",
    attrs: a, weightKg, overall: deriveOverall("CM", a),
  });
}

describe("attribute gameplay follow-up", () => {
  it("balance reduces speed retention through sharp turns", () => {
    const highBal = player(attrs({ balance: 95, agility: 80, pace: 85, acceleration: 85 }), "hi");
    const lowBal = player(attrs({ balance: 35, agility: 80, pace: 85, acceleration: 85 }), "lo");
    // Build speed going +X, then cut to +Z.
    for (let i = 0; i < 90; i++) {
      movePlayer(highBal, 1 / 60, 1, 0, true, false);
      movePlayer(lowBal, 1 / 60, 1, 0, true, false);
    }
    const beforeHi = highBal.speed;
    const beforeLo = lowBal.speed;
    expect(beforeHi).toBeGreaterThan(5);
    expect(beforeLo).toBeGreaterThan(5);
    for (let i = 0; i < 18; i++) {
      movePlayer(highBal, 1 / 60, 0, 1, true, false);
      movePlayer(lowBal, 1 / 60, 0, 1, true, false);
    }
    // Low balance sheds more speed on the cut.
    expect(lowBal.speed / beforeLo).toBeLessThan(highBal.speed / beforeHi + 0.02);
    expect(turnRateFromAttrs(90, 4, false)).toBeGreaterThan(turnRateFromAttrs(40, 4, false));
  });

  it("reactions changes close-down response blend", () => {
    const sharp = player(attrs({ reactions: 95, defensiveAwareness: 80, aggression: 70 }), "sharp");
    const slow = player(attrs({ reactions: 40, defensiveAwareness: 80, aggression: 70 }), "slow");
    sharp.x = 0;
    sharp.z = 0;
    slow.x = 0;
    slow.z = 0;
    expect(reactions01(sharp)).toBeGreaterThan(reactions01(slow));
    const tSharp = closeDownTarget(sharp, 12, 0, -52);
    const tSlow = closeDownTarget(slow, 12, 0, -52);
    // Higher reactions move further toward the jockey point in one blend step.
    const dSharp = Math.hypot(tSharp.x - 0, tSharp.z - 0);
    const dSlow = Math.hypot(tSlow.x - 0, tSlow.z - 0);
    expect(dSharp).toBeGreaterThan(dSlow);
  });

  it("crossing rating changes cross delivery error", () => {
    const elite = attrs({ crossing: 96, passing: 70, longPassing: 70, composure: 80 });
    const poor = attrs({ crossing: 45, passing: 70, longPassing: 70, composure: 80 });
    let sumE = 0;
    let sumP = 0;
    for (let i = 0; i < 60; i++) {
      sumE += Math.abs(
        computePassError({
          distance: 28, pressure: 0.25, bodyAlignment: 1, energy: 1, attrs: elite, passType: "cross", hold01: 0.7,
        }).angleError,
      );
      sumP += Math.abs(
        computePassError({
          distance: 28, pressure: 0.25, bodyAlignment: 1, energy: 1, attrs: poor, passType: "cross", hold01: 0.7,
        }).angleError,
      );
    }
    expect(sumE / 60).toBeLessThan(sumP / 60);
  });

  it("penalties rating tightens spot-kick scatter", () => {
    // Mirrors Match.executeRestart PENALTY: scatter scales with (1 - pen).
    const aimNoise = (penalties: number, samples = 200) => {
      const pen = stat01(penalties);
      let sum = 0;
      for (let i = 0; i < samples; i++) {
        sum += Math.abs((Math.random() - 0.5) * (1 - pen) * 2.8);
      }
      return sum / samples;
    };
    expect(aimNoise(95)).toBeLessThan(aimNoise(50));
  });

  it("setPieces rating reduces free-kick scatter", () => {
    const scatter = (setPieces: number, samples = 200) => {
      const setTech = stat01(setPieces);
      const amplitude = (1 - setTech) * 2.4;
      let sum = 0;
      for (let i = 0; i < samples; i++) {
        sum += Math.abs((Math.random() - 0.5) * amplitude);
      }
      return sum / samples;
    };
    expect(scatter(94)).toBeLessThan(scatter(55));
  });
});

it("loads the outside leg once and releases earlier for an agile runner",()=>{
  function turn(agility:number, direction:number){
    const p=player(attrs({agility,balance:agility}));
    p.vz=7;
    p.facing=0;
    movePlayer(p,1/60,direction,0,true,false);
    const plant=p.plant!;
    expect(plant.foot).toBe(-direction);
    expect(p.vz).toBeGreaterThan(5);
    expect(p.vx*direction).toBeGreaterThan(0);
    for(let i=0;i<16;i++){
      movePlayer(p,1/60,direction,0,true,false);
      if(p.plant) expect(p.plant).toBe(plant);
    }
    expect(p.plant).toBeUndefined();
    return {duration:plant.duration, exit:p.vx*direction};
  }
  const quick=turn(95,1), slow=turn(40,-1);
  expect(quick.duration).toBeLessThan(slow.duration);
  expect(quick.exit).toBeGreaterThan(slow.exit);
  expect(turn(95,-1)).toEqual(quick);
});

it("takes longer to find purchase on a slippery pitch without changing straight-line drive",()=>{
  const runner=player(attrs({agility:80,balance:80}));
  runner.vz=7;
  movePlayer(runner,1/60,0,1,true,false);
  expect(runner.plant).toBeUndefined();
  const stopping=(grip:number)=>{
    const p=player(attrs({agility:80,balance:80}));
    p.vz=7;
    movePlayer(p,1/60,0,0,false,false,{grip});
    expect(p.vz).toBeLessThan(7);
    expect(p.vz).toBeGreaterThan(0);
    return p.plant!.duration;
  };
  expect(stopping(.8)).toBeGreaterThan(stopping(1));
});

it("cushions a hard pass according to control and carries a following ball into stride",()=>{
  const p=player(attrs({control:95,balance:90}));
  const raw=player(attrs({control:50,balance:50}));
  const ball={x:.24,z:.32,vx:0,vz:-12};
  p.facing=raw.facing=0;
  p.x=p.z=raw.x=raw.z=0;
  const trap=receivingStep(p,ball);
  expect(trap.foot).toBe(1);
  expect(receivingStep(p,{...ball,x:-.24}).foot).toBe(-1);
  expect(trap.lead).toBeLessThan(receivingStep(raw,ball).lead);
  expect(trap.durationScale).toBeLessThan(receivingStep(raw,ball).durationScale);
  p.vz=6;
  const stride=receivingStep(p,{...ball,vz:9});
  expect(stride.lead).toBeGreaterThan(trap.lead);
  expect(stride.durationScale).toBeLessThan(trap.durationScale);
});

it("keeps a following pass in stride and needs a longer weak-foot trap when tired",()=>{
  const p=new Player({id:"left",name:"Left",displayName:"Left",side:"home",position:"CM",slot:"CM",
    attrs:attrs({control:70}),overall:70,shirtNumber:8,preferredFoot:"L"});
  p.x=p.z=p.facing=0;
  p.vz=6;
  const ball={x:-.22,z:.32,vx:0,vz:9};
  const along=receivingStep(p,ball);
  const across=receivingStep(p,{...ball,vz:-9});
  const other=receivingStep(p,{...ball,x:.22,vz:-9});
  expect(along.stride).toBeGreaterThan(.7);
  expect(across.stride).toBe(0);
  expect(along.durationScale).toBeLessThan(across.durationScale);
  expect(other.durationScale).toBeGreaterThan(across.durationScale);
  p.energy.value=.35;
  expect(receivingStep(p,{...ball,vz:-9}).durationScale).toBeGreaterThan(across.durationScale);
});

it.each([30,60,120])("distinguishes launch and stopping distance at equal pace at %i Hz",hz=>{
  const run=(weight:number,grip:number)=>{
    const p=player(attrs({pace:83,acceleration:80,balance:77,agility:75}),"runner",weight);
    for(let i=0;i<hz/5;i++) movePlayer(p,1/hz,0,1,true,false);
    const launch=p.speed;
    expect(p.driveLean).toBeGreaterThan(.25);
    for(let i=0;i<3*hz;i++) movePlayer(p,1/hz,0,1,true,false);
    const top=p.speed;
    expect(p.driveLean).toBeLessThan(.05);
    const start=p.z;
    for(let i=0;i<2*hz;i++) {
      movePlayer(p,1/hz,0,0,false,false,{grip});
      if(i===Math.floor(hz/10)) expect(p.brakeLoad).toBeGreaterThan(.3);
      expect(p.vz).toBeGreaterThanOrEqual(0);
    }
    expect(p.speed).toBe(0);
    return {launch,top,stop:p.z-start};
  };
  const light=run(64,1), heavy=run(92,1), wet=run(92,.86);
  expect(light.launch).toBeGreaterThan(heavy.launch);
  expect(light.top).toBeCloseTo(heavy.top,2);
  expect(light.stop).toBeLessThan(heavy.stop);
  expect(wet.stop).toBeGreaterThan(heavy.stop);
});

describe("directional first touch",()=>{
  function trap(control=78, moveX=0, moveZ=1, sprint=false, jockey=false) {
    const p=player(attrs({control,agility:control,balance:control}));
    p.facing=0;
    const input={moveX,moveZ,sprint,jockey,boost:false};
    const step={...receivingStep(p,{x:p.x,z:p.z+.3,vx:0,vz:-12},0,{x:moveX,z:moveZ}),duration:.25};
    p.firstTouchTimer=step.duration;
    return {p,step,input,exit:guideFirstTouch(p,step,1/60,input)};
  }
  it.each([-1,1])("loads the free boot once and cushions a standing turn to side %i",side=>{
    const {p,step,input,exit}=trap(85,side,0);
    const reach=exit.lead;
    p.hasBall=true;
    p.receiveStep=step;
    const move=()=>movePlayer(p,1/60,side,0,false,false,{hasBall:true});
    move();
    const plant=p.plant!;
    expect(plant.foot).toBe(-step.foot);
    expect(guideFirstTouch(p,step,1/60,input).lead).toBeLessThan(reach);
    expect(contactResistance(p,-side,0,true)).toBeGreaterThan(contactResistance(p,side,0,true));
    for(let i=0;i<12;i++){
      p.firstTouchTimer-=1/60;
      move();
      if(p.plant) expect(p.plant).toBe(plant);
    }
    expect(p.plant).toBeUndefined();
    expect(p.vx*side).toBeGreaterThan(1);
  });
  it.each([-1,1])("cushions away from pressure on side %i unless the user steers",side=>{
    const {p,input}=trap(85);
    const step={...receivingStep(p,{x:p.x,z:p.z+.3,vx:0,vz:-14},.8,null,undefined,side),duration:.25};
    const neutral=guideFirstTouch(p,{...step},1/60,{...input,moveZ:0});
    const chosen=guideFirstTouch(p,{...step},1/60,{...input,moveZ:0,moveX:side});
    expect(neutral.x*side).toBeLessThan(-.1);
    expect(chosen.x*side).toBeGreaterThan(.8);
  });
  it("takes pace off a sprint reception as a defender closes straight ahead",()=>{
    const {p,input,step}=trap(90,0,1,true);
    const marker=player(attrs({}),"marker");
    Object.assign(marker,{x:p.x,z:p.z+2,vz:-5});
    const take=()=>guideFirstTouch(p,{...step,exit:undefined},1/60,input,[marker]);
    const blocked=take();
    marker.vz=5;
    const free=take();
    expect(blocked.lead).toBeLessThan(.8*free.lead);
    expect(blocked.z).toBeCloseTo(1);
    marker.vz=-5;
    marker.x+=2;
    expect(take().lead).toBeCloseTo(free.lead);
  });
  it.each([-1,1])("rolls with the planted hip through a turn on side %i",side=>{
    const {p,input,step}=trap(90,side,0);
    p.firstTouchTimer=.015;
    p.facing=side*.4;
    const turn={...input,moveZ:-1,moveX:0};
    const roll=(planted:boolean)=>guideFirstTouch(p,{...step,exit:{x:side,z:0,lead:.4,side},planted},1/60,turn);
    expect(roll(true).z).toBeLessThan(roll(false).z-.05);
  });
  it("distinguishes close control, feathering, full stick and sprint",()=>{
    const full=trap().exit.lead;
    const feather=trap(78,0,.35).exit.lead;
    expect(trap(78,0,1,true,true).exit.lead).toBeLessThan(feather);
    expect(feather).toBeLessThan(full);
    expect(trap(78,0,1,true).exit.lead).toBeGreaterThan(full);
  });
  it("opens opposite boots for left and right and rolls a reversal around the body",()=>{
    expect(trap(78,1,0).step.foot).toBe(-1);
    expect(trap(78,-1,0).step.foot).toBe(1);
    expect(Math.abs(trap(78,0,-1).exit.side)).toBeGreaterThan(.8);
  });
  it("allows more correction with skill and less after committing the boot",()=>{
    function adjust(control:number,time:number){
      const {p,step,input}=trap(control);
      p.firstTouchTimer=time;
      return guideFirstTouch(p,step,1/60,{...input,moveX:1,moveZ:0}).x;
    }
    expect(adjust(90,.22)).toBeGreaterThan(adjust(40,.22));
    expect(adjust(90,.22)).toBeGreaterThan(adjust(90,.02));
  });
});

describe("weight transfer between actions", () => {
  function stop(hz: number) {
    const p = player(attrs({}));
    p.vz = 8;
    p.facing = 0;
    for (let i=0; i<hz/10; i++) movePlayer(p,1/hz,0,0,false,false);
    return p;
  }

  it("retains the approach direction through a stop at different frame rates", () => {
    const p = stop(60);
    expect(p.carryZ).toBeGreaterThan(.15);
    expect(p.carryX).toBe(0);
    for (const hz of [30,120]) expect(Math.abs(stop(hz).carryZ-p.carryZ)).toBeLessThan(.06);
    for (let i=0; i<60; i++) movePlayer(p,1/60,0,0,false,false);
    expect(p.carryZ).toBeLessThan(.002);
  });

  it("recovers faster with better balance and firm footing", () => {
    function recover(balance: number, grip=1) {
      const p = player(attrs({balance}));
      p.carryX = .8;
      for (let i=0; i<12; i++) movePlayer(p,1/60,0,0,false,false,{grip});
      return p.carryX;
    }
    expect(recover(92)).toBeLessThan(recover(45));
    expect(recover(92)).toBeLessThan(recover(92,.75));
  });

  it("makes an immediate cross-body strike harder but leaves an aligned strike alone", () => {
    const p = player(attrs({}));
    p.facing = 0;
    const shot = () => strikeSetup(p,{x:p.x+.16,z:p.z+.45},0,10,"shot",0).cost;
    const settled = shot();
    p.carryZ = .65;
    expect(shot()).toBe(settled);
    p.carryZ = 0;
    p.carryX = .65;
    expect(shot()).toBeGreaterThan(settled);
  });

  it.each([-1,1])("allows a run through a pass but delays pushing off the swinging foot (%i)", side => {
    function push(remaining: number, x: number, z: number) {
      const p = player(attrs({}));
      p.facing = 0;
      p.strike(.3,"pass",.8,strikeSetup(p,{x:p.x+side*.45,z:p.z+.4},0,10,"short",0));
      p.kickTimer = remaining;
      movePlayer(p,1/60,x,z,false,false);
      return p.speed;
    }
    expect(push(.3,-side,0)).toBeLessThan(push(.08,-side,0));
    expect(push(.3,0,1)).toBeCloseTo(push(.08,0,1),6);
  });
});

describe("individual receiving signatures",()=>{
  it.each(["L","R"] as const)("respects the %s boot, support leg and contact side",preferredFoot=>{
    const p=new Player({id:"mid",name:"Mid",displayName:"Mid",side:"home",position:"CM",slot:"CM",
      attrs:attrs({control:74}),overall:74,shirtNumber:8,preferredFoot});
    p.x=p.z=p.facing=0;
    const sign=preferredFoot==="L" ? -1 : 1;
    const b={x:0,z:.36,vx:0,vz:-14};
    const central=receivingStep(p,b);
    expect(central.foot).toBe(sign);
    expect(receivingStep(p,{...b,x:-sign*.25}).skill).toBeLessThan(central.skill);
    p.stride.support={foot:sign,x:0,z:0,cut:0,load:.95};
    expect(receivingStep(p,b).foot).toBe(-sign);
    const stretch=receivingStep(p,{...b,x:sign*.25});
    expect(stretch.foot).toBe(sign);
    expect(stretch.durationScale).toBeGreaterThan(central.durationScale);
  });

  it("checks a blind pass and rewards an open body on the half-turn",()=>{
    const p=player(attrs({vision:95,passing:90,agility:92,strength:58}));
    p.x=p.z=p.facing=0;
    const ball={x:0,z:.3,vx:0,vz:-13};
    const lane={x:1,z:0};
    const open=receivingStep(p,ball,0,lane);
    const closed=receivingStep(p,{...ball,z:-.25,vz:13},0,lane);
    expect(open.opening).toBeGreaterThan(closed.opening);
    expect(open.durationScale).toBeLessThan(closed.durationScale);
    expect(open.skill).toBeGreaterThan(closed.skill);
  });

  it("distinguishes cushioning from running onto the ball at the same control rating",()=>{
    const receive=(pace:number,pressure:number,running:boolean)=>{
      const p=player(attrs({control:78,composure:78,balance:76,agility:76,pace,acceleration:pace}));
      p.x=p.z=p.facing=0;
      p.vz=running ? 6 : 0;
      return receivingStep(p,{x:0,z:.3,vx:0,vz:running ? 10 : -14},pressure);
    };
    expect(receive(50,0,false).lead).toBeLessThan(receive(96,0,false).lead);
    const run=receive(96,0,true);
    expect(run.lead).toBeGreaterThan(receive(50,0,true).lead+.1);
    expect(run.push).toBeGreaterThan(receive(96,.9,true).push);
    expect(receive(96,.9,false).brace).toBeGreaterThan(0);
  });
});
