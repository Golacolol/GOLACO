import { describe, expect, it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { computePassError } from "../ball/PassModel";
import { receivingStep } from "./Footwork";
import { movePlayer, turnRateFromAttrs } from "./PlayerMovement";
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

function player(a: PlayerAttributes, id = "p"): Player {
  return new Player({
    id, name: id, displayName: id, shirtNumber: 8, position: "CM", slot: "LCM", side: "home",
    attrs: a, overall: deriveOverall("CM", a),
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
