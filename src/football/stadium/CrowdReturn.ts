import { clamp, lerp } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { BALL_RADIUS } from "../constants";

export interface ReturnSource {
  x: number;
  y: number;
  z: number;
  pose: (amount: number) => void;
}

export interface BallReturn {
  start: {x:number; y:number; z:number};
  source: ReturnSource;
  arrival: number;
  release: number;
  flight: number;
}

export function planBallReturn(ball: Ball, source: ReturnSource, x: number, z: number): BallReturn {
  const start = {x:ball.x,y:ball.y,z:ball.z};
  const travel = Math.hypot(start.x-source.x,start.z-source.z);
  const arrival = clamp(travel / Math.max(6,Math.hypot(ball.vx,ball.vz)),.38,1.32);
  const flight = clamp(Math.hypot(x-source.x,z-source.z)/12,.85,2.05);
  return {start,source,arrival,release:arrival+.76,flight};
}

/** Follow the ball out, cushion it, lift it overhead, then release a
 * gravity-shaped throw and one low bounce at the collection point. */
export function stepBallReturn(ball:Ball, plan:BallReturn, elapsed:number, x:number, z:number, catchHeight?:number) {
  const {start,source,arrival,release,flight} = plan;
  const smooth = (n:number) => { const t=clamp(n,0,1); return t*t*(3-2*t); };
  const after = elapsed-release;
  const lift = smooth((elapsed-arrival-.28)/.48);
  source.pose(smooth((elapsed-arrival+.26)/.26)*(.58+.42*lift)*(1-smooth(after/.38)));
  if (elapsed < arrival) {
    const u = elapsed/arrival;
    ball.x = lerp(start.x,source.x,u);
    ball.z = lerp(start.z,source.z,u);
    ball.y = lerp(start.y,source.y-.43,u) + 4.905*arrival*arrival*u*(1-u);
  } else if (after < 0) {
    ball.x = source.x;
    ball.z = source.z;
    ball.y = source.y-.43*(1-lift)-.09*Math.sin(Math.PI*clamp((elapsed-arrival)/.28,0,1));
  } else {
    const u = clamp(after/flight,0,1);
    const bounce = clamp((after-flight)/.32,0,1);
    const along = catchHeight === undefined ? .93*u + .07*bounce : u;
    ball.x = lerp(source.x,x,along);
    ball.z = lerp(source.z,z,along);
    ball.y = lerp(source.y,catchHeight ?? BALL_RADIUS,u) + 4.905*flight*flight*u*(1-u) + .52*bounce*(1-bounce);
  }
  return after >= flight + (catchHeight === undefined ? .32 : 0);
}
