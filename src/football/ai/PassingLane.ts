import { clamp, dist2 } from "../../core/math";
import type { Player } from "../players/Player";

export function passingLaneQuality(from: Pick<Player,"x"|"z">, toX: number, toZ: number, opponents: Player[], horizon=0): number {
  let min = 1;
  const dx = toX - from.x;
  const dz = toZ - from.z;
  const len = Math.hypot(dx, dz) || 1;
  // Tight corridor — bodies near the line tank quality hard.
  const corridor = 2.35;
  for (const op of opponents) {
    if (op.isGK || op.sentOff) continue;
    const along = ((op.x-from.x)*dx + (op.z-from.z)*dz)/len;
    const time = clamp(along/14,0,horizon);
    const x = op.x+op.vx*time, z = op.z+op.vz*time;
    const t = ((x-from.x)*dx + (z-from.z)*dz)/(len*len);
    if (t < .02 || t > .98) continue;
    const d = dist2(x,z,from.x+dx*t,from.z+dz*t);
    if (d < corridor) {
      // Nonlinear falloff so near-misses are not "good enough".
      const q = (d / corridor) * (d / corridor);
      min = Math.min(min, q);
    }
  }
  return min;
}
