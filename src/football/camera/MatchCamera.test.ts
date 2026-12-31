import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Ball } from "../ball/Ball";
import type { Player } from "../players/Player";
import { MatchCamera, computeCameraTarget, supportsViewZoom, ZOOMABLE_VIEWS } from "./MatchCamera";
import { FootballState } from "../FootballState";

describe("match camera tracking", () => {
  it("keeps the camera offset with play along the pitch, not parked at midfield", () => {
    const framed = computeCameraTarget(
      "MEDIUM",
      "PLAYER",
      { x: 42, z: 22, vx: 0 },
      { x: 40, z: 20, hasBall: true },
      FootballState.PLAYING,
    );
    expect(framed.lookX).toBeGreaterThan(30);
    expect(framed.lookZ).toBeGreaterThan(14);
    expect(framed.targetZ).toBeGreaterThan(framed.lookZ + 20);
    expect(framed.targetX).toBeGreaterThan(30);
  });

  it("follows the ball into the far corner in ball track mode", () => {
    const framed = computeCameraTarget("WIDE", "BALL", { x: -48, z: -30 }, null, FootballState.PLAYING);
    expect(framed.lookX).toBeCloseTo(-48);
    expect(framed.lookZ).toBeCloseTo(-30);
    expect(framed.targetZ).toBeCloseTo(22);
  });

  it("stays on the camera sideline so the near touchline is in front of the lens", () => {
    const framed = computeCameraTarget("CLOSE", "BALL", { x: 0, z: 32 }, { x: 0, z: 32, hasBall: true }, FootballState.PLAYING);
    expect(framed.targetZ).toBeGreaterThan(framed.lookZ);
    expect(framed.targetY).toBeGreaterThan(12);
  });

  it("frames a close bird's-eye view over the ball with no sideline offset", () => {
    const framed = computeCameraTarget("BIRD", "DYNAMIC", { x: 12, z: -8 }, { x: 40, z: 20, hasBall: true }, FootballState.PLAYING);
    expect(framed.targetX).toBeCloseTo(12);
    expect(framed.targetZ).toBeCloseTo(-8);
    expect(framed.lookX).toBeCloseTo(12);
    expect(framed.lookZ).toBeCloseTo(-8);
    expect(framed.targetZ).toBeCloseTo(framed.lookZ);
    expect(framed.targetY).toBeGreaterThan(30);
    expect(framed.targetY).toBeLessThan(80);
  });

  it("zooms the close bird's-eye view with birdZoom", () => {
    const base = computeCameraTarget("BIRD", "BALL", { x: 0, z: 0 }, null, FootballState.PLAYING, { birdZoom: 1 });
    const inClose = computeCameraTarget("BIRD", "BALL", { x: 0, z: 0 }, null, FootballState.PLAYING, { birdZoom: 1.8 });
    const outFar = computeCameraTarget("BIRD", "BALL", { x: 0, z: 0 }, null, FootballState.PLAYING, { birdZoom: 0.7 });
    expect(inClose.targetY).toBeLessThan(base.targetY);
    expect(outFar.targetY).toBeGreaterThan(base.targetY);
  });

  it("frames a far bird's-eye view over the whole pitch without following the ball", () => {
    const framed = computeCameraTarget("BIRD_FAR", "BALL", { x: 48, z: 22 }, null, FootballState.PLAYING);
    expect(framed.targetX).toBe(0);
    expect(framed.targetZ).toBe(0);
    expect(framed.lookX).toBe(0);
    expect(framed.lookZ).toBe(0);
    expect(framed.targetY).toBeGreaterThan(80);
  });

  it.each(["BIRD", "BIRD_FAR"] as const)("follows the scorer overhead in %s and returns at kick-off", mode => {
    const ball = {x:54,z:1};
    const scorer = {x:44,z:24,facing:Math.PI/4};
    const opts = {birdZoom:1.6};
    const regular = computeCameraTarget(mode,"BALL",ball,null,FootballState.PLAYING,opts);
    const impact = computeCameraTarget(mode,"BALL",ball,null,FootballState.GOAL_CELEBRATION,opts);
    expect(impact).toEqual(regular);
    const framed = computeCameraTarget(mode,"BALL",ball,scorer,FootballState.GOAL_CELEBRATION,opts);
    expect(framed).toMatchObject({targetX:44,targetZ:24,lookX:44,lookZ:24,lookY:0});
    if (mode === "BIRD") expect(framed.targetY).toBeCloseTo(regular.targetY);
    else expect(framed.targetY).toBeLessThan(regular.targetY);
    const restart = computeCameraTarget(mode,"BALL",{x:0,z:0},scorer,FootballState.KICK_OFF,opts);
    expect(restart).toMatchObject({targetX:0,targetZ:0,targetY:regular.targetY});
  });

  it("follows a celebrating scorer from behind toward the corner", () => {
    const framed = computeCameraTarget(
      "MEDIUM",
      "PLAYER",
      { x: 40, z: 20 },
      { x: 44, z: 24, facing: Math.PI / 4 },
      FootballState.GOAL_CELEBRATION,
    );
    expect(framed.lookX).toBeGreaterThan(44);
    expect(framed.lookZ).toBeGreaterThan(24);
    expect(framed.targetX).toBeLessThan(44);
    expect(framed.targetY).toBeLessThan(12);
  });

  it("zooms CLOSE/MEDIUM/WIDE with viewZoom", () => {
    expect(ZOOMABLE_VIEWS).toEqual(["CLOSE", "MEDIUM", "WIDE"]);
    expect(supportsViewZoom("CLOSE")).toBe(true);
    expect(supportsViewZoom("MEDIUM")).toBe(true);
    expect(supportsViewZoom("WIDE")).toBe(true);
    expect(supportsViewZoom("BIRD")).toBe(true);
    expect(supportsViewZoom("PLAYER")).toBe(false);
    expect(supportsViewZoom("BIRD_FAR")).toBe(false);
    const base = computeCameraTarget("MEDIUM", "BALL", { x: 0, z: 0 }, null, FootballState.PLAYING, { viewZoom: 1 });
    const tight = computeCameraTarget("MEDIUM", "BALL", { x: 0, z: 0 }, null, FootballState.PLAYING, { viewZoom: 1.6 });
    expect(tight.targetY).toBeLessThan(base.targetY);
    expect(tight.targetZ - tight.lookZ).toBeLessThan(base.targetZ - base.lookZ);
  });

  it("places the player-perspective camera behind the focus looking level and forward", () => {
    const framed = computeCameraTarget(
      "PLAYER",
      "PLAYER",
      { x: 20, z: 0 },
      { x: 10, z: 0, facing: Math.PI / 2, hasBall: true },
      FootballState.PLAYING,
    );
    expect(framed.targetY).toBeGreaterThan(1.4);
    expect(framed.targetY).toBeLessThan(2.2);
    // Facing +X (sin(π/2)=1): camera sits behind (smaller x) looking forward at eye height.
    expect(framed.targetX).toBeLessThan(10);
    expect(framed.lookX).toBeGreaterThan(framed.targetX);
    expect(framed.lookY).toBeCloseTo(framed.targetY);
  });

  it("keeps player-view look height level when tracking the ball on the ground", () => {
    const framed = computeCameraTarget(
      "PLAYER",
      "BALL",
      { x: 30, z: 8 },
      { x: 10, z: 0, facing: Math.PI / 2, hasBall: false },
      FootballState.PLAYING,
    );
    expect(framed.lookY).toBeCloseTo(framed.targetY);
    expect(framed.lookY).toBeGreaterThan(1.4);
  });
});

