import { clamp, stat01 } from "../../core/math";
import { BALL_GRAVITY } from "../constants";
import type { InputIntent } from "../controls/InputIntent";
import type { Player } from "../players/Player";
import { motionCopy, stepBall, type BallMotion } from "./BallPhysics";
import { timedStrike } from "./TimedStrike";

export type FinishKind = "volley" | "half-volley" | "overhead";
export interface FinishPose {
  kind: FinishKind;
  right: boolean;
  height: number;
  /** Negative during preparation. Zero is boot contact. */
  time: number;
  preparation: number;
  recovery: number;
  source: string | null;
  resolved: boolean;
  command?: InputIntent;
  runX?: number;
  runZ?: number;
}

export function overheadSpace(p:Player, players:Player[], lead=0) {
  return !players.some(q=>q!==p && !q.sentOff &&
    Math.hypot(q.x+lead*q.vx-p.x-p.vx*plantTravel(lead),q.z+lead*q.vz-p.z-p.vz*plantTravel(lead))<1.85);
}

function technique(p: Player, overhead:boolean) {
  const a=p.attrs;
  const base=.34*a.finishing+.25*a.shooting+.23*a.control+.18*a.composure;
  return stat01(overhead ? .5*base+.24*(a.agility??a.pace)+.16*(a.balance??a.strength)
    +.1*(a.jumping??a.strength) : base);
}

/** Integrated speed as the final stride brakes into the planted foot. */
export function plantTravel(seconds:number) {
  return (1-Math.exp(-12*seconds))/12;
}

function stance(p:Player,b:BallMotion,lead=0) {
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const travel=plantTravel(lead);
  const dx=b.x-p.x-p.vx*travel, dz=b.z-p.z-p.vz*travel;
  const gx=p.oppGoalX()-p.x;
  const alignment=(gx*sin-p.z*cos)/Math.max(.1,Math.hypot(gx,p.z));
  return {forward:dx*sin+dz*cos, across:dx*cos-dz*sin, alignment};
}

/** Test the live ball as well as the forecast. A deflection can beat the swing. */
export function finishContact(p:Player,b:BallMotion,lead=0):FinishKind | undefined {
  const {forward,across,alignment}=stance(p,b,lead);
  const y=b.y/p.appearance.heightScale;
  if (Math.abs(across)>.59 || forward<-.12 || forward>.94) return;
  if (alignment<-.55 && y>1.19 && y<1.88 && forward<.66 &&
      Math.abs(across)<.42 && b.vy<1 && (b.bounceAge??Infinity)===Infinity) return "overhead";
  if (alignment<-.12 || forward<.08 || y>1.21) return;
  if ((b.bounceAge??Infinity)<.17 && b.vy>.25 && y<.62) return "half-volley";
  if (y>=.33 && b.vy<.6 && (b.bounceAge??Infinity)>.17) return "volley";
}

/** Follow the same flight as the match, including drag and the first bounce.
 * Plan against the plant point rather than chasing a ball after committing. */
export function planFinish(p:Player, ball:BallMotion, players:Player[], manual:boolean,
  allowOverhead:boolean, friction=1, wind=0, special=false) {
  const dist=p.distTo(p.oppGoalX(),0);
  if (dist>(manual?31:21) || p.isGK || p.sentOff || p.sliding || p.prone ||
      p.kickTimer>0 || p.slideRecoverTimer>0 || p.ballControlLockout>0 ||
      p.jumpTimer>0 || p.jumpRecovery>0 || p.stumble>.15 || p.aerialFinish) return;
  const reversed=stance(p,ball).alignment<-.55;
  const prepare=special && (!manual || allowOverhead);
  const aerial=technique(p,true);
  if (reversed && (dist>(prepare ? 12+4*aerial : 13) || p.speed>5.4 || p.energy.value<.27 ||
      (manual ? !allowOverhead : technique(p,true)<.74) || !overheadSpace(p,players))) return;
  const forecast=motionCopy(ball);
  const read=stat01(p.attrs.reactions??p.attrs.composure);
  let best: {kind:FinishKind; height:number; right:boolean; lead:number; cost:number}|undefined;
  const frames=reversed ? (prepare ? Math.round(22+6*read) : 20) : Math.floor(6+4.8*read);
  for(let i=0;i<=frames;i++) {
    const lead=i/60;
    if (i) stepBall(forecast,1/60,friction,wind);
    const kind=finishContact(p,forecast,lead);
    if (!kind) continue;
    const overhead=kind==="overhead";
    if (overhead && (lead<(prepare ? .235-.06*aerial : .22) || !overheadSpace(p,players,lead))) continue;
    const {forward,across}=stance(p,forecast,lead);
    const right=Math.abs(across)<.14 ? p.preferredFoot!=="L" : across>0;
    const cost=Math.hypot(forward-(overhead?.22:.53),across-(right?.16:-.16));
    if (!best || cost<best.cost) best={kind,height:forecast.y,right,lead,cost};
  }
  return best;
}

/** Estimate the flight to the target from the actual height of the boot. */
export function finishImpulse(p:Player,b:BallMotion,pose:FinishPose,charge:number,
  aimZ:number,aimY:number,pressure:number,keeperZ:number,age:number,roll=Math.random()) {
  const overhead=pose.kind==="overhead";
  const {forward,across,alignment}=stance(p,b);
  const shape=clamp(overhead ? -alignment : alignment,0,1);
  const weak=p.preferredFoot && (p.preferredFoot==="R")!==pose.right ? .15 : 0;
  const skill=technique(p,overhead);
  const balance=stat01(p.attrs.balance??p.attrs.strength);
  const stretch=Math.hypot(forward-(overhead?.22:.53),across-(pose.right?.16:-.16));
  const bounce=pose.kind==="half-volley" ? clamp(Math.abs((b.bounceAge??0)-.075)*3,0,.4) : 0;
  const early=clamp((age-.62)/.85,0,1);
  const late=clamp(1-pose.preparation/(overhead?.25:.115),0,1);
  const special=overhead && pose.command?.creativeShot;
  const timing=.18*early+.17*late+.15*clamp(pose.time/.05,0,1);
  // Reward a deliberate, well-timed bicycle kick at the player's natural reach.
  const sweet=special ? clamp(1-Math.abs(charge-.42)*5,0,1)*
    clamp(1-Math.abs(b.y/p.appearance.heightScale-1.55)*2,0,1)*skill : 0;
  const difficulty=weak+.3*stretch+.21*(1-shape)+.16*pressure+timing+bounce+
    (overhead?.19:.05)+.16*clamp(Math.abs(b.vy)/9,0,1);
  const quality=clamp(.25+.64*skill+.16*balance+.1*p.energy.value+.14*sweet-difficulty,.08,1);
  const strike=timedStrike({charge,strength:p.attrs.shotPower,technique:skill*100,
    alignment:shape,energy:p.energy.value,pressure,keeperZ,aimZ,aimHeight:aimY},roll);
  const speed=strike.speed*(.72+.34*quality)*(overhead?.87:1);
  const dx=p.oppGoalX()-b.x;
  const error=(1-quality)*(1+Math.abs(dx)*.16);
  const dz=strike.z-b.z+(2*roll-1)*error;
  const distance=Math.hypot(dx,dz)||1;
  const t=clamp(Math.expm1(.014*distance)/(.014*speed),.1,1.55);
  const height=strike.height+error*(.45-.64*roll)+bounce;
  const vy=clamp((height-b.y)/t+.47*BALL_GRAVITY*t,-5,12);
  return {vx:dx*speed/distance,vz:dz*speed/distance,vy,speed,quality};
}
