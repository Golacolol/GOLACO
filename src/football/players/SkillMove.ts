import { clamp, normalize2, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import type { InputIntent } from "../controls/InputIntent";
import type { Player } from "./Player";

export type SkillKind = "feint" | "stepover" | "cut" | "drag" | "fakeShot";
export interface SkillMove {
  kind: SkillKind;
  age: number;
  duration: number;
  quality: number;
  foot: number;
  // Keep the original facing during the fake, even as the hips start turning.
  fx: number;
  fz: number;
  exitX: number;
  exitZ: number;
  automatic: boolean;
  exitTimed?: boolean;
  support?: {x:number;z:number;foot:number};
  roundSide?: number;
  cutTime?: number;
}

export function startSkill(p:Player, ball:Ball, x:number, z:number, pressure:number,
    automatic=false, fakeShot=false, rounding=false) {
  if (!p.hasBall || p.isGK || p.skillMove || p.skillCooldown>0 || p.firstTouchTimer>0 ||
      p.ballControlLockout>0 || p.kickTimer>0 || p.jumpTimer>0 || p.sliding || p.prone ||
      p.slideRecoverTimer>0 || p.stumble>0 || p.aerialFinish || p.bodyTouch ||
      Math.abs(p.shieldSide)>.16 || ball.y>.28 || p.speed>(rounding ? 7.6 : 5.3)) return;
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const dx=ball.x-p.x, dz=ball.z-p.z;
  const forward=dx*fx+dz*fz, across=dx*fz-dz*fx;
  if(forward<-.05 || forward>(rounding ? 1.15 : .92) || Math.abs(across)>.52) return;
  const still=Math.hypot(x,z)<.25;
  const dir=still ? {x:fx,z:fz} : normalize2(x,z);
  const side=dir.x*fz-dir.z*fx;
  const kind:SkillKind=fakeShot ? "fakeShot" : still ? "feint" :
    dir.x*fx+dir.z*fz<-.6 ? "drag" : Math.abs(side)>.54 ? "cut" : "stepover";
  const preferred=p.preferredFoot==="L"?-1:1;
  const foot=kind==="cut" ? -Math.sign(side) : Math.abs(across)>.13 ? Math.sign(across) : preferred;
  const a=p.attrs;
  const skill=stat01(.32*a.dribbling+.24*a.control+.2*(a.agility??a.pace)+
    .15*(a.balance??a.strength)+.09*a.composure);
  // A touch just taken or immediately due is easier to redirect than a ball mid-stride.
  const timing=p.speed<.8 ? 1 : 1-clamp(Math.min(p.touchAge,Math.max(0,p.touchTimer))/.19,0,1);
  const reach=Math.abs(forward-.43)+Math.abs(across-foot*.12);
  // Cutting back against the loaded leg costs more than rolling with it.
  const opposition=clamp(-(p.vx*dir.x+p.vz*dir.z)/4,0,1);
  const crossed=clamp(-across*side*2,0,1);
  const strain=(kind==="cut" || kind==="drag") ?
    (.2*opposition+.12*crossed)*(1.2-.8*stat01(a.balance??a.strength)) : 0;
  const quality=clamp(.22-strain+.73*skill+.13*timing-.27*reach-.18*(1-p.energy.value)
    -.24*pressure*(1.35-skill)-.07*Math.max(0,p.speed-3)
    -(foot!==preferred ? .16*(1-skill):0),0,1);
  const duration=({drag:.59,stepover:.46,cut:.37,feint:.35,fakeShot:.42})[kind]*(1.31-.48*quality);
  p.skillMove={kind,age:0,duration,quality,foot,fx,fz,exitX:dir.x,exitZ:dir.z,automatic};
  if (kind==="cut" || kind==="drag") {
    const lead=Math.min(.18,p.speed*duration*.14);
    p.skillMove.support={foot:-foot,x:p.x+fx*lead-fz*foot*.14,z:p.z+fz*lead+fx*foot*.14};
  }
  p.skillCooldown=duration+(automatic?2.1:.24)+.35*(1-quality);
  p.energy.spend(.005+.009*(1-skill));
  p.runningTouch=false;
  p.touchAge=Infinity;
  p.plant=undefined;
  return p.skillMove;
}

export function advanceSkill(p:Player,ball:Ball,dt:number,pressure:number,input?:InputIntent,marker?:Player) {
  p.skillCooldown=Math.max(0,p.skillCooldown-dt);
  const move=p.skillMove;
  if(move){
    move.age+=dt;
    if(move.age>=move.duration || p.stumble>0 || p.prone || p.sliding || p.ballControlLockout>0 ||
        p.windUp>0 || input?.attemptDive || Math.abs(p.shieldSide)>.25) {
      p.skillMove=undefined;
      p.touchTimer=0;
    } else if(move.roundSide && move.automatic) {
      const t=clamp((move.age/(move.cutTime ?? move.duration)-.52)/.48,0,1);
      const drive=clamp((move.age-(move.cutTime ?? move.duration))/.24,0,1);
      const angle=1.31-.94*t*t*(3-2*t)-.42*drive;
      move.exitX=p.attackSign*Math.cos(angle);
      move.exitZ=move.roundSide*Math.sin(angle);
    } else if(input && move.age<move.duration*.6 && Math.hypot(input.moveX,input.moveZ)>.28){
      const exit=normalize2(input.moveX,input.moveZ);
      // Judge the first decisive change only. Analogue jitter cannot farm a bonus.
      if(!move.exitTimed && (move.kind==="stepover" || move.kind==="feint" || move.kind==="fakeShot") &&
         exit.x*move.fx+exit.z*move.fz<.7){
        const phase=move.age/move.duration;
        const timing=clamp(1-Math.abs(phase-.36)/.23,0,1);
        const sellsDummy=(exit.x*move.fz-exit.z*move.fx)*move.foot<-.3;
        move.quality=clamp(move.quality-.12+timing*(sellsDummy?.22:.13),0,1);
        move.exitTimed=true;
      }
      move.exitX=exit.x;
      move.exitZ=exit.z;
    }
  }
  const previous=p.skillStick;
  p.skillStick=input?.jockey ? {x:input.moveX,z:input.moveZ} : undefined;
  if (p.skillCooldown>0 || p.windUp>0 || p.passWindUp>0) return;
  if(input){
    if(!input.jockey || input.attemptDive || input.shootHeld || input.passHeld) return;
    const {moveX:x,moveZ:z}=input;
    // A held Close button is a mode, not a repeating trick.
    if(previous && (Math.hypot(x,z)<.35 || previous.x*x+previous.z*z >
        .48*Math.hypot(x,z)*Math.hypot(previous.x,previous.z))) return;
    startSkill(p,ball,x,z,pressure);
  } else if(marker && p.attrs.dribbling>=76 && p.energy.value>.35 && p.speed>1 && p.speed<4.5){
    const dx=marker.x-p.x,dz=marker.z-p.z;
    const fx=Math.sin(p.facing),fz=Math.cos(p.facing);
    const gap=Math.hypot(dx,dz);
    if(gap<1.5 || gap>2.65 || dx*fx+dz*fz<.8*gap ||
       (p.vx-marker.vx)*dx+(p.vz-marker.vz)*dz<gap) return;
    const side=dx*fz-dz*fx>0?-1:1;
    startSkill(p,ball,fx+.86*side*fz,fz-.86*side*fx,pressure,true);
  }
}

/** The primary defender can shade towards the dummy without losing movement or tackle input. */
export function readDummy(d:Player,m:SkillMove) {
  const a=d.attrs;
  const read=stat01(.5*(a.defensiveAwareness??a.defending)+.3*(a.reactions??a.defending)+.2*a.composure);
  const phase=m.age/m.duration;
  const weight=Math.sin(Math.PI*clamp(phase/(.85-.32*read),0,1));
  return m.foot*weight*clamp(1.45*m.quality-1.15*read,0,1);
}
