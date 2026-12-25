import { clamp, stat01 } from "../../core/math";
import { bodyAlignment } from "../ball/BodyMechanics";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { offsideDepthM } from "../rules/Offside";
import { classifyFootballRole } from "./MatchBrain";
import { centralMidfielder, playmaker } from "./Midfield";
import { passingLaneQuality } from "./PassingAI";
import { readPlay } from "./PlayerPerception";

function wideRole(p:Player) {
  const role=classifyFootballRole(p);
  return role==="W" || role==="WM" || role==="FB";
}

// A far-side player holds the touchline while the midfield has time to look up.
// Keep a full-back underneath a winger rather than stacking them in one lane.
export function farSideOffer(p:Player, owner:Player, us:Player[], line:number) {
  if (!wideRole(p) || !centralMidfielder(owner) || Math.abs(owner.z)<5 ||
      p.anchorZ*owner.z>=0 || Math.abs(p.anchorZ)<9 || owner.speed>6) return;
  const dir=owner.attackSign, depth=owner.x*dir;
  if (depth < -17 || depth>19 || (p.x-owner.x)*dir < -14) return;
  const fullback=classifyFootballRole(p)==="FB";
  const high=fullback && us.some(q=>q!==p && !q.sentOff && !q.prone &&
    q.anchorZ*p.anchorZ>0 && ["W","WM"].includes(classifyFootballRole(q)));
  const read=stat01(p.attrs.attackingAwareness ?? p.attrs.vision);
  const advance=high ? 1 : fullback ? 6 : 11;
  return {x:dir*Math.min(line-1.4,depth+advance+3*read),
    z:Math.sign(p.anchorZ)*(high ? 18 : 23+4*read)};
}

export function diagonalAim(p:Player, q:Player) {
  const read=readPlay(p).read;
  const lead=clamp(q.vx*p.attackSign,0,7)*(.35+.48*read);
  const margin=HALF_WIDTH-3.5;
  return {x:clamp(q.x+p.attackSign*lead,4-HALF_LENGTH,HALF_LENGTH-4),
    z:clamp(q.z+q.vz*(.25+.25*read),-margin,margin)};
}

export function switchOption(p:Player, us:Player[], them:Player[], forbidden:string[],
  pressure:number, age:number) {
  const depth=p.x*p.attackSign;
  if (!centralMidfielder(p) || depth < -17 || depth>19 || p.prone || p.skillMove ||
      p.stumble>0 || pressure>.64 || age<.32) return;
  const style=playmaker(p);
  const {read,horizon}=readPlay(p);
  const a=p.attrs;
  const quality=.42*stat01(a.longPassing)+.33*read+.15*stat01(a.composure)+.1*p.energy.value;
  const range=19+32*quality+4*style.distributor;
  let best=0, choice:Player|undefined;
  for (const q of us) {
    if (q===p || !wideRole(q) || q.prone || q.sentOff || q.sliding || q.slideRecoverTimer>0 ||
        forbidden.includes(q.id) || Math.abs(q.z)<14 || q.z*p.z>0 || offsideDepthM(q,p.x,them)>0) continue;
    const aim=diagonalAim(p,q);
    const dx=aim.x-p.x, dz=aim.z-p.z, d=Math.hypot(dx,dz);
    const advance=dx*p.attackSign;
    if (d>range || Math.abs(dz)<20 || advance<2 || advance>29) continue;
    const facing=bodyAlignment(p.facing,dx,dz);
    const balance=stat01(a.balance ?? a.control);
    const movingAcross=Math.abs(p.vx*dz-p.vz*dx)/d;
    const plant=(1-facing)*(.5-.22*balance)+movingAcross*.035;
    if (facing<.27 || age<.84-.5*quality+plant+.3*pressure+.22*style.carrier) continue;
    let near=0, far=0, space=10;
    for (const o of them) {
      if (o.sentOff || o.isGK || o.prone) continue;
      const ox=o.x+o.vx*horizon, oz=o.z+o.vz*horizon;
      if (Math.abs(ox-p.x)<20) {
        if (oz*Math.sign(q.z)<-3) near++;
        if (oz*Math.sign(q.z)>5) far++;
      }
      space=Math.min(space,o.distTo(aim.x,aim.z),Math.hypot(ox-aim.x,oz-aim.z));
    }
    // Only bypass a congested side or lead a genuinely progressive run.
    const overload=near-far;
    if ((overload<2 && (advance<11 || q.vx*p.attackSign<1.5)) ||
        space<7.5-2.4*quality || passingLaneQuality(p,p.x+dx*5/d,p.z+dz*5/d,them,.22)<.58) continue;
    const score=quality+.08*clamp(overload,-2,3)+.035*space+.012*advance+
      .17*style.distributor-.14*style.organiser-.22*style.carrier-
      .32*pressure-.48*plant-.005*d-1.04;
    if (score>best) { best=score; choice=q; }
  }
  return choice;
}
