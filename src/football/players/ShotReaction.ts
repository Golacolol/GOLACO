import type { Player } from "./Player";

export type ShotReaction = { kind:"wide"|"saved"|"penalty"|"ignored"; age:number; side:number };

// Judge the option at release, before defenders retreat or a restart changes positions.
export function openAlternative(shooter:Player, mates:Player[], defenders:Player[], goalX:number) {
  let best:Player|undefined, gain=2;
  for (const p of mates) {
    if (p===shooter || p.isGK || p.sentOff || p.prone || p.sliding || p.distTo(goalX,0)>17) continue;
    const dx=p.x-shooter.x, dz=p.z-shooter.z, d2=dx*dx+dz*dz;
    if (d2<16 || d2>400 || dx*shooter.attackSign>0) continue;
    const improvement=shooter.distTo(goalX,0)-p.distTo(goalX,0);
    if (improvement<=gain || defenders.some(o=>{
      if(o.sentOff) return false;
      const t=Math.max(0,Math.min(1,((o.x-shooter.x)*dx+(o.z-shooter.z)*dz)/d2));
      return p.distTo(o.x,o.z)<2.8 || o.distTo(shooter.x+t*dx,shooter.z+t*dz)<1.15;
    })) continue;
    best=p;
    gain=improvement;
  }
  return best;
}

export function react(p:Player,kind:ShotReaction["kind"],towardsZ:number) {
  if(p.sentOff || p.isGK || p.prone || p.sliding) return;
  p.shotReaction={kind, age:0, side:Math.sign(towardsZ-p.z)||p.attackSign};
}

export function advanceReaction(p:Player,dt:number) {
  const r=p.shotReaction;
  if(!r) return;
  r.age+=dt;
  if(p.hasBall || p.sentOff || p.prone || p.celebrating || p.sliding || p.foulReaction ||
     r.age>=(r.kind==="penalty" ? 1.95 : 1.45)) p.shotReaction=undefined;
}
