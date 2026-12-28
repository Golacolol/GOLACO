import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";

/** Pick a short dribble that improves the angle without running into a challenge.
 * Predict only the next touch. A trailing marker should not force an early shot. */
export function boxCarry(p: Player, opponents: Player[], age: number) {
  const sign = p.attackSign;
  const depth = (p.oppGoalX() - p.x) * sign;
  // Give a forward driving at a retreating line one more touch from
  // shooting range. Check a longer path for the extra stride.
  const driving=p.vx*sign>2 && Math.abs(p.z)<10 && !p.stumble && age<2.4;
  if (depth < 7.4 || depth > (driving ? 28 : 24) || Math.abs(p.z) > 15 || age > 4.4) return null;
  const skill = stat01(p.attrs.dribbling);
  const stride = Math.min(depth>19 ? 4.8+skill : 4.8, depth - 4);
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

// A defender can cover the centre without covering the posts. Check several
// actual lines to goal before taking another touch. A visible lane can still
// be saved, so keep the normal shot error and live keeper response.
export function exposedFinish(p:Player, opponents:Player[], age:number) {
  const dx=p.oppGoalX()-p.x;
  const depth=dx*p.attackSign;
  if (depth<2 || depth>18 || Math.abs(p.z)>Math.min(10,depth*.8+1) ||
      p.skillMove || p.prone || p.stumble>0 || p.firstTouchTimer>.1 || p.kickTimer>0) return;
  const a=p.attrs;
  const read=stat01(.4*a.finishing+.3*a.composure+.3*(a.reactions??a.vision));
  if (age<.55-.34*read) return;
  const keeper=opponents.find(o=>o.isGK && !o.sentOff);
  const fraction=keeper ? (keeper.x-p.x)/dx : -1;
  const gloves=keeper ? keeper.z+keeper.vz*clamp(fraction*depth/22,0,.24) : 0;
  const offset=Math.abs(p.z*(1-fraction)-gloves);
  const exposed=!keeper || keeper.keeperGrounded || fraction<=0 || offset>1.05;
  let centreBlocked=false;
  let best=-Infinity, aim:number|undefined;
  for (const z of [0,-1.55,1.55,-2.72,2.72]) {
    const dz=z-p.z;
    let clearance=2;
    for (const o of opponents) {
      if (o.sentOff || o.isGK) continue;
      const t=(o.x-p.x)/dx;
      if (t<=0 || t>1) continue;
      const gap=Math.abs(p.z+dz*t-o.z-o.vz*Math.min(.25,depth*t/22));
      clearance=Math.min(clearance,gap*depth/Math.hypot(dx,dz));
    }
    if (z===0 && clearance<1.2) centreBlocked=true;
    const facing=(dx*Math.sin(p.facing)+dz*Math.cos(p.facing))/Math.hypot(dx,dz);
    if (facing<.58-.26*read || clearance<1.12-.36*read) continue;
    const gap=keeper && fraction>0 && fraction<=1.05
      ? Math.abs(p.z+dz*fraction-gloves) : 5;
    if (gap<(keeper?.keeperGrounded ? .65:1.85-.6*read)) continue;
    const score=Math.min(3.1,gap)+.52*clearance+.35*facing-.14*Math.abs(z);
    if (score>best) { best=score; aim=z; }
  }
  return exposed || centreBlocked ? aim : undefined;
}

// Reassess on each touch. A chaser can shorten the shooting window without
// counting as cover between the carrier and goal.
export function breakaway(p: Player, opponents: Player[], age: number) {
  const dir = p.attackSign;
  const depth = (p.oppGoalX() - p.x) * dir;
  // Outside the normal shooting angle, recognise a direct run only
  // while the next stride can narrow the angle without a challenge.
  const wide=Math.abs(p.z)>Math.min(11,2+depth*.72);
  if (depth < 2 || depth > 32 || (wide && (depth<12 || depth>25 ||
      Math.abs(p.z)>13 || p.vx*dir<2 || p.vz*Math.sign(p.z)>1 ||
      !boxCarry(p,opponents,age))) ||
      p.isGK || p.prone || p.sliding) return;
  const keeper = opponents.find(o => o.isGK && !o.sentOff);
  if (!keeper) return;
  let chased = false;
  for (const o of opponents) {
    if (o.sentOff || o.isGK || o.prone) continue;
    const ahead = (o.x - p.x) * dir;
    if (ahead > .15 && ahead <= depth &&
        Math.abs(o.z + .22 * o.vz - p.z * (1 - ahead / depth)) < 2.4) return;
    if (o.distTo(p.x, p.z) < 2.3) chased = true;
  }
  const gap = (keeper.x - p.x) * dir;
  const offset = Math.abs(keeper.z - p.z * (1 - gap / depth));
  const exposed = keeper.keeperGrounded || gap <= 0 || offset > 1.6;
  const closing = clamp((p.vx - keeper.vx) * dir, 0, 12);
  const patience = stat01(.55 * p.attrs.composure + .45 * p.attrs.dribbling);
  const range = 12 - 4 * patience + (chased ? 5 : 0);
  // Read the keeper's momentum through the next touch. A keeper charging
  // out can take away the angle before the nominal shooting distance.
  const rush=clamp(-keeper.vx*dir,0,7);
  const cushion=5.8+closing*.22+rush*.25;
  const carry = depth > range && gap > cushion &&
    (!exposed || depth > 20) && (depth > 18 || age < 4.4);
  if (wide && !carry) return;
  // Only invite a square pass once the keeper has actually closed this angle.
  // A keeper shading the near post can leave an open net across goal
  // even before rushing out. The receiver still has to beat the keeper.
  const coversNearPost=Math.abs(p.z)>3.5 && keeper.z*p.z>0 && Math.abs(keeper.z)>1.2;
  const committed = !exposed && ((depth-gap>2.5 && gap-rush*.25<5.5) || coversNearPost) &&
    depth < 14 && age > .78 - .4 * stat01(p.attrs.vision);
  return { carry, committed, keeper };
}

export function tapInAvailable(p: Player, runner: {x:number; z:number; time:number}, keeper: Player) {
  const depth = (p.oppGoalX() - runner.x) * p.attackSign;
  const gap = (keeper.x - runner.x) * p.attackSign;
  if (depth < 2 || depth > 13 || Math.abs(runner.z) > 5 ||
      depth > Math.abs(p.oppGoalX() - p.x) + 1.5 || Math.abs(runner.z - p.z) < 4) return false;
  // Require room to finish even after the gloves move during the pass.
  const flight = runner.time;
  return Math.abs(runner.z * (1 - gap / depth) - keeper.z - keeper.vz * flight) > 2.6 + flight;
}
