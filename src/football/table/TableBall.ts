import type { TableDims } from "./TableLayouts";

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
  // Brake against the return chute and fall under gravity in table units.
  const centre=dims.length/2+dims.goalDepth/2;
  const depth=Math.min(centre,ball.x*sign+Math.max(2.4,Math.abs(ball.vx))*dt);
  ball.x=sign*depth;
  ball.vx=depth>=centre ? 0 : sign*Math.abs(ball.vx)*Math.exp(-9*dt);
  const limit=dims.goalWidth/2-ball.radius-.02;
  ball.z=Math.max(-limit,Math.min(limit,ball.z+ball.vz*dt));
  ball.vz*=Math.exp(-10*dt);
  if(depth>=dims.length/2+ball.radius) {
    ball.fallSpeed=(ball.fallSpeed??0)+6*dt;
    ball.y=Math.max(dims.playY-.9,ball.y-ball.fallSpeed*dt);
  }
}
