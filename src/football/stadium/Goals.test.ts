import type { Mesh } from "three";
import { stepScoredBall } from "../ball/BallPhysics";
import { describe, expect, it } from "vitest";
import { BALL_RADIUS, GOAL_HEIGHT, GOAL_WIDTH, HALF_LENGTH } from "../constants";
import { createGoals, netRipple } from "./Goals";

describe("createGoals", () => {
  function postLineXs(halfLength?: number): number[] {
    const g = createGoals(halfLength);
    const xs = new Set<number>();
    g.traverse((obj) => {
      if (obj.name !== "goal-post") return;
      xs.add(Math.round(obj.position.x * 100) / 100);
    });
    return [...xs].sort((a, b) => a - b);
  }

  it("defaults to the FIFA half-length goal lines", () => {
    expect(postLineXs()).toEqual([-HALF_LENGTH, HALF_LENGTH]);
  });

  it("can sit on a community pitch goal line", () => {
    expect(postLineXs(50)).toEqual([-50, 50]);
  });
});

it("absorbs a rising angled shot at the roof and side net", () => {
  const ball = {x:HALF_LENGTH+.2,y:2.2,z:3.45,vx:18,vy:8,vz:7,spinX:0,spinY:0};
  stepScoredBall(ball,.12);
  expect(ball.y).toBeLessThanOrEqual(GOAL_HEIGHT-BALL_RADIUS);
  expect(ball.z).toBeLessThanOrEqual(GOAL_WIDTH/2-BALL_RADIUS);
  expect(ball.vz).toBeLessThan(0);
  expect(ball.vy).toBeLessThan(0);
});

it("flexes only the struck net and releases its tension", () => {
  const goals = createGoals();
  const displacement = (i:number) => {
    const pos = (goals.children[i].getObjectByName("back-net") as Mesh).geometry.getAttribute("position");
    return Math.max(...Array.from({length:pos.count},(_,j)=>Math.abs(pos.getZ(j))));
  };
  const pulse = netRipple(goals, HALF_LENGTH+1.89,1,1,28);
  pulse(.08);
  expect(displacement(1)).toBeGreaterThan(.2);
  expect(displacement(0)).toBe(0);
  expect(pulse(1)).toBe(false);
  expect(displacement(1)).toBe(0);
});
