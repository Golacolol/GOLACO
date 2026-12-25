import { clamp } from "../../core/math";
import type { PlayerAttributes } from "../../data/schema";

/** Relative strengths shape the gait independently of overall rating and position.
 * Build affects presentation only. No extra top speed or stamina bonuses. */
export function movementStyle(a: PlayerAttributes, height: number, keeper: boolean) {
  const trait = (difference: number) => keeper || !Number.isFinite(difference) ? 0 : clamp(difference / 34, -1, 1);
  const agility = a.agility ?? (a.dribbling + a.pace) / 2;
  const balance = a.balance ?? (a.control + a.strength) / 2;
  const quick = trait((agility + (a.acceleration ?? a.pace)) / 2 - a.strength);
  const precise = trait((a.control + a.dribbling + a.composure) / 3 - a.pace);
  const poised = trait((a.vision + a.composure) / 2 - a.pace);
  const cut = trait((agility + balance) / 2 - a.strength);
  const stature = keeper ? 0 : clamp(height - 1, -.08, .08);
  return {
    // Time to settle after a change of action, independent of ball timing.
    settle: .14 - .022 * quick - .014 * cut + .14 * stature,
    cadence: 1 + .065 * quick - .7 * stature,
    forwardLean: -.055 * poised + .025 * quick,
    armDrive: 1 - .12 * poised - .06 * quick,
    armSpread: -.065 * quick,
    bank: 1 + .18 * quick,
    launch: 1 + .07 * quick,
    pivot: 1 + .08 * cut,
    touchTime: 1 - .045 * quick - .055 * precise,
    touchReach: 1 - .065 * precise - .035 * quick,
  };
}
