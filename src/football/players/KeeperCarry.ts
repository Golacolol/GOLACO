import { clamp } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH } from "../constants";
import type { Player } from "./Player";

export interface KeeperCarry { age:number; wave:number; drop:number; side:number }

// Only an upright keeper who has chosen to regroup walks out. Time the
// gesture from recovery, so a late rise never truncates a bounce.
export function advanceCarry(k:Player, dt:number, remaining:number, sequence:number, length=HALF_LENGTH, width=HALF_WIDTH) {
  const dir=k.attackSign;
  const edge=(PENALTY_AREA_LENGTH/ HALF_LENGTH)*length-1.2;
  const depth=length+k.x*dir;
  const gap=edge-depth;
  const speed=Math.min(4.1,Math.max(0,gap*2.5),Math.max(0,remaining*10));
  const ease=1-Math.exp(-dt*7);
  k.vx+=(dir*speed-k.vx)*ease;
  k.vz+=(clamp(-k.z*.4,-1.6,1.6)*Math.min(1,speed)-k.vz)*ease;
  k.x+=dir*clamp(k.vx*dir*dt,0,Math.max(0,gap));
  k.z+=k.vz*dt;
  k.facing=dir*Math.PI/2;
  k.runTargetX=dir*(edge-length);
  k.runTargetZ=0;
  const c=k.keeperCarry??={age:0,wave:0,drop:0,side:k.z>0?-1:1};
  c.age+=dt;
  const t=c.age-.48;
  if(t<0 || remaining+t<1.35 || Math.abs(k.z)>PENALTY_AREA_WIDTH*.5*width/HALF_WIDTH-.9) return;
  if(sequence%3===2){
    // A single firm push to the grass and a slower return to the gloves.
    const u=clamp(t/.72,0,1);
    c.drop=u<.4 ? .58*(u/.4)+.42*(u/.4)**2 : ((1-u)/.6)**2;
  } else if(sequence%3===1){
    c.wave=Math.sin(Math.PI*clamp(t/1.08,0,1))**2;
  }
}

export function carryBall(k:Player,b:{x:number;y:number;z:number},radius:number,length=HALF_LENGTH,width=HALF_WIDTH) {
  const c=k.keeperCarry!;
  const reach=.32+.32*c.drop;
  const depth=clamp(length+k.x*k.attackSign+reach,radius,PENALTY_AREA_LENGTH*length/HALF_LENGTH-radius-.12);
  const limit=PENALTY_AREA_WIDTH*.5*width/HALF_WIDTH-radius-.12;
  b.x=k.attackSign*(depth-length);
  b.y=1.08-(1.08-radius)*c.drop;
  b.z=clamp(k.z+c.side*(.26*c.drop-.19*c.wave),-limit,limit);
}
