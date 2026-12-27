import { describe, it, expect } from "vitest";
import { Ball } from "./Ball";
import { hitGoalFrame, inGoal, outOfPitch, stepBall } from "./BallPhysics";
import { BALL_RADIUS, HALF_LENGTH, HALF_WIDTH, GOAL_HEIGHT, GOAL_WIDTH } from "../constants";
import { aiShotAimIntent } from "./ShotModel";

describe("match contacts", () => {
  it("rolls consistently across simulation rates without hopping", () => {
    const distances = [20, 30, 60, 120].map(hz => {
      const b = new Ball();
      b.vx = 12;
      for (let i = 0; i < hz; ++i) stepBall(b, 1 / hz);
      expect(b.vy).toBe(0);
      expect(b.vx).toBeGreaterThan(8);
      return b.x;
    });
    expect(Math.max(...distances) - Math.min(...distances)).toBeLessThan(0.15);
  });

  it.each([-1, 1])("requires the whole ball to cross the line at end %i", sign => {
    const ball = new Ball();
    const side = sign < 0 ? "home" : "away";
    ball.x = sign * (HALF_LENGTH + BALL_RADIUS / 2);
    expect(inGoal(ball, side)).toBe(false);
    expect(outOfPitch(ball)).toBeNull();
    ball.x += sign * BALL_RADIUS;
    expect(inGoal(ball, side)).toBe(true);
    ball.x = 0;
    ball.z = sign * (HALF_WIDTH + BALL_RADIUS / 2);
    expect(outOfPitch(ball)).toBeNull();
    ball.z += sign * BALL_RADIUS;
    expect(outOfPitch(ball)).toBe("sideline");
  });

  it.each([-1, 1])("sweeps a driven ball against both posts and the bar at end %i", sign => {
    for (const post of [-1, 0, 1]) {
      const b = new Ball();
      b.x = sign * (HALF_LENGTH + 0.25);
      b.y = post ? 1 : GOAL_HEIGHT + 0.06;
      b.z = post * (GOAL_WIDTH / 2 + 0.06);
      b.vx = sign * 30;
      expect(hitGoalFrame(b, b.x - b.vx / 60, b.y, b.z, 1 / 60)).toBe(true);
      expect(b.vx * sign).toBeLessThan(0);
      expect(Math.abs(b.x)).toBeLessThan(HALF_LENGTH);
    }
  });

  it("targets the exposed side when the keeper covers the near post", () => {
    for (const sign of [1, -1]) {
      const aim = aiShotAimIntent({ shooterX: 42, shooterZ: sign * 7, gkZ: sign * 2, goalX: HALF_LENGTH });
      expect(aim.aimX * sign).toBeLessThan(0);
    }
  });
});

it.each([-1,1])("attacks an exposed near post but respects cover on flank %i",side=>{
  const from={shooterX:42.5,shooterZ:5*side,goalX:52.5,gkX:50.5,gkZ:2.1*side,
    directness:.8,gkVz:-2.5*side};
  expect(aiShotAimIntent(from).aimX*side).toBeGreaterThan(.6);
  expect(aiShotAimIntent({...from,gkVz:0}).aimX*side).toBeLessThan(0);
  const blocker={x:47.5,z:3.85*side,vx:0,vz:0,isGK:false,sentOff:false};
  expect(aiShotAimIntent({...from,blockers:[blocker]}).aimX*side).toBeLessThan(0);
});

it("can finish back across a moving keeper from close range", () => {
  const from = {shooterX:42.5,shooterZ:0,goalX:52.5,gkX:50,gkZ:0};
  for (const side of [-1,1]) {
    const aim = aiShotAimIntent({...from,gkVz:side*4});
    expect(aim.aimX * side).toBeLessThan(0);
    expect(aim.aimY).toBeLessThan(0);
  }
});

it("finds an open net, avoids a covering leg and lifts over a grounded keeper", () => {
  for (const dir of [-1,1]) {
    const open = {shooterX:46*dir, shooterZ:1, goalX:52.5*dir, gkX:44*dir, gkZ:2};
    expect(aiShotAimIntent(open).aimX).toBe(0);
    const blocker = {x:49.25*dir,z:.5,vx:0,vz:0,isGK:false,sentOff:false};
    expect(Math.abs(aiShotAimIntent({...open,blockers:[blocker]}).aimX)).toBeGreaterThan(.4);
    expect(aiShotAimIntent({...open,gkX:50*dir,keeperDown:true}).aimY).toBeGreaterThan(.2);
  }
});

it.each([-1,1])("checks both outer corners against a set keeper attacking in direction %i",dir=>{
  const shot={cleanFinish:true,shooterX:40*dir,shooterZ:0,goalX:52.5*dir,gkX:50*dir,gkZ:.15};
  expect(aiShotAimIntent(shot).aimX).toBeCloseTo(-3.1/3.15);
  const cover={x:46.25*dir,z:-1.55,vx:0,vz:0,isGK:false,sentOff:false};
  expect(aiShotAimIntent({...shot,blockers:[cover]}).aimX).toBeCloseTo(3.1/3.15);
});
