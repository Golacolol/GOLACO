import { HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH } from "../constants";
import { aerialContestReach } from "../ball/AerialContest";
import { looseBallRead } from "../players/LooseBallRead";
import { clamp, stat01 } from "../../core/math";
import { awareness01, reactions01 } from "./DefensiveAI";
import type { Ball } from "../ball/Ball";
import { outOfPitch, stepBall } from "../ball/BallPhysics";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";

/** Race to the first playable point. Sample the same flight once for the whole side. */
export function recoveryRun(team: Player[], ball: Ball, skip: Set<string>,
  previous?: string | null, friction = 1, wind = 0, speedMul = 1,
  pass?: {receiver:Player; through:boolean; wide?:boolean}, age=Infinity, corner=false) {
  const box = !pass && !corner && HALF_LENGTH-Math.abs(ball.x)<=PENALTY_AREA_LENGTH &&
    Math.abs(ball.z)<=PENALTY_AREA_WIDTH/2;
  const runners = team.filter(p => !p.isGK && !p.sentOff && !p.celebrating && !p.sliding &&
    !skip.has(p.id) && !p.prone && !p.getUpTimer && p.slideRecoverTimer <= 0 && p.kickTimer <= 0 && p.ballControlLockout <= 0)
    .map(p => {
      const speed=topSpeedFromPace(p.attrs.pace,p.energy.canSprint,false)*p.energy.speedMultiplier*speedMul;
      if (!pass) {
        const read=looseBallRead(p,ball,age);
        // A player can get set during the flight, but cannot turn instantly.
        const settled=box && read.delay>0 ? looseBallRead(p,ball,Infinity).reach : read.reach;
        return {p,speed,...read,settled};
      }
      const yaw=p.facing+p.lookYaw;
      const sight=((ball.x-p.x)*Math.sin(yaw)+(ball.z-p.z)*Math.cos(yaw))/Math.max(.1,p.distTo(ball.x,ball.z));
      const read=.48*awareness01(p)+.32*reactions01(p)+.2*stat01(p.attrs.concentration ?? p.attrs.composure);
      const blind=clamp(-sight,0,1);
      const delay=.035+.24*(1-read)+blind*(.28-.15*read)+.1*(1-p.energy.value);
      const header=pass.wide && !p.headerCooldown && !p.jumpRecovery
        ? aerialContestReach(p,Math.hypot(ball.vx,ball.vz)) : undefined;
      return {p,speed,header,settled:0,delay:p.id===previous ? delay*.55 : delay,reach:.48+.42*read,
        tau:.5-.22*stat01(p.attrs.acceleration ?? p.attrs.pace)};
    });
  const {x,y,z,vx,vy,vz,spinX,spinY} = ball;
  const path = {x,y,z,vx,vy,vz,spinX,spinY};
  let best: {player: Player; x: number; z: number; score: number; delay:number; vx:number; vz:number; box:boolean} | null = null;
  // A driven ball can cross an entire boot's reach between 60 ms samples.
  // Refine low deliveries in the box without extending the prediction horizon.
  const lowService=pass?.wide && y<.85 && vy<2 && Math.abs(x)>32 && Math.abs(vz)>5;
  const dt=lowService ? .02 : .06;
  const steps=lowService ? 120 : corner || pass?.wide ? 40 : pass && !pass.through ? 12 : 24;
  for (let i=0; i<=steps; i++) {
    if (i) stepBall(path,dt,friction,wind);
    if (outOfPitch(path)) break;
    const t = i*dt;
    // A descending corner can be met with the head well before it bounces.
    const airborne = path.y > (corner && path.vy<0 ? 2.12 : 1.45) || (path.y > .7 && path.vy > 2);
    if (pass) {
      // Stop at the receiver's projected touch, including sideways passes.
      const r=pass.receiver;
      const remaining=(r.x+r.vx*t-path.x)*path.vx+(r.z+r.vz*t-path.z)*path.vz;
      if (remaining < .65*Math.hypot(path.vx,path.vz)) break;
      if (path.y>.85 && !(pass.wide && path.vy<0 && path.y>=1.35 && path.y<3)) continue;
    }
    for (const candidate of runners) {
      const {p,speed,delay,reach,tau,settled}=candidate;
      const high=pass?.wide && path.y>=1.35;
      const header=high && "header" in candidate ? candidate.header : undefined;
      if (high && (!header || path.y>header.yMax)) continue;
      const d = p.distTo(path.x,path.z);
      const along = ((path.x-p.x)*p.vx + (path.z-p.z)*p.vz)/Math.max(.1,d);
      // Accelerate from current momentum, including time to reverse direction.
      const run = Math.max(0,t-delay);
      const inertia = tau*(1-Math.exp(-run/tau));
      const extension = box && delay>0 ? (settled-reach)*Math.min(1,t/delay) : 0;
      const gap = d - (header?.reach ?? reach) - extension - along*(inertia+(pass ? 0 : Math.min(delay,t))) - speed*(run-inertia);
      if (pass && (gap>0 || (!pass.wide && !pass.through && d>(p.slot.includes("CB") ? 2.1 : 3.7)))) continue;
      // A reachable interception always beats a speculative chase. If nobody
      // can arrive in time, minimise the remaining gap along the projected path.
      const score = (gap <= 0 ? t : (corner ? 3 : 2) + Math.max(0,gap)/Math.max(1,speed) + (steps*dt-t)*.45)
        + d*.009 + (pass ? 0 : .35*delay+.075*(1.2-reach)) + (airborne && !high ? 4 : 0) - (p.id===previous && t>0 ? .065 : 0);
      if (!best || score < best.score) best = {player:p,x:path.x,z:path.z,score,delay,vx:path.vx,vz:path.vz,box};
    }
    if ((best && best.score < t) || (!box && path.y<.2 && Math.hypot(path.vx,path.vy,path.vz)<.1)) break;
  }
  // If the reachable point is underfoot and the ball is already rolling
  // away, follow it through the next stride instead of braking in place.
  if (best && !pass && ball.y<.65 && best.player.distTo(best.x,best.z)<.35 &&
      (ball.x-best.player.x)*vx+(ball.z-best.player.z)*vz>=0) {
    const lead=Math.min(.16,.85/Math.max(.1,Math.hypot(vx,vz)));
    best.x+=vx*lead;
    best.z+=vz*lead;
  }
  return best;
}
