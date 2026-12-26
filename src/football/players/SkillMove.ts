import { clamp, normalize2, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import type { InputIntent } from "../controls/InputIntent";
import type { Player } from "./Player";

export type SkillKind = "feint" | "stepover" | "cut" | "drag" | "hook" | "fakeShot";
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
  turn?: {brake:number; drive:number; disguise:number; timing:number};
  transfer?: number;
  entry?: {forward:number; across:number};
  support?: {x:number;z:number;foot:number};
  roundSide?: number;
  cutTime?: number;
}

// Use the same weight transfer for the boot, ball and defender's read.
// A loaded striking foot needs an extra step before it can play the ball.
export function skillPhase(m:SkillMove) {
  const t=clamp(m.age/(m.cutTime ?? m.duration),0,1);
  const shift=m.roundSide ? 0 : m.transfer ?? 0;
  return t<=.36+shift ? t*.36/(.36+shift) : .36+(t-.36-shift)*.64/(.64-shift);
}

const contacts:Record<SkillKind,number>={drag:.16,hook:.31,cut:.26,feint:.43,fakeShot:.43,stepover:.48};
export function skillContact(m:SkillMove) {
  return m.roundSide ? .09 : contacts[m.kind];
}

/** Progress from the actual redirecting touch to the first running step. */
export function exitProgress(m:SkillMove, phase=skillPhase(m)) {
  const contact=skillContact(m);
  return clamp((phase-contact)/(.92-contact),0,1);
}

export function exitDrive(m:SkillMove) {
  if (!m.turn) return 0;
  const lateral=m.exitX*m.fz-m.exitZ*m.fx;
  const reversal=Math.max(0,-m.exitX*m.fx-m.exitZ*m.fz);
  const open=1-.24*reversal-.12*Math.abs(lateral);
  return m.turn.drive*m.quality*open*(.55+.45*m.turn.timing);
}

export function startSkill(p:Player, ball:Ball, x:number, z:number, pressure:number,
    automatic=false, action?:"fakeShot"|"roundKeeper"|"stepover"|"feint") {
  const rounding=action==="roundKeeper", sellStep=action==="stepover";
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
  const kind:SkillKind=action==="fakeShot" ? "fakeShot" : sellStep ? "stepover" : still || action==="feint" ? "feint" :
    dir.x*fx+dir.z*fz<-.6 ? (Math.abs(side)>.34 ? "hook" : "drag") : Math.abs(side)>.54 ? "cut" : "stepover";
  const preferred=p.preferredFoot==="L"?-1:1;
  const plant=p.plant??p.stride.support;
  const foot=kind==="hook" ? Math.sign(side) : kind==="cut" || sellStep || action==="feint" ? -Math.sign(side || -preferred) : Math.abs(across)>.13 ? Math.sign(across) : preferred;
  const a=p.attrs;
  const skill=stat01(.32*a.dribbling+.24*a.control+.2*(a.agility??a.pace)+
    .15*(a.balance??a.strength)+.09*a.composure);
  // A touch just taken or immediately due is easier to redirect than a ball mid-stride.
  const timing=p.speed<.8 ? 1 : 1-clamp(Math.min(p.touchAge,Math.max(0,p.touchTimer))/.19,0,1);
  const reach=Math.abs(forward-.43)+Math.abs(across-foot*.12);
  // Cutting back against the loaded leg costs more than rolling with it.
  const opposition=clamp(-(p.vx*dir.x+p.vz*dir.z)/4,0,1);
  const crossed=clamp(-across*side*2,0,1);
  const balance=stat01(a.balance??a.strength);
  const agility=stat01(a.agility??a.pace);
  const loaded=plant?.foot===foot ? plant.load : 0;
  const closed=clamp((1-dir.x*fx-dir.z*fz)*.5,0,1);
  const rush=clamp(p.speed/5,0,1)*closed;
  const transfer=rounding ? 0 : (.11*loaded+.065*rush+.05*(1-timing))*(1.35-.7*agility);
  const strain=(kind==="cut" || kind==="drag" || kind==="hook") ?
    (.2*opposition+.12*crossed)*(1.2-.8*stat01(a.balance??a.strength)) : 0;
  const quality=clamp(.22-strain-transfer*(1.05-.6*balance)+.73*skill+.13*timing-.27*reach-.18*(1-p.energy.value)
    -.24*pressure*(1.35-skill)-.07*Math.max(0,p.speed-3)
    -(foot!==preferred ? .16*(1-skill):0),0,1);
  const duration=({drag:.59,hook:.53,stepover:.46,cut:.37,feint:.35,fakeShot:.42})[kind]*(1.31-.48*quality+.64*transfer);
  p.skillMove={kind,age:0,duration,quality,foot,fx,fz,exitX:dir.x,exitZ:dir.z,automatic,transfer,entry:{forward,across}};
  if (!rounding && kind!=="fakeShot") {
    // Sample the approach once. Slowing down during the move must not erase
    // an awkward plant, and changing the stick later cannot renew the burst.
    const brake=clamp(.44*balance+.36*agility+.2*stat01(a.strength)-.18*rush-.16*loaded,0,1);
    const drive=stat01(.55*(a.acceleration??a.pace)+.25*agility+.2*(a.balance??a.strength));
    const disguise=stat01(.46*a.dribbling+.31*a.composure+.23*a.control);
    p.skillMove.turn={brake,drive:drive*(.55+.45*p.energy.value),
      disguise:disguise*(1-.32*rush-.23*loaded),timing};
  }
  if (!rounding) {
    const lead=Math.min(.18,p.speed*duration*.14);
    p.skillMove.support=plant && plant.foot===-foot && plant.load>.25 && p.distTo(plant.x,plant.z)<.36
      ? {foot:-foot,x:plant.x,z:plant.z} : {foot:-foot,x:p.x+fx*lead-fz*foot*.14,z:p.z+fz*lead+fx*foot*.14};
  }
  p.skillCooldown=duration+(automatic?2.1:.24)+.35*(1-quality);
  p.energy.spend(.005+.009*(1-skill));
  p.runningTouch=false;
  p.touchAge=Infinity;
  p.plant=undefined;
  return p.skillMove;
}

