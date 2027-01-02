import {clamp} from "../../core/math";
import {finishingPoise} from "../ai/Finishing";
import type {Player} from "../players/Player";

type Point={x:number;z:number};

// Football's near/far/late lanes, measured from the smaller goal line.
// Keep a defender behind the ball and let the central midfielder arrive last.
export function runLane(p:Player,carrier:Player,depth:number,end:number) {
  const dir=p.attackSign, flank=Math.sign(carrier.z)||dir;
  const wide=Math.abs(carrier.z)>8;
  const reach=clamp((depth+5)/19,0,1);
  const side=p.slot.startsWith("L")?-dir:p.slot.startsWith("R")?dir:0;
  if(p.slot.endsWith("ST")){
    const lane=side || (wide ? flank : -flank);
    return {x:dir*Math.min(end-5,depth+14),z:lane*(wide?3:4.5)};
  }
  if(!p.slot.endsWith("M"))return;
  if(side && side!==flank && !p.slot.endsWith("CM")) {
    const tuck=clamp((depth+2)/16,0,1);
    return {x:dir*Math.min(end-6,depth+9),z:side*(14-9*tuck)};
  }
  if(!side || (p.slot.endsWith("CM") && side!==flank)){
    return {x:dir*Math.min(end-10,depth-2+7*reach),z:-flank*1.2};
  }
  return {x:dir*Math.min(end-4,depth+11),z:side*14};
}

// Compare the defender's projected position with the ball at the same
// fraction of its flight. A marker behind the passer cannot block the lane.
export function clearance(from:Point,to:Point,opponents:Player[],time:number) {
  const dx=to.x-from.x,dz=to.z-from.z;
  let gap=10;
  for(const r of opponents) {
    const t=((r.x-from.x)*dx+(r.z-from.z)*dz)/(dx*dx+dz*dz||1);
    if(t<.06 || t>1.1)continue;
    const lead=Math.min(.32,time*t);
    gap=Math.min(gap,Math.hypot(r.x+r.vx*lead-from.x-t*dx,r.z+r.vz*lead-from.z-t*dz));
  }
  return gap;
}

// On the small pitch, one stride can take a dribbler past the closest
// chaser. Hand over to a goal-side defender without moving a manual player.
export function stopDribble(team:Player[],carrier:Player,end:number) {
  const dir=carrier.attackSign;
  if (carrier.isGK || carrier.x*dir<end-17 || carrier.vx*dir<3 || Math.abs(carrier.z)>15) return;
  const x=dir*Math.min(end-1,carrier.x*dir+.21*carrier.vx*dir+.75);
  const z=carrier.z+.21*carrier.vz-clamp(carrier.z*.07,-.7,.7);
  let best=7, player:Player|undefined;
  for (const p of team) {
    if (p.isGK || p.sliding || p.slideRecoverTimer || p.kickTimer || p.sentOff || (p.x-carrier.x)*dir<-.4) continue;
    const cost=Math.hypot(x-p.x-.15*p.vx,z-p.z-.15*p.vz);
    if (cost<best) {best=cost;player=p;}
  }
  if (player) return {player,x,z};
}

export function attackingPass(p:Player,team:Player[],opponents:Player[],end:number,hold=Infinity) {
  const dir=p.attackSign, depth=p.x*dir;
  const wide=depth>end-12 && Math.abs(p.z)>8;
  let best:{q:Player;point:Point;power:number;through:boolean;score:number}|undefined;
  for(const q of team){
    if(q===p || q.isGK || q.sliding)continue;
    const advance=(q.x-p.x)*dir, distance=p.distTo(q.x,q.z);
    const cut=wide && advance<0 && q.x*dir>end-12 && Math.abs(q.z)<6;
    // Let an alert carrier release a fast break before the usual pass
    // delay. A checking runner and a cutback still need the normal beat.
    const speed=q.vx*dir;
    if (hold<=.32 && (cut || hold<.32-.14*clamp(p.attrs.vision/100,0,1) ||
        speed<5 || Math.sin(p.facing)*dir<.4)) continue;
    if(!cut && (depth< -7 || depth>end-17 || advance<6 || q.vx*dir<3.5 || distance>17 || Math.abs(q.z)>11))continue;
    const time=distance/22;
    const point={
      x:dir*Math.min(end-4,q.x*dir+(cut?q.vx*dir*time:clamp((speed+.5*(9-speed))*time,2,6))),
      z:q.z+q.vz*time,
    };
    if(cut){
      point.x=dir*clamp(point.x*dir,end-12,depth-.1);
      point.z=clamp(point.z,-5.8,5.8);
    }
    if(!cut && (point.x*dir<end-22 || point.x*dir<q.x*dir+1.5 || Math.abs(point.z)>10))continue;
    const space=Math.min(...opponents.map(r=>Math.min(r.distTo(point.x,point.z),
      r.distTo(point.x-r.vx*Math.min(time,.36),point.z-r.vz*Math.min(time,.36)))));
    const lane=clearance(p,point,opponents,time);
    if(space<(cut?2.2:3.1) || lane<(cut?1.4:2.15))continue;
    const score=Math.min(5,space)+Math.min(4,lane)+point.x*dir*.26-Math.abs(point.z)*.35;
    if(!best || score>best.score)best={q,point,power:clamp(distance/24,.3,.85),through:!cut,score};
  }
  return best;
}

// Keep Arcade's snap release. Choose the less covered post, then vary
// accuracy using Football's balance, pressure and composure model.
export function placeShot(p:Player,opponents:Player[],end:number,variation:number) {
  const dir=p.attackSign, keeper=opponents[0];
  const distance=end-p.x*dir;
  const pressure=clamp(1-Math.min(...opponents.map(r=>r.distTo(p.x,p.z)))/4,0,1);
  const alignment=Math.cos(p.facing-Math.atan2(dir*distance,-p.z));
  const poise=finishingPoise(p,alignment,pressure,Math.abs(p.z)/12);
  const post=(side:number)=>{
    const z=side*2.8;
    const gap=clearance(p,{x:end*dir,z},opponents.slice(1),distance/33);
    return Math.min(gap,3)+Math.abs(z-keeper.z-keeper.vz*.1)-.11*Math.abs(z-p.z);
  };
  const side=post(1)>post(-1)?1:-1;
  const skill=clamp((p.attrs.finishing+p.attrs.composure-120)/60,0,1);
  return side*(.49+.20*skill)+variation*poise*(.41-.19*skill);
}
