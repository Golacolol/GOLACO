import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { HALF_LENGTH } from "../constants";

export type BoxLane = "near" | "far" | "centre" | "late";

function awareness(p:Player) {
  const a=p.attrs;
  return stat01(.55*(a.attackingAwareness??a.vision)+.25*(a.reactions??a.composure)+.2*a.vision);
}

/** The winger opening up is the cue to accelerate. Leave a buffer for the
 * last stride before release, especially for a runner who cannot see the ball. */
export function boxApproach(p:Player,wing:Player,lane:BoxLane,line:number,markers:Player[]) {
  const dir=wing.attackSign, side=Math.sign(wing.z)||1;
  const read=awareness(p);
  const yaw=p.facing+p.lookYaw;
  const view=((wing.x-p.x)*Math.sin(yaw)+(wing.z-p.z)*Math.cos(yaw))/Math.max(1,p.distTo(wing.x,wing.z));
  const open=-side*Math.cos(wing.facing);
  const cue=clamp(.35+.35*open+.3*read+.2*view-.85*wing.firstTouchTimer,0,1);
  const timing=clamp(.57*read+.23*cue+.2*stat01(p.attrs.acceleration??p.attrs.pace)
    -.16*(1-p.energy.value)-.12*(p.plant?.load??0),0,1);
  const advance=wing.x*dir;
  const late=lane==="late";
  const release=late ? clamp((advance-37+3*timing)/10,0,1) : clamp((advance-26)/12+cue*.24,0,1);
  const depth=late ? 32+release*(5+3*timing) : lane==="near" ? 46.5 : lane==="far" ? 45 : 42;
  const buffer=.42+clamp(p.vx*dir,0,8)*(.29-.2*timing)+(1-read)*.8;
  const x=dir*Math.min(line-buffer,depth-(1-release)*(late?0:4)-(1-cue)*1.65);
  const z=side*(late ? -1.1 : lane==="near" ? 3.5 : lane==="far" ? -5.6 : -.6);
  // Peel away from a marker's projected shoulder within the assigned lane.
  let nearest=2.8, bend=0;
  for (const q of markers) {
    if (q.sentOff || q.isGK) continue;
    const dz=z-q.z-.35*q.vz;
    const gap=Math.hypot(x-q.x-.35*q.vx,dz);
    if (gap<nearest) {
      nearest=gap;
      bend=Math.sign(dz || (lane==="near"?side:-side))*(1-gap/2.8)*1.55*timing;
    }
  }
  return {x,z:z+bend, burst:release>.36 && cue+timing>.94 && p.energy.value>.18};
}

/** Project only the distance the runner can cover during this delivery.
 * A stationary or checking player should not be led into a keeper's hands. */
export function boxMeeting(wing:Player,p:Player,cross:boolean) {
  const distance=wing.distTo(p.x,p.z);
  const far=wing.z*p.z<0;
  const time=cross ? clamp(.58+distance/37+(far ? .19 : 0),.87,1.62) : clamp(distance/16,.2,1.12);
  const view=stat01(wing.attrs.vision);
  const lead=time*(.48+.28*view+.24*awareness(p));
  const dir=wing.attackSign;
  const shift=(v:number,remaining:number)=>{
    const travel=v*lead;
    return travel*remaining>0 ? Math.sign(v)*Math.min(Math.abs(travel),Math.abs(remaining)+.45)
      : travel*.38;
  };
  const x=p.x+shift(p.vx,p.desiredX-p.x);
  const z=p.z+shift(p.vz,p.desiredZ-p.z);
  return {x:dir*Math.min(x*dir,HALF_LENGTH-(cross?3.2:4.2)),z,time};
}

export function boxTargetScore(wing:Player,p:Player,opponents:Player[],cross:boolean) {
  const meet=boxMeeting(wing,p,cross);
  const a=p.attrs;
  const technique=cross ? .6*(a.heading??a.finishing)+.4*(a.jumping??a.strength)
    : .6*a.finishing+.4*a.control;
  const sight=clamp(((wing.x-p.x)*Math.sin(p.facing)+(wing.z-p.z)*Math.cos(p.facing))/
    Math.max(1,p.distTo(wing.x,wing.z)),-1,1);
  let space=5;
  for(const q of opponents) if(!q.sentOff) {
    const t=Math.min(meet.time,.65);
    space=Math.min(space,Math.hypot(meet.x-q.x-q.vx*t,meet.z-q.z-q.vz*t));
  }
  return {meet,space,score:.34*space+.76*awareness(p)+.8*stat01(technique)+.28*sight
    -.08*Math.abs(wing.oppGoalX()-meet.x)-.05*Math.abs(meet.z)};
}