export function advanceSkill(p:Player,ball:Ball,dt:number,pressure:number,input?:InputIntent,marker?:Player,opponents:readonly Player[]=[]) {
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
    } else if(input && !move.exitTimed && skillPhase(move)<skillContact(move) && Math.hypot(input.moveX,input.moveZ)>.28){
      const exit=normalize2(input.moveX,input.moveZ);
      // Judge the first decisive change only. Analogue jitter cannot farm a bonus.
      if((move.kind==="stepover" || move.kind==="feint" || move.kind==="fakeShot") &&
         exit.x*move.fx+exit.z*move.fz<.7){
        const phase=skillPhase(move);
        const window=.12+.11*stat01(p.attrs.reactions??p.attrs.composure);
        const timing=clamp(1-Math.abs(phase-.36)/window,0,1);
        const sellsDummy=(exit.x*move.fz-exit.z*move.fx)*move.foot<-.3;
        move.quality=clamp(move.quality-.12+timing*(sellsDummy?.22:.13),0,1);
        if (move.turn) move.turn.timing=timing*(sellsDummy ? 1 : .55);
        move.exitTimed=true;
      }
      // A hook or drag keeps its original pivot. A last-second reversal
      // would otherwise pull the ball straight through the support boot.
      if(move.exitTimed || exit.x*move.exitX+exit.z*move.exitZ>.8) {
        move.exitX=exit.x;
        move.exitZ=exit.z;
      }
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
    const lateral=marker.vx*fz-marker.vz*fx;
    const read=stat01(.55*p.attrs.vision+.45*(p.attrs.reactions??p.attrs.composure));
    const offset=dx*fz-dz*fx+lateral*.25*read;
    const side=offset>0?-1:1;
    // Leave the passing decision intact if a second defender can meet
    // the exit touch, or the carrier is turning back towards their own goal.
    const x=fx+.86*side*fz,z=fz-.86*side*fx;
    if(opponents.length && (x*p.attackSign<.2 || opponents.some(d=>
      d!==marker && !d.sentOff && !d.prone &&
      Math.hypot(d.x+.4*d.vx-p.x-1.8*x,d.z+.4*d.vz-p.z-1.8*z)<2.6))) return;
    // Sell a stepover only with room to get the other foot down.
    const closing=((p.vx-marker.vx)*dx+(p.vz-marker.vz)*dz)/gap;
    const sell=p.attrs.dribbling>=84 && gap>2 && gap/closing>.5 && Math.abs(offset)<.65;
    // Check the stride and drop a shoulder when the marker is already
    // sliding across. A fast frontal challenge still needs the quick cut.
    const feint=!sell && read>.72 && gap/closing>.57 && Math.abs(lateral)>1.45 &&
      lateral*side<0 && Math.abs(offset)>.65 && p.energy.value>.45;
    startSkill(p,ball,x,z,pressure,true,sell?"stepover":feint?"feint":undefined);
  }
}

/** The primary defender can shade towards the dummy without losing movement or tackle input. */
export function readDummy(d:Player,m:SkillMove) {
  const a=d.attrs;
  const read=stat01(.5*(a.defensiveAwareness??a.defending)+.3*(a.reactions??a.defending)+.2*a.composure);
  const phase=skillPhase(m);
  const across=d.vx*m.fz-d.vz*m.fx;
  const fakeSide=m.kind==="hook" ? -m.foot : m.foot;
  const committed=clamp(across*fakeSide/4,-1,1);
  const square=clamp(-Math.sin(d.facing)*m.fx-Math.cos(d.facing)*m.fz,0,1);
  const balance=stat01(a.balance??a.strength);
  const foot=d.plant??d.stride.support;
  // A planted boot on the fake side can push straight back towards the exit.
  const loaded=foot ? foot.load*foot.foot*fakeSide*(Math.cos(d.facing)*m.fz+Math.sin(d.facing)*m.fx) : 0;
  const late=clamp(.55*Math.max(0,committed)+.25*(1-balance)+.2*(1-d.energy.value)-.25*loaded,0,1);
  const duration=clamp(.85-.32*read+.28*late,.45,1);
  const weight=Math.sin(Math.PI*clamp(phase/duration,0,1));
  const disguise=m.turn ? .65+.45*m.turn.disguise : 1;
  const wrongWay=clamp(-(m.exitX*m.fz-m.exitZ*m.fx)*fakeSide,0,1);
  const release=exitProgress(m,phase);
  const sell=1.45*m.quality*disguise-1.15*read+.22*committed-.1*square-.12*loaded;
  return fakeSide*weight*clamp(sell,0,1)*(1-release*(1-wrongWay));
}
