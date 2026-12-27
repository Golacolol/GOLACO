import { clamp, stat01 } from "../../core/math";
import { bodyAlignment } from "../ball/BodyMechanics";
import type { Player } from "../players/Player";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";
import { readPlay, tendencies } from "./PlayerPerception";

// Relative strengths distinguish players with the same overall rating.
// The weights overlap so a distributor can still carry through an open lane.
export function playmaker(p:Player) {
  const a=p.attrs;
  const range=.55*a.longPassing+.45*a.vision;
  const combine=.55*a.passing+.25*a.control+.2*a.composure;
  const carry=.55*a.dribbling+.25*(a.agility ?? a.pace)+.2*a.pace;
  const preference=(strength:number,other:number)=>clamp((strength-other)/30,0,1);
  return {
    distributor:preference(range,Math.max(combine,carry)),
    organiser:preference(combine,Math.max(range,carry)),
    carrier:preference(carry,Math.max(range,combine)),
  };
}

export interface Pocket {
  owner: string;
  x: number;
  z: number;
  remaining: number;
}

export function centralMidfielder(p: Player) {
  const role = classifyFootballRole(p);
  return role==="DM" || role==="CM" || role==="AM";
}

// Start from the tactical shape. Look either side of a defender's cover
// shadow, then commit for a few steps instead of chasing a new spot each frame.
export function midfieldPocket(p: Player, owner: Player, shape: {x:number;z:number},
  us: Player[], them: Player[], line: number, dt: number): Pocket | undefined {
  const dir = p.attackSign;
  if (!centralMidfielder(p) || owner===p || owner.isGK || p.prone ||
      owner.x*dir < -24 || owner.x*dir > 24 || p.distTo(owner.x,owner.z)>32) return;
  const limit = Math.max(0,line,owner.x*dir)-1.1;
  const old = p.pocket;
  if (old?.owner===owner.id && old.x*dir<=limit && (old.remaining-=dt)>0) return old;
  const role = classifyFootballRole(p);
  const {read,interval,horizon} = readPlay(p);
  const awareness = .55*read + .45*stat01(p.attrs.attackingAwareness ?? p.attrs.vision);
  const reach = 3+4*awareness;
  const depth = role==="DM" ? -6 : role==="AM" ? 13 : 6;
  const base = clamp(shape.x*dir,owner.x*dir+depth-7,owner.x*dir+depth+6);
  let best = -Infinity, pocket: Pocket | undefined;
  for (const lateral of [0,-1,1]) for (const step of [0,-1,1]) {
    const x = dir*Math.min(limit,clamp(base+step*reach*.65,-28,31));
    const z = clamp(shape.z+lateral*reach,-25,25);
    const range = owner.distTo(x,z);
    if (range<6 || range>27) continue;
    const lane = passingLaneQuality(owner,x,z,them,horizon);
    if (lane<.25) continue;
    let gap = 7;
    for (const o of them) {
      if (o.sentOff || o.prone) continue;
      gap = Math.min(gap,o.distTo(x,z),o.distTo(x-o.vx*horizon,z-o.vz*horizon));
    }
    if (gap<2 || us.some(q=>q!==p && q!==owner && !q.sentOff &&
      (q.distTo(x,z)<4 || (q.pocket?.owner===owner.id && Math.hypot(q.pocket.x-x,q.pocket.z-z)<5)))) continue;
    const continuity = old?.owner===owner.id && Math.hypot(old.x-x,old.z-z)<2 ? .8 : 0;
    const score = awareness*(5*lane+gap) + continuity - .18*p.distTo(x,z)
      - .17*Math.abs(range-13) - .12*Math.abs((x-owner.x)*dir-depth) - .1*Math.abs(z-shape.z);
    if (score>best) {
      best=score;
      pocket={owner:owner.id,x,z,remaining:.22+interval};
    }
  }
  return pocket;
}

// Shorten the usual carry when a passing window is about to close. Keep
// the team's preferred patience for a quiet square pass or a covered lane.
export function midfieldDwell(p:Player, target:Player, them:Player[], normal:number, pressure:number) {
  if (!centralMidfielder(p) || p.x*p.attackSign < -17 || p.x*p.attackSign > 24) return normal;
  const {read,horizon} = readPlay(p);
  const dx=target.x-p.x, dz=target.z-p.z;
  const lane=passingLaneQuality(p,target.x,target.z,them,horizon);
  if (lane<.68 || target.prone || target.sentOff) return normal;
  let closing=pressure;
  for (const o of them) {
    if (o.sentOff || o.prone) continue;
    if (o.distTo(target.x-o.vx*horizon,target.z-o.vz*horizon)<2.4) return normal;
    closing=Math.max(closing,clamp((5-o.distTo(p.x-o.vx*horizon,p.z-o.vz*horizon))/4,0,1));
  }
  const run=clamp(target.vx*p.attackSign/5,0,1);
  const progress=clamp(dx*p.attackSign/12,0,1);
  const creator=Math.max(0,tendencies(p).creator);
  const urgency=Math.max(closing,progress*(.35+.65*run),creator*.55*progress);
  const skill=.4*read+.3*stat01(p.attrs.passing)+.3*stat01(p.attrs.composure);
  const turn=1-bodyAlignment(p.facing,dx,dz);
  const release=.24+.57*(1-skill)+turn*(.64-.3*skill);
  const style=playmaker(p);
  const short=Math.hypot(dx,dz)<17;
  const patience = (creator*.22*skill + style.carrier*.28 -
    (short ? style.organiser*.38 : 0))*(1-urgency);
  return normal + patience - Math.max(0,normal-release)*clamp(urgency*(.65+.45*skill+.16*creator),0,1);
}

/** A short outlet can beat the press before the standard carry expires.
 * Keep the longer dwell when a receiver is covered or the passer must turn. */
export function buildUpDelay(p:Player,q:Player,them:Player[],normal:number,pressure:number,
    style?:import("./PlayStyle").PlayStyleProfile) {
  const distance=p.distTo(q.x,q.z);
  if (distance<5 || distance>21 || q.prone || q.sentOff || q.sliding || q.getUpTimer ||
      passingLaneQuality(p,q.x,q.z,them,.28)<.74) return normal;
  const open=bodyAlignment(p.facing,q.x-p.x,q.z-p.z);
  if (open<.48) return normal;
  let closing=pressure;
  for (const o of them) {
    if (o.sentOff || o.prone) continue;
    const x=o.x+.32*o.vx,z=o.z+.32*o.vz;
    if (Math.hypot(q.x+.32*q.vx-x,q.z+.32*q.vz-z)<2.5) return normal;
    closing=Math.max(closing,clamp((6-p.distTo(x,z))/4,0,1));
  }
  const skill=stat01(.36*p.attrs.vision+.34*p.attrs.passing+.3*p.attrs.composure);
  const progress=clamp((q.x-p.x)*p.attackSign/11,0,1);
  const urgency=Math.max(closing,progress*(style?.progressiveBias??.6));
  const settle=.42+.55*(1-skill)+.54*(1-open)+.18*(1-p.energy.value);
  const scan=(.52+.48*(style?.receivePatience??.5))*(1-urgency);
  return Math.min(normal,(settle+scan)/(style?.tempo??1));
}
