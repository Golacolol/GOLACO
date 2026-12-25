import { describe, expect, it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { Player } from "../players/Player";
import { Ball } from "../ball/Ball";
import {
  choosePassTarget,
  throughBallAim, throughWindow,
  isAcrossOwnGoalBoxPass,
  isFlatCrossFieldPass,
  layoffOptionBonus,
  safePassDestination,
  supportDistanceScore,
} from "./PassingAI";
import { HALF_LENGTH } from "../constants";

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

function make(id: string, x: number, z: number, slot = "CM", side: "home" | "away" = "home"): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 8,
    position: slot.includes("GK") ? "GK" : "CM",
    slot,
    side,
    attrs,
    overall: 70,
  });
  p.x = x;
  p.z = z;
  p.facing = Math.PI / 2;
  return p;
}

describe("choosePassTarget", () => {
  it("never picks the goalkeeper, even for a long pass", () => {
    const passer = make("cb", -18, 0, "RCB");
    const keeper = make("gk", -50, 0, "GK");
    const striker = make("st", 8, 4, "LST");
    const ball = new Ball();
    const short = choosePassTarget(passer, [passer, keeper, striker], [], ball, 1, 0, "short");
    const long = choosePassTarget(passer, [passer, keeper, striker], [], ball, 1, 0, "long");
    expect(short?.id).toBe("st");
    expect(long?.id).toBe("st");
    expect(short?.isGK).toBeFalsy();
    expect(long?.isGK).toBeFalsy();
  });

  it("does not return the ball to the teammate it just came from", () => {
    const passer = make("cb", -8, 0, "RCB");
    const last = make("other-cb", -16, 8, "LCB");
    const mid = make("cm", 10, 2, "LCM");
    const ball = new Ball();
    const target = choosePassTarget(passer, [passer, last, mid], [], ball, 1, 0, "short", { forbidIds: ["other-cb"] });
    expect(target?.id).toBe("cm");
  });

  it("never picks a teammate behind the passer, including the keeper", () => {
    const passer = make("cb", -12, 0, "RCB");
    const keeper = make("gk", -50, 0, "GK");
    const otherCb = make("lcb", -20, 6, "LCB");
    const mid = make("cm", 6, -3, "LCM");
    const ball = new Ball();
    const target = choosePassTarget(passer, [passer, keeper, otherCb, mid], [], ball, 0, 0, "short");
    expect(target?.id).toBe("cm");
    expect(target && target.x < passer.x).toBe(false);
  });

  it("spreads from midfield to a wing or short lane rather than pumping a marked striker", () => {
    const passer = make("cm", 0, 0, "LCM");
    const st = make("st", 18, 0, "RST");
    const winger = make("rw", 12, 14, "RM");
    const short = make("cm2", 8, 3, "RCM");
    const marker = make("mk", 18.4, 0.2, "CB", "away");
    const ball = new Ball();
    const target = choosePassTarget(passer, [passer, st, winger, short], [marker], ball, 0, 0, "short");
    expect(target?.id).not.toBe("st");
    expect(["rw", "cm2"]).toContain(target?.id);
  });

  it("cycles away from the last receiver instead of ping-ponging", () => {
    const passer = make("cm1", 0, 0, "RCM");
    const last = make("cm2", 8, 4, "LCM");
    const other = make("cm3", 10, -8, "CAM");
    const ball = new Ball();
    const target = choosePassTarget(passer, [passer, last, other], [], ball, 1, 0, "short", { forbidIds: ["cm2"] });
    expect(target?.id).toBe("cm3");
  });

  it("prefers a progressive short option over a flat wide switch in build-up", () => {
    const passer = make("cm1", 0, 0, "RCM");
    const progressive = make("cm2", 10, 4, "LCM");
    const wide = make("rw", 3, 22, "RM");
    const ball = new Ball();
    expect(isFlatCrossFieldPass(passer, wide.x, wide.z)).toBe(true);
    const target = choosePassTarget(passer, [passer, progressive, wide], [], ball, 0, 0, "short", { style: "buildup" });
    expect(target?.id).toBe("cm2");
  });

  it("does not favour a flat opposite-wing recycle from a free wide midfielder", () => {
    const passer = make("rm", 12, 20, "RM");
    const opposite = make("lm", 10, -20, "LM");
    const ahead = make("st", 28, 8, "RST");
    const ball = new Ball();
    expect(isFlatCrossFieldPass(passer, opposite.x, opposite.z)).toBe(true);
    const target = choosePassTarget(passer, [passer, opposite, ahead], [], ball, 1, 0, "short", { style: "attack" });
    expect(target?.id).toBe("st");
  });

  it("rejects flat long switches across the pitch", () => {
    const passer = make("cb", -20, 12, "RCB");
    const across = make("lb", -18, -18, "LB");
    const ahead = make("cm", -2, 6, "RCM");
    const ball = new Ball();
    const target = choosePassTarget(passer, [passer, across, ahead], [], ball, 1, 0, "long", { style: "buildup" });
    expect(target?.id).not.toBe("lb");
    expect(target?.id).toBe("cm");
  });

  it("avoids squaring across the own goal box when a same-side outlet is on", () => {
    const passer = make("rb", -HALF_LENGTH + 12, 14, "RB");
    const across = make("lb", -HALF_LENGTH + 13, -14, "LB");
    const outlet = make("cb", -HALF_LENGTH + 22, 8, "RCB");
    const ball = new Ball();
    expect(isAcrossOwnGoalBoxPass(passer, across.x, across.z)).toBe(true);
    const target = choosePassTarget(passer, [passer, across, outlet], [], ball, 0, 0, "short", { style: "buildup" });
    expect(target?.id).toBe("cb");
  });

  it("leads the runner further on a hold while leaving a cushion to the keeper", () => {
    const passer = make("cm", 10, 0);
    const runner = make("st", 20, 0, "RST");
    const tap = throughBallAim(passer, runner);
    expect(throughBallAim(passer, runner, [], 7).x).toBeCloseTo(tap.x + 7);
    const keeper = make("gk", 30, 0, "GK", "away");
    expect(throughBallAim(passer, runner, [keeper], 7).x).toBeCloseTo(25.5);
  });

  it("never picks an offside striker for a through ball", () => {
    const passer = make("cm", 10, 0, "LCM");
    const offsideSt = make("st", 36, 2, "RST");
    const onsideCm = make("cm2", 16, 5, "RCM");
    const d1 = make("d1", 28, -2, "LCB", "away");
    const d2 = make("d2", 27, 3, "RCB", "away");
    const gk = make("gk", 48, 0, "GK", "away");
    const ball = new Ball();
    const target = choosePassTarget(
      passer,
      [passer, offsideSt, onsideCm],
      [d1, d2, gk],
      ball,
      1,
      0,
      "through",
      { style: "attack" },
    );
    expect(target?.id).not.toBe("st");
    expect(target?.id).toBe("cm2");
  });

  it("rewards striker layoffs into a nearby midfielder", () => {
    const st = make("st", 18, 0, "RST");
    const cm = make("cm", 12, 4, "LCM");
    expect(layoffOptionBonus(st, cm, 8, -4, 4)).toBeGreaterThan(0.4);
    expect(supportDistanceScore(14, true)).toBeGreaterThan(supportDistanceScore(28, true));
  });
});

