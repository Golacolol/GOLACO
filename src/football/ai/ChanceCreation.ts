import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import type { Ball } from "../ball/Ball";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import { bodyAlignment } from "../ball/BodyMechanics";
import { offsideDepthM } from "../rules/Offside";
import { passingLaneQuality, throughBallAim, throughWindow } from "./PassingAI";


/** Reassess a moving runner at the actual release rather than committing
 * to the passing choice from the previous scan. */
export function penetrationTarget(p:Player,team:Player[],them:Player[],ballX:number,age:number,pressure:number,centralOnly=false) {
  const depth=p.x*p.attackSign;
  const vision=stat01(p.attrs.vision);
  if (depth<5 || depth>39 || Math.abs(p.z)>19 || p.isGK || pressure>.7 ||
      p.firstTouchTimer>.09 || p.kickTimer || p.stumble || p.skillMove) return;
  // A passer facing a sprint through the inside channel can play
  // earlier, subject to the same lane, offside and keeper checks.
  const wide=depth>35 || Math.abs(p.z)>17;
  let best=.54-.22*vision, target:Player|undefined;
  for(const q of team) {
    if (q===p || q.sentOff || q.isGK || q.getUpTimer || q.slideRecoverTimer ||
        Math.abs(q.z)>14 || q.x*p.attackSign<23 || p.distTo(q.x,q.z)>25) continue;
    const aim=throughBallAim(p,q,them);
    if (centralOnly && (aim.x*p.attackSign<=36 || Math.abs(aim.z)>=7 || q.vx*p.attackSign<=3)) continue;
    const run=clamp((q.vx*p.attackSign-2)/4,0,1);
    const facing=clamp(bodyAlignment(p.facing,aim.x-p.x,aim.z-p.z),0,1);
    // Anticipate a sprint about to cross the line. A stationary target
    // still needs the full scan, and throughWindow checks offside at release.
    const early=.13*run*vision*facing;
    if (age<.45-.33*vision-early) continue;
    // Reward a diagonal into scoring range only after the actual
    // release lane, keeper clearance and offside checks are satisfied.
    const central=aim.x*p.attackSign>36 && Math.abs(aim.z)<7 && Math.abs(aim.z)<Math.abs(q.z)
      ? .32*run*facing*vision : 0;
    let window=wide ? 0 : throughWindow(p,q,them,ballX,aim);
    // A defender on the far side can keep a runner onside without
    // covering the pocket. Play into it only if the runner can arrive
    // facing goal and neither the pass nor the first touch is screened.
    if (!window && depth>21 && aim.x*p.attackSign>36 && Math.abs(aim.z)<7 &&
        Math.abs(p.z)>5 && Math.abs(p.z)-Math.abs(aim.z)>3 && facing>.65 &&
        (aim.x-p.x)*p.attackSign>3 && q.vx*p.attackSign>3 && q.energy.value>.25 &&
        !q.prone && !q.sliding && !q.stumble && offsideDepthM(q,ballX,them)<=0 &&
        bodyAlignment(q.facing,aim.x-q.x,aim.z-q.z)>.6) {
      const time=clamp(p.distTo(aim.x,aim.z)/15,.25,.85);
      const lane=passingLaneQuality(p,aim.x,aim.z,them,time);
      if (lane>.62 && !them.some(o=>!o.sentOff &&
          Math.hypot(o.x+time*o.vx-aim.x,o.z+time*o.vz-aim.z)<(o.isGK?4.5:2.1)))
        window=lane*facing*(.5+.5*vision);
    }
    const score=window*(1+.24*run*vision*facing+central);
    if (score<=best || Math.abs(aim.z)>13 || (aim.x-q.x)*p.attackSign<2 ||
        them.some(k=>k.isGK && !k.sentOff && k.distTo(aim.x,aim.z)<4.5)) continue;
    target=q;
    best=score;
  }
  return target;
}

/** Follow the real curl and pace to forehead height. If it is too flat,
 * meet the descending ball at the upper body instead of chasing the bounce. */
