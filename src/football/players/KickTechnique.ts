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
    // Quick distributors exchange passes with less hip rotation. A
    // long-range specialist loads the leg through a wider arc.
    exchange: contrast((a.passing+a.control+a.vision)/3 - a.longPassing),
    windup: contrast((a.longShots+a.shotPower)/2 - (a.control+a.finishing)/2),
    placement: contrast((a.control+a.composure)/2 - a.shotPower),
  };
}

export interface KickPreparation {
  shot: boolean;
  right: boolean;
  turn: number;
  load: number;
  across: number;
}

/** Local +X is the right boot. A ball beyond the stance overrides preference.
 * With no recorded preference, use the nearer boot or the delivery direction. */
export function kickingRight(p: Player, ball: {x:number; z:number}, dx: number, dz: number, firstTime=false) {
  const cos = Math.cos(p.facing), sin = Math.sin(p.facing);
  const across = (ball.x-p.x)*cos - (ball.z-p.z)*sin;
  if (Math.abs(across) > (firstTime ? .22 : .38)) return across > 0;
  // A loaded support leg is unavailable for a snap kick. Once a swing
  // is underway, stay with it unless the ball actually crosses the stance.
  if (!firstTime && p.kickPreparation) return p.kickPreparation.right;
  const support=p.plant ?? p.stride.support;
  if (support && support.load>.65 && Math.abs(across)<.14 &&
      (firstTime || p.plant || p.speed>3)) return support.foot<0;
  if (p.preferredFoot) return p.preferredFoot === "R";
  return Math.abs(across) > .12 ? across > 0 : dx*cos - dz*sin >= 0;
}

/** Prepare the next dribble touch on the striking side. A late change
 * of foot needs a new weight transfer even if the power button stays held. */
export function prepareKick(p:Player, ball:{x:number;z:number}, dx:number, dz:number,
  shot:boolean, dt:number) {
  const prev=p.kickPreparation;
  if (prev && prev.shot!==shot) p.kickPreparation=undefined;
  // With time to set, transfer off a loaded preferred leg. A snap
  // release without this preparation still has to use the free boot.
  const across=(ball.x-p.x)*Math.cos(p.facing)-(ball.z-p.z)*Math.sin(p.facing);
  const right=!p.kickPreparation && p.preferredFoot && Math.abs(across)<.22
    ? p.preferredFoot==="R" : kickingRight(p,ball,dx,dz);
  const side=right ? 1 : -1;
  const turn=(dx*Math.cos(p.facing)-dz*Math.sin(p.facing))/Math.max(.001,Math.hypot(dx,dz));
  const a=p.attrs;
  const signature=shot ? p.technique.windup : -p.technique.exchange;
  const time=.32+.032*signature+.035*Math.max(0,turn*side)-.1*stat01(a.agility??a.control??p.overall)-.07*stat01(a.balance??a.strength??p.overall)+.06*(1-p.energy.value);
  const prior=prev && prev.shot===shot && prev.right===right ? prev.load : 0;
  const load=clamp(prior+dt/time,0,1);
  p.kickPreparation={right,shot,turn,load,across:side*(shot?.17:.13)+.05*turn};
  p.kickSwingRight=right;
}

/** No separate weak-foot rating in the database. Skilled players compensate
 * better, especially when fresh and given time. Reuse the existing aim scatter. */
export function weakFootCost(p: Player, right: boolean, shot: boolean, pressure: number, execution = shot ? p.attrs.finishing : p.attrs.passing) {
  if (p.isGK || !p.preferredFoot || (p.preferredFoot === "R") === right) return 0;
  const a = p.attrs;
  const skill = (.4*(execution??p.overall) + .35*(a.control??p.overall) + .25*(a.composure??p.overall))/100;
  return clamp(.035 + .12*(1-skill) + .035*pressure + .03*(1-p.energy.value), .035, .2);
}

/** Freeze the contact geometry at release. Directions are expressed relative
 * to the hips so mirrored attacks produce the same movement and ball speed. */
