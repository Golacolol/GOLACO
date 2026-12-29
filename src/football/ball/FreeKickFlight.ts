import { clamp } from "../../core/math";
import { BALL_RADIUS } from "../constants";
import { stepBall } from "./BallPhysics";

/** Solve once at contact. Use the same drag and decaying spin as a live
 * ball. Stop at first bounce so a low drive cannot become a second lob.
 * Neither wind, aftertouch nor collisions are corrected during play. */
export function freeKickFlight(distance:number, speed:number, height:number, spin:number,
  technique:number, maxLift:number) {
  const topspin = -(.35+technique*.85)*clamp((height-.45)/1.15,0,1);
  let low=0, high=maxLift;
  const ball={x:0,y:.28,z:0,vx:speed,vy:0,vz:0,spinX:topspin,spinY:spin};
  for(let i=0;i<11;i++) {
    const lift=(low+high)/2;
    Object.assign(ball,{x:0,y:.28,z:0,vx:speed,vy:lift,vz:0,spinX:topspin,spinY:spin});
    let crossing=0;
    for(let frame=0;frame<120;frame++){
      const before=Math.hypot(ball.x,ball.z), y=ball.y;
      stepBall(ball,1/60);
      const after=Math.hypot(ball.x,ball.z);
      if(after>=distance) {
        crossing=y+(ball.y-y)*(distance-before)/(after-before);
        break;
      }
      if(ball.y<=BALL_RADIUS) break;
    }
    if(crossing<height) low=lift;
    else high=lift;
  }
  return {lift:(low+high)/2,topspin};
}
