/**
 * Shared pose curves for jump / slide / dive so visuals stay snappy
 * and physically readable (no long floaty hang).
 */
import { clamp, lerp } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { recoverySkill } from "./KeeperFootwork";
import type { Player } from "./Player";

/** Jump height envelope: quick spring → brief peak → fast land. */
export function jumpLift01(progress01: number): number {
  const t = clamp(progress01, 0, 1);
  // Continuous take-off and landing, with the peak at 40% of the action.
  const offset = (t-.4)/(t<.4 ? .4 : .6);
  return 1-offset*offset;
}

/** Max vertical lift in metres for a header jump. */
export function jumpLiftMetres(progress01: number, jumping01 = 0.5): number {
  return jumpLift01(progress01) * (0.22 + jumping01 * 0.27);
}

export type DivePosePhase = "launch" | "stretch" | "land";

export function divePhase(progress01: number): DivePosePhase {
  const t = clamp(progress01, 0, 1);
  if (t < 0.22) return "launch";
  if (t < 0.68) return "stretch";
  return "land";
}

/** Physics and animation share this height, including fatigue on take-off. */
export function headerElevation(p: Player, peak = false): number {
  if (!peak && p.jumpTimer <= 0) return 0;
  const phase = peak ? .4 : timerProgress(p.jumpTimer,p.jumpDuration);
  if (!peak && p.headerLeap) return jumpLift01(phase)*p.headerLeap.peak;
  const spring = clamp((p.attrs.jumping ?? p.attrs.strength ?? 55)/100,0,1);
  return jumpLiftMetres(phase,spring) * (.8+.2*p.energy.value);
}

/** Body roll amount (radians) during a dive — peaks mid-stretch, settles on land. */
export function diveRoll01(progress01: number): number {
  const t = clamp(progress01, 0, 1);
  if (t < 0.22) return (t / 0.22) * 0.55;
  if (t < 0.68) return lerp(0.55, 1, (t - 0.22) / 0.46);
  return lerp(1, .93, (t - 0.68) / 0.32);
}

export type SlidePosePhase = "launch" | "prone" | "recover";

export function slidePhase(sliding: boolean, slideProgress01: number, _recoverProgress01: number): SlidePosePhase {
  if (!sliding) return "recover";
  if (slideProgress01 < 0.28) return "launch";
  return "prone";
}

/** Shared reach at contact for the slide animation and ball collision. */
export function bootExtension(progress: number, readiness = .76): number {
  const t = clamp(progress / .29, 0, 1);
  return t*t*(3-2*t)*(.81+.25*readiness);
}

export function slideFlat01(sliding: boolean, slideProgress01: number, recoverProgress01: number): number {
  if (sliding) {
    if (slideProgress01 < 0.28) return (slideProgress01 / 0.28) * 0.7;
    return lerp(0.7, 1, clamp((slideProgress01 - 0.28) / 0.4, 0, 1));
  }
  // Recover: get up quickly from prone.
  const up = clamp((recoverProgress01 - .05) / .95, 0, 1);
  return 1 - up * up * (3 - 2 * up);
}

/** Progress 0→1 while a countdown timer runs (duration is the start value). */
export function timerProgress(timer: number, duration: number): number {
  if (duration <= 0.001) return 1;
  return clamp(1 - timer / duration, 0, 1);
}

export const JUMP_DURATION_CUE = 0.44;
export const DIVE_DURATION_FULL = 0.58;
export const DIVE_DURATION_CLAIM = 0.36;

/** Start / refresh a jump pose with a capped duration (won't extend floaty hangs). */
export function startJump(player: Player, duration: number): void {
  const d = Math.max(0.12, duration);
  // If already airborne, never re-arm a longer hang — only allow a shorter remnant.
  if (player.jumpTimer > 0.02 && player.jumpDuration > 0) {
    player.jumpTimer = Math.min(player.jumpTimer, d * 0.85);
    return;
  }
  player.jumpDuration = d;
  player.jumpTimer = d;
}

/** Start a GK dive pose toward a lateral sign. */
export function startDive(player: Player, side: number, duration: number): void {
  if (player.getUpTimer > 0) return;
  const d = Math.max(0.18, duration);
  player.diveDirZ = Math.sign(side) || player.diveDirZ || 1;
  // Mirror jump anti-rehang: never fully re-arm a dive that's already in flight.
  if (player.diveTimer > 0.02 && player.diveDuration > 0) {
    player.diveTimer = Math.min(player.diveTimer, d * 0.85);
    return;
  }
  player.smothering = false;
  player.kneeLaunch=undefined;
  player.diveDuration = d;
  player.diveTimer = d;
}

export type KickPosePhase = "windup" | "strike" | "follow";

/** Kick progress 0→1 → wind-up / strike / follow-through. */
export function kickPhase(progress01: number): KickPosePhase {
  const t = clamp(progress01, 0, 1);
  if (t < 0.28) return "windup";
  if (t < 0.52) return "strike";
  return "follow";
}

