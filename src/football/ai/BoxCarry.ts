import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";

/** Pick a short dribble that improves the angle without running into a challenge.
 * Predict only the next touch. A trailing marker should not force an early shot. */
export function boxCarry(p: Player, opponents: Player[], age: number) {
  const sign = p.attackSign;
  const depth = (p.oppGoalX() - p.x) * sign;
  if (depth < 7.4 || depth > 24 || Math.abs(p.z) > 15 || age > 4.4) return null;
  const skill = stat01(p.attrs.dribbling);
  const stride = Math.min(4.8, depth - 4);
  const inside = clamp(-p.z * stride / (depth - 2), -3.8, 3.8);
  let best = -Infinity;
  let target = null;
  for (const dz of [inside, 0, inside - 2.7, inside + 2.7]) {
    if (Math.abs(dz) > stride || Math.abs(p.z + dz) > Math.max(5, Math.abs(p.z) + .5)) continue;
    let clearance = 4;
    for (const o of opponents) {
      if (o.sentOff) continue;
      const ahead = (o.x - p.x) * sign;
      if (ahead < -1 || ahead > stride + 4) continue;
      // Closest approach of the two players along their projected paths.
      const dx = stride - o.vx * sign * .48;
      const offset = o.z - p.z;
      const lateral = dz - o.vz * .48;
      const u = clamp((ahead * dx + offset * lateral) / (dx * dx + lateral * lateral || 1), 0, 1);
      const gap = Math.hypot(ahead - u * dx, offset - u * lateral);
      clearance = Math.min(clearance, gap - (o.isGK ? 1.45 : .35 * u));
      if (clearance < 1.9 - .55 * skill) break;
    }
    if (clearance < 1.9 - .55 * skill) continue;
    const score = clearance - .38 * Math.abs(dz - inside) - .2 * Math.abs(dz - .45 * p.vz);
    if (score > best) {
      best = score;
      target = { x: p.x + stride * sign, z: p.z + dz };
    }
  }
  return target;
}