it("blends every view from the displayed pose even during another transition", () => {
  const rig = new MatchCamera(16 / 9);
  const ball = { x: 10, y: .11, z: -6, vx: 0, vz: 0 } as Ball;
  const player = { x: 10, z: -6, facing: 1.57, hasBall: true, attackSign: 1 } as Player;
  const step = () => {
    rig.snapshot();
    rig.update(1 / 60, ball, player, FootballState.PLAYING);
  };
  rig.establish();
  for (const mode of ["BIRD", "BIRD_FAR", "PLAYER", "CLOSE", "WIDE", "MEDIUM", "BIRD"] as const) {
    const before = rig.camera.clone();
    rig.setViewMode(mode);
    step();
    rig.pose(0);
    expect(rig.camera.position.distanceTo(before.position)).toBeLessThan(.0001);
    expect(rig.camera.quaternion.angleTo(before.quaternion)).toBeLessThan(.0001);
    expect(rig.camera.fov).toBeCloseTo(before.fov);
    rig.pose(1);
    expect(rig.camera.quaternion.angleTo(before.quaternion)).toBeLessThan(.01);
    expect(Math.abs(rig.camera.fov - before.fov)).toBeLessThan(.1);
    for (let i = 0; i < (mode === "BIRD_FAR" ? 15 : 80); i++) {
      const rotation = rig.camera.quaternion.clone();
      step();
      rig.pose(.5);
      expect(rig.camera.quaternion.angleTo(rotation)).toBeLessThan(.1);
    }
  }
  expect(rig.camera.quaternion.x).toBeCloseTo(-Math.SQRT1_2);
  expect(rig.camera.fov).toBeCloseTo(48);
});

