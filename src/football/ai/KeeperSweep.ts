import { clamp, stat01 } from "../../core/math";
import { PENALTY_AREA_LENGTH } from "../constants";
import type { Ball } from "../ball/Ball";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import { keeperFootwork } from "../players/KeeperFootwork";
import type { Player } from "../players/Player";
import { accelFromAttrs, topSpeedFromPace } from "../players/PlayerMovement";

export interface SweepPass {
  runnerId: string;
  friction?: number;
  windZ?: number;
}

// Approximate travel from the current stride, including the plant needed to
// reverse. Sprinting straight towards the meeting point costs no extra plant.
function arrival(p:Player,x:number,z:number,reach:number) {
  const d=p.distTo(x,z);
  if (d<=reach) return 0;
  const forward=((x-p.x)*p.vx+(z-p.z)*p.vz)/d;
  const a=p.attrs;
  const speed=topSpeedFromPace(a.pace,p.energy.canSprint,false)*p.energy.speedMultiplier*
    (p.isGK ? .92*1.14 : 1);
  const accel=accelFromAttrs(a.pace,a.acceleration ?? a.pace,false)*(p.isGK ? 1.35 : 1);
  const v=Math.min(speed,forward);
  const build=(speed-v)/accel;
  const distance=d-reach;
  const ramp=(speed+v)*build*.5;
  return distance<ramp ? (Math.sqrt(v*v+2*accel*distance)-v)/accel : build+(distance-ramp)/speed;
}

/** Read the moving ball, not a scripted destination. Check for earlier
 * touches all along the flight, not just at the keeper's preferred spot. */
export function sweepPoint(k:Player,b:Ball,pass:SweepPass,opponents:readonly Player[],
  defenders:readonly Player[],reactionMul:number) {
  const feet=keeperFootwork(k,b,false);
  const a=k.attrs;
  const reactions=stat01(a.reactions ?? a.composure);
  const reflex=stat01(a.gkReflexes ?? a.composure);
  const read=.45*feet.positioning+.3*reactions+.25*reflex;
  const delay=(.06+.26*(1-read)+.12*feet.turn+.09*feet.strain+.1*(1-k.energy.value))
    /clamp(reactionMul,.7,1.4);
  const run=k.sweepRead;
  const wait=Math.max(0,delay-(run?.age ?? 0));
  const committed=!!run?.committed;
  const flight=motionCopy(b);
  const line=k.ownGoalX();
  const limit=PENALTY_AREA_LENGTH+5*clamp((read-.55)/.45,0,1);
  for(let frame=0;frame<=44;frame++) {
    if (frame) stepBall(flight,.05,pass.friction,pass.windZ);
    const {x,y,z}=flight;
    const depth=(x-line)*k.attackSign;
    if (depth<2 || (x-k.x)*k.attackSign<-.4) break;
    if (y>1.25) continue;
    const t=frame*.05;
    const outside=depth>PENALTY_AREA_LENGTH;
    const margin=(committed ? .025 : .11)+.14*(1-read)+(outside ? .15 : 0);
    const reaches=(p:Player)=>!p.isGK && !p.sentOff && !p.prone && !p.sliding &&
      p.slideRecoverTimer<=t && p.kickTimer<=t && p.distTo(x,z)<2+(t+margin)*11 &&
      arrival(p,x,z,.95)<=t+margin;
    if (opponents.some(reaches) || defenders.some(reaches)) break;
    if (depth>limit || Math.abs(z)>12 || (outside && y>.45)) continue;
    const reach=outside ? .85 : 1.15;
    if (arrival(k,x,z,reach)+wait<=t) {
      if (wait>0) return;
      return {x,z,rush:true,intercept:true};
    }
  }
}
