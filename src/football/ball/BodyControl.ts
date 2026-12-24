import { clamp, stat01 } from "../../core/math";
import { BALL_GRAVITY, BALL_RADIUS } from "../constants";
import type { Player } from "../players/Player";
import { motionCopy, stepBall, type BallMotion } from "./BallPhysics";

export interface BodyRead {
  kind: "chest" | "thigh";
  right: boolean;
  lead: number;
  height: number;
  across: number;
}

export interface BodyTouch extends BodyRead {
  quality: number;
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
  return {kind:thigh?"thigh":"chest",height,lead,across,
    right:Math.abs(across)<.07 ? p.preferredFoot!=="L" : across>0};
}

/** Preview only. Recheck the live ball every tick before awarding contact. */
export function readBodyPass(p:Player,b:BallMotion):BodyRead | undefined {
  if (p.isGK || p.sentOff || p.sliding || p.prone || p.slideRecoverTimer>0 ||
      p.kickTimer>0 || p.jumpTimer>0 || p.aerialFinish || p.ballControlLockout>0 ||
      b.y<.68 || b.y>4.8 || p.distTo(b.x,b.z)>6 ||
      Math.hypot(b.vx-p.vx,b.vz-p.vz)>14+5*stat01(p.attrs.control)) return;
  const flight=motionCopy(b);
  for(let i=0;i<=18;i++){
    const read=contact(p,flight,i/60);
    if (read) return read;
    stepBall(flight,1/60);
    if (flight.y<.6 && flight.vy<0) break;
  }
}

/** Absorb the impact and direct the drop into the next stride. */
export function cushionPass(p:Player,b:BallMotion,read:BodyRead,prepared:number,pressure:number):BodyTouch {
  const a=p.attrs, thigh=read.kind==="thigh";
  const skill=stat01(.46*a.control+.19*(a.balance??a.strength)+.14*a.composure+
    .11*(a.reactions??a.composure)+.1*(thigh?(a.agility??a.pace):a.strength));
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const dx=b.vx-p.vx,dz=b.vz-p.vz;
  const impact=Math.hypot(dx,dz,b.vy);
  const square=clamp(-(dx*sin+dz*cos)/Math.max(3,Math.hypot(dx,dz)),-1,1);
  const fit=Math.abs(read.height-(thigh?.93:1.34)) + Math.abs(Math.abs(read.across)-(thigh?.16:0));
  const timing=clamp(prepared/(.21-.12*stat01(a.reactions??a.composure)),0,1);
  const quality=clamp(.29+.59*skill+.12*timing+.1*square-.48*fit-.26*pressure
    -.022*Math.max(0,impact-8)-.16*(1-p.energy.value)-.22*p.stumbleWeight,0,1);
  const vy=-.4-.85*quality;
  const duration=(vy+Math.sqrt(vy*vy+2*BALL_GRAVITY*(b.y-BALL_RADIUS)))/BALL_GRAVITY;
  const spill=(1-quality)**2;
  const forward=(thigh?.55:1.05)+4.8*spill;
  const lateral=read.across*spill*5;
  return {...read,quality,vy,duration,elapsed:0,
    vx:p.vx+sin*forward+cos*lateral, vz:p.vz+cos*forward-sin*lateral};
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