it.each([30,60,120])("eases a long Player handover and a reversed heading at %i Hz",hz=>{
  const rig=new MatchCamera(16/9);
  rig.setViewMode("PLAYER");
  rig.trackMode="PLAYER";
  const ball={x:0,z:0,y:.11,vx:0,vz:0} as Ball;
  const first={x:-20,z:0,facing:Math.PI/2} as Player;
  const next={x:20,z:0,facing:-Math.PI/2} as Player;
  const tick=(p:Player)=>rig.update(1/hz,ball,p,FootballState.AUTOPLAY);
  for(let i=0;i<hz*2;i++) tick(first);
  const start=rig.camera.position.clone();
  tick(next);
  expect(rig.camera.position.distanceTo(start)).toBeLessThan(.03);
  for(let i=0;i<hz*2;i++){
    const last=rig.camera.clone();
    tick(next);
    expect(rig.camera.quaternion.angleTo(last.quaternion)).toBeLessThan(4.51/hz);
    expect(rig.camera.position.distanceTo(last.position)).toBeLessThan(70/hz);
    expect(rig.camera.position.y).toBeCloseTo(1.72);
  }
  expect(rig.camera.position.x).toBeCloseTo(20.28);
});

it.each([-1,1])("frames a user free kick facing goal and restores bird view, direction %s", sign => {
  const rig = new MatchCamera(16/9);
  const ball = { x: 28*sign, y:.11, z:8, vx:0, vz:0 } as Ball;
  const taker = { x:27*sign,z:8,oppGoalX:()=>52.5*sign } as Player;
  rig.setViewMode("BIRD");
  rig.update(2,ball,taker,FootballState.FREE_KICK,{freeKickTaker:taker});
  expect((taker.x-rig.camera.position.x)*sign).toBeGreaterThan(4);
  expect(rig.overhead).toBe(false);
  rig.update(2,ball,taker,FootballState.PLAYING);
  expect(rig.overhead).toBe(true);
  expect(rig.camera.position.y).toBeGreaterThan(10);
});

it("keeps manual celebration movement aligned with the stick when the scorer turns", () => {
  const frame = (facing:number) => computeCameraTarget("MEDIUM","BALL",{x:52,z:0},
    {x:34,z:12,facing,hasBall:false},FootballState.GOAL_CELEBRATION,{manualCelebration:true});
  expect(frame(0)).toEqual(frame(Math.PI));
  expect(frame(0).lookX).toBe(34);
  expect(frame(0).targetZ).toBeGreaterThan(12);
});

it.each([...ZOOMABLE_VIEWS, "BIRD" as const])("keeps fast passes above the HUD at maximum %s zoom", mode => {
  for (const aspect of [16/9, 19.5/9, 9/16]) {
    const rig = new MatchCamera(aspect);
    rig.setViewMode(mode);
    rig.setCameraZoom(3);
    const ball = { x: 46, y: .11, z: -34, vx: 0, vz: 0, vy: 0 } as Ball;
    const focus = { x: 35, z: -13, facing: 1.57, hasBall: false } as Player;
    for (let i=0;i<120;i++) rig.update(1/60,ball,focus,FootballState.PLAYING);
    for (const direction of [1,-1]) {
      ball.vz = 34*direction;
      for (let i=0;i<120;i++) {
        ball.z += ball.vz/60;
        rig.update(1/60,ball,focus,FootballState.PLAYING);
        rig.camera.updateMatrixWorld();
        const screen = new Vector3(ball.x,ball.y,ball.z).project(rig.camera);
        expect(Math.abs(screen.x)).toBeLessThan(.81);
        expect(screen.y).toBeGreaterThan(-.57);
        expect(screen.y).toBeLessThan(.81);
        expect(screen.z).toBeLessThan(1);
      }
    }
  }
});

