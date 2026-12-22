import { describe, expect, it } from "vitest";
import { createFlickBall } from "./FlickBall";
import {
  applyFlickImpulse,
  createFigure,
  figureSpeed,
  FLICK_MAX_POWER,
  FLICK_POWER_SCALE,
  flickPowerFromPull,
} from "./FlickFigure";
import { FLICK_PITCH, halfLength } from "./FlickPitch";
import {
  collideFigureBall,
  estimateFlickCoastDistance,
  everythingSettled,
  FLICK_FIGURE_FRICTION,
  FLICK_REST_SPEED,
  stepFlickWorld,
  updateFigureLean,
} from "./FlickPhysics";

describe("FlickPhysics", () => {
  it("applies flick impulse opposite the pull-back", () => {
    const fig = createFigure("a", "home", "CM", 0, 0, false);
    // Pull south (−Z) → travel north (+Z); full-pitch min pull is ~0.55m
    expect(applyFlickImpulse(fig, 0, -4)).toBe(true);
    expect(fig.vz).toBeGreaterThan(0);
    expect(Math.abs(fig.vx)).toBeLessThan(0.01);
  });

  it("rejects tiny pulls", () => {
    const fig = createFigure("a", "home", "CM", 0, 0, false);
    expect(applyFlickImpulse(fig, 0.1, 0.1)).toBe(false);
    expect(figureSpeed(fig)).toBe(0);
  });

  it("snaps lean upright when settled — no wobble", () => {
    const fig = createFigure("a", "home", "CM", 0, 0, false);
    fig.vx = 4;
    fig.vz = 0;
    updateFigureLean(fig);
    expect(fig.settled).toBe(false);
    expect(Math.abs(fig.leanZ) + Math.abs(fig.leanX)).toBeGreaterThan(0);

    fig.vx = 0;
    fig.vz = 0;
    updateFigureLean(fig);
    expect(fig.settled).toBe(true);
    expect(fig.leanX).toBe(0);
    expect(fig.leanZ).toBe(0);
  });

  it("damps motion until the world settles", () => {
    const fig = createFigure("a", "home", "CM", 0, 0, false);
    fig.vx = 3;
    fig.vz = 1;
    fig.settled = false;
    const ball = createFlickBall(FLICK_PITCH);
    for (let i = 0; i < 240; i++) stepFlickWorld([fig], ball, 1 / 60, FLICK_PITCH);
    expect(figureSpeed(fig)).toBeLessThanOrEqual(FLICK_REST_SPEED);
    expect(everythingSettled([fig], ball)).toBe(true);
    expect(fig.leanX).toBe(0);
    expect(fig.leanZ).toBe(0);
  });

  it("max-power flick coasts at least a half-length on the REAL pitch", () => {
    const coast = estimateFlickCoastDistance(FLICK_MAX_POWER);
    expect(coast).toBeGreaterThanOrEqual(halfLength(FLICK_PITCH));
    // Pull that saturates the cap (~FLICK_MAX_POWER / scale).
    const pull = FLICK_MAX_POWER / FLICK_POWER_SCALE + 0.5;
    expect(flickPowerFromPull(-pull, 0)).toBe(FLICK_MAX_POWER);

    // Travel along +X (pitch length) so touchlines do not clip the coast.
    const startX = -halfLength(FLICK_PITCH) + 8;
    const fig = createFigure("a", "home", "CM", startX, 0, false);
    applyFlickImpulse(fig, -pull, 0);
    const ball = createFlickBall(FLICK_PITCH);
    ball.x = 0;
    ball.z = 30; // keep clear of the figure path
    for (let i = 0; i < 900; i++) stepFlickWorld([fig], ball, 1 / 60, FLICK_PITCH);
    const travelled = fig.x - startX;
    // Soft walls / rest cutoff leave a little short of analytic coast — still past half.
    expect(travelled).toBeGreaterThan(halfLength(FLICK_PITCH) * 0.92);
    expect(FLICK_FIGURE_FRICTION).toBeLessThan(2.2);
  });

  it("medium pull still covers a useful mid-range (~25m+)", () => {
    const power = flickPowerFromPull(0, -4);
    expect(estimateFlickCoastDistance(power)).toBeGreaterThan(25);
  });

  it("closing flick transfers most figure speed into the ball", () => {
    const fig = createFigure("a", "home", "ST", 0, 0, false);
    fig.vx = 40;
    fig.vz = 0;
    const ball = createFlickBall(FLICK_PITCH);
    ball.x = fig.radius + ball.radius - 0.05;
    ball.z = 0;
    ball.vx = 0;
    ball.vz = 0;
    expect(collideFigureBall(fig, ball)).toBe(true);
    expect(Math.hypot(ball.vx, ball.vz)).toBeGreaterThan(35);
  });

  it("fast flick still hits the full ball disc across a long frame (no tunneling)", () => {
    const fig = createFigure("a", "home", "ST", 0, 0, false);
    // 50ms hitch at near-max power: travel ≫ base+ball, so end-of-frame alone would miss.
    fig.vx = 118;
    fig.vz = 0;
    const ball = createFlickBall(FLICK_PITCH);
    ball.x = 2.5;
    ball.z = 0;
    ball.vx = 0;
    ball.vz = 0;
    const startDist = Math.hypot(ball.x - fig.x, ball.z - fig.z);
    expect(startDist).toBeGreaterThan(fig.radius + ball.radius);
    stepFlickWorld([fig], ball, 1 / 20, FLICK_PITCH);
    expect(Math.hypot(ball.vx, ball.vz)).toBeGreaterThan(40);
  });
});

