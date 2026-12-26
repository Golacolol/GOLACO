import { lerp } from "../../core/math";
import { stepBall, type BallMotion } from "../ball/BallPhysics";
import { HALF_LENGTH, HALF_WIDTH, BALL_RADIUS } from "../constants";
import { BOARD } from "./AdvertisingBoards";

const edge = BOARD.offset - BOARD.thickness/2 - BALL_RADIUS;
const top = BOARD.centreY + BOARD.height/2 + BALL_RADIUS;

/** Continue the dead ball under normal drag, spin, gravity and turf friction.
 * Resolve the height at contact, including low drives crossing in one frame. */
export function stepEndLine(ball: BallMotion, dt:number, friction=1, wind=0) {
  const count = Math.max(1,Math.ceil(dt*120));
  for (let i=0;i<count;i++) {
    const x = ball.x, y = ball.y, z = ball.z;
    stepBall(ball,dt/count,friction,wind);
    for (const axis of ["x","z"] as const) {
      const end = axis==="x";
      const sign = Math.sign(ball[axis]);
      const plane = (end ? HALF_LENGTH : HALF_WIDTH)+edge;
      const before = (end ? x : z)*sign, after = ball[axis]*sign;
      if (after < plane || after <= before || before > plane+.85) continue;
      const u = Math.max(0,(plane-before)/(after-before));
      const across = end ? lerp(z,ball.z,u) : lerp(x,ball.x,u);
      if (lerp(y,ball.y,u)>top) return "cleared";
      if (Math.abs(across)>(end ? HALF_WIDTH : HALF_LENGTH)-BOARD.gap+BALL_RADIUS) {
        // A ball trickling through a corner gap can stop on the apron.
        if (ball.y<=BALL_RADIUS+.04 && Math.hypot(ball.vx,ball.vz)<2) continue;
        return "cleared";
      }
      const normal = end ? "vx" : "vz", tangent = end ? "vz" : "vx";
      ball[axis] = sign*(plane-(after-plane)*.36);
      ball[normal] *= -.36;
      ball[tangent] *= .79;
      ball.vy *= .82;
      ball.spinY *= -.5;
      ball.spinX *= .6;
    }
  }
  return Math.hypot(ball.vx,ball.vz)<.12 && Math.abs(ball.vy)<.2 && ball.y<=BALL_RADIUS+.02
    ? "stopped" : "moving";
}
