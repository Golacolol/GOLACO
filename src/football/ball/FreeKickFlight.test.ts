import { expect, it } from "vitest";
import { Ball } from "./Ball";
import { kickBall, shapeFlight, stepBall } from "./BallPhysics";
import { freeKickFlight } from "./FreeKickFlight";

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
