import { expect, it } from "vitest";
import { Ball } from "./Ball";
import { kickBall, shapeFlight, stepBall } from "./BallPhysics";
import { GOAL_WIDTH } from "../constants";
import { freeKickFlight, freeKickSpin, FREE_KICK_SPIN_LIMIT } from "./FreeKickFlight";

it.each([30,60,120])("clears a wall then dips below the bar at %i Hz",hz=>{
  for(const sign of [-1,1]){
    const b=new Ball();
    const {lift,topspin}=freeKickFlight(22,24,1.85,sign,.85,14.5);
    b.y=.28;
    kickBall(b,24*sign,0,lift,{backspin:topspin});
    shapeFlight(b,sign,22);
    let wall=0, crossing=0;
    for(let i=0;i<hz*2 && sign*b.x<22;i++){
      const x=sign*b.x, y=b.y;
      stepBall(b,1/hz);
      // Sample at the line, not up to a frame into the net.
      if(sign*b.x>=22) crossing=y+(b.y-y)*(22-x)/(sign*b.x-x);
      if(!wall && sign*b.x>=9.15) wall=b.y;
    }
    expect(wall).toBeGreaterThan(2.15);
    expect(sign*b.x).toBeGreaterThanOrEqual(22);
    expect(b.vy).toBeLessThan(0);
    expect(Math.abs(crossing-1.85)).toBeLessThan(.2);
    expect(Math.abs(b.z)).toBeLessThan(.3);
  }
});

it("keeps an underhit strike below the wall",()=>{
  const flight=freeKickFlight(22,14,.4,1,.8,1.2);
  expect(flight.lift).toBeLessThanOrEqual(1.2);
  expect(flight.topspin).toBeCloseTo(0);
});

it.each([-1,1])("returns inside the post from a central dead ball in direction %i",dir=>{
  for(const side of [-1,1]){
    const ball=new Ball();
    const distance=Math.hypot(24,3);
    const spin=freeKickSpin(dir,0,side*3,.9,1,true,false,distance);
    const flight=freeKickFlight(distance,26,1.8,spin,.9,15);
    ball.y=.28;
    kickBall(ball,dir*24/distance*26,side*3/distance*26,flight.lift,{backspin:flight.topspin});
    shapeFlight(ball,spin,distance,FREE_KICK_SPIN_LIMIT);
    let widest=0;
    for(let i=0;i<120 && dir*ball.x<24;i++) {
      stepBall(ball,1/60);
      widest=Math.max(widest,side*ball.z);
    }
    expect(widest).toBeGreaterThan(GOAL_WIDTH/2);
    expect(dir*ball.x).toBeGreaterThanOrEqual(24);
    expect(ball.z*side).toBeCloseTo(3,1);
    expect(ball.vz*side).toBeLessThan(0);
  }
});

it.each([-1,1])("keeps outward slices and curls wide deliveries back in, direction %i",dir=>{
  for(const side of [-1,1]){
    const wide=freeKickSpin(dir,side*9,-side*2,.8,1,true,false,23);
    const slice=freeKickSpin(dir,0,side*4,.8,1,false,true,23);
    expect(wide*side*dir).toBeLessThan(0);
    expect(slice*side*dir).toBeGreaterThan(0);
    expect(Math.abs(slice)).toBeLessThan(Math.abs(wide));
  }
});
