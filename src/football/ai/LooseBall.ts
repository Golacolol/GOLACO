import type { Ball } from "../ball/Ball";
import { stepBall } from "../ball/BallPhysics";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";

/** Race to the first playable point. Sample the same flight once for the whole side. */
export function recoveryRun(team: Player[], ball: Ball, skip: Set<string>,
  previous?: string | null, friction = 1, wind = 0, speedMul = 1) {
  const runners = team.filter(p => !p.isGK && !p.sentOff && !p.celebrating && !p.sliding &&
    !skip.has(p.id) && p.slideRecoverTimer <= 0 && p.kickTimer <= 0 && p.ballControlLockout <= 0)
    .map(p => ({
      p, speed: topSpeedFromPace(p.attrs.pace, p.energy.canSprint, false) * p.energy.speedMultiplier * speedMul,
      delay: (100 - (p.attrs.reactions ?? 60)) * .002,
    }));
  const {x,y,z,vx,vy,vz,spinX,spinY} = ball;
  const path = {x,y,z,vx,vy,vz,spinX,spinY};
  let best: {player: Player; x: number; z: number; score: number} | null = null;
  for (let i=0; i<=24; i++) {
    if (i) stepBall(path,.06,friction,wind);
    if (Math.abs(path.x)>HALF_LENGTH || Math.abs(path.z)>HALF_WIDTH) break;
    const t = i*.06;
    const airborne = path.y > 1.45 || (path.y > .7 && path.vy > 2);
    for (const {p,speed,delay} of runners) {
      const d = p.distTo(path.x,path.z);
      const along = ((path.x-p.x)*p.vx + (path.z-p.z)*p.vz)/Math.max(.1,d);
      // Accelerate from current momentum, including time to reverse direction.
      const run = Math.max(0,t-delay);
      const inertia = .34*(1-Math.exp(-run/.34));
      const gap = d - 1.05 - along*inertia - speed*(run-inertia);
      // A reachable interception always beats a speculative chase. If nobody
      // can arrive in time, minimise the remaining gap along the projected path.
      const score = (gap <= 0 ? t : 2 + Math.max(0,gap)/Math.max(1,speed) + (1.44-t)*.45)
        + d*.009 + (airborne ? 4 : 0) - (p.id===previous && t>0 ? .065 : 0);
      if (!best || score < best.score) best = {player:p,x:path.x,z:path.z,score};
    }
    if ((best && best.score < t) || (path.y<.2 && Math.hypot(path.vx,path.vy,path.vz)<.1)) break;
  }
  return best;
}
