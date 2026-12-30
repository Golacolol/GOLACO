import { netRate, type NetHit, type NetPanel } from "./NetContact";
import { clamp } from "../../core/math";
import {
  BALL_BOUNCE,
  BALL_GRAVITY,
  BALL_RADIUS,
  GOAL_HEIGHT,
  GOAL_DEPTH,
  GOAL_WIDTH,
  HALF_LENGTH,
  HALF_WIDTH,
} from "../constants";
import type { Ball } from "./Ball";

/** Mild quadratic air resistance — slows long flights without killing lofted hang. */
const AIR_DRAG = 0.014;
/** Rolling resistance when the ball is on the carpet. */
const ROLL_FRICTION = 1.65;
/** Spinless ground-hop horizontal loss on each bounce. */
const BOUNCE_GRIP = 0.88;

/** Minimal motion state for physics (avoids allocating THREE meshes when solving kicks). */
export interface BallMotion {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  bounceAge?: number;
}

export function stepBall(ball: BallMotion, dt: number, frictionMul = 1, windZ = 0): void {
  if (ball.bounceAge !== undefined) ball.bounceAge += dt;
  // Integrate with drag before gravity so lofted balls arc naturally.
  const speed3 = Math.hypot(ball.vx, ball.vy, ball.vz);
  if (speed3 > 0.05) {
    const drag = 1 - Math.min(0.55, AIR_DRAG * speed3 * dt * frictionMul);
    ball.vx *= drag;
    ball.vy *= drag;
    ball.vz *= drag;
  }

  const ox = ball.vx;
  const oz = ball.vz;
  const ground = Math.hypot(ox, oz);

  // Magnus-ish sidespin: bend perpendicular to ground velocity while airborne.
  if (ball.y > BALL_RADIUS + 0.08 && Math.abs(ball.spinY) > 0.02 && ground > 1.5) {
    const mag = clamp(ball.spinY * ground * 0.55, -18, 18);
    ball.vx += (-oz / ground) * mag * dt;
    ball.vz += (ox / ground) * mag * dt;
  }
  // Backspin keeps loft alive; topspin dumps earlier.
  if (ball.y > BALL_RADIUS + 0.15 && Math.abs(ball.spinX) > 0.02) {
    ball.vy += clamp(ball.spinX * 2.8, -6, 6) * dt;
  }
  if (windZ !== 0 && ball.y > BALL_RADIUS + 0.2) {
    ball.vz += windZ * dt;
  }

  ball.spinY *= Math.max(0, 1 - 1.15 * dt);
  ball.spinX *= Math.max(0, 1 - 1.35 * dt);

  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;
  // A resting football has a normal force from the turf. Integrating gravity
  // here used to trigger another bounce (and grip loss) every other tick.
  if (ball.y > BALL_RADIUS || ball.vy !== 0) {
    ball.y += (ball.vy - 0.5 * BALL_GRAVITY * dt) * dt;
    ball.vy -= BALL_GRAVITY * dt;
  }

  if (ball.y < BALL_RADIUS) {
    ball.y = BALL_RADIUS;
    if (ball.vy < 0) {
      const impact = Math.abs(ball.vy);
      if (impact > 2.5) ball.bounceAge = 0;
      // Topspin kills bounce; backspin keeps a bit more hop.
      const spinBounce = clamp(1 - ball.spinX * 0.12, 0.82, 1.12);
      ball.vy = impact * BALL_BOUNCE * spinBounce;
      const grip = impact > 4 ? BOUNCE_GRIP * 0.92 : impact > 2 ? BOUNCE_GRIP : 1 - impact * 0.045;
      const bx = ball.vx * grip;
      const bz = ball.vz * grip;
      const g = Math.hypot(bx, bz) || 1;
      const kick = ball.spinY * impact * 0.08;
      ball.vx = bx + (-bz / g) * kick;
      ball.vz = bz + (bx / g) * kick;
      ball.spinY *= 0.55;
      ball.spinX *= 0.4;
      // Spent hop — settle onto the roll instead of micro-bouncing forever.
      if (impact < 0.55) ball.vy = 0;
    } else if (Math.abs(ball.vy) < 0.2) {
      ball.vy = 0;
    }
  }

  const speed = Math.hypot(ball.vx, ball.vz);
  const onGround = ball.y <= BALL_RADIUS + 0.04 && Math.abs(ball.vy) < 0.35;
  if (onGround) {
    const friction = (ROLL_FRICTION + speed * 0.028) * frictionMul;
    const factor = Math.max(0, 1 - friction * dt / Math.max(speed, 0.001));
    ball.vx *= factor;
    ball.vz *= factor;
    ball.spinY *= factor;
    ball.spinX *= factor * 0.9;
    if (speed < 0.1) {
      ball.vx = 0;
      ball.vz = 0;
      ball.spinY = 0;
      ball.spinX = 0;
    }
  }

  // Soft ceiling — keep extreme mis-kicks in-world for recovery.
  if (ball.y > 16) {
    ball.y = 16;
    ball.vy = Math.min(ball.vy, 0);
  }
}