describe("match opening and whistle camera glides", () => {
  it.each([30, 60])("eases into both halves and out at both whistles at %i Hz", hz => {
    const rig = new MatchCamera(16/9);
    rig.setCameraZoom(1.4);
    const ball = { x:0, z:0, y:.11, vx:0, vz:0 } as Ball;
    const advance = (state: FootballState, seconds: number) => {
      for (let i=0; i<Math.round(seconds*hz); i++) rig.update(1/hz, ball, null, state);
      return rig.camera.position.z;
    };
    rig.preMatch(4);
    for (const whistle of [FootballState.HALF_TIME, FootballState.FULL_TIME]) {
      const start = rig.camera.position.z;
      const live = 52/1.4;
      const opening = advance(FootballState.KICK_OFF, .8);
      expect(opening).toBeGreaterThan((start+live)/2);
      expect(opening).toBeLessThan(start);
      expect(advance(FootballState.KICK_OFF, 1.7)).toBeCloseTo(live);
      const pullback = advance(whistle, 1);
      expect(pullback).toBeGreaterThan(live);
      expect(pullback).toBeLessThan((52+live)/2);
      expect(advance(whistle, 2.1)).toBeCloseTo(52);
      expect(rig.getCameraZoom()).toBeCloseTo(1.4);
    }
  });
});

describe("Wide attack framing",()=>{
  it.each([16/9,9/16])("leads the carrier and frames the box on both flanks at aspect %f",aspect=>{
    for(const dir of [-1,1]) for(const side of [-1,1]){
      const rig=new MatchCamera(aspect);
      const ball={x:0,z:side*24,y:.11,vx:0,vz:0} as Ball;
      const carrier={vx:8*dir,vz:0} as Player;
      const focus={x:0,z:0,hasBall:false} as Player;
      const project=(x:number,z:number)=>new Vector3(x,.11,z).project(rig.camera);
      for(let frame=1;frame<=330;frame++){
        ball.x=dir*8*frame/60;
        rig.update(1/60,ball,focus,FootballState.AUTOPLAY,{carrier});
        rig.camera.updateMatrixWorld();
        const b=project(ball.x,ball.z);
        expect(Math.abs(b.x)).toBeLessThan(.8);
        expect(b.y).toBeGreaterThan(-.56);
        if(frame===120) expect(rig.camera.position.x*dir).toBeGreaterThan(16);
        if(frame>=300) for(const x of [41.5,52.5]){
          const target=project(x*dir,0);
          expect(Math.abs(target.x)).toBeLessThan(.95);
          expect(target.y).toBeGreaterThan(-.55);
          expect(target.y).toBeLessThan(.85);
        }
      }
    }
  });
});

it.each([30,60,120])("keeps a diagonal switch visible without running past its landing at %i Hz",hz=>{
  const rig=new MatchCamera(16/9);
  rig.trackMode="BALL";
  const ball={x:-8,z:-24,y:.11,vx:0,vz:0} as Ball;
  const landing={x:22,z:24};
  for(let i=0;i<2*hz;i++) rig.update(1/hz,ball,null,FootballState.PLAYING);
  ball.vx=15;
  ball.vz=24;
  for(let frame=0;frame<2*hz;frame++){
    ball.x+=ball.vx/hz;
    ball.z+=ball.vz/hz;
    rig.update(1/hz,ball,null,FootballState.PLAYING,{landing});
    rig.camera.updateMatrixWorld();
    const b=new Vector3(ball.x,ball.y,ball.z).project(rig.camera);
    expect(Math.abs(b.x)).toBeLessThan(.79);
    expect(b.y).toBeGreaterThan(-.56);
    expect(b.y).toBeLessThan(.79);
    expect(rig.camera.position.x).toBeLessThan(landing.x+.5);
    if(frame===hz) {
      const receiver=new Vector3(landing.x,1,landing.z).project(rig.camera);
      expect(Math.abs(receiver.x)).toBeLessThan(.95);
      expect(receiver.y).toBeGreaterThan(-.8);
    }
  }
});

