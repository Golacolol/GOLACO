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

it.each([-1,1])("catches a drive, stretches, then drops the ball at end %i",end=>{
  const strike=(speed:number,hz:number)=>{
    const ball={x:end*(HALF_LENGTH+.2),y:1.6,z:.4,vx:end*speed,vy:0,vz:0,spinX:0,spinY:0};
    const hits:string[]=[];
    let furthest=0;
    for(let i=0;i<2*hz;i++){
      stepScoredBall(ball,1/hz,h=>hits.push(h.panel));
      furthest=Math.max(furthest,end*ball.x-HALF_LENGTH);
    }
    expect(hits).toEqual(["back"]);
    expect(ball.y).toBeCloseTo(BALL_RADIUS,2);
    expect(end*ball.x-HALF_LENGTH).toBeLessThan(furthest-.1);
    return furthest;
  };
  const hard=strike(30,60);
  expect(hard).toBeGreaterThan(strike(11,60)+.25);
  expect(hard).toBeCloseTo(strike(30,120),1);
  expect(hard).toBeCloseTo(strike(30,30),1);
});

it("shares moving seams, pins the frame and restores the open mesh after a double impact",()=>{
  const goals=createGoals(), goal=goals.children[1];
  const pos=(name:string)=>(goal.getObjectByName(name) as Mesh).geometry.getAttribute("position");
  const roof=pos("net-roof"), side=pos("net-side"), back=pos("back-net");
  const rest=Array.from(roof.array);
  const wave=netRipple(goals,HALF_LENGTH+1.4,2.33,2.9,16,"roof");
  wave.strike({panel:"side",x:HALF_LENGTH+1.6,y:2.17,z:3.55,speed:13});
  wave(.035);
  expect(Math.max(...Array.from(roof.array).filter((_,i)=>i%3===1))).toBeGreaterThan(GOAL_HEIGHT+.05);
  expect(side.getX(side.count-1)).toBeLessThan(-GOAL_WIDTH/2);
  expect(roof.getX(0)).toBeCloseTo(-GOAL_WIDTH/2);
  expect(roof.getY(0)).toBeCloseTo(GOAL_HEIGHT);
  expect(roof.getX(roof.count-61)).toBeCloseTo(back.getX(back.count-61));
  wave(1);
  expect(Array.from(roof.array)).toEqual(rest);
});