export function kickBall(
  ball: Ball,
  vx: number,
  vz: number,
  vy = 0.4,
  opts?: { sidespin?: number; backspin?: number },
): void {
  ball.bounceAge = Infinity;
  ball.vx = vx;
  ball.vz = vz;
  ball.vy = vy;
  ball.ownerId = null;
  // Default mild backspin on lofted kicks; sidespin from aftertouch / contact.
  ball.spinX = opts?.backspin ?? clamp(vy / 10, -0.35, 0.85);
  ball.spinY = opts?.sidespin ?? 0;
}

/** Shape a kick around its intended line. Use the same drag, lift and
 * spin decay as live play to aim outside the target before curling back. */
export function shapeFlight(ball: BallMotion, spin: number, distance: number, spinLimit=1.25) {
  if (distance<7 || ball.vy<1.1 || Math.abs(spin)<.02) return;
  const speed = Math.hypot(ball.vx,ball.vz);
  if (speed<5) return;
  ball.spinY = clamp(spin,-spinLimit,spinLimit);
  const flight = motionCopy(ball);
  for (let i=0;i<100;i++) {
    stepBall(flight,1/60);
    if (Math.hypot(flight.x-ball.x,flight.z-ball.z)>=distance || flight.y<=BALL_RADIUS) break;
  }
  const dx = flight.x-ball.x, dz = flight.z-ball.z;
  const angle = Math.atan2(dx*ball.vz-dz*ball.vx,dx*ball.vx+dz*ball.vz);
  const c = Math.cos(angle), s = Math.sin(angle);
  const vx = ball.vx;
  ball.vx = c*vx-s*ball.vz;
  ball.vz = s*vx+c*ball.vz;
}

export function motionCopy({x,y,z,vx,vy,vz,spinX,spinY,bounceAge}: BallMotion): BallMotion {
  return {x,y,z,vx,vy,vz,spinX,spinY,bounceAge};
}

/**
 * Header contact impulse — lower power than a kick, with hang / downward nod options.
 */
export function headerKick(
  ball: Ball,
  dirX: number,
  dirZ: number,
  opts: {
    power: number;
    /** Positive = lofted flick; negative leans into a downward nod. */
    lift: number;
    scatter?: number;
  },
): void {
  const len = Math.hypot(dirX, dirZ) || 1;
  const scatter = opts.scatter ?? 0;
  const vx = (dirX / len) * opts.power + (Math.random() - 0.5) * scatter;
  const vz = (dirZ / len) * opts.power + (Math.random() - 0.5) * scatter;
  const vy = clamp(opts.lift, -1.2, 9.5);
  kickBall(ball, vx, vz, vy);
}

/** Peak height of the current parabolic flight (ignoring drag). */
export function flightApexY(ball: Ball): number {
  if (ball.vy <= 0) return ball.y;
  return ball.y + (ball.vy * ball.vy) / (2 * BALL_GRAVITY);
}

export function dribbleBall(ball: Ball, px: number, pz: number, facing: number, control: number): void {
  const ahead = 0.85 + (1 - control / 100) * 0.15;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  ball.x = px + fx * ahead;
  ball.z = pz + fz * ahead;
  ball.y = BALL_RADIUS;
  ball.vx = 0;
  ball.vz = 0;
  ball.vy = 0;
}

/** After the goal is awarded, resolve each cord panel independently.
 * Use the same damped spring as the visible net, including corner impacts. */