describe("zoomed Wide coverage",()=>{
  function screen(rig:MatchCamera, x:number, y:number, z:number){
    rig.camera.updateMatrixWorld();
    return new Vector3(x,y,z).project(rig.camera);
  }

  it.each([16/9,9/16])("keeps a high clearance and the contest below it visible at aspect %f",aspect=>{
    const rig=new MatchCamera(aspect);
    rig.setCameraZoom(1.85);
    const ball={x:-25,y:.11,z:24,vx:0,vy:0,vz:0} as Ball;
    for(let i=0;i<180;i++) rig.update(1/60,ball,null,FootballState.PLAYING);
    const start=rig.camera.position.clone();
    let peak=0,feet=0,step=0;
    for(let i=1;i<=180;i++){
      const t=i/60;
      Object.assign(ball,{x:-25+16*t,z:24-16*t,y:.11+7*t*(3-t),vy:7*(3-2*t),vx:16,vz:-16});
      rig.update(1/60,ball,null,FootballState.PLAYING);
      const b=screen(rig,ball.x,ball.y,ball.z);
      const p=screen(rig,ball.x,0,ball.z);
      peak=Math.max(peak,Math.abs(b.x),b.y);
      feet=Math.max(feet,Math.abs(p.x),-p.y);
      step=Math.max(step,start.distanceTo(rig.camera.position));
      start.copy(rig.camera.position);
    }
    expect.soft(peak).toBeLessThan(.85);
    expect.soft(feet).toBeLessThan(.8);
    expect.soft(step).toBeLessThan(1.5);
    expect(rig.getCameraZoom()).toBe(1.85);
  });

  it.each([FootballState.THROW_IN,FootballState.CORNER])("covers the restart after the ball is repositioned for %s",state=>{
    const rig=new MatchCamera(9/16);
    rig.setCameraZoom(1.85);
    const ball={x:29,y:.11,z:5,vx:0,vy:0,vz:0} as Ball;
    for(let i=0;i<180;i++) rig.update(1/60,ball,null,FootballState.PLAYING);
    ball.x=state===FootballState.CORNER?52:36;
    ball.z=34;
    for(let i=0;i<60;i++){
      rig.update(1/60,ball,null,state);
      const b=screen(rig,ball.x,ball.y,ball.z);
      expect(Math.abs(b.x)).toBeLessThan(.8);
      expect(b.y).toBeGreaterThan(-.56);
    }
  });

  it("keeps a fast pass visible throughout a zoomed Wide camera blend",()=>{
    const rig=new MatchCamera(9/16);
    rig.setCameraZoom(1.85);
    const ball={x:0,y:.11,z:0,vx:0,vy:0,vz:0} as Ball;
    rig.setViewMode("MEDIUM");
    for(let i=0;i<150;i++) rig.update(1/60,ball,null,FootballState.PLAYING);
    rig.setViewMode("WIDE");
    ball.vx=34;
    for(let i=0;i<60;i++){
      rig.snapshot();
      ball.x+=ball.vx/60;
      rig.update(1/60,ball,null,FootballState.PLAYING);
      rig.pose(.5);
      const b=screen(rig,ball.x-ball.vx/120,ball.y,ball.z);
      expect(Math.abs(b.x)).toBeLessThan(.81);
    }
  });
});

it.each([30,60,120])("keeps the next touch visible on a fast reversal in portrait at %i Hz",hz=>{
  const rig=new MatchCamera(9/16);
  rig.setCameraZoom(1.85);
  const ball={x:-16,y:.11,z:25,vx:0,vy:0,vz:0} as Ball;
  const focus={x:-18,z:15,hasBall:false} as Player;
  for(let i=0;i<2*hz;i++) rig.update(1/hz,ball,focus,FootballState.PLAYING);
  let edge=0;
  for(const vx of [30,-30]){
    ball.vx=vx;
    for(let i=0;i<hz;i++){
      ball.x+=vx/hz;
      rig.update(1/hz,ball,focus,FootballState.PLAYING);
      rig.camera.updateMatrixWorld();
      const next=new Vector3(ball.x+vx*.1,1,ball.z).project(rig.camera);
      edge=Math.max(edge,Math.abs(next.x));
    }
  }
  expect(edge).toBeLessThan(.96);
});

it.each([1.15,1.5,1.85])("covers a near-side cross and returns to the selected Wide zoom of %f",zoom=>{
  const rig=new MatchCamera(16/9);
  rig.setCameraZoom(zoom);
  rig.trackMode="BALL";
  const ball={x:44,y:.11,z:33,vx:0,vy:0,vz:0} as Ball;
  for(let i=0;i<180;i++) rig.update(1/60,ball,null,FootballState.AUTOPLAY);
  for(let i=1;i<=120;i++){
    const t=i/60;
    Object.assign(ball,{z:33-22*t,y:.11+7.7*t*(2-t),vy:15.4*(1-t),vz:-22});
    rig.update(1/60,ball,null,FootballState.AUTOPLAY,{landing:{x:44,z:-11}});
    rig.camera.updateMatrixWorld();
    for(const y of [0,ball.y]){
      const point=new Vector3(ball.x,y,ball.z).project(rig.camera);
      expect(point.y).toBeGreaterThan(-.52);
      expect(point.y).toBeLessThan(.75);
    }
  }
  Object.assign(ball,{x:0,z:0,vy:0,vz:0});
  for(let i=0;i<360;i++) rig.update(1/60,ball,null,FootballState.AUTOPLAY);
  expect(rig.camera.position.y).toBeCloseTo(34/zoom,2);
  expect(rig.camera.position.z).toBeCloseTo(52/zoom,2);
});