/**
 * Planting-leg plant amount during a kick (0 upright → 1 planted).
 * Peaks through strike, eases on follow-through.
 */
export function kickPlant01(progress01: number): number {
  const t = clamp(progress01, 0, 1);
  if (t < 0.28) return (t / 0.28) * 0.55;
  if (t < 0.52) return lerp(0.55, 1, (t - 0.28) / 0.24);
  return lerp(1, 0.2, (t - 0.52) / 0.48);
}

/** Swinging-leg kick angle magnitude (radians-ish unit for poseLimbs). */
export function kickSwing01(progress01: number): number {
  const t = clamp(progress01, 0, 1);
  if (t < 0.28) return lerp(-0.35, -1.05, t / 0.28); // wind back
  if (t < 0.52) return lerp(-1.05, 1.15, (t - 0.28) / 0.24); // through ball
  return lerp(1.15, 0.25, (t - 0.52) / 0.48); // decelerate
}

/** First-touch cushion intensity 0→1 while the settle timer runs. */
export function firstTouchCushion01(timer: number, duration = 0.35): number {
  if (timer <= 0 || duration <= 0.001) return 0;
  const t = clamp(timer / duration, 0, 1);
  // Strongest on contact, eases as control settles.
  return Math.sin(t * Math.PI) * 0.85 + t * 0.15;
}

/** Extra torso lean toward the ball during header peak (−1…1 side × lean). */
export function headerLean01(progress01: number): number {
  const t = clamp(progress01, 0, 1);
  // Peak lean around contact window (0.28–0.5 of jump).
  if (t < 0.2) return (t / 0.2) * 0.35;
  if (t < 0.5) return lerp(0.35, 1, (t - 0.2) / 0.3);
  if (t < 0.72) return lerp(1, 0.4, (t - 0.5) / 0.22);
  return lerp(0.4, 0.05, (t - 0.72) / 0.28);
}

/** One clock for reach, landing, plant and rise. Carry fractional time
 * across the boundary even when a simulation uses longer frames. */
export function advanceKeeperPose(p: Player, dt: number, ball?: Ball) {
  if (p.reflexBlock && (p.hasBall || (p.reflexBlock.remaining-=dt)<=0)) p.reflexBlock=undefined;
  if (p.diveTimer > 0) {
    const airborne = Math.min(dt, p.diveTimer);
    p.diveTimer -= airborne;
    dt -= airborne;
    if (p.diveTimer > 0) return;
    const agility = (p.attrs.agility ?? p.attrs.pace ?? 60)/100;
    const reflex = (p.attrs.gkReflexes ?? p.attrs.composure ?? 60)/100;
    const balance = (p.attrs.balance ?? p.attrs.strength ?? 60)/100;
    p.getUpDuration = p.getUpTimer = clamp(.79 - .22*agility - .17*reflex - .12*balance
      + .13*(1-p.energy.value) + (p.hasBall ? .10 : 0), .34, .85);
    p.vx = p.vz = 0;
  }
  // Plant a knee and transfer weight only after landing. A nearby live
  // rebound quickens the rise, while a reversal first needs a change of support.
  if (dt>0 && p.getUpTimer>0 && ball && !p.hasBall && p.keeperReset>0 &&
      (ball.x-p.x)*p.attackSign>-.3 && p.distTo(ball.x,ball.z)<10 &&
      (!ball.ownerId || ball.lastTouchSide!==p.side)) {
    const skill=recoverySkill(p);
    const elapsed=p.getUpDuration-p.getUpTimer;
    const active=clamp((elapsed+dt-(.115-.085*skill))/dt,0,1);
    const lead=clamp(ball.vz*.1,-.65,.65);
    const target=clamp((ball.z+lead-p.z)/1.2,-1,1);
    const reverse=Math.max(0,-target*p.diveDirZ);
    p.recoveryLean+=(target-p.recoveryLean)*(1-Math.exp(-dt*active*(5+10*skill)/(1+reverse)));
    const returning=!ball.ownerId && ball.lastTouchId!==p.id && ball.vx*p.attackSign< -4;
    const secondPush=returning && !reverse ? .28*skill*clamp(p.recoveryLean*target,0,1) : 0;
    dt*=1+active*(.35*skill-.14*reverse+secondPush);
  } else if (p.recoveryLean) p.recoveryLean*=Math.exp(-dt*16);
  p.getUpTimer = Math.max(0,p.getUpTimer-dt);
  if (!p.getUpTimer) {
    p.recoveryLean=0;
    p.smothering=false;
  }
}

/** Height of the chest above the ground as the keeper rolls onto one knee. */
export function keeperUpright(p: Player) {
  if (p.diveTimer > 0) return 1-diveRoll01(timerProgress(p.diveTimer,p.diveDuration));
  if (!p.getUpTimer) return 1;
  const t = timerProgress(p.getUpTimer,p.getUpDuration);
  return .07 + .93*t*t*(3-2*t);
}
