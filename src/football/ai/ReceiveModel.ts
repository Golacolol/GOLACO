/**
 * Pass-receive steering — single integration per frame, arrival-time sprint,
 * natural pace caps. Fixes double movePlayer stacking that made receivers
 * explode toward the ball.
 */
import { clamp } from "../../core/math";
import { stepBall } from "../ball/BallPhysics";
import type { Ball } from "../ball/Ball";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";

export interface ReceiveAim {
  x: number;
  z: number;
  /** Sprint only when a jog would arrive late relative to the ball. */
  sprint: boolean;
  /** Soft cap so receive runs never exceed natural top speed. */
  speedMul: number;
  accelMul: number;
}

/**
 * Lead the intercept a short way along the ball path for ground passes.
 * Longer lead on faster balls; keep it modest so players don't overshoot.
 */
export function receiveLeadSeconds(ball: Ball): number {
  const ground = Math.hypot(ball.vx, ball.vz);
  // Longer lead on fast ground / through so receivers face the ball at contact.
  return clamp(0.22 + ground * 0.016, 0.18, 0.55);
}

export function receiveAimPoint(ball: Ball, leadSec?: number): { x: number; z: number } {
  const lead = leadSec ?? receiveLeadSeconds(ball);
  return {
    x: ball.x + ball.vx * lead,
    z: ball.z + ball.vz * lead,
  };
}

/**
 * Decide sprint vs jog from arrival timing — never force sprint on every receive.
 */
export function planReceiveRun(
  receiver: Player,
  ball: Ball,
  opts?: { speedMul?: number; frictionMul?: number },
): ReceiveAim {
  // Sample the moving pass against the receiver's reachable distance.
  // A player running across the lane must first spend time turning.
  const ground = Math.hypot(ball.vx, ball.vz);
  const baseMul = opts?.speedMul ?? 1;
  const jog = topSpeedFromPace(receiver.attrs.pace, false, false) * baseMul * receiver.energy.speedMultiplier;
  const sprint = topSpeedFromPace(receiver.attrs.pace, true, false) * baseMul * receiver.energy.speedMultiplier;
  const stranded = ground < 3.2 && receiver.distTo(ball.x, ball.z) > 3.2;
  let aim = receiveAimPoint(ball);
  let best = Infinity;
  let late = true;
  let speedMul = .96;
  const path = { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy, vz: ball.vz,
    spinX: ball.spinX, spinY: ball.spinY };
  for (let i = 1; i <= 25; ++i) {
    stepBall(path, .06, opts?.frictionMul);
    const time = i * .06;
    const dist = receiver.distTo(path.x, path.z);
    const along = ((path.x - receiver.x) * receiver.vx + (path.z - receiver.z) * receiver.vz) / Math.max(.1, dist);
    const accelerationTime = .34 * (1 - Math.exp(-time / .34));
    const required = (dist - .78 - along * accelerationTime) / Math.max(.04, time - accelerationTime);
    const miss = Math.max(0, required - sprint) * (time - accelerationTime);
    const cost = miss + time * 1.2 + Math.max(0, required - jog) * .09;
    if (cost < best) {
      best = cost;
      aim = { x: path.x, z: path.z };
      late = required > jog && dist > 2.6;
      speedMul = late ? .98 : clamp(required / Math.max(jog, 1), .28, .96);
    }
    if (required <= jog || Math.hypot(path.vx, path.vz) < .1) break;
  }
  return { ...aim, sprint: late || stranded, speedMul: baseMul * (stranded ? 1.05 : speedMul),
    accelMul: stranded ? 1.18 : 1.05 };
}

/** True when aerial / lofted logic should own the run (landing prediction). */
export function receiveIsAerialOwned(ball: Ball, incomingAerial: boolean, _hasLanding = false): boolean {
  // Ground passes always set a landing marker for the camera — that must NOT disable steerPassReceiver.
  void _hasLanding;
  // Align with isAerialBall height. Do NOT keep ownership solely because the
  // lofted flag is still set after the ball has settled — that parked LB/RB
  // outlets on a stale marker while the ball died short of their feet.
  if (ball.y > 1.28) return true;
  if (incomingAerial && (ball.y > 0.85 || ball.vy > 1.15)) return true;
  return false;
}
