import { clamp, normalize2, stat01 } from "../../core/math";
import { bodyAlignment } from "../ball/BodyMechanics";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { offsideDepthM } from "../rules/Offside";
import { boxTargetScore } from "./BoxMovement";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";

export interface WingMove {
  outside: boolean;
  x: number;
  z: number;
  remaining: number;
  opening?: {x:number;z:number};
}

export function wingZone(p: Player) {
  const depth=p.x*p.attackSign;
  if (depth<10 || depth>43 || Math.abs(p.z)<13) return false;
  const role=classifyFootballRole(p);
  return role==="WM" || role==="W";
}

// Read the full-back's front shoulder and momentum. A defender already
// moving across the winger has to plant before following the other way.
export function takeOn(p:Player, them:Player[], pressure:number, age:number): WingMove | undefined {
  if (!wingZone(p) || p.skillCooldown>0 || p.skillMove || p.energy.value<.19 ||
      p.firstTouchTimer>0 || p.stumble>0 || p.prone || p.speed>6.8 || pressure>.76) return;
  const dir=p.attackSign, side=Math.sign(p.z), a=p.attrs;
  const craft=stat01(.36*a.dribbling+.26*a.control+.22*(a.agility??a.pace)+.16*(a.balance??a.strength));
  const burst=stat01(.55*(a.acceleration??a.pace)+.45*a.pace);
  const read=stat01(.4*a.vision+.3*a.composure+.3*(a.reactions??a.control));
  if (age<.56-.37*read || Math.sin(p.facing)*dir<.25) return;
  let marker:Player|undefined, gap=3.2+1.5*read;
  for (const d of them) {
    if (d.sentOff || d.isGK || d.sliding || d.prone || (d.x-p.x)*dir<.45) continue;
    const distance=p.distTo(d.x,d.z);
    if (distance<gap) { gap=distance; marker=d; }
  }
  if (!marker || gap<1.45) return;
  const d=marker, b=d.attrs;
  const defending=stat01(.45*b.defending+.3*(b.defensiveAwareness??b.defending)+.25*(b.reactions??b.pace));
  const square=bodyAlignment(d.facing,p.x-d.x,p.z-d.z);
  const natural=p.preferredFoot ? (p.preferredFoot==="R"?1:-1)*dir*side : 0;
  const shade=clamp(((d.z-p.z)+d.vz*(.12+.23*read))*side/2,-1,1);
  let best=.32+.36*defending+.13*square+.17*pressure, move:WingMove|undefined;
  for (const outside of [true,false]) {
    const lane=outside?1:-1;
    const dx=dir*(outside ? 6.5 : 4.2), dz=side*lane*(outside ? 3.4 : 5.6);
    const x=p.x+dx,z=p.z+dz;
    if (Math.abs(z)>HALF_WIDTH-1.6 || Math.abs(x)>HALF_LENGTH-2) continue;
    // Check the whole route, including cover behind the first defender.
    let room=5;
    for (const o of them) {
      if (o===d || o.sentOff || o.isGK || o.prone) continue;
      const t=clamp(((o.x-p.x)*dx+(o.z-p.z)*dz)/(dx*dx+dz*dz),.18,1);
      room=Math.min(room,o.distTo(p.x+t*(dx-.55*o.vx),p.z+t*(dz-.55*o.vz)));
    }
    if (room<2) continue;
    const technique=outside ? .43*burst+.32*craft+.25*stat01(a.crossing??a.passing)
      : .73*craft+.27*stat01(a.finishing);
    const score=technique+.14*natural*lane-.39*shade*lane+.09*bodyAlignment(p.facing,dx,dz)
      -.08*(5-room)-.2*(1-p.energy.value)-.13*(p.plant?.load??0);
    if (score>best) {
      best=score;
      move={outside,x,z,remaining:1.05+.32*craft};
    }
  }
  return move;
}

export function wingExit(p:Player, move:WingMove) {
  // Push across the defender first, then straighten the run down the line.
  return normalize2((move.x-p.x)*(move.outside ? .88 : 1),move.z-p.z);
}

export function crossingWindow(p:Player, us:Player[], them:Player[], forbidden:string[]) {
  if (p.x*p.attackSign<25 || Math.abs(p.z)<12) return;
  let best=1.9-.7*stat01(p.attrs.vision), target:Player|undefined;
  for (const q of us) {
    if (q===p || q.sentOff || q.prone || q.sliding || q.isGK || forbidden.includes(q.id) ||
        q.x*p.attackSign<29 || Math.abs(q.z)>11 || offsideDepthM(q,p.x,them)>0) continue;
    const {meet,space,score}=boxTargetScore(p,q,them,true);
    const dir=normalize2(meet.x-p.x,meet.z-p.z);
    if (space<1.3 || passingLaneQuality(p,p.x+dir.x*5,p.z+dir.z*5,them,.22)<.55) continue;
    if (score>best) { target=q; best=score; }
  }
  return target;
}