export function stepScoredBall(ball: BallMotion, dt: number, hit?:(contact:NetHit)=>void,
    line=HALF_LENGTH, radius=BALL_RADIUS): number {
  if(dt<=0) return 0;
  if(Math.abs(ball.x)<line){
    stepBall(ball,dt);
    return 0;
  }
  const end = Math.sign(ball.x);
  const back = line + GOAL_DEPTH - radius;
  const side = GOAL_WIDTH / 2 - radius;
  const roof = GOAL_HEIGHT - radius;
  let impact = 0;
  const steps = Math.ceil(dt*240), h=dt/steps;
  function contact(panel:NetPanel,axis:"x"|"y"|"z",velocity:"vx"|"vy"|"vz",sign:number,bound:number,previous:number){
    const depth=sign*ball[axis]-bound;
    if(depth<=0) return;
    const v=ball[velocity]*sign;
    const entering=previous<=0 && v>0;
    if(entering){
      if(panel==="back") impact=v;
      if(v>.4) hit?.({panel,x:end*(HALF_LENGTH+Math.min(GOAL_DEPTH,Math.abs(ball.x)-line)),
        y:Math.min(GOAL_HEIGHT,ball.y),z:clamp(ball.z,-GOAL_WIDTH/2,GOAL_WIDTH/2),speed:v});
      ball.spinX*=.2;
      ball.spinY*=.2;
    }
    // Integrate only the part of the frame after first contact.
    const rate=netRate(panel);
    const t=entering ? Math.min(h,depth/v) : h;
    const angle=rate*t, decay=Math.exp(-angle);
    const sin=decay*Math.sin(angle), cos=decay*Math.cos(angle);
    const start=Math.max(0,previous);
    ball[axis]=sign*(bound+start*cos+(start+v/rate)*sin);
    ball[velocity]=sign*(v*cos-(v+2*rate*start)*sin);
    const drag=Math.exp(-t*(panel==="back"?12:5));
    if(axis!=="x") ball.vx*=drag;
    if(axis!=="y") ball.vy*=drag;
    if(axis!=="z") ball.vz*=drag;
  }
  for (let i=0;i<steps;i++) {
    const dx=end*ball.x-back, dy=ball.y-roof, dz=Math.abs(ball.z)-side;
    ball.y-=radius-BALL_RADIUS;
    stepBall(ball,h);
    ball.y+=radius-BALL_RADIUS;
    contact("side","z","vz",Math.sign(ball.z),side,dz);
    contact("roof","y","vy",1,roof,dy);
    contact("back","x","vx",end,back,dx);
    if(end*ball.x<line && end*ball.vx<0) break;
  }
  return impact;
}

export function inGoal(ball: Ball, side: "home" | "away"): boolean {
  const line = side === "home" ? -HALF_LENGTH : HALF_LENGTH;
  const past = side === "home" ? ball.x < line - BALL_RADIUS : ball.x > line + BALL_RADIUS;
  return past && Math.abs(ball.z) + BALL_RADIUS < GOAL_WIDTH / 2 && ball.y + BALL_RADIUS < GOAL_HEIGHT && ball.y > 0;
}

export function outOfPitch(ball: Pick<BallMotion, "x" | "z">): "sideline" | "home-line" | "away-line" | null {
  if (Math.abs(ball.x) > HALF_LENGTH + BALL_RADIUS) {
    return ball.x < 0 ? "home-line" : "away-line";
  }
  if (Math.abs(ball.z) > HALF_WIDTH + BALL_RADIUS) return "sideline";
  return null;
}

/** Sweep the centre against the posts and bar, including shots travelling
 * more than a ball diameter between frames. Coordinates refer to inside edges. */
export function hitGoalFrame(ball: BallMotion, x: number, y: number, z: number, dt: number): boolean {
  if (Math.max(Math.abs(x), Math.abs(ball.x)) < HALF_LENGTH - 0.2) return false;
  const line = Math.sign(x || ball.x) * HALF_LENGTH;
  const dx = ball.x - x, dy = ball.y - y, dz = ball.z - z;
  const tube = 0.06, radius = BALL_RADIUS + tube;
  let first = Infinity, nx = 0, ny = 0, nz = 0;
  for (const side of [-1, 1, 0]) {
    const a = x - line;
    const b = side ? z - side * (GOAL_WIDTH / 2 + tube) : y - GOAL_HEIGHT - tube;
    const du = side ? dz : dy;
    const len2 = dx * dx + du * du;
    const dot = a * dx + b * du;
    const disc = dot * dot - len2 * (a * a + b * b - radius * radius);
    if (dot >= 0 || disc < 0) continue;
    const t = Math.max(0, (-dot - Math.sqrt(disc)) / len2);
    if (t > 1 || t >= first) continue;
    if (side ? y + dy * t > GOAL_HEIGHT + tube : Math.abs(z + dz * t) > GOAL_WIDTH / 2 + tube) continue;
    first = t;
    const norm = Math.hypot(a + dx * t, b + du * t) || 1;
    nx = (a + dx * t) / norm;
    ny = side ? 0 : (b + du * t) / norm;
    nz = side ? (b + du * t) / norm : 0;
  }
  if (!Number.isFinite(first)) return false;
  const impulse = 1.72 * Math.min(0, nx * ball.vx + ny * ball.vy + nz * ball.vz);
  ball.vx -= impulse * nx;
  ball.vy -= impulse * ny;
  ball.vz -= impulse * nz;
  const remaining = dt * (1 - first);
  ball.x = x + dx * first + ball.vx * remaining;
  ball.y = Math.max(BALL_RADIUS, y + dy * first + ball.vy * remaining);
  ball.z = z + dz * first + ball.vz * remaining;
  return true;
}

export function clampBallSoft(ball: Ball): void {
  if (Math.abs(ball.z) > HALF_WIDTH + 6) ball.vz *= -0.4;
  ball.z = clamp(ball.z, -HALF_WIDTH - 8, HALF_WIDTH + 8);
}
