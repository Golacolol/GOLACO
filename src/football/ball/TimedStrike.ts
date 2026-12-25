import { clamp, stat01 } from "../../core/math";
import { SHOT_LIMIT } from "../controls/ShotCharge";
import type { Player } from "../players/Player";
import type { PlayerAttributes } from "../../data/schema";
import { GOAL_WIDTH } from "../constants";

/** Lateral spread in metres for AI penalties, using normalised ratings. */
export function penaltyScatter(penalties: number, composure: number): number {
  return (1.15 - penalties * .75) * (1.05 - composure * .35);
}

export interface StrikeSetup {
  charge: number;
  strength: number;
  technique: number;
  energy: number;
  alignment: number;
  pressure: number;
  keeperZ: number;
  aimZ: number;
  aimHeight: number;
}

export function strikeHeight(charge: number, aimHeight: number) {
  return .12 + (aimHeight - .12)*clamp(charge/SHOT_LIMIT,0,1)**1.65;
}

// Choose a launch, never a score. Late contact either slices outwards,
// lifts under the ball, or drives it into the keeper's reachable lane.
export function timedStrike(s: StrikeSetup, roll = Math.random()) {
  const effort = clamp(s.charge / SHOT_LIMIT, 0, 1);
  const excess = clamp((s.charge - SHOT_LIMIT) / (1 - SHOT_LIMIT), 0, 1);
  const technique = stat01(s.technique);
  const balance = clamp(.48*s.alignment + .27*s.energy + .25*(1-s.pressure), 0, 1);
  const speed = (10 + 2*stat01(s.strength) + effort*(10 + 7*stat01(s.strength))) *
    (.78 + .22*balance);
  const height = strikeHeight(s.charge,s.aimHeight);
  if (!excess) return { kind:"clean", speed, z:s.aimZ, height, effort } as const;
  const miss = clamp(.51 + .37*excess + .21*(1-balance) - .12*technique, .36, .95);
  const side = Math.sign(s.aimZ) || (roll < miss*.3 ? -1 : 1);
  const pace = speed + 2*excess;
  if (roll < miss*.6) {
    const wide = GOAL_WIDTH/2 + .45 + excess*1.75 + .7*(1-balance);
    return { kind:"wide", speed:pace, z:side*wide, height, effort } as const;
  }
  if (roll < miss) return { kind:"high", speed:pace, z:s.aimZ, height:3.15+1.8*excess, effort } as const;
  return { kind:"keeper", speed:speed*(.84-.16*excess),
    z:clamp(s.keeperZ,-3,3)+.34*side, height:.7+.45*excess, effort } as const;
}

// Y uses the first half of the clean window for a loft over a rushing keeper.
export function creativeFinish(charge: number, distance: number, aim: number, keeper: number, origin: number) {
  const phase = charge / SHOT_LIMIT * 2;
  if (phase <= 1) {
    const time = .86 + .38 * phase;
    return { z: aim, height: 1, lift: 7 + 2.2 * phase, speed: clamp(distance / time, 5, 11 + 7 * phase) };
  }
  const side = Math.abs(aim) > .4 ? Math.sign(aim) : -Math.sign(keeper || origin || 1);
  const effort = phase - 1;
  return { z: side * (2.35 + .68 * effort), height: .85 + effort, lift: null, speed: 18 + 7 * effort };
}

/** A cutback can be redirected with the inside foot. A bouncing ball or
 * a stretch across the weaker foot costs precision, especially under pressure. */
export function firstTimeContact(side: number, preferred: "L" | "R" | undefined,
  height: number, vertical: number, across: number, technique: number) {
  const right = Math.abs(side) > .22 ? side > 0 : preferred ? preferred === "R" : side >= 0;
  const weak = !!preferred && (preferred === "R") !== right;
  const volley = clamp((height-.2)/.55,0,1);
  const stretch = clamp((Math.abs(side)-.52)/.55,0,1);
  const difficulty = (weak ? .18 : 0) + .26*stretch + volley*(.16+.08*clamp(Math.abs(vertical)/5,0,1));
  const control = 1-difficulty*(1-.55*stat01(technique));
  const redirect = clamp((Math.abs(across)-3)/11,0,1)*(1-volley);
  return { right, control, redirect, volley };
}

/** Inside-foot placement trades pace for bend. An awkward plant or a
 * rushed weak-foot release loses accuracy before the 50% cutoff. */
export function finesseProfile(a:PlayerAttributes, alignment:number,
  strain:number, pressure:number, energy:number, charge:number, preferred:"L"|"R"|undefined, right:boolean) {
  const touch=stat01(.45*a.finishing+.25*a.control+.2*a.composure+.1*a.shooting);
  const weak=preferred && (preferred==="R")!==right ? .15 : 0;
  const timing=clamp(1-5*Math.abs(charge-.44),0,1);
  const quality=clamp(.5*touch+.25*alignment+.15*timing+.1*energy-.23*strain-.16*pressure-weak,0,1);
  return {curl:.32+.93*quality,spread:1.24-.72*quality,pace:.81+.15*quality};
}

/** Pick a Special release only when it improves the angle or beats a rush. */
export function chooseSpecialFinish(p:Player, keeper:Player, pressure:number, alignment:number) {
  const distance=p.distTo(p.oppGoalX(),0);
  if (distance<7 || distance>23 || pressure>.68 || alignment<.58 ||
      keeper.keeperGrounded || p.energy.value<.2) return null;
  const a=p.attrs;
  const skill=stat01(.4*a.finishing+.25*a.control+.2*a.composure+.15*a.vision);
  const depth=(p.oppGoalX()-keeper.x)*p.attackSign;
  // A high starting position alone is no reason to lob. Look for a committed
  // rush across the direct shooting lane with space to lift the ball.
  const gap=(keeper.x-p.x)*p.attackSign;
  const laneZ=p.z*depth/Math.max(.1,depth+gap);
  const closing=-keeper.vx*p.attackSign;
  if (depth>6.5 && gap>3 && gap<7 && distance<17 && closing>2.2 &&
      Math.abs(keeper.z-laneZ)<1.25 && skill>.74 && alignment>.8 &&
      pressure<.32 && Math.abs(p.z)<6 && !keeper.diveTimer)
    return {charge:.2+.045*skill,aim:-Math.sign(keeper.z || p.z || 1)*.36};
  const angle=Math.abs(p.z)/distance;
  if (depth>4 || angle<.31 || angle>.75 || skill+.16*alignment-.19*pressure<.87) return null;
  return {charge:.38+.095*skill,aim:-Math.sign(Math.abs(keeper.z)>.85 ? keeper.z : p.z)*.88};
}
