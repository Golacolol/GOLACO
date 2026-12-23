import { goalRamp, cornerHeight,type TableDims } from "./TableLayouts";
import type { TableBallState } from "./TableBall";
import type { TableRodState } from "./TableRod";


export type TableGoalSide = "home" | "away" | null;

const FRICTION = 0.28;
const WALL_REST = 0.82;
const MAN_REST = 0.7;
const MAX_SPEED = 13;

export function stepTableBall(
  ball: TableBallState,
  dims: TableDims,
  rods: TableRodState[],
  dt: number,
): TableGoalSide {
  let speed=Math.hypot(ball.vx,ball.vz);
  for(const rod of rods) speed=Math.max(speed,Math.abs(rod.slideVelocity),Math.abs(rod.spinVel)*dims.manHeight*.46);
  const steps = Math.max(1,Math.min(48,Math.ceil(speed*dt/ball.radius)));
  for (let i=0;i<steps;i++) {
    const scored = stepContact(ball,dims,rods,dt/steps,dt*(steps-i-1)/steps);
    if (scored) return scored;
  }
  return null;
}

function stepContact(ball: TableBallState, dims: TableDims, rods: TableRodState[], dt:number, remaining:number): TableGoalSide {
  if(cornerHeight(dims,ball.x,ball.z)>0) {
    ball.vx-=Math.sign(ball.x)*2.2*dt;
    ball.vz-=Math.sign(ball.z)*2.2*dt;
  }
  const ramp=goalRamp(dims);
  const clearWidth=dims.goalWidth/2-ball.radius;
  const depth=Math.abs(ball.x)-ramp.start;
  if(depth>0 && Math.abs(ball.z)<=clearWidth) {
    ball.vx+=Math.sign(ball.x)*4.2*dt;
  }
  // Stop the live step at the line so an angled shot is judged at the posts.
  const toLine=dims.length/2-Math.abs(ball.x);
  if(toLine>=0 && ball.x*ball.vx>0 && Math.abs(ball.vx)*dt>=toLine) {
    const crossingZ=ball.z+ball.vz*toLine/Math.abs(ball.vx);
    if(Math.abs(crossingZ)<=clearWidth) dt=toLine/Math.abs(ball.vx);
  }
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  const zLim = dims.width / 2 - ball.radius - 0.04;
  if (ball.z > zLim) {
    ball.z = zLim;
    ball.vz = -Math.abs(ball.vz) * WALL_REST;
  } else if (ball.z < -zLim) {
    ball.z = -zLim;
    ball.vz = Math.abs(ball.vz) * WALL_REST;
  }

  const xLim = dims.length / 2 - ball.radius - 0.02;
  let descent=0;
  if (Math.abs(ball.x) > xLim) {
    const end = Math.sign(ball.x);
    if (Math.abs(ball.z) <= clearWidth) {
      descent=Math.max(0,Math.abs(ball.x)-ramp.start)*ramp.drop/ramp.run;
      if (Math.abs(ball.x) >= dims.length/2) {
        ball.x=end*dims.length/2;
        ball.y=dims.playY+ball.radius-(dims.length/2-ramp.start)*ramp.drop/ramp.run;
        ball.fallSpeed=Math.abs(ball.vx)*ramp.drop/ramp.run;
        return end>0 ? "home" : "away";
      }
    } else {
      ball.x = end*xLim;
      ball.vx = -end*Math.abs(ball.vx)*WALL_REST;
    }
  }

  for (const rod of rods) {
    collideRod(ball, rod, dims,remaining);
  }

  ball.y=dims.playY+ball.radius-descent+cornerHeight(dims,ball.x,ball.z);
  const damp = Math.exp(-FRICTION * dt);
  ball.vx *= damp;
  ball.vz *= damp;

  const sp = Math.hypot(ball.vx, ball.vz);
  if (sp > MAX_SPEED) {
    ball.vx = (ball.vx / sp) * MAX_SPEED;
    ball.vz = (ball.vz / sp) * MAX_SPEED;
  }

  return null;
}

function collideRod(ball:TableBallState,rod:TableRodState,dims:TableDims,remaining:number):void {
  const reach=dims.manHeight*.46;
  const angle=rod.angle-rod.spinVel*remaining;
  if(.65-(reach+.067)*Math.cos(angle)>ball.radius*2) return;
  const striking=rod.strikeArc>.02 || Math.abs(rod.spinVel)>3;
  const radius=dims.manRadius+ball.radius+(striking?.07:.01);
  const dx=ball.x-(rod.spec.x+reach*Math.sin(angle));
  if(Math.abs(dx)>radius) return;
  const slide=rod.slide*rod.maxSlide-rod.slideVelocity*remaining;
  for(let i=0;i<rod.manZs.length;i++) {
    const dz=ball.z-rod.manZs[i]-slide;
    const dist=Math.hypot(dx,dz);
    if(dist>=radius) continue;
    const nx=dist>1e-6 ? dx/dist : 0;
    const nz=dist>1e-6 ? dz/dist : Math.sign(rod.slideVelocity)||1;
    const dir=rod.spec.side==="home"?1:-1;
    if(striking) {
      const drive=rod.powerSpin ? 12.6 : Math.min(9,3.2+Math.abs(rod.spinVel)*.32);
      if(ball.vx*dir>=drive) continue;
      ball.vx=dir*drive;
      ball.vz+=dz/radius*drive*.22;
    } else {
      // Resolve relative to the moving boot. A lateral tap should transfer
      // down the row without adding a kick along the length of the pitch.
      ball.x+=nx*(radius-dist);
      ball.z+=nz*(radius-dist);
      const closing=(rod.slideVelocity-ball.vz)*nz-ball.vx*nx;
      if(closing<=0) continue;
      const impulse=(1+MAN_REST)*closing;
      ball.vx+=nx*impulse;
      ball.vz+=nz*impulse;
    }
    ball.lastTouch={side:rod.spec.side,rod:rod.spec.index,man:i};
  }
}

export function tableBallNearlyStill(ball: TableBallState): boolean {
  return Math.hypot(ball.vx, ball.vz) < 0.12;
}
