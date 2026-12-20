import { clamp, stat01 } from "../../core/math";
import { SHOT_LIMIT } from "../controls/ShotCharge";
import { GOAL_WIDTH } from "../constants";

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
