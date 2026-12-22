import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";

export interface Challenge {
  defender: Player;
  x: number;
  z: number;
  remaining: number;
  kind: "shoulder" | "charge" | "pull";
}

export function tickDuel(p: Player, dt: number, live: boolean) {
  p.stumble = live ? Math.max(0,p.stumble-dt) : 0;
  p.reachTime = live ? Math.max(0,p.reachTime-dt) : 0;
  p.duelCooldown = Math.max(0,p.duelCooldown-dt);
  if (p.challenge && (!live || !p.hasBall || (p.challenge.remaining -= dt) <= 0 ||
      p.challenge.defender.sentOff)) p.challenge = null;
}

function record(p: Player, defender: Player, kind: Challenge["kind"]) {
  if (!p.hasBall || (kind==="shoulder" && p.challenge && p.challenge.kind!=="shoulder")) return;
  p.challenge = {defender, x:p.x, z:p.z, remaining:kind==="pull" ? .36 : .24, kind};
}

function stagger(p: Player, load: number, side: number) {
  if (load < 2.7 || p.stumble > 0 || p.duelCooldown > 0) return;
  const balance = stat01(p.attrs.balance ?? p.attrs.strength);
  p.stumble = .48;
  p.stumbleSide = Math.sign(side) || 1;
  p.stumbleWeight = clamp((load-2)/5,.2,1)*(1-.45*balance*p.energy.value);
  p.duelCooldown = .85;
  const retain = 1-.28*p.stumbleWeight;
  p.vx *= retain;
  p.vz *= retain;
}

/** nx,z points from the player towards the challenger. Running abreast is legal. */
export function shoulderImpact(p: Player, d: Player, nx: number, nz: number, closing: number, leverage: number) {
  const side = nx*Math.cos(p.facing)-nz*Math.sin(p.facing);
  const behind = nx*Math.sin(p.facing)+nz*Math.cos(p.facing);
  const incoming = -(d.vx*nx+d.vz*nz);
  const charge = incoming > 3.6 && closing > 4.2 && (behind < -.45 || (Math.abs(side) > .65 && closing > 6));
  record(p,d,charge ? "charge" : "shoulder");
  // Brushing shoulders at walking pace shouldn't break up midfield play.
  // The challenger who initiates contact generally stays upright. The
  // receiving player can ride a glancing blow without losing forward speed.
  if (charge || (Math.abs(side)>.55 && incoming>1.8 && Math.max(p.speed,d.speed)>4))
    stagger(p,Math.min(closing,incoming+1)*leverage,side);
}

/** One attempt as a runner edges beyond a chasing shoulder. The trailing
 * defender reaches with the near arm, never tethering the players together. */
export function chasePull(p: Player, rivals: Player[], random = Math.random, controlled?: Player): Player | null {
  if (!p.hasBall || p.isGK || p.sliding || p.slideRecoverTimer || p.challenge?.kind==="pull" ||
      p.speed<5.6 || !(p.sprinting || p.boosting) || p.y>.12 || p.duelCooldown>0) return null;
  const fx=p.vx/p.speed, fz=p.vz/p.speed;
  for (const d of rivals) {
    if (d===controlled || d.side===p.side || d.sentOff || d.isGK || d.sliding || d.slideRecoverTimer ||
        d.duelCooldown || d.kickTimer || d.y>.12) continue;
    const dx=p.x-d.x, dz=p.z-d.z, lead=dx*fx+dz*fz;
    const chase=d.vx*fx+d.vz*fz;
    if (lead<.18 || lead>.84 || Math.hypot(dx,dz)>1.02 || Math.abs(dx*fz-dz*fx)<.23 ||
        chase<2.6 || p.speed-chase<.65 || dx*Math.sin(d.facing)+dz*Math.cos(d.facing)<.08) continue;
    d.duelCooldown=1.65;
    const aggression=stat01(d.attrs.aggression ?? d.attrs.defending);
    if (random() > (.08+.25*aggression)*(d.yellowCards ? .45 : 1)) continue;
    grab(d,p);
    return d;
  }
  return null;
}

function grab(d: Player, p: Player) {
  const dx=p.x-d.x, dz=p.z-d.z;
  d.reachSide = dx*Math.cos(d.facing)-dz*Math.sin(d.facing) >= 0 ? 1 : -1;
  d.reachTime=.32;
  record(p,d,"pull");
  stagger(p,3.6+1.6*stat01(d.attrs.strength),dz*Math.sin(p.facing)-dx*Math.cos(p.facing));
}

/** A deliberate reach needs a shoulder within arm's length and in front of the defender. */
export function manualPull(d: Player, p: Player) {
  if (d.side===p.side || !p.hasBall || p.isGK || p.sliding || p.slideRecoverTimer || p.y>.12 ||
      d.sentOff || d.isGK || d.sliding || d.slideRecoverTimer || d.kickTimer || d.y>.12 || d.duelCooldown) return false;
  const dx=p.x-d.x, dz=p.z-d.z;
  d.duelCooldown=.65;
  if (Math.hypot(dx,dz)>1.06 || dx*Math.sin(d.facing)+dz*Math.cos(d.facing)<-.05) {
    d.reachTime=.2;
    d.reachSide=dx*Math.cos(d.facing)-dz*Math.sin(d.facing)>=0 ? 1 : -1;
    return false;
  }
  grab(d,p);
  d.duelCooldown=1.65;
  return true;
}
