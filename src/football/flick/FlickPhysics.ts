import { checkFlickGoal, type FlickBallState } from "./FlickBall";
import type { FlickFigureState } from "./FlickFigure";
import { figureSpeed } from "./FlickFigure";
import { FLICK_PITCH, halfLength, halfWidth, type FlickPitchDims } from "./FlickPitch";

/** Rest threshold — slightly higher on full-pitch scale so settle still feels snappy. */
export const FLICK_REST_SPEED = 0.45;
export const FLICK_SETTLE_HOLD = 0.35;

/**
 * Exponential damp rate for figures (1/s). Tuned so a max-power flick coasts
 * past half a REAL pitch (~52m); the old 2.4 left strong flicks short at ~30m.
 */
export const FLICK_FIGURE_FRICTION = 1.85;
const BALL_FRICTION = 1.05;
const MAX_LEAN = 0.18;

/** Coasting distance until speed drops below rest (matches stepFlickFriction). */
export function estimateFlickCoastDistance(
  speed: number,
  friction: number = FLICK_FIGURE_FRICTION,
  rest: number = FLICK_REST_SPEED,
): number {
  if (speed <= rest) return 0;
  return (speed - rest) / friction;
}

export function stepFlickFriction(fig: FlickFigureState, dt: number): void {
  const damp = Math.exp(-FLICK_FIGURE_FRICTION * dt);
  fig.vx *= damp;
  fig.vz *= damp;
  if (figureSpeed(fig) < FLICK_REST_SPEED) {
    fig.vx = 0;
    fig.vz = 0;
  }
}

export function stepBallFriction(ball: FlickBallState, dt: number): void {
  const damp = Math.exp(-BALL_FRICTION * dt);
  ball.vx *= damp;
  ball.vz *= damp;
  if (Math.hypot(ball.vx, ball.vz) < FLICK_REST_SPEED * 0.85) {
    ball.vx = 0;
    ball.vz = 0;
  }
}

/** Cosmetic lean from velocity; snap upright when nearly still — no wobble. */
export function updateFigureLean(fig: FlickFigureState): void {
  const sp = figureSpeed(fig);
  if (sp < FLICK_REST_SPEED) {
    fig.leanX = 0;
    fig.leanZ = 0;
    fig.settled = true;
    return;
  }
  fig.settled = false;
  const nx = fig.vx / sp;
  const nz = fig.vz / sp;
  const amt = Math.min(MAX_LEAN, sp * 0.035);
  fig.leanX = -nz * amt;
  fig.leanZ = nx * amt;
}

function resolveCircle(
  ax: number,
  az: number,
  ar: number,
  bx: number,
  bz: number,
  br: number,
): { ox: number; oz: number; overlap: number } | null {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  const min = ar + br;
  if (dist >= min || dist < 1e-8) return null;
  const inv = 1 / dist;
  return { ox: dx * inv, oz: dz * inv, overlap: min - dist };
}

export function collideFigures(a: FlickFigureState, b: FlickFigureState): void {
  const hit = resolveCircle(a.x, a.z, a.radius, b.x, b.z, b.radius);
  if (!hit) return;
  // Keeper bases are attached to a pivot. Rebound the free counter.
  if (a.isGK && b.isGK) return;
  const shareA = a.isGK ? 0 : b.isGK ? 1 : .5;
  const shareB = 1-shareA;
  const push = hit.overlap * 1.04;
  a.x -= hit.ox * push * shareA;
  a.z -= hit.oz * push * shareA;
  b.x += hit.ox * push * shareB;
  b.z += hit.oz * push * shareB;
  // Elastic-ish exchange along normal.
  const relVx = a.vx - b.vx;
  const relVz = a.vz - b.vz;
  const vn = relVx * hit.ox + relVz * hit.oz;
  if (vn <= 0) return;
  const j = -vn * 1.6;
  a.vx += hit.ox * j * shareA;
  a.vz += hit.oz * j * shareA;
  b.vx -= hit.ox * j * shareB;
  b.vz -= hit.oz * j * shareB;
  a.settled = false;
  b.settled = false;
}

/**
 * Planar hit using the full base disc and the full ball radius (not a point).
 * Returns true when the figure meaningfully strikes the ball (for last-touch).
 */
