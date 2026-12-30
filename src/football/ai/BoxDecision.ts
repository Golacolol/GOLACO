import { clamp, stat01 } from "../../core/math";
import { GOAL_WIDTH, PENALTY_AREA_LENGTH } from "../constants";
import type { Player } from "../players/Player";
import { bodyAlignment } from "../ball/BodyMechanics";
import { offsideDepthM } from "../rules/Offside";
import { boxTargetScore, clearCutback } from "./BoxMovement";
import { passingLaneQuality } from "./PassingLane";

/** Compare the goal visible now with the goal visible at pass reception.
 * Sample both corners as well as the centre. A defender on the centre
 * line alone does not rule out a finish across the keeper. */
function opening(p:Player,x:number,z:number,rivals:Player[],delay:number) {
  const dx=p.oppGoalX()-x, depth=Math.abs(dx), post=GOAL_WIDTH/2;
  const angle=Math.atan2(post-z,depth)-Math.atan2(-post-z,depth);
  let best=0;
  for(const aim of [-post+.6,0,post-.6]){
    const dz=aim-z, length=Math.hypot(dx,dz);
    let clear=1;
    for(const q of rivals){
      if(q.sentOff) continue;
      const time=Math.min(.65,delay+.14);
      const rx=q.x+q.vx*time-x, rz=q.z+q.vz*time-z;
      const along=(rx*dx+rz*dz)/(length*length);
      if(along<=0 || along>1) continue;
      const gap=Math.abs(rx*dz-rz*dx)/length;
      clear=Math.min(clear,clamp((gap-(q.isGK ? .85 : .45))/(q.isGK ? 1.9 : .8),0,1));
    }
    best=Math.max(best,clear);
  }
  return .46*best+.36*clamp(angle/.85,0,1)+.18*stat01(p.attrs.finishing);
}

/** Only interrupt the normal carry/finish when the next shot is clearly
 * better and the runner can receive before the keeper or cover arrives. */
export function betterBoxPass(p:Player,team:Player[],rivals:Player[],forbidden:string[],
    ballX:number,age:number,pressure:number,ballZ=p.z) {
  const dir=p.attackSign, depth=(p.oppGoalX()-p.x)*dir;
  const read=stat01(.6*p.attrs.vision+.4*p.attrs.passing);
  const readTime=.38-.24*read;
  if(depth<=0 || depth>PENALTY_AREA_LENGTH || Math.abs(p.z)>18 || p.isGK ||
      p.firstTouchTimer>.09 || p.kickTimer || p.stumble || p.bodyTouch || p.skillMove ||
      pressure>.82 || age<readTime-.1) return;
  const shot=opening(p,p.x,p.z,rivals,0);
  if(shot>.8 && Math.abs(p.z)<4 && pressure<.45) return;
  let best=shot+.14-.09*read-.12*pressure, choice;
  for(const q of team){
    if(q===p || q.isGK || q.sentOff || q.prone || q.sliding || q.getUpTimer || q.slideRecoverTimer ||
       q.stumble || forbidden.includes(q.id) || Math.abs(q.z)>10 || p.distTo(q.x,q.z)>20 ||
       offsideDepthM(q,ballX,rivals)>1e-6) continue;
    const {meet,space}=boxTargetScore(p,q,rivals,false);
    const dx=meet.x-p.x, dz=meet.z-p.z, back=-dx*dir;
    if(space<1.9 || Math.abs(dz)<3 || Math.abs(meet.z)>7 || back< -2.5 ||
       back>(Math.abs(p.z)>7 ? 9 : 4) || depth+back>16.5 || depth+back<2 ||
       bodyAlignment(p.facing,dx,dz)<.46-.2*read) continue;
    const lane=passingLaneQuality(p,meet.x,meet.z,rivals,meet.time);
    if(lane<.77-.2*read) continue;
    const pullback=back>2 && Math.abs(p.z)>7;
    if(pullback && !clearCutback({x:ballX,z:ballZ},meet,rivals)) continue;
    // A settled winger can play into a clear run before taking another touch.
    if(age<readTime && !(pullback && q.vx*dir>2 && space>3 && lane>.85 &&
        pressure<.5 && !p.firstTouchTimer && bodyAlignment(p.facing,dx,dz)>.45)) continue;
    // Intersect the rolling ball and the keeper in relative motion.
    const keeper=rivals.find(o=>o.isGK && !o.sentOff);
    if(keeper && !pullback){
      const vx=dx-keeper.vx*meet.time,vz=dz-keeper.vz*meet.time;
      const t=clamp(((keeper.x-p.x)*vx+(keeper.z-p.z)*vz)/(vx*vx+vz*vz||1),0,1);
      if(keeper.distTo(p.x+t*vx,p.z+t*vz)<2.1) continue;
    }
    const value=opening(q,meet.x,meet.z,rivals,meet.time)-.16*(1-lane)-.07*meet.time-
      .06*Math.max(0,3-space);
    if(value>best){best=value;choice={runner:q,meet};}
  }
  return choice;
}
