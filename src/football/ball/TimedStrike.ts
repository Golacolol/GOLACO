import { clamp, stat01 } from "../../core/math";
import { SHOT_LIMIT } from "../controls/ShotCharge";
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
