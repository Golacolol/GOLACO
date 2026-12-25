import { describe, expect, it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { Ball } from "../ball/Ball";
import { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";
import { planCombination, combinationTarget, canReturn, releaseDelay } from "./CombinationPlay";
import { receiveStance, planReceiveRun, receiveIsAerialOwned, receiveLeadSeconds } from "./ReceiveModel";

const attrs: PlayerAttributes = {
  pace: 72,
  passing: 70,
  longPassing: 70,
  vision: 70,
  control: 70,
  dribbling: 70,
  shooting: 60,
  finishing: 60,
  shotPower: 60,
  longShots: 55,
  defending: 55,
  strength: 70,
  stamina: 80,
  composure: 70,
};

function makeReceiver(ratings: PlayerAttributes = attrs): Player {
  const p = new Player({
    id: "r",
    name: "r",
    displayName: "r",
    shirtNumber: 7,
    position: "CM",
    slot: "CM",
    side: "home",
    attrs: ratings,
    overall: 70,
  });
  p.x = 0;
  p.z = 0;
  return p;
}

describe("ReceiveModel", () => {
  it.each([1,-1] as const)("leads a diagonal through run towards goal in direction %s", dir => {
    const r = makeReceiver();
    r.attackSign = dir;
    r.vx = dir * 6;
    const ball = new Ball();
    Object.assign(ball, {x:-12*dir, z:-7, vx:20*dir, vz:7, y:.11});
    const plan = planReceiveRun(r, ball, {through:true});
    expect(plan.x * dir).toBeGreaterThan(3);
    expect(Math.abs(plan.z)).toBeLessThan(3);
    expect(plan.sprint).toBe(true);
  });

  it("recovers an underhit through ball that stops short", () => {
    const r = makeReceiver();
    r.attackSign = 1;
    const ball = new Ball();
    Object.assign(ball, {x:-6, z:0, vx:1.5, y:.11});
    expect(planReceiveRun(r, ball, {through:true}).x).toBeLessThan(0);
  });

  it("does not force sprint on a short soft pass the jog can meet", () => {
    const r = makeReceiver();
    r.x = 4;
    const ball = new Ball();
    ball.x = 0;
    ball.z = 0;
    ball.vx = 6;
    ball.vz = 0;
    const plan = planReceiveRun(r, ball, { speedMul: 1 });
    expect(plan.sprint).toBe(false);
    expect(plan.speedMul).toBeLessThanOrEqual(1);
  });

  it("sprints when late to a fast ball", () => {
    const r = makeReceiver();
    r.x = -18;
    const ball = new Ball();
    ball.x = 0;
    ball.z = 0;
    ball.vx = 16;
    ball.vz = 0;
    const plan = planReceiveRun(r, ball, { speedMul: 1 });
    expect(plan.sprint).toBe(true);
    const cap = topSpeedFromPace(r.attrs.pace, true, false) * plan.speedMul;
    expect(cap).toBeLessThan(topSpeedFromPace(r.attrs.pace, true, false) * 1.01);
  });

  it("sprints onto a dying underhit pass instead of jogging while attackers arrive", () => {
    const r = makeReceiver();
    r.x = -8;
    const ball = new Ball();
    ball.x = 0;
    ball.z = 0;
    ball.vx = 1.2;
    ball.vz = 0;
    const plan = planReceiveRun(r, ball, { speedMul: 1 });
    expect(plan.sprint).toBe(true);
    expect(plan.speedMul).toBeGreaterThan(1);
  });

  it("hands aerial runs to the lofted path; settled lofted flags resume ground steering", () => {
    const ball = new Ball();
    ball.y = 1.5;
    expect(receiveIsAerialOwned(ball, false, false)).toBe(true);
    ball.y = 0.2;
    ball.vy = 0;
    expect(receiveIsAerialOwned(ball, false, true)).toBe(false);
    // Stale lofted flag with the ball on the carpet must NOT park FB outlets.
    expect(receiveIsAerialOwned(ball, true, true)).toBe(false);
    ball.y = 1.0;
    ball.vy = 2;
    expect(receiveIsAerialOwned(ball, true, true)).toBe(true);
    expect(receiveIsAerialOwned(ball, false, false)).toBe(false);
  });

  it("keeps lead seconds in a human intercept window", () => {
    const ball = new Ball();
    ball.vx = 20;
    ball.vz = 0;
    expect(receiveLeadSeconds(ball)).toBeLessThanOrEqual(0.55);
    expect(receiveLeadSeconds(ball)).toBeGreaterThan(0.3);
    ball.vx = 2;
    expect(receiveLeadSeconds(ball)).toBeGreaterThanOrEqual(0.18);
  });
});

import { throughBallAim } from "./PassingAI";

it.each([1, -1])("leads a legal run beyond the back line in direction %i", sign => {
  const passer = makeReceiver(), runner = makeReceiver();
  passer.attackSign = sign;
  runner.x = sign * 18;
  runner.vx = sign * 6;
  const back = makeReceiver(), cover = makeReceiver();
  back.x = sign * 19;
  cover.x = sign * 38;
  const aim = throughBallAim(passer, runner, [back, cover]);
  expect(sign * aim.x).toBeGreaterThan(20);
  expect(sign * aim.x).toBeLessThan(38);
});

describe("Preparing a combination", () => {
  it("opens away from pressure without turning a through-ball chase around", () => {
    const p = makeReceiver(), defender = makeReceiver(), ball = new Ball();
    ball.x = -3;
    ball.vx = 12;
    const aim = planReceiveRun(p, ball);
    defender.z = 2;
    expect(receiveStance(p, ball, aim, [defender])!.dirZ).toBeLessThan(0);
    defender.z = -2;
    expect(receiveStance(p, ball, aim, [defender])!.dirZ).toBeGreaterThan(0);
    expect(receiveStance(p, ball, { ...aim, sprint: true }, [])).toBeNull();
    ball.x = 1;
    expect(receiveStance(p, ball, aim, [])).toBeNull();
  });

  it.each([1, -1])("times the run and rejects blocked or offside returns, direction %i", dir => {
    const runner = makeReceiver(), receiver = makeReceiver(), back = makeReceiver(), keeper = makeReceiver();
    runner.attackSign = receiver.attackSign = dir;
    runner.giveAndGoTimer = 2;
    receiver.z = 10;
    keeper.x = 50 * dir;
    back.x = 10 * dir;
    back.z = 15;
    const opponents = [back, keeper];
    const play = planCombination(runner, receiver, opponents)!;
    runner.vx = 4 * dir;
    const waiting = combinationTarget(play, opponents, 0);
    receiver.hasBall = true;
    const ready = combinationTarget(play, opponents, 0);
    expect(ready.x * dir).toBeGreaterThan(waiting.x * dir);
    expect(ready.x * dir).toBeLessThan(10);
    expect(canReturn(play, opponents, 0)).toBe(false);
    runner.x = 6 * dir;
    expect(canReturn(play, opponents, 0)).toBe(true);
    const marker = makeReceiver();
    marker.x = 3.5 * dir;
    marker.z = 5;
    expect(canReturn(play, [...opponents, marker], 0)).toBe(false);
    back.x = 5 * dir;
    expect(canReturn(play, opponents, 0)).toBe(false);
    expect(canReturn(play, opponents, 7 * dir)).toBe(true);
    runner.giveAndGoTimer = 0;
    expect(canReturn(play, opponents, 7 * dir)).toBe(false);
  });

  it("gives a tired receiver longer to read the return", () => {
    const p = makeReceiver();
    const fresh = releaseDelay(p);
    p.energy.value = .2;
    expect(releaseDelay(p)).toBeGreaterThan(fresh);
  });
});

it("needs longer to turn onto a through ball with tired legs or closed hips",()=>{
  const p=makeReceiver();
  const ball=Object.assign(new Ball(),{x:-10,z:0,vx:17,y:.11});
  const response=()=>planReceiveRun(p,ball,{through:true}).accelMul;
  p.facing=Math.PI/2;
  const fresh=response();
  p.facing=-Math.PI/2;
  expect(response()).toBeLessThan(fresh);
  p.facing=Math.PI/2;
  p.energy.value=.4;
  expect(response()).toBeLessThan(fresh);
  const tired=response();
  const quick=makeReceiver({...p.attrs,acceleration:95,reactions:95,agility:95});
  quick.facing=p.facing;
  quick.energy.value=p.energy.value;
  expect(planReceiveRun(quick,ball,{through:true}).accelMul).toBeGreaterThan(tired);
});
