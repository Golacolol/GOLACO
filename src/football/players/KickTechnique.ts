import { clamp } from "../../core/math";
import type { PlayerAttributes } from "../../data/schema";
import type { Player } from "./Player";

/** Relative specialities separate a compact finish from a full instep drive. */
export function kickTechnique(a: PlayerAttributes) {
  const contrast = (d: number) => Number.isFinite(d) ? clamp(d/30,-1,1) : 0;
  return {
    drive: contrast(a.shotPower - a.finishing),
    delivery: contrast(a.longPassing - a.passing),
    placement: contrast((a.control+a.composure)/2 - a.shotPower),
  };
}

/** Local +X is the right boot. A ball beyond the stance overrides preference.
 * With no recorded preference, use the nearer boot or the delivery direction. */
export function kickingRight(p: Player, ball: {x:number; z:number}, dx: number, dz: number, firstTime=false) {
  const cos = Math.cos(p.facing), sin = Math.sin(p.facing);
  const across = (ball.x-p.x)*cos - (ball.z-p.z)*sin;
  if (Math.abs(across) > (firstTime ? .22 : .38)) return across > 0;
  if (p.preferredFoot) return p.preferredFoot === "R";
  return Math.abs(across) > .12 ? across > 0 : dx*cos - dz*sin >= 0;
}

/** No separate weak-foot rating in the database. Skilled players compensate
 * better, especially when fresh and given time. Reuse the existing aim scatter. */
export function weakFootCost(p: Player, right: boolean, shot: boolean, pressure: number) {
  if (p.isGK || !p.preferredFoot || (p.preferredFoot === "R") === right) return 0;
  const a = p.attrs;
  const skill = (.4*(shot ? a.finishing : a.passing) + .35*a.control + .25*a.composure)/100;
  return clamp(.035 + .12*(1-skill) + .035*pressure + .03*(1-p.energy.value), .035, .2);
}
