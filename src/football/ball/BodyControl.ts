import { clamp, stat01 } from "../../core/math";
import { BALL_GRAVITY, BALL_RADIUS } from "../constants";
import type { Player } from "../players/Player";
import { receivingStep } from "../players/Footwork";
import { motionCopy, stepBall, type BallMotion } from "./BallPhysics";

export interface BodyRead {
  kind: "chest" | "thigh";
  right: boolean;
  lead: number;
  height: number;
  across: number;
  forward: number;
  turn?: number;
}

export interface BodyTouch extends BodyRead {
  quality: number;
  timing: number;
  turn: number;
  impact: number;
  duration: number;
  elapsed: number;
  vx: number;
  vz: number;
  vy: number;
}

function contact(p:Player,b:BallMotion,lead:number):BodyRead | undefined {
  const height=b.y/p.appearance.heightScale;
  if (height<.71 || height>1.54 || b.vy>4.5) return;
  const dx=b.x-p.x-p.vx*lead, dz=b.z-p.z-p.vz*lead;
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const forward=sin*dx+cos*dz, across=cos*dx-sin*dz;
  const thigh=height<1.11;
  if (forward < (thigh?.09:-.04) || forward>(thigh?.63:.44) ||
      Math.abs(across)>(thigh?.46:.34)) return;
  // A pass already escaping the body cannot be trapped from behind.
  const closing=(b.vx-p.vx)*sin+(b.vz-p.vz)*cos;
  if (closing>2 && b.vy> -2) return;
  const support=p.plant??p.stride.support;
  const free=thigh && support && support.load>.35 && lead<.12
    ? support.foot<0 : p.preferredFoot!=="L";
  return {kind:thigh?"thigh":"chest",height,lead,across,forward,
    right:Math.abs(across)<.07 ? free : across>0};
}

/** Preview only. Recheck the live ball every tick before awarding contact. */
export function readBodyPass(p:Player,b:BallMotion,friction=1,wind=0):BodyRead | undefined {
  if (p.isGK || p.sentOff || p.sliding || p.prone || p.slideRecoverTimer>0 ||
      p.kickTimer>0 || p.jumpTimer>0 || p.getUpTimer>0 || p.aerialFinish || p.ballControlLockout>0 ||
      b.y<.68 || b.y>4.8 || p.distTo(b.x,b.z)>6 ||
      Math.hypot(b.vx-p.vx,b.vz-p.vz)>14+5*stat01(p.attrs.control)) return;
  const flight=motionCopy(b);
  for(let i=0;i<=18;i++){
    const read=contact(p,flight,i/60);
    if (read) return read;
    stepBall(flight,1/60,friction,wind);
    if (flight.y<.6 && flight.vy<0) break;
  }
}

/** Keep preparation only while the same surface can meet the delivery.
 * A change of thigh or a late deflection forces a fresh adjustment. */
export function bodyReadSince(prior:Player["bodyRead"],read:BodyRead,now:number) {
  if (!prior || prior.kind!==read.kind || (read.kind==="thigh" && prior.right!==read.right) ||
      Math.abs(prior.across-read.across)>.23 || Math.abs(prior.height-read.height)>.22 ||
      Math.abs(prior.lead-read.lead)>.11) return now;
  return prior.since;
}

export function bodyTurn(p:Player,read:BodyRead,lane?:{x:number;z:number}|null,
  quality=stat01(p.attrs.control),timing=1) {
  const sin=Math.sin(p.facing),cos=Math.cos(p.facing);
  const exit=lane && Math.hypot(lane.x,lane.z)>.2 ? lane : p.speed>1 ? {x:p.vx,z:p.vz} : null;
  const side=exit ? exit.x*cos-exit.z*sin : 0;
  const ahead=exit ? exit.x*sin+exit.z*cos : 1;
  const angle=Math.atan2(ahead<0 && Math.abs(side)<.04 ? (read.right?.04:-.04) : side,ahead);
  const limit=(read.kind==="thigh"?1.08:.92)*quality*(.52+.48*timing);
  return clamp(angle,-limit,limit);
}

