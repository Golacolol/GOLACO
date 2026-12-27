import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";
import type { Ball } from "../ball/Ball";

/** A glance can reveal a spill before the hips and loaded leg are ready. */
export function looseBallRead(p:Player,b:Ball,age:number) {
  const a=p.attrs;
  const dx=b.x-p.x, dz=b.z-p.z, d=Math.max(.1,Math.hypot(dx,dz));
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const ahead=(dx*fx+dz*fz)/d;
  const yaw=p.facing+p.lookYaw;
  const sight=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/d;
  const scan=stat01(.45*(a.reactions??a.composure)+.3*(a.concentration??a.composure)+
    .25*(b.x*p.attackSign>0 ? a.attackingAwareness??a.vision : a.defensiveAwareness??a.defending));
  const agility=stat01(a.agility??a.pace);
  const balance=stat01(a.balance??a.strength);
  const crossing=clamp(Math.abs(dx*p.vz-dz*p.vx)/(7*d),0,1);
  const loaded=p.plant?.foot===Math.sign(dx*fz-dz*fx) ? p.plant.load : 0;
  const turn=(1-ahead)*.5;
  const strain=clamp(turn*(.69-.29*agility)+(.32*crossing+.2*loaded)*(1-.5*balance)
    +.2*(1-p.energy.value)+.35*p.stumbleWeight,0,1);
  // A ball entering the visible stride can prompt a reflex step. Keep
  // the turn cost when it arrives behind the player or on a loaded leg.
  const approaching=clamp(-(dx*b.vx+dz*b.vz)/(d*4),0,1);
  const reflex=clamp((3.2-d)/1.8,0,1)*clamp(sight+.2,0,1)*approaching;
  // A runner already watching the keeper can read a parry before it
  // reaches the boot. Do not widen the contact radius or skip a turn.
  const following=b.parriedBy && b.lastTouchSide!==p.side && b.x*p.attackSign>33
    ? scan*clamp(sight,0,1)*clamp(ahead,0,1)*(1-strain)*clamp((14-d)/8,0,1) : 0;
  const delay=Math.max(0,(.04+.19*(1-scan))*(1-.8*reflex)+.15*Math.max(0,-sight)+.1*strain-age-.09*following);
  const ready=clamp(.27+.48*scan+.16*balance+.09*stat01(a.control)-strain-1.5*delay,0,1);
  return {delay,ready,reach:.63+.57*ready,tau:.49-.23*stat01(a.acceleration??a.pace)+.16*strain-.06*following};
}
