import { clamp, stat01 } from "../../core/math";
import type { PlayerAttributes } from "../../data/schema";
import type { PassType } from "../ball/PassModel";
import { passStatForDistance } from "./PlayerStats";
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
export function weakFootCost(p: Player, right: boolean, shot: boolean, pressure: number, execution = shot ? p.attrs.finishing : p.attrs.passing) {
  if (p.isGK || !p.preferredFoot || (p.preferredFoot === "R") === right) return 0;
  const a = p.attrs;
  const skill = (.4*execution + .35*a.control + .25*a.composure)/100;
  return clamp(.035 + .12*(1-skill) + .035*pressure + .03*(1-p.energy.value), .035, .2);
}

/** Freeze the contact geometry at release. Directions are expressed relative
 * to the hips so mirrored attacks produce the same movement and ball speed. */
export function strikeSetup(p: Player, ball: {x:number;z:number}, dx:number, dz:number,
  kind:PassType|"shot", pressure:number, firstTime=false, placed=false) {
  const a=p.attrs, shot=kind==="shot";
  const distance=Math.max(.001,Math.hypot(dx,dz));
  const nx=dx/distance, nz=dz/distance;
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const turn=nx*fz-nz*fx;
  const forward=(ball.x-p.x)*fx+(ball.z-p.z)*fz;
  const across=(ball.x-p.x)*fz-(ball.z-p.z)*fx;
  const right=kickingRight(p,ball,dx,dz,firstTime);
  const side=right?1:-1;
  const range=clamp((distance-12)/13,0,1);
  const rating=shot ? .3*a.shooting+.7*((1-range)*a.finishing+range*a.longShots)
    : kind==="cross" ? a.crossing??a.longPassing
    : kind==="long" || kind==="chip" ? a.longPassing : passStatForDistance(a,distance);
  const skill=stat01(rating);
  const balance=stat01(a.balance??a.strength), agility=stat01(a.agility??a.control);
  const lateral=clamp(Math.abs(p.vx*nz-p.vz*nx)/8,0,1);
  const braking=clamp(-(p.vx*nx+p.vz*nz)/6,0,1);
  const reach=clamp(Math.max((forward-.85)/.95, (.08-forward)/.75,
    firstTime && shot ? 0 : (Math.abs(across-side*.17)-.27)/.6),0,1);
  // The inside face can open across the body more easily than a swing
  // out towards the same side. A loaded kicking leg must transfer weight.
  const wrongPlant=p.plant?.foot===side ? p.plant.load : 0;
  const load=clamp(.46*lateral+.32*braking+.35*wrongPlant+
    .22*Math.max(0,turn*side)+.28*p.stumbleWeight,0,1);
  const strain=clamp(load*(1-.43*balance-.22*agility)+reach*(1-.5*stat01(a.control))+
    .13*(1-p.energy.value)+pressure*(1-stat01(a.composure))*.18,0,1);
  const difficulty=strain*(1-.45*skill);
  const weak=weakFootCost(p,right,shot,pressure,rating);
  const plantSide=-side*.15, lead=clamp(forward*.26,.025,.18);
  return {right,turn,forward,across,skill,strain,placed,
    plantX:p.x+fz*plantSide+fx*lead,plantZ:p.z-fx*plantSide+fz*lead,
    // First-time shots already account for weak-foot contact in TimedStrike.
    cost:(firstTime && shot ? 0 : weak)+difficulty*(shot?.16:.13),
    recovery:clamp(1+.24*strain+.36*weak+.12*(.7-agility)+.09*(.7-skill),.91,1.35)};
}

export type StrikeSetup = ReturnType<typeof strikeSetup> & { service?: 'cross' | 'cutback', finesse?: boolean };
