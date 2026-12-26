import { clamp, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { BALL_GRAVITY, BALL_RADIUS, GOAL_HEIGHT, GOAL_WIDTH } from "../constants";
import { looseBallRead } from "../players/LooseBallRead";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";

/** Short-range projection for positioning only. Contact still needs the live ball. */
export function goalThreat(ball:Ball, goal:number, sign:number) {
  const depth=(ball.x-goal)*sign;
  const inward=-ball.vx*sign;
  if (ball.ownerId || depth < -BALL_RADIUS || inward<.25) return;
  const time=Math.max(0,depth)/inward;
  if (time>1.35) return;
  const z=ball.z+ball.vz*time;
  if (Math.abs(z)+BALL_RADIUS>=GOAL_WIDTH/2 ||
      ball.y+time*(ball.vy-.5*BALL_GRAVITY*time)+BALL_RADIUS>=GOAL_HEIGHT) return;
  return {z,time};
}

/** Protect the part of the goal the keeper has vacated. On a live drive
 * step into its path at the cover depth, not the final crossing point. */
export function coverLane(k:Player, b:Ball, shot:boolean, sourceZ:number) {
  const goal=k.ownGoalX(), sign=k.attackSign;
  const depth=(b.x-goal)*sign;
  const exposed=k.keeperGrounded || (k.x-goal)*sign>depth-.5;
  const threat=goalThreat(b,goal,sign);
  // With a set keeper, meet a routine shot in front of them. Retreat
  // to the line only for a spill, a bypass or a keeper still on the turf.
  const onLine=exposed || (threat && (!shot || k.keeperReset>0));
  const stand=onLine ? clamp(depth*.24,.55,.85) : shot ? clamp(depth-.5,.55,4.2) : 1.65;
  const z=threat ? b.z+b.vz*Math.max(0,threat.time-stand/Math.abs(b.vx)) :
    sourceZ*.23-clamp(k.z*.65,-1.9,1.9);
  return {x:goal+sign*stand,z:clamp(z,-3.45,3.45)};
}

/** Estimate arrival from the current stride, including the time to spot a spill. */
export function coverArrival(p:Player,ball:Ball,x:number,z:number,age:number) {
  const gap=p.distTo(x,z);
  const along=((x-p.x)*p.vx+(z-p.z)*p.vz)/Math.max(.1,gap);
  const read=looseBallRead(p,ball,age);
  const speed=topSpeedFromPace(p.attrs.pace,p.energy.canSprint,false)*p.energy.speedMultiplier;
  const time=read.delay+Math.max(0,gap-.3-along*.22)/Math.max(1,speed)
    +.18*(1-read.ready)+.12*(1-stat01(p.attrs.defensiveAwareness??p.attrs.defending));
  return {time,delay:read.delay,ready:read.ready};
}