describe("safePassDestination", () => {
  it("keeps a kick-off back-pass instead of forcing it forward", () => {
    const passer = make("st", 0, 0, "LST");
    const mates = [passer, make("cm", -12, 4, "LCM"), make("gk", -50, 0, "GK")];
    const kept = safePassDestination(passer, -12, 4, mates, { forceForward: true, allowBackward: true });
    expect(kept.x).toBeCloseTo(-12);
    expect(kept.z).toBeCloseTo(4);
    const forced = safePassDestination(passer, -12, 4, mates, { forceForward: true });
    expect(forced.x).toBeGreaterThan(passer.x);
  });
});

import { quickPassTarget } from "./PassingAI";
import { stepDribble } from "../ball/DribbleModel";
import { controlPlayer } from "../players/PlayerController";
import { InputIntent } from "../controls/InputIntent";

it.each([-1,1])("selects directional passes after changing ends (%i)", sign => {
  const p = make("carrier",0,0);
  const back = make("back",-sign*10,0), forward = make("forward",sign*11,6);
  const other = make("other",sign*11,-6), off = make("off",sign*25,0);
  const team = [p,back,forward,other,off];
  for (const member of team) member.attackSign = sign;
  const rivals = [make("cb",sign*20,3,"CB","away"),make("keeper",sign*49,0,"GK","away")];
  expect(quickPassTarget(p,team,rivals,0,-1,0)).toBe(back);
  expect(quickPassTarget(p,team,rivals,0,1,1)).toBe(forward);
  expect(quickPassTarget(p,team,rivals,0,1,-1)).toBe(other);
  expect(quickPassTarget(p,[p,back,off],rivals,0,1,0)).toBeNull();
  rivals.push(make("block",sign*5.5,3,"CM","away"));
  expect(quickPassTarget(p,team,rivals,0,1,.4)).toBe(other);
});

