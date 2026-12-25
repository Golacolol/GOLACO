import { clamp, normalize2, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import type { Ball } from "../ball/Ball";
import { startSkill } from "../players/SkillMove";

/** A single plant, outside touch and acceleration. The keeper remains free
 * to claim the ball throughout. Manual input always owns the exit side. */
export function roundKeeper(p:Player, ball:Ball, keeper:Player, opponents:Player[],
    pressure:number, stick?:{moveX:number;moveZ:number}) {
  if (!p.hasBall || p.skillMove || p.skillCooldown>0 || keeper.keeperGrounded || keeper.sentOff ||
      p.windUp>0 || p.passWindUp>0 || p.energy.value<.15) return;
  const dir=p.attackSign;
  const depth=(p.oppGoalX()-p.x)*dir;
  const gap=(keeper.x-p.x)*dir;
  const offset=keeper.z-p.z;
  if(depth>17 || depth-gap<2.35 || gap<2.25 || gap>5.6 || Math.abs(offset)>2 ||
      Math.abs(p.z)>8 || Math.sin(p.facing)*dir<.56) return;
  const a=p.attrs;
  const touch=stat01(.32*a.dribbling+.22*a.control+.17*(a.agility??a.pace)+
    .14*(a.acceleration??a.pace)+.15*a.composure);
  const closing=clamp((p.vx-keeper.vx)*dir,0,12);
  const timing=clamp(1-Math.abs(gap-(3.25+.16*closing))/2.15,0,1);
  const read=stat01(.6*a.vision+.4*(a.reactions??a.composure));
  const predicted=offset+keeper.vz*(.13+.23*read);
  let side:number;
  if(stick){
    if(Math.abs(stick.moveZ)<.45 || stick.moveX*dir<-.15) return;
    side=Math.sign(stick.moveZ);
  }else{
    // Prefer the finish if the keeper has already left an open shooting lane.
    if(touch<.66 || pressure>.58 || timing<.48 || closing<1.1 ||
       Math.abs(predicted+p.z*gap/depth)>1.35 || depth-gap<3.4) return;
    const score=(s:number)=>{
      const z=p.z+s*2.8;
      let space=4;
      for(const d of opponents){
        if(d.isGK || d.sentOff || d.prone) continue;
        space=Math.min(space,Math.hypot(p.x+dir*2.35-d.x-d.vx*.42,z-d.z-d.vz*.42));
      }
      if(space<1.85 || Math.abs(z)>8.5) return -Infinity;
      return .48*space-s*predicted-.21*Math.abs(z)+.11*s*p.vz;
    };
    const left=score(-1),right=score(1);
    if(Math.max(left,right)<.22) return;
    side=left===right ? (p.preferredFoot==="L" ? dir : -dir) : right>left ? 1 : -1;
  }
  const move=startSkill(p,ball,dir*.42,side,pressure,!stick,"roundKeeper");
  if(!move) return;
  move.roundSide=side;
  move.foot=dir*side;
  move.quality=clamp(.62*move.quality+.24*touch+.14*timing-.18*(1-timing)
    -.13*clamp(side*predicted,0,1),0,1);
  // Leave time to get the hips past the keeper before turning back in.
  move.duration=.85-.14*move.quality;
  if(!stick) {
    move.cutTime=1.04-.14*move.quality;
    move.duration=move.cutTime+clamp((gap-1.9)/5.6,.1,.55);
  }
  move.kind="cut";
  p.skillCooldown=move.duration+(stick ? .52 : 2.1);
  if(stick) {
    const exit=normalize2(stick.moveX,stick.moveZ);
    move.exitX=exit.x;
    move.exitZ=exit.z;
  }
  return move;
}

/** Threat from the keeper is separate from pressure by outfield markers.
 * A settled touch after beating him leaves an open goal. */
export function finishPressure(p:Player,keeper:Player,ball:Ball,alignment:number) {
  const dir=p.attackSign;
  const depth=(p.oppGoalX()-p.x)*dir;
  const ahead=(keeper.x-p.x)*dir;
  if (depth>18 || depth<=0 || ahead<=0 || keeper.sentOff || keeper.keeperGrounded) return 0;
  const closing=clamp(-keeper.vx*dir/6,0,1);
  const distance=Math.hypot(ahead,keeper.z-p.z+.14*keeper.vz);
  const threat=clamp((7+closing*1.6-distance)/5.8,0,1);
  const a=p.attrs;
  const calm=stat01(.44*a.composure+.28*a.finishing+.16*(a.balance??a.strength)+.12*a.control);
  const reach=clamp((p.distTo(ball.x,ball.z)-.62)/.76,0,1);
  const moving=clamp(Math.abs(p.vz)/5,0,1);
  const rushed=clamp(.45*reach+.32*(1-alignment)+.23*moving+.28*p.firstTouchTimer,0,1);
  return threat*clamp(.88-.78*calm+.18*closing+.6*rushed+.16*(1-p.energy.value),0,1);
}
