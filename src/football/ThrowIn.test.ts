import { describe, expect, it } from "vitest";
import { Ball } from "./ball/Ball";
import { kickBall, stepBall } from "./ball/BallPhysics";
import { HALF_LENGTH, HALF_WIDTH } from "./constants";
import {
  TOUCHLINE_SAFE_MARGIN,
  throwInKickVector,
  throwInLanding,
  throwInMaxDistance,
  throwInReceiveSpot,
} from "./ThrowIn";

describe("throw-in delivery", () => {
  it("caps the strongest throws at about half the pitch width", () => {
    expect(throwInMaxDistance(1)).toBeLessThan(HALF_WIDTH * 0.5);
    expect(throwInMaxDistance(99)).toBeCloseTo(HALF_WIDTH, 5);
  });

  it("clamps a long aimed throw to the thrower's strength range", () => {
    const weak = throwInLanding(0, 34, 40, 0, 40, 1);
    const strong = throwInLanding(0, 34, 40, 0, 95, 1);
    expect(weak.dist).toBeLessThan(strong.dist);
    expect(strong.dist).toBeLessThanOrEqual(HALF_WIDTH + 0.01);
  });

  it("never lands a throw along the touchline", () => {
    const along = throwInLanding(0, HALF_WIDTH - 0.32, 12, HALF_WIDTH - 0.5, 80, 0.8);
    expect(Math.abs(along.z)).toBeLessThanOrEqual(HALF_WIDTH - TOUCHLINE_SAFE_MARGIN + 0.01);
    expect(Math.sign(along.z - (HALF_WIDTH - 0.32))).toBe(-1);
  });

  it("builds a faster kick for longer charged throws", () => {
    const soft = throwInKickVector(0, 34, 0, 20, 70, 0.1);
    const hard = throwInKickVector(0, 34, 0, 10, 90, 1);
    expect(Math.hypot(hard.vx, hard.vz)).toBeGreaterThan(Math.hypot(soft.vx, soft.vz));
    expect(soft.vy).toBeGreaterThanOrEqual(2.2);
    expect(hard.vy).toBeGreaterThan(soft.vy);
  });

  it("places the receive spot inside the touchline", () => {
    const spot = throwInReceiveSpot(10, HALF_WIDTH - 0.32, 1);
    expect(Math.abs(spot.z)).toBeLessThanOrEqual(HALF_WIDTH - TOUCHLINE_SAFE_MARGIN + 0.01);
  });
});

it.each([-1,1])("keeps a charged throw near goal line %i in play from both sides",dir=>{
  for (const side of [-1,1]) {
    const x=dir*(HALF_LENGTH-.6), z=side*(HALF_WIDTH-.02);
    const land=throwInLanding(x,z,x+dir*15,z-side*12,97,1);
    const b=Object.assign(new Ball(),{x,z,y:2.08});
    const kick=throwInKickVector(x,z,land.x,land.z,97,1,b.y);
    kickBall(b,kick.vx,kick.vz,kick.vy);
    for(let i=0;i<120 && b.bounceAge===Infinity;i++){
      stepBall(b,1/60);
      expect(Math.abs(b.x)).toBeLessThan(HALF_LENGTH);
      expect(Math.abs(b.z)).toBeLessThan(HALF_WIDTH);
    }
    expect(Number.isFinite(b.bounceAge)).toBe(true);
    expect(Math.hypot(b.x-land.x,b.z-land.z)).toBeLessThan(1);
  }
});

it.each([-1,1])("leaves room to bounce and run on towards goal %i",dir=>{
  for (const friction of [1,.86]) for (const inward of [5,12,18])
  for(const flank of [-1,1]) for(const hz of [30,60]) for(const depth of [30,34,38,40,42,44,46,48,50,52]){
    const x=dir*depth, z=flank*(HALF_WIDTH-.02);
    const land=throwInLanding(x,z,x+dir*14,z-flank*inward,90,1,dir);
    const ball=Object.assign(new Ball(),{x,z,y:2});
    const kick=throwInKickVector(x,z,land.x,land.z,90,.85,ball.y);
    kickBall(ball,kick.vx,kick.vz,kick.vy);
    for(let i=0;i<5*hz;i++) stepBall(ball,1/hz,friction);
    expect(ball.x*dir).toBeLessThan(HALF_LENGTH);
  }
});