/** Absorb the impact and direct the drop into the next stride. */
export function cushionPass(p:Player,b:BallMotion,read:BodyRead,prepared:number,pressure:number,
  lane?:{x:number;z:number}|null):BodyTouch {
  const a=p.attrs, thigh=read.kind==="thigh";
  const skill=stat01(.46*a.control+.19*(a.balance??a.strength)+.14*a.composure+
    .11*(a.reactions??a.composure)+.1*(thigh?(a.agility??a.pace):a.strength));
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const dx=b.vx-p.vx,dz=b.vz-p.vz;
  const impact=Math.hypot(dx,dz,b.vy);
  const square=clamp(-(dx*sin+dz*cos)/Math.max(3,Math.hypot(dx,dz)),-1,1);
  const fit=Math.abs(read.height-(thigh?.93:1.34)) + Math.abs(Math.abs(read.across)-(thigh?.16:0));
  const timing=clamp(prepared/(.21-.12*stat01(a.reactions??a.composure)),0,1);
  const balance=stat01(a.balance??a.strength);
  const support=p.plant??p.stride.support;
  const loaded=thigh && support?.foot===(read.right?1:-1) ? support.load : 0;
  const acrossSpeed=dx*cos-dz*sin;
  const crossing=clamp(Math.abs(acrossSpeed)/14,0,1);
  const stretch=clamp(Math.abs(read.forward-(thigh?.36:.26))/.32,0,1);
  const strain=(.18*loaded+.12*stretch+.12*crossing+.09*clamp(p.speed/7,0,1))*(1-.61*balance);
  const quality=clamp(.29+.59*skill+.12*timing+.1*square-.48*fit-.26*pressure-strain
    -.022*Math.max(0,impact-8)-.16*(1-p.energy.value)-.22*p.stumbleWeight,0,1);

  // Open the chest or turn the knee before impact. The released ball is
  // ballistic: later changes of direction have to wait for the foot.
  const turn=bodyTurn(p,read,lane,quality,timing);
  const spill=(1-quality)**2;
  const vy=-.4-.85*quality+spill*Math.min(1.8,impact*.14);
  const duration=(vy+Math.sqrt(vy*vy+2*BALL_GRAVITY*(b.y-BALL_RADIUS)))/BALL_GRAVITY;
  const pace=(thigh?.55:1.05)+4.8*spill;
  const forward=pace*Math.cos(turn);
  const lateral=(pace+.65)*Math.sin(turn)+read.across*spill*5+
    acrossSpeed*(.025+.23*spill);
  return {...read,quality,timing,turn,impact,vy,duration,elapsed:0,
    vx:p.vx+sin*forward+cos*lateral, vz:p.vz+cos*forward-sin*lateral};
}

/** Resolve the actual landing against the player's new position. */
export function receiveBodyDrop(p:Player,b:BallMotion,t:BodyTouch,pressure:number):Player["receiveStep"] {
  const dx=b.x-p.x,dz=b.z-p.z;
  const fx=Math.sin(p.facing),fz=Math.cos(p.facing);
  const forward=dx*fx+dz*fz,across=dx*fz-dz*fx;
  const gap=Math.hypot(dx,dz);
  if (t.quality<.27 || gap>1+.36*t.quality || forward<-.38) return;
  const foot=Math.abs(across)>.075 ? Math.sign(across) : t.right?1:-1;
  const step=receivingStep(p,b,pressure,null,foot);
  const skill=step.skill*(.65+.35*t.quality);
  return {...step,skill,duration:p.firstTouchTimer,
    exit:{x:gap>.05?dx/gap:fx,z:gap>.05?dz/gap:fz,lead:clamp(gap,.29,1.2),side:across/Math.max(.05,gap)}};
}

export function dropToFeet(b:BallMotion,t:BodyTouch,dt:number) {
  const step=Math.min(dt,t.duration-t.elapsed);
  t.elapsed+=step;
  b.vx=t.vx;
  b.vz=t.vz;
  b.x+=b.vx*step;
  b.z+=b.vz*step;
  b.y+=step*(t.vy-.5*BALL_GRAVITY*step);
  t.vy-=BALL_GRAVITY*step;
  b.vy=t.vy;
  if(t.elapsed>=t.duration){
    b.y=BALL_RADIUS;
    b.vy=0;
    return true;
  }
  return false;
}