export function collideFigureBall(fig: FlickFigureState, ball: FlickBallState): boolean {
  const hit = resolveCircle(fig.x, fig.z, fig.radius, ball.x, ball.z, ball.radius);
  if (!hit) return false;
  // The lighter ball takes most of the impulse. Preserve tangential motion
  // on cuts and let a separating ball leave without a second impulse.
  const ballShare = fig.isGK ? 1 : .76;
  const { ox, oz, overlap } = hit;
  fig.x -= ox * overlap * (1-ballShare);
  fig.z -= oz * overlap * (1-ballShare);
  ball.x += ox * overlap * ballShare;
  ball.z += oz * overlap * ballShare;
  const closing = (fig.vx-ball.vx)*ox + (fig.vz-ball.vz)*oz;
  if (closing <= .05) return false;
  const impulse = closing * (fig.isGK ? 1.62 : 1.74);
  ball.vx += ox * impulse * ballShare;
  ball.vz += oz * impulse * ballShare;
  fig.vx -= ox * impulse * (1-ballShare);
  fig.vz -= oz * impulse * (1-ballShare);
  fig.settled = false;
  ball.wallBounce=false;
  ball.lastFigureId=fig.id;
  return true;
}

export function clampFigureToPitch(fig: FlickFigureState, dims: FlickPitchDims = FLICK_PITCH): void {
  const hl = halfLength(dims) - fig.radius * 0.85;
  const hw = halfWidth(dims) - fig.radius * 0.85;
  if (fig.x < -hl) {
    fig.x = -hl;
    fig.vx = Math.abs(fig.vx) * 0.35;
  } else if (fig.x > hl) {
    fig.x = hl;
    fig.vx = -Math.abs(fig.vx) * 0.35;
  }
  if (fig.z < -hw) {
    fig.z = -hw;
    fig.vz = Math.abs(fig.vz) * 0.35;
  } else if (fig.z > hw) {
    fig.z = hw;
    fig.vz = -Math.abs(fig.vz) * 0.35;
  }
}

/** Rounded posts always rebound. Optional rails leave both goal mouths open. */
export function clampBallToPitch(ball: FlickBallState, dims: FlickPitchDims = FLICK_PITCH, walls = false, disallowWallGoals = false): void {
  const hl = halfLength(dims);
  const hw = halfWidth(dims);
  const halfG = dims.goalWidth / 2;
  const sx = Math.sign(ball.x);
  const sz = Math.sign(ball.z);
  const post = resolveCircle(sx*hl, sz*halfG, .07, ball.x, ball.z, ball.radius);
  if (sx && sz && post) {
    ball.x += post.ox * post.overlap;
    ball.z += post.oz * post.overlap;
    const approach = ball.vx*post.ox + ball.vz*post.oz;
    if (approach < 0) {
      ball.vx -= 1.78 * approach * post.ox;
      ball.vz -= 1.78 * approach * post.oz;
    }
  }
  if (walls) {
    if (Math.abs(ball.z) > hw-ball.radius) {
      ball.z = sz*(hw-ball.radius);
      if (ball.vz*sz > 0) { ball.vz *= -.86; ball.wallBounce=true; }
    }
    // After a bank shot the goal line is a continuous cushion until a
    // counter touches the ball. Resolve inside each substep, before scoring.
    const closed = disallowWallGoals && ball.wallBounce;
    if ((closed || Math.abs(ball.z) >= halfG) && Math.abs(ball.x) > hl-ball.radius) {
      ball.x = sx*(hl-ball.radius);
      if (ball.vx*sx > 0) { ball.vx *= -.86; ball.wallBounce=true; }
    }
  }
  ball.y = dims.playY + ball.radius;
}

export type FlickRestartKind = "throwIn" | "corner" | "goalKick";

export interface FlickRestart {
  kind: FlickRestartKind;
  /** Side that takes the restart. */
  awardTo: "home" | "away";
  x: number;
  z: number;
}

/**
 * Subbuteo-style out-of-play:
 * - Touchline → throw-in to the side that did not last touch (possession lost).
 * - Own goal-line (outside mouth) last touched by defender → corner to attacker.
 * - Own goal-line last touched by attacker → goal-kick to defender.
 */
