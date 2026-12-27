import { clamp, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { bodyAlignment } from "../ball/BodyMechanics";
import type { Player } from "../players/Player";
import { kickingRight } from "../players/KickTechnique";
import { redirectReach } from "./ChanceCreation";
import { startSkill } from "../players/SkillMove";

/** How well the striker keeps a chosen line under pressure. A planted
 * support foot helps, but a cross-body strike on the run still costs time. */
export function finishingPoise(p:Player,alignment:number,pressure:number,strain:number) {
  const a=p.attrs;
  const calm=stat01(.48*a.composure+.24*a.finishing+.18*(a.balance??a.strength)+.1*a.control);
  const stress=clamp(.55*pressure+.45*strain+.32*(1-alignment)+.2*(1-p.energy.value),0,1);
  return clamp(1+stress*(.57-.84*calm)+.12*strain,.84,1.65);
}

/** Assess the actual loose contact before trapping the ball changes its speed. */
export function reboundFinish(p:Player,b:Ball,age:number,pressure:number,manual=false) {
  const dx=p.oppGoalX()-p.x, depth=dx*p.attackSign;
  if (depth<.45 || depth>11 || Math.abs(p.z)>Math.min(7,depth+1.5) || b.y>.68 ||
      p.isGK || p.prone || p.sliding || p.slideRecoverTimer || p.getUpTimer || p.kickTimer ||
      p.ballControlLockout || p.jumpTimer || p.bodyTouch || p.stumble || p.skillMove) return;
  const a=p.attrs;
  const instinct=stat01(.32*(a.reactions??a.composure)+.28*a.finishing+
    .2*(a.attackingAwareness??a.vision)+.2*a.composure);
  const alignment=bodyAlignment(p.facing,dx,-p.z);
  const gap=p.distTo(b.x,b.z);
  const forward=(b.x-p.x)*Math.sin(p.facing)+(b.z-p.z)*Math.cos(p.facing);
  // Use the same boot radius as the loose-ball contest. A premature
  // trapping touch here used to consume a playable first-time opportunity.
  if (gap>redirectReach(p) || forward<-.08 || alignment<.78-.23*instinct) return;
  const right=kickingRight(p,b,dx,-p.z,true);
  const weak=p.preferredFoot && (p.preferredFoot==="R")!==right;
  const support=p.plant??p.stride.support;
  const loaded=support?.foot===(right?1:-1) ? support.load : 0;
  const across=Math.abs((b.vz-p.vz)*Math.sin(p.facing)-(b.vx-p.vx)*Math.cos(p.facing));
  const difficulty=.22*pressure+.16*loaded+.19*clamp(across/12,0,1)+
    .18*clamp((b.y-.2)/.5,0,1)+(weak ? .12 : 0)+.15*(1-p.energy.value);
  // A square runner already moving onto a parry needs less preparation.
  const closing=clamp(((b.x-p.x)*(p.vx-b.vx)+(b.z-p.z)*(p.vz-b.vz))/Math.max(.1,gap)/6,0,1);
  const anticipate=!manual && b.parriedBy && alignment>.8 ? .095*closing*instinct : 0;
  const ready=anticipate>0 && b.y<.42 && !weak && loaded<.45 && pressure<.55
    ? .12*closing*instinct : 0;
  // Anticipation cannot eliminate the time needed to read a deflection.
  const delay=Math.max(.07,.24-.18*instinct+.14*(1-alignment)+.18*difficulty-anticipate);
  // A user can force an awkward contact. The AI can opt to settle instead.
  if (age<delay || (!manual && instinct+.35*alignment+ready-difficulty<.66)) return;
  // Keep pace on a clean return while leaving a hurried toe poke softer.
  const returnPace=closing*instinct*alignment*clamp(1-difficulty,0,1);
  return {alignment,charge:clamp(.25+.014*depth+.05*difficulty+.09*returnPace,.25,.47)};
}

/** Sell a shot only when the keeper is square and there is a safe exit.
 * The normal skill animation and touch remain interruptible throughout. */
export function sellFinish(p:Player,b:Ball,k:Player,opponents:Player[],pressure:number,age:number) {
  const dir=p.attackSign, depth=(p.oppGoalX()-p.x)*dir, gap=(k.x-p.x)*dir;
  if (depth<6 || depth>14 || gap<3.2 || gap>6.8 || Math.abs(p.z)>5 ||
      age<.22 || age>.95 || pressure>.48 || k.keeperGrounded || k.sentOff ||
      Math.abs(k.vz)>2 || k.vx*dir< -3 || p.windUp || p.passWindUp ||
      Math.abs(k.z-p.z*(1-gap/depth))>.74 || bodyAlignment(p.facing,dir*depth,-p.z)<.87) return;
  const a=p.attrs;
  const disguise=stat01(.33*a.composure+.26*a.control+.23*a.dribbling+.18*a.finishing);
  if (disguise<.7 || p.energy.value<.35) return;
  // Mirror the foot used by startSkill so the touch goes opposite the fake.
  const across=(b.x-p.x)*Math.cos(p.facing)-(b.z-p.z)*Math.sin(p.facing);
  const side=dir*(Math.abs(across)>.13 ? Math.sign(across) : p.preferredFoot==="L" ? -1 : 1);
  if (opponents.some(q=>!q.isGK && !q.sentOff && !q.prone &&
      Math.hypot(q.x+.35*q.vx-p.x-dir,q.z+.35*q.vz-p.z-1.55*side)<2.35)) return;
  const move=startSkill(p,b,.65*dir,side,pressure,true,"fakeShot");
  if (!move) return;
  move.quality=clamp(.65*move.quality+.35*disguise,0,1);
  return move;
}

/** A placed finish can bend around a keeper only when the inside of
 * the striking boot can turn it back towards the chosen corner. */
export function placedCurl(p:Player,right:boolean,aimZ:number,range:number,alignment:number,pressure:number) {
  if (range<9 || range>20 || Math.abs(aimZ)<1.65 ||
      aimZ*p.attackSign*(right?1:-1)<=0 || alignment<.72 || pressure>.55) return 0;
  const a=p.attrs;
  const touch=stat01(.42*a.finishing+.33*a.control+.25*a.composure);
  const preferred=!p.preferredFoot || (p.preferredFoot==="R")===right;
  const quality=touch*alignment*(1-.48*pressure)*(preferred?1:.68)*(.8+.2*p.energy.value);
  return clamp((quality-.35)*2.4,0,1)*clamp((range-8)/5,0,1);
}

/** Preserve the chosen post. Change the contact to suit the keeper and the stance. */
export function finishChoice(p:Player,b:Ball,k:Player,pressure:number,alignment:number,aimX:number) {
  const d=p.distTo(p.oppGoalX(),0);
  const right=kickingRight(p,b,p.oppGoalX()-p.x,aimX*3.15-p.z,false);
  const weak=p.preferredFoot && (p.preferredFoot==="R")!==right;
  const poise=stat01(.45*p.attrs.finishing+.35*p.attrs.composure+.2*p.attrs.control)
    *alignment*(1-.55*pressure)*(weak?.73:1)*(.8+.2*p.energy.value);
  const gap=p.distTo(k.x,k.z);
  if (k.keeperGrounded && gap<9 && gap>1.5 && poise>.38) return "lift";
  // Within a stride of the keeper there is no time to shape a finish.
  // With room, read the keeper's momentum at the point of interception.
  if (d<10 && gap>2.2 && !k.keeperGrounded && poise>.42 && Math.abs(aimX)>.55) {
    const fraction=(k.x-b.x)/(p.oppGoalX()-b.x || 1);
    if (fraction>0 && fraction<1) {
      const line=b.z+(aimX*3.15-b.z)*fraction;
      const space=Math.abs(line-k.z-k.vz*Math.min(.21,gap/21));
      if (space>1.15 && Math.abs(k.vz)>.8) return "place";
      if (space>.65 && !weak && p.attrs.shotPower>=p.attrs.finishing && alignment>.8) return "drive";
    }
  }
  if (gap<4.5 || poise<.32) return "snap";
  // Use the inside foot across the keeper when the far corner is
  // clear. A power specialist needs more time to open up for this.
  if (!weak && !k.keeperGrounded && d<17 && b.z*aimX< -1.5 && Math.abs(aimX)>.6) {
    const fraction=(k.x-b.x)/(p.oppGoalX()-b.x || 1);
    const space=Math.abs(b.z+fraction*(aimX*3.15-b.z)-k.z-k.vz*Math.min(.2,gap/22));
    const threshold=.41+.18*p.technique.drive-.12*p.technique.placement;
    if (fraction>0 && fraction<1 && space>1.32 && poise>threshold) return "place";
  }
  // A balanced inside-foot strike can bend beyond the keeper from
  // the edge of the box. Preserve a power specialist's early drive.
  if (d>=11 && d<=20 && gap>6 && !weak && !k.keeperGrounded &&
      Math.abs(aimX)>.58 && aimX*p.attackSign*(right?1:-1)>0 &&
      alignment>.78 && pressure<.42 && p.technique.drive<.22 &&
      poise>.39+.14*p.technique.drive-.15*p.technique.placement &&
      (Math.abs(b.z)<=4 || b.z*aimX<0) && (Math.abs(b.z)>1.5 || d>=15)) {
    const t=(k.x-b.x)/(p.oppGoalX()-b.x || 1);
    const room=Math.abs(b.z+t*(aimX*3.15-b.z)-k.z-k.vz*Math.min(.25,gap/20));
    if (t>0 && t<1 && room>1.05) return "place";
  }
  // When the keeper stays central, pass into the exposed corner
  // instead of always driving because power edges finishing.
  if (!weak && d>=8 && d<=18 && Math.abs(b.z)>1 && Math.abs(aimX)>.65 && Math.abs(k.z)<1.65 &&
      !k.keeperGrounded && gap>5 && pressure<.44 && alignment>.78 &&
      poise>.49+.18*p.technique.drive-.12*p.technique.placement &&
      p.attrs.shotPower<=p.attrs.finishing+8 && aimX*p.attackSign*(right?1:-1)>0) return "place";
  // Players who pass the ball into the corner need less time to
  // settle on their preferred foot. Power specialists hit it earlier.
  if (!weak && d<17 && Math.abs(aimX)>.58 && poise>.4 && !k.keeperGrounded) {
    if (p.technique.placement>.22 && p.technique.drive<0) return "place";
    if (p.technique.drive>.25 && alignment>.76 && d>6) return "drive";
  }
  if (d<16 && poise>.52 && (Math.abs(k.vz)>1.4 || p.attrs.finishing>p.attrs.shotPower+5))
    return "place";
  // Against a set keeper, a balanced forward can pick an open corner
  // with the inside foot, even without a large finishing/power disparity.
  if (d<15 && Math.abs(aimX)>.7 && poise>.46 && !weak &&
      !k.keeperGrounded && p.attrs.finishing>p.attrs.shotPower) return "place";
  if (d>=9 && p.attrs.shotPower>=p.attrs.finishing && alignment>.68) return "drive";
  return "normal";
}

/** A settled player facing a clear shooting lane should take it before
 * the midfield can close. A clean run through is still handled by breakaway. */
export function shootingWindow(p:Player,opponents:Player[],age:number,pressure:number) {
  const dx=p.oppGoalX()-p.x, d=Math.hypot(dx,p.z);
  if (d>23 || d<5 || Math.abs(p.z)>Math.min(9,d*.68) || p.isGK || p.prone ||
      p.skillMove || p.stumble || p.firstTouchTimer>.1 || p.kickTimer>0 || p.bodyTouch) return false;
  const skill=stat01(.45*(d>18?p.attrs.longShots:p.attrs.finishing)+.3*p.attrs.composure+.25*p.attrs.shooting);
  // A runner facing goal can prepare the strike on the way in.
  // Keep the normal plant, pressure and projected blocking checks.
  const stride=d<=14 && Math.abs(p.z)<=7 && pressure<.35 && p.vx*p.attackSign>2 &&
    bodyAlignment(p.facing,dx,-p.z)>.9;
  const preparation=.64-.4*skill-(stride ? .16*skill : 0);
  if (d>16+8*skill || pressure>.32+.32*skill || age<preparation ||
      bodyAlignment(p.facing,dx,-p.z)<.94-.17*skill) return false;
  for (const q of opponents) {
    if (q.isGK || q.sentOff) continue;
    const t=(q.x-p.x)/dx;
    if (t<=0 || t>=1) continue;
    if (Math.abs(q.z+q.vz*Math.min(.35,t*d/21)-p.z*(1-t))<1.45) return false;
  }
  return true;
}

/** A closing defender can make an early drive preferable to another
 * touch. Require a planted foot and a clear path past the first line. */
export function driveWindow(p:Player,opponents:Player[],age:number,pressure:number) {
  const dx=p.oppGoalX()-p.x, distance=Math.hypot(dx,p.z);
  if (distance<22 || distance>30 || Math.abs(p.z)>12 || p.firstTouchTimer>.06 ||
      p.kickTimer>0 || p.stumble || p.skillMove || p.prone || p.sliding || p.bodyTouch || p.isGK) return false;
  const skill=stat01(.5*p.attrs.longShots+.3*p.attrs.shotPower+.2*p.attrs.composure);
  if (p.attrs.longShots<55 || skill<.56 || distance>22+11*skill || age<.67-.39*skill || pressure>.64 ||
      bodyAlignment(p.facing,dx,-p.z)<.93-.14*skill || p.energy.value<.25) return false;
  let closing=false;
  for (const q of opponents) {
    if (q.isGK || q.sentOff || q.prone) continue;
    const t=(q.x-p.x)/dx;
    if (t>0 && t<.34 && Math.abs(q.z+q.vz*Math.min(.26,t*distance/26)-p.z*(1-t))<.85) return false;
    if (p.distTo(q.x,q.z)<7 && (p.x-q.x)*q.vx+(p.z-q.z)*q.vz>0) closing=true;
  }
  // A specialist can strike off a shorter preparation in clear space.
  // From further out, allow time for a runner to break before winding up.
  return closing || age>1.25-.8*skill+clamp((distance-25)/5,0,1)*.7;
}

/** Choose the vertical lane at the ball, before adding execution error.
 * A keeper off the line narrows both posts but leaves space above a low
 * spread. A free corner or an empty goal is still a low finish. */
export function finishHeight(p:Player,b:Ball,k:Player,aim:number,pressure:number,alignment:number) {
  const dx=p.oppGoalX()-b.x;
  const depth=dx*p.attackSign;
  if (depth<6 || depth>19 || k.sentOff || k.keeperGrounded || b.y>.55 ||
      Math.abs(aim)<.55 || pressure>.58 || alignment<.68) return;
  const gap=(k.x-b.x)*p.attackSign;
  const fraction=gap/depth;
  if (gap<2.4 || fraction>=1 || gap<=0) return;
  const a=p.attrs;
  const skill=stat01(.38*a.finishing+.26*a.composure+.2*a.shooting+.16*a.control);
  const control=skill*alignment*(1-.36*pressure)*(.8+.2*p.energy.value);
  const keeperZ=k.z+k.vz*Math.min(.22,gap/23);
  const separation=Math.abs(b.z+fraction*(aim*3.15-b.z)-keeperZ);
  if (separation>2.25 || control<.44) return;
  const advanced=depth-gap;
  // Hit a rising shot with the instep, not a slow lob over a set keeper.
  if (advanced>4 && fraction<.75 && separation<1.85 && control>.51)
    return .52+.39*control;
  if (separation>1.2 && control>.58 && a.shotPower>=a.finishing && depth>10)
    return .32+.34*control;
}

/** Retain momentum on a central finish when the projected line
 * clears a set keeper. Leave close pokes and contested contacts alone. */
export function finishFollowThrough(p:Player,b:Ball,k:Player,targetZ:number,alignment:number,pressure:number) {
  const dx=p.oppGoalX()-b.x;
  const range=Math.hypot(dx,b.z);
  if (range<8 || range>14 || Math.abs(b.z)>7 || b.y>.55 || Math.abs(targetZ)<2.2 ||
      alignment<.76 || pressure>.45 || k.keeperGrounded || k.sentOff ||
      Math.abs(k.vz)>1.5 || Math.abs(k.vx)>1.6) return 0;
  const t=(k.x-b.x)/dx;
  if (t<.5 || t>=1) return 0;
  const space=Math.abs(b.z+(targetZ-b.z)*t-k.z-k.vz*Math.min(.22,t*range/23));
  const technique=stat01(.5*p.attrs.shotPower+.3*p.attrs.finishing+.2*p.attrs.composure);
  return 3.5*clamp((space-1)/.95,0,1)*technique*alignment*(1-pressure)*p.energy.value;
}