export function flightContact(ball:Ball,runner:Player,friction:number,wind:number) {
  const b=motionCopy(ball);
  const height=(runner.height||1.82)+.15*stat01(runner.attrs.jumping??runner.attrs.strength);
  for(let i=0;i<48;i++) {
    const {x,y,z}=b;
    stepBall(b,1/24,friction,wind);
    if (b.vy>=0) continue;
    if (b.y<=height) {
      if (y<height && b.y>1.25) continue;
      const contact=y>=height ? height : 1.25;
      const f=clamp((y-contact)/Math.max(.001,y-b.y),0,1);
      return {x:x+(b.x-x)*f,z:z+(b.z-z)*f};
    }
  }
}

export function redirectPace(p:Player) {
  return 13+8*stat01(.45*p.attrs.finishing+.3*p.attrs.control+.25*p.attrs.composure);
}

export function redirectReach(p:Player) {
  return .69+.35*stat01(.45*p.attrs.finishing+.3*p.attrs.control+.25*p.attrs.composure);
}

/** The runner must already be close enough to strike the live ball.
 * Compare shot lanes on either side of the keeper before opening the hips. */
export function redirectChance(p:Player,b:Ball,them:Player[]) {
  const dx=p.oppGoalX()-b.x;
  const skill=stat01(.45*p.attrs.finishing+.3*p.attrs.control+.25*p.attrs.composure);
  if (p.isGK || p.stumble || p.prone || p.jumpTimer || p.getUpTimer || p.sliding ||
      p.kickTimer || p.ballControlLockout || p.bodyTouch || p.aerialFinish || p.sentOff ||
      b.y>.67 || Math.hypot(b.vx,b.vz)>redirectPace(p) || p.distTo(b.x,b.z)>redirectReach(p) ||
      dx*p.attackSign<1 || Math.hypot(dx,b.z)>10+7*skill || Math.abs(b.z)>9 ||
      (b.x-p.x)*p.attackSign<-.38) return;
  const k=them.find(q=>q.isGK && !q.sentOff);
  const t=k ? (k.x-b.x)/dx : -1;
  let best=-Infinity, aim:number|undefined;
  for (const z of [-2.65,0,2.65]) {
    const turn=bodyAlignment(p.facing,dx,z-b.z);
    if (turn<.76-.32*skill || passingLaneQuality(p,p.oppGoalX(),z,them,.24)<.2) continue;
    const gap=k && t>0 && t<1 ? Math.abs(b.z+t*(z-b.z)-k.z-k.vz*Math.min(.2,t*Math.abs(dx)/20)) : 4;
    const score=Math.min(3,gap)+turn-.16*Math.abs(z);
    if (score>best) {best=score; aim=z;}
  }
  return aim;
}

/** Carry past the first line only with room outside and a teammate arriving
 * inside. Stop short of the goal line and look back on the next touch. */
export function bylineTarget(p:Player,team:Player[],them:Player[],age:number,pressure:number) {
  const dir=p.attackSign, depth=p.x*dir, width=Math.abs(p.z);
  if (depth<30 || depth>=45 || width<10 || width>24 || p.isGK || p.prone ||
      p.stumble || p.skillMove || p.bodyTouch || p.energy.value<.24 || pressure>.45 ||
      age>2.6+.9*stat01(p.attrs.dribbling)) return;
  const arriving=team.some(q=>q!==p && !q.isGK && !q.sentOff && !q.prone && !q.sliding &&
    Math.abs(q.z)<10 && q.x*dir>29 && q.x*dir<44 && (q.vx*dir>1 || q.x*dir>36));
  if (!arriving) return;
  const x=dir*Math.min(depth+8,47), z=Math.sign(p.z)*Math.max(9,width-3.5);
  if (passingLaneQuality(p,x,z,them,.6)<.75 ||
      them.some(d=>!d.sentOff && !d.prone && (d.x-p.x)*dir>0 && (d.x-p.x)*dir<6 &&
        Math.abs(d.z+.32*d.vz-p.z)<3.4)) return;
  return {x,z};
}