describe("Flickball contact and rails",()=>{
  it("deflects a cut along the contact normal and leaves a separating ball alone",()=>{
    const f=createFigure("f","home","ST",0,0,false);
    const b=createFlickBall();
    Object.assign(b,{x:1,z:.96});
    f.vx=30;
    expect(collideFigureBall(f,b)).toBe(true);
    expect(b.vz).toBeCloseTo(b.vx*.96);
    const velocity=[b.vx,b.vz];
    b.x-=.03;
    expect(collideFigureBall(f,b)).toBe(false);
    expect([b.vx,b.vz]).toEqual(velocity);
  });
  it("rebounds from a stationary keeper and the goalpost",()=>{
    const keeper=createFigure("gk","away","GK",3,0,true);
    const b=createFlickBall();
    b.vx=40;
    expect(stepFlickWorld([keeper],b,.06)).toBe("away");
    expect(b.vx).toBeLessThan(0);
    Object.assign(b,{x:FLICK_PITCH.length/2-1,z:FLICK_PITCH.goalWidth/2,vx:40});
    stepFlickWorld([],b,.05);
    expect(b.vx).toBeLessThan(0);
  });
  it.each([-1,1])("reflects off both boundaries but keeps the goal open (%i)",sign=>{
    const b=createFlickBall();
    const x=sign*(FLICK_PITCH.length/2-1), z=sign*(FLICK_PITCH.width/2-1);
    Object.assign(b,{x,z,vx:sign*30,vz:sign*30});
    stepFlickWorld([],b,.08,FLICK_PITCH,true);
    expect(b.vx*sign).toBeLessThan(0);
    expect(b.vz*sign).toBeLessThan(0);
    Object.assign(b,{x,z:0,vx:sign*30,vz:0});
    stepFlickWorld([],b,.08,FLICK_PITCH,true);
    expect(sign*b.x-b.radius).toBeGreaterThanOrEqual(FLICK_PITCH.length/2);
  });
});

it("reopens the goal after a fresh counter strike",()=>{
  const ball=createFlickBall();
  ball.wallBounce=true;
  const f=createFigure("a","home","ST",halfLength()-2.1,0,false);
  f.vx=60;
  ball.x=halfLength()-.8;
  expect(collideFigureBall(f,ball)).toBe(true);
  expect(ball.wallBounce).toBe(false);
  stepFlickWorld([],ball,.05,FLICK_PITCH,true,true);
  expect(ball.x).toBeGreaterThanOrEqual(halfLength()+ball.radius);
});
