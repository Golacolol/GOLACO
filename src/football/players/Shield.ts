import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";

/** A centre-back can hold a challenge at walking speed. Keeping control
 * on the move requires exceptional touch, dribbling and balance together. */
export function shielding(p: Player) {
  const a = p.attrs;
  const touch = .42*a.dribbling + .36*a.control + .22*(a.balance ?? a.control);
  const skill = clamp((touch-76)/20,0,1)**2;
  const brace = stat01(.5*a.strength + .3*a.defending + .2*(a.balance ?? a.strength));
  const mobility = 2.15 + .8*stat01(a.pace) + 3.15*skill;
  const leverage = clamp(1-Math.max(0,p.speed-mobility+.65)*.52,0,1);
  const strength = (.19+.72*brace+.26*skill)*leverage*(.65+.35*p.energy.value);
  return {mobility,skill,strength, duration:.33+.46*brace+.32*skill};
}

export function wantsShield(p: Player, opponents: Player[]) {
  if (!p.hasBall || p.shieldCooldown>0 || p.boosting) return false;
  const {mobility,skill} = shielding(p);
  if (p.speed>mobility+1.2) return false;
  const facingX = Math.sin(p.facing), facingZ = Math.cos(p.facing);
  return opponents.some(d=>{
    if (d.sentOff || d.isGK || d.sliding || d.slideRecoverTimer>0) return false;
    const dx=d.x-p.x, dz=d.z-p.z;
    const distance=Math.hypot(dx,dz);
    if (distance>1.12+.16*skill || dx*facingX+dz*facingZ>.17*distance) return false;
    // Let a beaten marker drop away.
    return (d.vx-p.vx)*dx+(d.vz-p.vz)*dz < .55*distance;
  });
}
