import { clamp, stat01 } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { offsideDepthM } from "../rules/Offside";
import { passingLaneQuality } from "./PassingAI";

export type ReleaseKind="roll"|"throw"|"punt";
export interface KeeperRelease {
  kind:ReleaseKind;
  targetId?:string;
  x:number;
  z:number;
  counter:boolean;
  halfway:boolean;
  age:number;
  duration:number;
}

export function distributionRead(k:Player) {
  const a=k.attrs;
  return stat01(.42*a.vision+.3*(a.reactions ?? a.composure)+.28*a.composure)*(.8+.2*k.energy.value);
}

export function releaseQuality(k:Player,kind:ReleaseKind) {
  const a=k.attrs;
  const skill=kind==="punt" ? .65*(a.gkKicking ?? a.longPassing)+.35*a.longPassing
    : .54*(a.gkHandling ?? a.control)+.46*a.passing;
  return .77*stat01(skill)+.23*distributionRead(k);
}

export function releaseTime(k:Player,kind:ReleaseKind,turn:number) {
  const skill=releaseQuality(k,kind);
  return (kind==="roll" ? .19 : kind==="throw" ? .31 : .46)
    * (1.23-.34*skill)+.12*clamp(turn/Math.PI,0,1);
}

export function throwRange(k:Player) {
  return 19+6*stat01(k.attrs.strength)+6*releaseQuality(k,"throw");
}

// An early break needs opponents caught upfield, a safe route and a receiver
// who can turn upfield. Leave centre-backs available for the normal build-up.
export function counterOutlet(k:Player,mates:Player[],opponents:Player[],skip:string[]) {
  const dir=k.attackSign;
  const read=distributionRead(k);
  if (opponents.filter(p=>!p.sentOff && !p.isGK && p.x*dir<-14).length<3) return;
  let best:Player|undefined;
  let bestScore=-Infinity;
  for(const p of mates) {
    if(p.isGK || p.sentOff || p.sliding || p.prone || p.slot.includes("CB") ||
        p.slideRecoverTimer || p.kickTimer || p.energy.value<.24 || skip.includes(p.id)) continue;
    const progress=(p.x-k.x)*dir;
    const dist=k.distTo(p.x,p.z);
    const run=p.vx*dir;
    if(progress<9 || dist>Math.min(29+22*read,30+20*stat01(k.attrs.gkKicking ?? k.attrs.longPassing)) ||
       run<-.8 || (run<1.4 && Math.abs(p.z)<9) || offsideDepthM(p,k.x,opponents)>0) continue;
    const aim=breakAim(k,p,dist>throwRange(k) ? "punt" : "throw");
    if (passingLaneQuality(k,aim.x,aim.z,opponents,.55)<.63) continue;
    let space=12;
    for(const o of opponents) {
      if(o.sentOff || o.isGK) continue;
      space=Math.min(space,p.distTo(o.x,o.z),Math.hypot(aim.x-o.x-.65*o.vx,aim.z-o.z-.65*o.vz));
    }
    if(space<5.7-2*read) continue;
    const timing=stat01(p.attrs.attackingAwareness ?? p.attrs.reactions ?? p.attrs.composure);
    const score=.3*space+.09*progress+.32*run+timing+Math.sin(p.facing)*dir+
      stat01(p.attrs.pace)+(p.id===k.counterRunnerId ? 1.4 : 0);
    if(score>bestScore) { bestScore=score; best=p; }
  }
  return best;
}

export function breakAim(k:Player,p:Player,kind:ReleaseKind) {
  const quality=releaseQuality(k,kind);
  const lead=clamp(p.vx*k.attackSign,1,8)*(kind==="punt" ? 1.22 : kind==="throw" ? .76 : .48);
  return {
    x:clamp(p.x+k.attackSign*(.6+lead*(.46+.54*quality)),4-HALF_LENGTH,HALF_LENGTH-4),
    z:clamp(p.z+p.vz*.38,4-HALF_WIDTH,HALF_WIDTH-4),
  };
}

// Local coordinates relative to the keeper's facing direction. The punt
// leaves the gloves first and falls under gravity to the swinging boot.
export function distributionBall(r:KeeperRelease) {
  const t=clamp(r.age/r.duration,0,1);
  const load=Math.sin(Math.PI*t);
  const swing=t*t*(3-2*t);
  if(r.kind==="punt") {
    const drop=clamp(1-(r.duration-r.age)/.34,0,1);
    return {forward:.32+.35*swing,side:.12*swing,y:1.08-.8*drop*drop};
  }
  if(r.kind==="roll") return {forward:.32-.56*load+.21*swing,side:.32*swing,y:1.08-.83*swing};
  return {forward:.32-.75*load+.1*swing,side:.3*swing,y:1.08+.6*swing+.28*load};
}

// Decide once per catch. A side chasing a late goal cannot afford to regroup.
export function regroupTime(keeper:Player, mates:Player[], length:number, margin:number, progress:number, sample:number) {
  if (margin<0 && progress>.72) return 0;
  const deep=mates.filter(p=>!p.isGK && !p.sentOff && p.x*keeper.attackSign<-.49*length).length;
  const packed=deep>=Math.ceil((mates.length-1)*.5);
  const protect=margin>0 && progress>.76;
  if(sample >= (protect ? .82 : packed ? .66 : .35)) return 0;
  return 2.55+(packed ? .55 : 0)+(protect ? .55 : 0)+sample*.85;
}
