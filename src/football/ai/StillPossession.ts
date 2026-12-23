import type { Player } from "../players/Player";

export const STILL_POSSESSION_PRESS_SECONDS = 3.6;
export const STILL_POSSESSION_SPEED = 0.55;
/** Trigger a close-down only. Possession still requires a physical challenge. */
export const STILL_POSSESSION_PRESSURE_DIST = 3.8;

export function closestOpposingPlayer(holder: Player, opponents: Player[]): Player | null {
  let best: Player | null = null;
  let bestD = Infinity;
  for (const op of opponents) {
    if (op.sentOff || op.isGK || op.prone || op.sliding || op.slideRecoverTimer>0 || op.getUpTimer>0) continue;
    const d = op.distTo(holder.x, holder.z);
    if (d < bestD) {
      bestD = d;
      best = op;
    }
  }
  return best;
}

export function tickStillPossession(opts: {
  holder: Player | null;
  opponents: Player[];
  dt: number;
  prevStill: number;
  playing: boolean;
}): { stillTime: number; presser: Player | null } {
  const { holder, opponents, dt, prevStill, playing } = opts;
  if (!holder || holder.isGK || !playing) return { stillTime: 0, presser: null };
  const still = holder.speed < STILL_POSSESSION_SPEED;
  const stillTime = still ? prevStill + dt : 0;
  if (stillTime < STILL_POSSESSION_PRESS_SECONDS) return { stillTime, presser: null };
  const nearest = closestOpposingPlayer(holder, opponents);
  if (!nearest || nearest.distTo(holder.x, holder.z) > STILL_POSSESSION_PRESSURE_DIST) {
    // Holding shape / recovering energy with no presser — keep possession.
    return { stillTime: STILL_POSSESSION_PRESS_SECONDS * 0.7, presser: null };
  }
  return { stillTime: STILL_POSSESSION_PRESS_SECONDS, presser: nearest };
}
