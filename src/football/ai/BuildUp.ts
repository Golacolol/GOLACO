import { clamp, stat01 } from "../../core/math";
import { bodyAlignment } from "../ball/BodyMechanics";
import type { Player } from "../players/Player";
import { offsideDepthM } from "../rules/Offside";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";

function awareness(p: Player) {
  const a = p.attrs;
  return stat01(.35*a.vision + .25*a.composure + .2*(a.reactions ?? a.control)
    + .2*(a.defensiveAwareness ?? a.defending));
}

function room(x: number, z: number, opponents: Player[], time: number) {
  let space = 9;
  for (const o of opponents) {
    if (o.sentOff || o.prone) continue;
    space = Math.min(space, o.distTo(x,z), o.distTo(x-o.vx*time,z-o.vz*time));
  }
  return space;
}

// Assign lanes from formation order, not live positions. Two centre backs
// split, while the middle of a three stays slightly deeper as insurance.
export function buildUpShape(owner: Player, us: Player[], opponents: Player[]) {
  const dir = owner.attackSign, depth = owner.x*dir;
  if (depth >= -17) return;
  const available = us.filter(p => !p.sentOff && !p.prone && !p.isGK);
  const backs = available.filter(p => classifyFootballRole(p)==="CB")
    .sort((a,b) => a.anchorZ-b.anchorZ);
  const midfield = available.filter(p => ["DM","CM"].includes(classifyFootballRole(p)))
    .sort((a,b) => Number(b.slot.includes("DM"))-Number(a.slot.includes("DM")) ||
      (a.anchorX-b.anchorX)*dir || Math.abs(a.anchorZ)-Math.abs(b.anchorZ));
  const pivot = midfield[0];
  const offers = new Map<Player,{x:number;z:number;read:number}>();
  for (const p of available) {
    if (p===owner || p.id===owner.counterRunnerId) continue;
    const role = classifyFootballRole(p);
    const side = Math.sign(p.anchorZ || p.z || dir);
    let depthTarget: number, width: number;
    if (role==="CB") {
      const lane = backs.length===1 ? 0 : 2*backs.indexOf(p)/(backs.length-1)-1;
      depthTarget = owner.isGK ? Math.max(-38,depth+8) : Math.max(-41,depth-4);
      width = lane*(backs.length>2 ? 15 : 11);
      if (lane===0) depthTarget-=2;
    } else if (role==="FB") {
      depthTarget = Math.max(-29,depth+(owner.isGK ? 17 : 9));
      width = side*25;
    } else if (p===pivot) {
      depthTarget = Math.max(-26,depth+(owner.isGK ? 21 : 11));
      width = clamp(owner.z*.4,-9,9);
    } else continue;

    const read = awareness(p);
    let best = -Infinity;
    // Step diagonally out of a cover shadow. Penalise crossing another
    // outlet's lane and switching direction for marginal gains.
    for (const step of [0,1,-1]) {
      const z = clamp(width + step*(3+3*read),-29,29);
      const x = dir*clamp(depthTarget + step*side*2,-43,-5);
      const d = owner.distTo(x,z);
      const lane = passingLaneQuality(owner,x,z,opponents,.55*read);
      const space = room(x,z,opponents,.6*read);
      let score = read*(5*lane+.62*space) - .09*p.distTo(x,z) - Math.abs(step)*1.15
        - Math.max(0,8-d)*2;
      for (const [mate,q] of offers) if (mate!==p) score -= Math.max(0,8-Math.hypot(x-q.x,z-q.z));
      if (score>best) {
        best=score;
        offers.set(p,{x,z,read});
      }
    }
  }
  return offers;
}

// Receive half-turned towards the ball and the upfield passing lane.
export function openBody(p: Player, owner: Player, read: number) {
  const distance = Math.max(1,p.distTo(owner.x,owner.z));
  const dz = (owner.z-p.z)/distance;
  return {dirX:(owner.x-p.x)/distance+p.attackSign*(.45+.5*read),
    dirZ:Math.abs(dz)<.25 ? .35*Math.sign(dz || -p.anchorZ || 1) : dz, priority:55};
}

export function pressExit(p: Player, us: Player[], opponents: Player[], forbidden: string[], age: number) {
  if (p.isGK || p.x*p.attackSign >= -17 || p.prone || p.skillMove) return;
  const read = awareness(p);
  const nearest = room(p.x,p.z,opponents,.22+.38*read);
  if (nearest>3.4+2*read) return;
  const a = p.attrs;
  let best = -Infinity, exit: {target:Player;long:boolean} | undefined;
  for (const q of us) {
    if (q===p || q.isGK || q.sentOff || q.prone || forbidden.includes(q.id)) continue;
    const d = p.distTo(q.x,q.z), advance = (q.x-p.x)*p.attackSign;
    const long = d>22;
    if (d<5 || advance < -8 || (long && advance<12) || d>26+.19*a.longPassing ||
        offsideDepthM(q,p.x,opponents)>0) continue;
    const alignment = bodyAlignment(p.facing,q.x-p.x,q.z-p.z);
    const skill = stat01(long ? a.longPassing : a.passing);
    const ready = .52-.26*read-.12*skill+.36*(1-alignment)+(long ? .19 : 0);
    if (age<ready || alignment<.24 || (advance<0 && Math.abs(q.z)<8)) continue;
    const space = room(q.x,q.z,opponents,Math.min(.85,d/16));
    if (space < 4.5-1.45*stat01(q.attrs.control)+(long ? 1 : 0)) continue;
    const lane = passingLaneQuality(p,q.x,q.z,opponents,.25+.5*read);
    // A loft can bypass midfield traffic, but not a block at the boot.
    if (long ? passingLaneQuality(p,p.x+(q.x-p.x)*4/d,p.z+(q.z-p.z)*4/d,opponents,.2)<.5
             : lane<.9-.26*skill) continue;
    const score = .48*space + 2*alignment + 2*lane + read*advance*.1 - .08*d
      + stat01(q.attrs.composure) + skill - (long ? 2 : 0);
    if (score>best) {
      best=score;
      exit={target:q,long};
    }
  }
  return exit;
}
