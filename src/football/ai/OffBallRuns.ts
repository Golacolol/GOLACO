import { clamp } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";

export interface SupportRun {
  carrierId: string;
  kind: "check" | "beyond" | "overlap" | "underlap";
  x: number;
  z: number;
  remaining: number;
}

// Score both the receiving pocket and the route to it. Avoid sending two
// teammates to the same pass, even when the nearest defender is far away.
function space(from:Player, runner:Player, x:number, z:number, us:Player[], them:Player[]) {
  let gap = 8;
  for (const p of them) {
    if (p.sentOff) continue;
    gap = Math.min(gap, Math.hypot(x-p.x-p.vx*.5,z-p.z-p.vz*.5));
  }
  if (gap<2.5 || us.some(p=>p!==from && p!==runner && !p.sentOff && p.distTo(x,z)<4)) return -Infinity;
  const lane = passingLaneQuality(from,x,z,them,.45);
  if (lane<.12) return -Infinity;
  return gap + 4*lane - runner.distTo(x,z)*.21;
}

/** Hold a choice across strides. Reconsider on a change of possession,
 * a blocked destination, or the end of the short burst. */
export function coordinateRuns(us:Player[], them:Player[], carrier:Player|null, skipped:Set<string>,
    line:number, dt:number) {
  let active = false;
  for (const p of us) {
    if (p!==carrier) p.runScan = 0;
    const run=p.supportRun;
    if (!run) continue;
    if (run.carrierId!==carrier?.id || p.sentOff || p.sliding || skipped.has(p.id) ||
        (run.remaining-=dt)<=0 || them.some(o=>!o.sentOff && o.distTo(run.x,run.z)<1.5)) {
      p.supportRun=null;
    } else active=true;
  }
  if (!carrier || carrier.isGK || active || (carrier.runScan-=dt)>0) return;
  carrier.runScan=.28;
  const dir=carrier.attackSign, depth=carrier.x*dir;
  if (depth < -12 || depth>34 || line<depth+5) return;
  const ready = (p:Player)=>p!==carrier && !p.sentOff && !p.celebrating && !p.sliding &&
    p.slideRecoverTimer<=0 && !skipped.has(p.id) && !p.followPass && p.giveAndGoTimer<=.3 &&
    p.energy.value>.3 && p.x*dir<=line+.2;
  const maxDepth=Math.min(line-1.4,HALF_LENGTH-5);
  let best=1.5;
  let runner:Player|undefined, lane=0;
  const setRun=(p:Player,kind:SupportRun["kind"],tx:number,z:number)=>{
    p.supportRun={carrierId:carrier.id,kind,x:tx,z,remaining:1.9};
  };
  if (Math.abs(carrier.z)>=15) {
    const side=Math.sign(carrier.z);
    const x=dir*Math.min(maxDepth,depth+14);
    for (const p of us) {
      if (!ready(p) || classifyFootballRole(p)!=="FB" || p.z*side<8 ||
          p.distTo(carrier.x,carrier.z)>17 || (x-p.x)*dir<4) continue;
      for (const z of [carrier.z+side*6,carrier.z-side*8]) {
        if (Math.abs(z)>HALF_WIDTH-2.5) continue;
        const score=space(carrier,p,x,z,us,them);
        if (score>best) { best=score; runner=p; lane=z; }
      }
    }
    if (runner) setRun(runner,Math.abs(lane)>Math.abs(carrier.z)?"overlap":"underlap",x,lane);
    return;
  }
  // A tightly marked nine checks towards the ball. Only vacate the
  // front line when a midfielder can attack the other shoulder.
  const nine=us.find(p=>ready(p) && classifyFootballRole(p)==="CF" &&
    (p.x-carrier.x)*dir>9 && (p.x-carrier.x)*dir<23 && Math.abs(p.z)<12 &&
    them.some(o=>!o.sentOff && o.distTo(p.x,p.z)<3.6));
  if (!nine || line-depth<10) return;
  const x=dir*Math.min(maxDepth,nine.x*dir+4);
  if ((x-nine.x)*dir < -2) return;
  for (const p of us) {
    if (!ready(p) || !["CM","AM"].includes(classifyFootballRole(p)) ||
        p.distTo(nine.x,nine.z)>17 || (nine.x-p.x)*dir<2) continue;
    for (const z of [nine.z-6,nine.z+6]) {
      const score=space(carrier,p,x,z,us,them) + (p.attrs.attackingAwareness ?? p.attrs.finishing)*.015;
      if (score>best) { best=score; runner=p; lane=z; }
    }
  }
  if (!runner) return;
  const checkX=nine.x-dir*4.5, checkZ=nine.z+Math.sign(nine.z-lane)*2.5;
  if (space(carrier,nine,checkX,checkZ,us,them)<1) return;
  setRun(nine,"check",checkX,checkZ);
  setRun(runner,"beyond",x,lane);
}

export function runTarget(p:Player, line:number) {
  const run=p.supportRun!;
  const buffer=1+clamp(p.vx*p.attackSign*.23,0,1.8);
  return {x:p.attackSign*Math.min(run.x*p.attackSign,line-buffer),z:run.z};
}
