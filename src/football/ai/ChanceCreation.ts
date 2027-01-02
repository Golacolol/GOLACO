import { lineStep } from "./OffBallRuns";
import { offsideLineX } from "../rules/Offside";
import { HALF_LENGTH } from "../constants";
import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import type { Ball } from "../ball/Ball";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import { bodyAlignment } from "../ball/BodyMechanics";
import { passingLaneQuality, throughBallAim, throughWindow } from "./PassingAI";


/** Reassess a moving runner at the actual release rather than committing
 * to the passing choice from the previous scan. */
export function penetrationTarget(p:Player,team:Player[],them:Player[],ballX:number,age:number,pressure:number) {
  const depth=p.x*p.attackSign;
  const vision=stat01(p.attrs.vision);
  if (depth<5 || depth>35 || Math.abs(p.z)>17 || p.isGK || pressure>.7 ||
      p.firstTouchTimer>.09 || p.kickTimer || p.stumble || p.skillMove) return;
  // A passer facing a sprint through the inside channel can play
  // earlier, subject to the same lane, offside and keeper checks.
  let best=.54-.22*vision, target:Player|undefined;
  for(const q of team) {
    if (q===p || q.sentOff || q.isGK || q.getUpTimer || q.slideRecoverTimer ||
        Math.abs(q.z)>14 || q.x*p.attackSign<23 || p.distTo(q.x,q.z)>25) continue;
    const aim=throughBallAim(p,q,them);
    const run=clamp((q.vx*p.attackSign-2)/4,0,1);
    const facing=clamp(bodyAlignment(p.facing,aim.x-p.x,aim.z-p.z),0,1);
    // Anticipate a sprint about to cross the line. A stationary target
    // still needs the full scan, and throughWindow checks offside at release.
    const early=.13*run*vision*facing;
    if (age<.45-.33*vision-early) continue;
    const score=throughWindow(p,q,them,ballX,aim)*(1+.24*run*vision*facing);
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
  const height=(runner.height||1.82)+.15*stat01(runner.attrs.jumping??runner.attrs.strength);
  return descendingContact(ball,height,friction,wind);
}

export function descendingContact(ball:Ball,height:number,friction:number,wind:number) {
  const b=motionCopy(ball);
  for(let i=0;i<48;i++) {
    const {x,y,z}=b;
    stepBall(b,1/24,friction,wind);
    if (b.vy>=0) continue;
    if (b.y<=height) {
      if (y<height && b.y>1.25) continue;
      const contact=y>=height ? height : 1.25;
      const f=clamp((y-contact)/Math.max(.001,y-b.y),0,1);
      return {x:x+(b.x-x)*f,z:z+(b.z-z)*f,t:(i+f)/24};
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

/** Catch a coordinated run while it is still legal. Forecast the line only
 * for urgency, never to decide whether the player is onside at contact. */
export function shoulderRelease(p:Player, team:Player[], rivals:Player[], ballX:number, age:number, pressure:number) {
  const dir=p.attackSign, depth=p.x*dir;
  if (depth<0 || depth>30 || Math.abs(p.z)>18 || p.isGK || p.bodyTouch || p.stumble ||
      p.firstTouchTimer>.08 || p.kickTimer || p.skillMove || pressure>.55) return;
  const read=stat01(.6*p.attrs.vision+.4*p.attrs.passing);
  if (age<.38-.25*read+.12*pressure) return;
  // Avoid a second line calculation when nobody is threatening depth.
  if (!team.some(q=>q!==p && (q.x-p.x)*dir>=5 && (q.supportRun || q.vx*dir>=4))) return;
  const line=offsideLineX(rivals,dir)*dir;
  if (line<=depth+5 || line>39) return;
  const step=lineStep(rivals,dir,line);
  let best=.57-.18*read, choice;
  for (const q of team) {
    const run=q.supportRun, gap=line-q.x*dir, speed=q.vx*dir;
    if (q===p || q.sentOff || q.getUpTimer || q.slideRecoverTimer || q.isGK ||
        q.kickTimer || q.celebrating || Math.abs(q.z)>17 || (q.x-p.x)*dir<5) continue;
    // A forward already sprinting off the shoulder can also make the
    // break without a planned run. Ignore checks and overlapping routes.
    if (run) {
      if (run.carrierId!==p.id || (run.kind!=="channel" && run.kind!=="beyond") ||
          run.delay || run.remaining<=0) continue;
    } else if (speed<4 || Math.abs(q.z)>13 || q.giveAndGoTimer>0) continue;
    const distance=p.distTo(q.x,q.z);
    if (gap<0 || gap>3.5 || distance>24 || speed<-.3) continue;
    // A sideways run needs to be committed to the gap. A fast runner
    // or a back line stepping up can close the window in a single stride.
    if (speed<1.5 && (!run || Math.sign(run.z-q.z)*q.vz<1.2 || run.x*dir<line)) continue;
    if (gap>1.25+step+.28*Math.max(0,speed)) continue;
    const aim=throughBallAim(p,q,rivals);
    const time=clamp(.22+p.distTo(aim.x,aim.z)/15,.55,1.5);
    const reach=(.3*speed+Math.max(0,time-.3)*(4+3*stat01(q.attrs.pace)))*(.8+.2*q.energy.value);
    const x=dir*Math.min(aim.x*dir,q.x*dir+reach,HALF_LENGTH-9);
    const z=q.z+clamp(aim.z-q.z,-time*3.5,time*3.5);
    if (x*dir<line+1.4 || Math.abs(z)>17 || bodyAlignment(p.facing,x-p.x,z-p.z)<.78 ||
        rivals.some(k=>k.isGK && !k.sentOff && Math.hypot(k.x+.55*k.vx-x,k.z+.55*k.vz-z)<5)) continue;
    const score=throughWindow(p,q,rivals,ballX,{x,z});
    if (score>best) {best=score; choice={runner:q,x,z};}
  }
  return choice;
}

/** Play a runner into a central pocket. A deep covering full-back can
 * keep the run legal even when the pass need not beat that player. */
export function centralRelease(p:Player, team:Player[], rivals:Player[], ballX:number, age:number, pressure:number) {
  const dir=p.attackSign, depth=p.x*dir;
  const read=stat01(.6*p.attrs.vision+.4*p.attrs.passing);
  if(depth<12 || depth>38 || Math.abs(p.z)>20 || p.isGK || p.bodyTouch || p.stumble ||
      p.firstTouchTimer>.09 || p.kickTimer || p.skillMove || pressure>.6 || age<.46-.32*read) return;
  const limit=Math.max(ballX*dir,offsideLineX(rivals,dir)*dir);
  let best=-Infinity, choice;
  for(const q of team) {
    const start=q.x*dir, speed=q.vx*dir;
    if(q===p || q.sentOff || q.isGK || q.prone || q.sliding || q.getUpTimer || q.slideRecoverTimer ||
        q.stumble || q.energy.value<.2 || start>limit+1e-6 || start<27 || start-depth< -3 ||
        Math.abs(q.z)>10 || speed<1.5 || p.distTo(q.x,q.z)>25) continue;
    // A level runner can cross the line while a diagonal is travelling.
    // Require separation so a near-side teammate cannot take it to feet.
    if(start-depth<3 && (Math.abs(q.z-p.z)<4 || speed<3)) continue;
    // A trailing midfielder needs a longer diagonal and enough closing
    // speed to overtake the carrier before the pass arrives.
    if(start<depth-1 && (speed<4.5 || speed-p.vx*dir<1 || Math.abs(q.z-p.z)<7)) continue;
    // Project the receiver for the travel time of a ground through pass.
    const time=clamp(.22+p.distTo(q.x+dir*speed*.8,q.z)/15,.48,1.55);
    const lead=Math.min(10,(speed+Math.max(0,7-speed)*.6*stat01(q.attrs.acceleration??q.attrs.pace))*time);
    const x=dir*Math.min(HALF_LENGTH-8,start+lead);
    if(x*dir<HALF_LENGTH-15 || x*dir-depth<3 || x*dir-start<1.8) continue;
    // Close a diagonal towards goal if the runner can still reach it.
    const path=q.z+q.vz*time*.75;
    for(const shift of [0,-1.6,1.6,-Math.sign(path)*3]) {
      const z=path+shift;
      if(Math.abs(z)>7 || Math.abs(z-q.z)>time*4 || q.distTo(x,z)>time*7.8) continue;
      const facing=bodyAlignment(p.facing,x-p.x,z-p.z);
      if(facing<.72-.18*read || bodyAlignment(q.facing,x-q.x,z-q.z)<.5) continue;
      const lane=passingLaneQuality(p,x,z,rivals,Math.min(.75,time));
      if(lane<.68-.16*read || rivals.some(o=>!o.sentOff &&
          Math.hypot(x-o.x-o.vx*.5,z-o.z-o.vz*.5)<(o.isGK ? 4.5+.65*time : 2.2))) continue;
      const score=lane+.5*facing-.055*Math.abs(z)-.1*Math.abs(shift)+.05*speed;
      if(score>best) { best=score; choice={runner:q,x,z}; }
    }
  }
  return choice;
}