export function checkFlickOutOfPlay(
  ball: FlickBallState,
  lastTouch: "home" | "away" | null,
  dims: FlickPitchDims = FLICK_PITCH,
): FlickRestart | null {
  if (checkFlickGoal(ball, dims)) return null;
  const hl = halfLength(dims);
  const hw = halfWidth(dims);
  const halfG = dims.goalWidth / 2;
  const touch = lastTouch ?? "home";

  if (ball.z - ball.radius >= hw || ball.z + ball.radius <= -hw) {
    const awardTo: "home" | "away" = touch === "home" ? "away" : "home";
    const z = ball.z >= 0 ? hw - ball.radius * 0.2 : -hw + ball.radius * 0.2;
    const x = Math.max(-hl + 3, Math.min(hl - 3, ball.x));
    return { kind: "throwIn", awardTo, x, z };
  }

  // Away goal-line (+X), outside the mouth.
  if (ball.x - ball.radius >= hl && Math.abs(ball.z) > halfG) {
    if (touch === "away") {
      const z = ball.z >= 0 ? hw - 0.8 : -hw + 0.8;
      return { kind: "corner", awardTo: "home", x: hl - 0.8, z };
    }
    return { kind: "goalKick", awardTo: "away", x: hl - Math.min(dims.boxDepth * 0.35, 6), z: 0 };
  }
  // Home goal-line (−X), outside the mouth.
  if (ball.x + ball.radius <= -hl && Math.abs(ball.z) > halfG) {
    if (touch === "home") {
      const z = ball.z >= 0 ? hw - 0.8 : -hw + 0.8;
      return { kind: "corner", awardTo: "away", x: -hl + 0.8, z };
    }
    return { kind: "goalKick", awardTo: "home", x: -hl + Math.min(dims.boxDepth * 0.35, 6), z: 0 };
  }
  return null;
}

export function everythingSettled(
  figures: FlickFigureState[],
  ball: FlickBallState,
): boolean {
  if (Math.hypot(ball.vx, ball.vz) > FLICK_REST_SPEED * 0.9) return false;
  for (const f of figures) {
    if (figureSpeed(f) > FLICK_REST_SPEED) return false;
  }
  return true;
}

/**
 * Advance flick physics. Sub-steps when pieces move fast so the full base disc
 * cannot tunnel through the full ball disc in one frame.
 * Returns the side of the last figure that struck the ball this tick (if any).
 */
export function stepFlickWorld(
  figures: FlickFigureState[],
  ball: FlickBallState,
  dt: number,
  dims: FlickPitchDims = FLICK_PITCH,
  walls = false,
  disallowWallGoals = false,
): "home" | "away" | null {
  let maxSp = Math.hypot(ball.vx, ball.vz);
  for (const f of figures) maxSp = Math.max(maxSp, figureSpeed(f));
  const maxTravel = Math.max(0.12, Math.min(dims.figureRadius, dims.ballRadius) * 0.4);
  const steps = Math.max(1, Math.min(64, Math.ceil((maxSp * dt) / maxTravel)));
  const sub = dt / steps;
  let lastStrike: "home" | "away" | null = null;

  for (let s = 0; s < steps; s++) {
    for (const f of figures) {
      f.x += f.vx * sub;
      f.z += f.vz * sub;
      stepFlickFriction(f, sub);
      clampFigureToPitch(f, dims);
      updateFigureLean(f);
    }
    ball.x += ball.vx * sub;
    ball.z += ball.vz * sub;
    stepBallFriction(ball, sub);
    clampBallToPitch(ball, dims, walls, disallowWallGoals);

    for (let i = 0; i < figures.length; i++) {
      for (let j = i + 1; j < figures.length; j++) {
        collideFigures(figures[i]!, figures[j]!);
      }
      if (collideFigureBall(figures[i]!, ball)) lastStrike = figures[i]!.side;
    }
    for (const f of figures) clampFigureToPitch(f, dims);
    clampBallToPitch(ball, dims, walls, disallowWallGoals);
    // Stop at the first crossing, before a fast diagonal shot leaves the mouth.
    if (Math.abs(ball.x) >= halfLength(dims)+ball.radius ||
        Math.abs(ball.z) >= halfWidth(dims)+ball.radius) break;
  }
  return lastStrike;
}
