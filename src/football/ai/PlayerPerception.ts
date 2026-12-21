import { clamp, stat01 } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";

/** Relative strengths keep teammates with the same position and rating distinct. */
export function tendencies(p: Player) {
  const a = p.attrs;
  const creative = (a.vision*.55 + a.passing*.3 + a.longPassing*.15);
  const carry = a.dribbling*.5 + a.control*.3 + a.pace*.2;
  const finish = a.finishing*.55 + (a.attackingAwareness ?? a.finishing)*.45;
  const physical = a.strength*.65 + (a.heading ?? a.strength)*.35;
  const bias = (value:number) => clamp(value/35,-1,1);
  return {
    creator: bias(creative-carry),
    dribbler: bias(carry-creative),
    poacher: bias(finish-creative),
    target: bias(physical-carry),
  };
}

export function readPlay(p: Player) {
  const a = p.attrs;
  const vision = stat01(a.vision);
  const reactions = stat01(a.reactions ?? a.composure);
  const focus = stat01(a.concentration ?? a.composure);
  const read = (.4*vision + .4*reactions + .2*focus)*(.78+.22*p.energy.value);
  return { interval: .46-.32*read, horizon: .08+.44*read, read };
}

export function reactionDelay(p:Player, pressure:number, prepared:boolean) {
  const {read} = readPlay(p);
  return clamp(.32-.19*read + pressure*.105*(1-stat01(p.attrs.composure)) -
    (prepared ? .055*read : 0),.09,.39);
}

export interface Reception {
  x:number; z:number; lead:number; scannedAt:number; nextScan:number;
}

/** Look into adjacent lanes while the pass travels. Project moving markers
 * only as far ahead as this player can read, and never aim off the pitch. */
export function scanReception(p:Player, opponents:Player[], time:number): Reception {
  const {read,interval,horizon} = readPlay(p);
  const profile = tendencies(p);
  const dir = p.attackSign;
  let best = -Infinity;
  let x = dir, z = 0, room = 0;
  for (const angle of [0,.68,-.68,1.26,-1.26,1.93,-1.93,Math.PI]) {
    const dx = dir*Math.cos(angle), dz = Math.sin(angle);
    const tx = p.x+dx*2.4, tz = p.z+dz*2.4;
    if (Math.abs(tx)>HALF_LENGTH-.55 || Math.abs(tz)>HALF_WIDTH-.55) continue;
    let clearance = 5;
    for (const o of opponents) {
      if (o.sentOff || o.slideRecoverTimer>0) continue;
      const ox = o.x+o.vx*horizon, oz = o.z+o.vz*horizon;
      const gap = Math.hypot(tx-ox,tz-oz);
      // Check the path too. A defender crossing the first stride can be
      // clear of the destination by the end of the player's look-ahead.
      const rx=o.x-p.x, rz=o.z-p.z;
      const vx=o.vx*horizon-dx*2.4, vz=o.vz*horizon-dz*2.4;
      const t=clamp(-(rx*vx+rz*vz)/Math.max(.001,vx*vx+vz*vz),.18,1);
      const crossing=Math.hypot(rx+t*vx,rz+t*vz);
      clearance = Math.min(clearance,gap,crossing+.65);
    }
    const stride = (dx*p.vx + dz*p.vz)/Math.max(3,p.speed);
    const foot = p.preferredFoot === "R" ? -dir : p.preferredFoot === "L" ? dir : 0;
    const score = clearance*(.42+.58*read) + dx*dir*(1.1+.3*profile.dribbler)
      + stride*.58 + dz*foot*.14 - Math.abs(tz)*.018;
    if (score>best) { best=score; x=dx; z=dz; room=clearance; }
  }
  const lead = clamp(.46 + room*.085 + profile.dribbler*.1 -
    Math.max(0,profile.target)*.12 + p.speed*.035,.38,1.18);
  return {x,z,lead,scannedAt:time,nextScan:time+interval};
}
