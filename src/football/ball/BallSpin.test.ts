import { describe, expect, it } from "vitest";
import { Ball } from "./Ball";
import { kickBall, stepBall, shapeFlight } from "./BallPhysics";

describe("ball spin", () => {
  it("applies sidespin bend while airborne", () => {
    const ball = new Ball();
    kickBall(ball, 18, 0, 4, { sidespin: 1.2, backspin: 0.4 });
    for (let i = 0; i < 45; i++) stepBall(ball, 1 / 60);
    expect(Math.abs(ball.z)).toBeGreaterThan(0.35);
  });

  it("clears spin on reset", () => {
    const ball = new Ball();
    ball.spinY = 1;
    ball.spinX = 0.5;
    ball.reset();
    expect(ball.spinY).toBe(0);
    expect(ball.spinX).toBe(0);
  });
});

it.each([-1,1])("bends a lofted delivery back to its target for spin %i", sign => {
  const ball = new Ball();
  kickBall(ball,26,0,9);
  shapeFlight(ball,sign,23);
  let widest=0;
  for(let i=0;i<90 && ball.x<23;i++) {
    stepBall(ball,1/60);
    widest = Math.max(widest,-sign*ball.z);
  }
  expect(widest).toBeGreaterThan(.8);
  expect(ball.x).toBeGreaterThanOrEqual(23);
  expect(Math.abs(ball.z)).toBeLessThan(.25);
  kickBall(ball,15,0,.4);
  shapeFlight(ball,sign,10);
  expect(ball.spinY).toBe(0);
});
