import { clamp } from "../../core/math";

export const SHOT_PEAK = 1.15;
export const SHOT_CANCEL = SHOT_PEAK + .8;

/** One wind-up per press. Let the leg come back down if the strike is withheld. */
export function shotPower(seconds:number) {
  return clamp(seconds <= SHOT_PEAK ? seconds/SHOT_PEAK :
    (SHOT_CANCEL-seconds)/(SHOT_CANCEL-SHOT_PEAK),0,1);
}
