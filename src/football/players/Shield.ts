import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";

/** A centre-back can hold a challenge at walking speed. Keeping control
 * on the move requires exceptional touch, dribbling and balance together. */
export function shielding(p: Player) {
  const a = p.attrs;
  const touch = .42*a.dribbling + .36*a.control + .22*(a.balance ?? a.control);
  const skill = clamp((touch-76)/20,0,1)**2;
  const brace = stat01(.53*a.strength + .31*(a.balance ?? a.strength) + .16*a.composure);
  const mobility = 2.15 + .8*stat01(a.pace) + 3.15*skill;
  const leverage = clamp(1-Math.max(0,p.speed-mobility+.65)*.52,0,1);
  const strength = (.19+.72*brace+.26*skill)*leverage*(.65+.35*p.energy.value);
  return {mobility,skill,strength, duration:.33+.46*brace+.32*skill};
}

/** Impact pushes the hips towards the far boot. A loaded boot on that
 * side supports the shift, while crossed feet leave the runner vulnerable. */
export function shoulderBase(p:Player,side:number) {
  const step=p.plant??p.stride.support;
  if (!step || step.load<=0) return 0;
  const across=(step.x-p.x)*Math.cos(p.facing)-(step.z-p.z)*Math.sin(p.facing);
  return clamp(-side*across/.14,-1,1)*step.load;
}

export function shieldSet(p:Player) {
  const a=p.attrs;
  const ready=stat01(.45*(a.balance??a.strength??p.overall)+.3*(a.reactions??a.composure??p.overall)+.25*(a.agility??a.pace??p.overall));
  return clamp(p.shieldTime/(.28-.15*ready),0,1)*Math.abs(p.shieldSide);
}

/** The same contact angle governs both collision leverage and tackle protection. */
export function braceStrength(p:Player,nx:number,nz:number) {
  if (!p.hasBall || !p.jockeying || p.shieldCooldown>0 || p.sprinting || p.boosting ||
      p.kickTimer>0 || p.jumpTimer>0 || p.stumble>0 || p.skillMove || p.prone) return 0;
  const front=nx*Math.sin(p.facing)+nz*Math.cos(p.facing);
  const across=nx*Math.cos(p.facing)-nz*Math.sin(p.facing);
  const angle=clamp((.39-front)/.5,0,1);
  const set=shieldSet(p);
  const wrongSide=clamp(-p.shieldSide*across,0,1);
  const leaningAway=clamp(-(p.vx*nx+p.vz*nz)/4,0,1);
  return shielding(p).strength*angle*(.55+.45*set)*(1-.62*wrongSide)*(1-.29*leaningAway);
}

/** Only award tackle protection when the carrier actually gets between
 * the defender and the ball. A near-side touch remains exposed. */
export function ballProtection(p:Player,d:Player,b:{x:number;z:number}) {
  const gap=Math.max(.001,p.distTo(d.x,d.z));
  const nx=(d.x-p.x)/gap,nz=(d.z-p.z)/gap;
  const away=(p.x-b.x)*nx+(p.z-b.z)*nz;
  return braceStrength(p,nx,nz)*clamp((away+.08)/.32,0,1);
}

export function wantsShield(p: Player, opponents: Player[]) {
  if (!p.hasBall || p.shieldCooldown>0 || p.boosting || p.stumble || p.skillMove) return false;
  const {mobility,skill} = shielding(p);
  if (p.speed>mobility+1.2) return false;
  const facingX = Math.sin(p.facing), facingZ = Math.cos(p.facing);
  return opponents.some(d=>{
    if (d.sentOff || d.isGK || d.sliding || d.prone || d.getUpTimer || d.jumpTimer || d.slideRecoverTimer>0) return false;
    const dx=d.x-p.x, dz=d.z-p.z;
    const distance=Math.hypot(dx,dz);
    if (distance>1.12+.16*skill || dx*facingX+dz*facingZ>.17*distance) return false;
    // Let a beaten marker drop away.
    return (d.vx-p.vx)*dx+(d.vz-p.vz)*dz < .55*distance;
  });
}