export function strikeSetup(p: Player, ball: {x:number;z:number;vx?:number;vz?:number}, dx:number, dz:number,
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
  // A kit preview may only provide an overall rating and stamina.
  const execution=Number.isFinite(rating) ? rating : p.overall;
  const skill=stat01(execution);
  const balance=stat01(a.balance??a.strength??p.overall), agility=stat01(a.agility??a.control??p.overall);
  const lateral=clamp(Math.abs(p.vx*nz-p.vz*nx)/8,0,1);
  const braking=clamp(-(p.vx*nx+p.vz*nz)/6,0,1);
  const reach=clamp(Math.max((forward-.85)/.95, (.08-forward)/.75,
    firstTime && shot ? 0 : (Math.abs(across-side*.17)-.27)/.6),0,1);
  // The inside face can open across the body more easily than a swing
  // out towards the same side. A loaded kicking leg must transfer weight.
  const support=p.plant ?? p.stride.support;
  const wrongPlant=support?.foot===side ? support.load : 0;
  const closed=clamp(-(nx*fx+nz*fz),0,1);
  const prep=p.kickPreparation;
  const set=!firstTime && prep?.shot===shot && prep.right===right
    ? prep.load*clamp(1-Math.abs(prep.across-across)*2.5,0,1) : 0;
  // A first-time pass across a fast delivery needs a softer ankle than
  // a ball rolling in the direction of the intended pass.
  const incoming=firstTime && !shot
    ? clamp((Math.abs((ball.vx??0)*nz-(ball.vz??0)*nx)-4)/14,0,1) : 0;
  const stretch=clamp((Math.abs(across-side*.16)-.19)/.37,0,1);
  const rush=clamp((p.speed-4)/5,0,1)*(1-set);
  const transfer=prep && !firstTime && prep.right!==right ? prep.load : 0;
  // Freeze the approach relative to the striking hip. A ball tucked
  // under that hip leaves less space to swing out towards the same side.
  const tucked=clamp((.19-side*across)/.42,0,1);
  const jammed=clamp(side*turn,0,1)*tucked;
  const opening=clamp(-side*turn,0,1)*(1-closed);
  const weakSide=!!p.preferredFoot && (p.preferredFoot==="R")!==right;
  const freedom=clamp(1-.52*jammed-.36*closed-.32*stretch-.25*wrongPlant-
    (weakSide ? .26*(1-skill*.65) : 0)+.12*set,0,1);
  const signature=shot ? p.technique.windup : kind==="short" || kind==="through"
    ? -p.technique.exchange : p.technique.delivery;
  const sweep=opening*freedom;
  const contact=clamp(.17*jammed*(1-set)+.26*closed+.23*stretch+.24*incoming+.18*rush+.3*transfer,0,1);
  // A shot across a recently planted step still needs a weight transfer
  // even when the feet have stopped. Preparing the strike buys time.
  const residual = Math.abs(p.carryX*nz-p.carryZ*nx) + Math.max(0,-p.carryX*nx-p.carryZ*nz);
  const load=clamp(.24*residual*(1-.6*set)+.46*lateral+.32*braking+.35*wrongPlant+
    .22*Math.max(0,turn*side)+.28*p.stumbleWeight+contact,0,1);
  const strain=clamp(load*(1-.43*balance-.22*agility)*(1-.25*set)+reach*(1-.5*stat01(a.control??p.overall))+
    .13*(1-p.energy.value)+pressure*(1-stat01(a.composure??p.overall))*.18,0,1);
  const difficulty=strain*(1-.45*skill);
  const weak=weakFootCost(p,right,shot,pressure,execution);
  const plantSide=-side*(.15+.024*sweep+.016*jammed);
  const lead=clamp(forward*.26+.045*set,.025,.22);
  const planted=support?.foot===-side && support.load>.5 && p.distTo(support.x,support.z)<.34;
  // Compact side-foot releases and full instep swings have different
  // follow-throughs. The same contact quality controls delivered spin.
  const quality=clamp(.54*skill+.26*stat01(a.control??p.overall)+.2*balance-.55*strain-weak,0,1);
  const backlift=clamp((1-.3*closed-.23*incoming-.18*rush+.09*set)*
    (.82+.18*freedom+.12*signature*(firstTime ? .35 : 1)),.46,1.18);
  return {right,turn,forward,across,skill,strain,placed,quality,backlift,firstTime,freedom,sweep,signature,
    plantX:planted ? support.x : p.x+fz*plantSide+fx*lead,
    plantZ:planted ? support.z : p.z-fx*plantSide+fz*lead,
    // First-time shots already account for weak-foot contact in TimedStrike.
    cost:(firstTime && shot ? 0 : weak)+difficulty*(shot?.16:.13),
    recovery:clamp(1+.045*signature*(firstTime ? .35 : 1)+.24*strain+.36*weak+.12*(.7-agility)+.09*(.7-skill),.91,1.35)};
}

export type StrikeSetup = ReturnType<typeof strikeSetup> & { service?: 'cross' | 'cutback', crossStyle?: import('../ai/BoxMovement').CrossStyle, finesse?: boolean };