it("orders speed and touch distance from close control to sprint", () => {
  function carry(close: boolean, burst: boolean) {
    const p = make("carrier",0,0);
    const input = new InputIntent();
    input.moveX = 1;
    input.jockey = close;
    input.boost = burst;
    p.hasBall = true;
    const ball = new Ball();
    ball.x = .55;
    let touches = 0, reach = 0;
    for (let i=0; i<80; i++) {
      p.prevFacing = p.facing;
      controlPlayer(p,input,1/60);
      const last = p.touchTimer;
      const result = stepDribble(ball,p,{pressure:0,dt:1/60,rng:()=>.5,magnetMul:.55});
      if (result === "loose") break;
      if (p.touchTimer > last) touches++;
      reach = Math.max(reach,p.distTo(ball.x,ball.z));
    }
    return { speed:p.speed,reach,touches };
  }
  const close = carry(true,false), normal = carry(false,false), sprint = carry(false,true);
  expect(close.speed).toBeLessThan(normal.speed);
  expect(normal.speed).toBeLessThan(sprint.speed);
  expect(close.reach).toBeLessThan(normal.reach);
  expect(normal.reach).toBeLessThan(sprint.reach);
  expect(close.touches).toBeGreaterThan(normal.touches);
  expect(carry(true,true)).toEqual(close);
});

it.each([-1,1])("lets a leading striker use K for a square ball or lay-off (%i)",sign=>{
  const striker=make("nine",32*sign,0,"ST");
  const level=make("wide",32*sign,9,"RW");
  const support=make("ten",24*sign,0,"CAM");
  const off=make("off",46*sign,0,"ST");
  const team=[striker,level,support,off];
  for (const p of team) p.attackSign=sign;
  const rivals=[make("cb",39*sign,-3,"CB","away"),make("keeper",50*sign,0,"GK","away")];
  const pass=(direction:1|-1)=>quickPassTarget(striker,team,rivals,striker.x,direction,0);
  expect(pass(1)).toBe(level);
  expect(pass(-1)).toBe(support);
  level.sentOff=true;
  expect(pass(1)).toBe(support);
  off.x=36*sign;
  expect(pass(1)).toBe(off);
  off.sliding=true;
  support.sentOff=true;
  expect(pass(1)).toBeNull();
});

it("prefers the K outlet on a tap and a distant runner on a charged loft", () => {
  const p = make("carrier",0,0), short = make("short",11,0), far = make("far",35,0);
  const team = [p,short,far];
  team.forEach(player => player.attackSign = 1);
  const rivals = [make("cb",43,8,"CB","away"), make("keeper",50,0,"GK","away")];
  expect(quickPassTarget(p,team,rivals,0,1,0,0)).toBe(short);
  expect(quickPassTarget(p,team,rivals,0,1,0,1)).toBe(far);
});

it.each([-1,1])("reads a legal break and closes the window as cover arrives (%i)",dir=>{
  const p=make("passer",6*dir,0), r=make("runner",18*dir,0,"ST");
  const g=make("keeper",42*dir,0,"GK","away"), d=make("back",20*dir,3,"CB","away");
  const them=[d,g], b=new Ball();
  p.attackSign=r.attackSign=dir;
  p.facing=r.facing=dir*Math.PI/2;
  b.x=p.x;
  r.vx=5*dir;
  const window=()=>throughWindow(p,r,them,b.x);
  const open=window();
  expect(open).toBeGreaterThan(.4);
  const lead=()=>throughBallAim(p,r,them).x*dir;
  const running=lead();
  r.facing=-dir*Math.PI/2;
  expect(lead()).toBeLessThan(running);
  expect(window()).toBe(0);
  r.facing=p.facing;
  d.vz=-6;
  expect(window()).toBe(0);
  d.vz=0;
  d.x=17.9*dir;
  expect(window()).toBe(0);
  expect(choosePassTarget(p,[p,r],them,b,dir,0,"through",{readRuns:true})).toBeNull();
  d.x=r.x;
  expect(window()).toBeGreaterThan(0);
  g.x=25*dir;
  const held=lead();
  g.vx=-4*dir;
  expect(lead()).toBeLessThan(held);
});
