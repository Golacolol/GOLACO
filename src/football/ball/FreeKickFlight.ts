import { clamp } from "../../core/math";
import { BALL_RADIUS } from "../constants";
import { stepBall } from "./BallPhysics";

export const FREE_KICK_SPIN_LIMIT=2.25;

/** From wide, wrap around the wall on the ball side. From central
 * positions start outside the intended post. A sliced release peels away. */
export function freeKickSpin(dir:number, originZ:number, aimZ:number, technique:number,
  foot:number, shaped:boolean, sliced:boolean, distance:number) {
  const side=Math.abs(originZ)>5 ? Math.sign(originZ) : Math.sign(aimZ);
  const normal=.55+.66*technique;
  if (sliced) return (Math.sign(aimZ) || foot)*dir*normal;
  if (!side || (Math.abs(aimZ)<.25 && Math.abs(originZ)<=5)) return foot*normal;
  // Long flights already have more time to bend. Keep the same live
  // acceleration ceiling but sustain the spin into the last few metres.
  const reach=clamp((32-distance)/7,0,1);
  const width=clamp((Math.max(Math.abs(aimZ),Math.abs(originZ)*.55)-.8)/1.65,0,1);
  const extra=shaped ? 1.2*technique*reach*width : 0;
  return -side*dir*Math.min(FREE_KICK_SPIN_LIMIT,normal+extra);
}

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
