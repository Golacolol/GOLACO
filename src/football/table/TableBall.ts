import { goalRamp, type TableDims } from "./TableLayouts";

export interface TableBallState {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  radius: number;
  fallSpeed?:number;
  lastTouch?: {side:"home"|"away";rod:number;man:number};
}

export function createTableBall(dims: TableDims): TableBallState {
  return {
    x: 0,
    z: 0,
    y: dims.playY + dims.ballRadius,
    vx: 0,
    vz: 0,
    radius: dims.ballRadius,
  };
}

export function serveTableBall(ball: TableBallState, dims: TableDims, toward: "home" | "away"): void {
  ball.lastTouch=undefined;
  ball.fallSpeed=0;
  ball.x = 0;
  ball.z = (Math.random() - 0.5) * dims.width * 0.25;
  ball.y = dims.playY + dims.ballRadius;
  const dir = toward === "home" ? -1 : 1;
  ball.vx = dir * (2.6 + Math.random() * 1.6);
  ball.vz = (Math.random() - 0.5) * 1.8;
}

export function resetTableBallIdle(ball: TableBallState, dims: TableDims): void {
  ball.lastTouch=undefined;
  ball.fallSpeed=0;
  ball.x = 0;
  ball.z = 0;
  ball.y = dims.playY + dims.ballRadius;
  ball.vx = 0;
  ball.vz = 0;
}

/**
 * Animate a scored ball into the black goal mouth (past the goal line, drop into abyss).
 * `scoredBy` is the side that scored (home attacks +x).
 */
export function stepGoalSink(
  ball: TableBallState,
  dims: TableDims,
  scoredBy: "home" | "away",
  dt: number,
): void {
  const sign = scoredBy === "home" ? 1 : -1;
  const ramp=goalRamp(dims);
  const centre=dims.length/2+dims.goalDepth/2;
  const previous=ball.x*sign;
  const speed=Math.abs(ball.vx);
  const end=ramp.start+ramp.run;
  const onRamp=previous<end;
  const next=Math.min(centre,previous+speed*dt+(onRamp ? 2.1*dt*dt : 0));
  ball.x=sign*next;
  ball.vx=next>=centre ? 0 : sign*(onRamp ? speed+4.2*dt : speed*Math.exp(-5*dt));
  const limit=dims.goalWidth/2-ball.radius;
  ball.z=Math.max(-limit,Math.min(limit,ball.z+ball.vz*dt));
  ball.vz*=Math.exp(-10*dt);
  let free=dt;
  if(onRamp) {
    const fraction=Math.max(0,Math.min(1,(next-ramp.start)/ramp.run));
    ball.y=dims.playY+ball.radius-ramp.drop*fraction;
    ball.fallSpeed=(speed+4.2*dt)*ramp.drop/ramp.run;
    free=dt*Math.max(0,next-end)/Math.max(.00001,next-previous);
  }
  const down=ball.fallSpeed??0;
  ball.y=Math.max(dims.playY-.9,ball.y-down*free-4.9*free*free);
  ball.fallSpeed=down+9.8*free;
}
