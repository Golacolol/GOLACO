import { clamp } from "../../core/math";

export const SHOT_PEAK = 1.15;
export const SHOT_CANCEL = SHOT_PEAK + .8;

/** One wind-up per press. Let the leg come back down if the strike is withheld. */
export function shotPower(seconds:number) {
  return clamp(seconds <= SHOT_PEAK ? seconds/SHOT_PEAK :
    (SHOT_CANCEL-seconds)/(SHOT_CANCEL-SHOT_PEAK),0,1);
}

export const SHOT_LIMIT = .5;

// The return stroke is a feint, not a second accurate release window.
export function shotPercent(power: number) {
  return power > SHOT_LIMIT ? Math.max(51, Math.round(power * 100)) : Math.round(power * 100);
}
