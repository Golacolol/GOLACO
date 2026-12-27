import { ballProtection } from "./Shield";
import { clamp, boundedNoise, normalize2, stat01 } from "../../core/math";
import { HALF_LENGTH } from "../constants";
import type { Player } from "../players/Player";

export type TackleOutcome =
  | "CLEAN_WIN"
  | "KNOCKED_LOOSE"
  | "DEFLECTION"
  | "RETAIN"
  | "MISS"
  | "FOUL"
  | "YELLOW_CARD"
  | "RED_CARD";

export interface TackleContext {
  distance: number;
  ballDistance: number;
  closingSpeed: number;
  angleAlignment: number;
  /** 1 = fully behind the attacker; 0 = side-on / front. */
  fromBehind: number;
  /** True when the ball is closer to the defender than the attacker's body (clean contact path). */
  ballFirst: boolean;
  throughOnGoal: boolean;
  defenderTackling: number;
  defenderStability: number;
  defenderDefending: number;
  defenderStrength: number;
  attackerControl: number;
  attackerDribbling: number;
  attackerComposure: number;
  attackerSpeed: number;
  pressure: number;
  ballExposure: number;
  timed: boolean;
  slideSpeed: number;
  /** 0..1 commit timing quality (sweet-spot distance). */
  timingQuality?: number;
}

export const TACKLE_COOLDOWN = 1.45;
export const SLIDE_DURATION = 0.32;
export const SLIDE_SPEED = 12.2;
export const SLIDE_CONTACT = 1.22;
export const SLIDE_STAMINA_COST = 0.09;
export const SLIDE_RECOVER_MISS = .68;
export const SLIDE_RECOVER_EARLY = .84;
export const SLIDE_MIN_ENERGY = 0.18;
/** Max start distance for a committed slide (early commits recover longer). */
export const SLIDE_COMMIT_RANGE = 2.3;
/** Sweet-spot contact distance for a well-timed slide (OpenSWOS / open-soccer feel). */
export const SLIDE_TIMING_SWEET_MIN = 0.75;
export const SLIDE_TIMING_SWEET_MAX = 1.55;

/**
 * 0..1 quality of slide timing from start distance — peaks in the sweet spot.
 * Used to bias CLEAN_WIN vs foul/miss.
 */
export function slideTimingQuality(distance: number, windowMul = 1): number {
  const sweetMin = SLIDE_TIMING_SWEET_MIN / Math.max(0.7, windowMul);
  const sweetMax = SLIDE_TIMING_SWEET_MAX * Math.max(0.85, windowMul);
  if (distance < sweetMin * 0.55) return 0.22; // too late / on top of them
  if (distance > SLIDE_COMMIT_RANGE) return 0.08; // way early
  if (distance >= sweetMin && distance <= sweetMax) {
    const mid = (sweetMin + sweetMax) * 0.5;
    const span = (sweetMax - sweetMin) * 0.5 || 0.3;
    return 0.72 + (1 - Math.abs(distance - mid) / span) * 0.28;
  }
  if (distance < sweetMin) return lerp(0.22, 0.72, distance / sweetMin);
  return lerp(0.72, 0.08, (distance - sweetMax) / (SLIDE_COMMIT_RANGE - sweetMax + 0.01));
}

/** Rate the actual contact along the committed line. A toe at the edge of
 * reach or a ball already under the hips is harder to win cleanly. */
export function slideContactQuality(start:number, ready:number, extension:number, ahead:number, across:number) {
  const stretch=clamp((across-.18)/.53,0,1);
  const jammed=clamp((.4-ahead)/.58,0,1);
  const contact=.78+.22*clamp(extension,0,1)-.28*stretch-.32*jammed;
  return clamp(start*(.72+.39*ready)*contact,0,1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function tacklingStat(player: Player): number {
  return player.attrs.tackling ?? player.attrs.defending;
}

export function slideStability(player: Player): number {
  return (player.attrs.balance ?? player.attrs.strength) * .55 + (player.attrs.reactions ?? player.attrs.defending) * .45;
}

/** How much the defender is approaching from behind the attacker (0–1). */
export function approachFromBehind(defender: Player, attacker: Player): number {
  const dx = defender.x - attacker.x;
  const dz = defender.z - attacker.z;
  const len = Math.hypot(dx, dz) || 1;
  const fx = Math.sin(attacker.facing);
  const fz = Math.cos(attacker.facing);
  // Defender sits in the attacker's back cone when this is negative.
  const rear = clamp(-(dx / len) * fx - (dz / len) * fz, 0, 1);
  return rear;
}

export function ballReachedFirst(
  defender: Player,
  attacker: Player,
  ball: { x: number; z: number },
): boolean {
  const toBall = defender.distTo(ball.x, ball.z);
  const toBody = defender.distTo(attacker.x, attacker.z);
  // Prefer the ball if it's meaningfully closer, or sits between defender and attacker.
  if (toBall + 0.22 < toBody) return true;
  const ax = attacker.x - defender.x;
  const az = attacker.z - defender.z;
  const bx = ball.x - defender.x;
  const bz = ball.z - defender.z;
  const aLen = Math.hypot(ax, az) || 1;
  const proj = (bx * ax + bz * az) / aLen;
  return proj > 0.15 && proj < aLen - 0.2 && toBall < toBody + 0.35;
}

/** Attacker running clear toward the defender's goal with the defender trailing. */
export function isThroughOnGoal(attacker: Player, defender: Player): boolean {
  const goalX = defender.ownGoalX();
  const attToGoal = Math.abs(attacker.x - goalX);
  const defToGoal = Math.abs(defender.x - goalX);
  if (attToGoal > 28) return false;
  if (defToGoal + 1.2 < attToGoal) return false; // defender already closer to goal = covering
  const towardGoal = Math.sign(goalX - attacker.x) || attacker.attackSign;
  const carryingIn = attacker.vx * towardGoal > 1.2 || attacker.attackSign === towardGoal;
  return carryingIn && attToGoal < 24;
}

export function buildTackleContext(
  defender: Player,
  attacker: Player,
  ball: { x: number; z: number },
  pressure: number,
  timed: boolean,
): TackleContext {
  const dx = attacker.x - defender.x;
  const dz = attacker.z - defender.z;
  const dist = Math.hypot(dx, dz);
  const faceX = Math.sin(defender.facing);
  const faceZ = Math.cos(defender.facing);
  const dir = dist || 1;
  const angleAlignment = clamp((dx / dir) * faceX + (dz / dir) * faceZ, -1, 1);
  const relVx = attacker.vx - defender.vx;
  const relVz = attacker.vz - defender.vz;
  const closingSpeed = Math.max(0, -(relVx * dx + relVz * dz) / dir);
  const exposure = clamp(attacker.speed / 10, 0.15, 1) * (1.15 - stat01(attacker.attrs.control) * 0.4);
  const slideSpeed = Math.hypot(defender.vx, defender.vz);
  const ballDistance = defender.distTo(ball.x, ball.z);
  return {
    distance: dist,
    ballDistance,
    closingSpeed,
    angleAlignment,
    fromBehind: approachFromBehind(defender, attacker),
    ballFirst: ballReachedFirst(defender, attacker, ball),
    throughOnGoal: isThroughOnGoal(attacker, defender),
    defenderTackling: tacklingStat(defender),
    defenderStability: slideStability(defender),
    defenderDefending: defender.attrs.defending,
    defenderStrength: defender.attrs.strength,
    attackerControl: attacker.attrs.control,
    attackerDribbling: attacker.attrs.dribbling,
    attackerComposure: attacker.attrs.composure,
    attackerSpeed: attacker.speed,
    pressure,
    ballExposure: clamp(exposure*(1-.8*ballProtection(attacker,defender,ball))+.28*attacker.stumbleWeight,0,1),
    timed,
    slideSpeed,
    timingQuality: slideTimingQuality(Math.min(dist, ballDistance)),
  };
}

export function slideSkill(ctx: TackleContext): number {
  return (
    stat01(ctx.defenderTackling) * 0.5 +
    stat01(ctx.defenderDefending) * 0.22 +
    stat01(ctx.defenderStability) * 0.14 +
    stat01(ctx.defenderStrength) * 0.14);
}

export function resolveTackle(ctx: TackleContext): TackleOutcome {
  // Still too far at contact check → miss (early / mistimed).
  if (ctx.distance > SLIDE_CONTACT + 0.35 && ctx.ballDistance > SLIDE_CONTACT + 0.25) return "MISS";

  const skill = slideSkill(ctx);
  const att =
    stat01(ctx.attackerDribbling) * 0.4 +
    stat01(ctx.attackerControl) * 0.35 +
    stat01(ctx.attackerComposure) * 0.25;
  const timingQ = ctx.timingQuality ?? slideTimingQuality(Math.min(ctx.distance, ctx.ballDistance));
  const timing = ctx.timed ? .91+.21*timingQ : .78;
  const angle = (ctx.angleAlignment + 1) / 2;
  const speedFactor = clamp(ctx.slideSpeed / 14, 0.25, 1);
  const range = clamp(1.15 - Math.min(ctx.distance, ctx.ballDistance), 0, 1);

  // Catch the man before the ball from behind → foul territory.
  // Kept deliberately rarer: box slides were flooding the match with penalties.
  if (!ctx.ballFirst && ctx.fromBehind > 0.55) {
    const foulChance = clamp(
      0.06 +
        ctx.fromBehind * 0.22 +
        speedFactor * 0.08 +
        (1 - skill) * 0.16 -
        (ctx.timed ? 0.16*timingQ : 0) +
        boundedNoise(0.05),
      0.02,
      0.55,
    );
    const throughBump = ctx.throughOnGoal ? 0.05 : 0;
    if (Math.random() < foulChance + throughBump) {
      // DOGSO / extreme from-behind + poor timing → red; otherwise yellow or soft foul.
      const red =
        (ctx.throughOnGoal && ctx.fromBehind > 0.7 && speedFactor > 0.75) ||
        (ctx.fromBehind > 0.85 && speedFactor > 0.8 && skill < 0.35 && foulChance > 0.48);
      if (red) return "RED_CARD";
      if (foulChance > 0.42 || ctx.fromBehind > 0.68) return "YELLOW_CARD";
      return "FOUL";
    }
  }

  // A committed slide through the standing leg with the ball out of reach
  // is a trip even from the side. Glancing and parallel runs stay playable.
  if (!ctx.ballFirst && ctx.distance <= .8 && ctx.ballDistance > 1.05 &&
      ctx.slideSpeed > 5 && ctx.closingSpeed > 4 && ctx.angleAlignment > .55) {
    return ctx.fromBehind > .6 || ctx.slideSpeed > 11 ? "YELLOW_CARD" : "FOUL";
  }

  // Sideways clip without ball contact → softer foul chance.
  if (!ctx.ballFirst && ctx.distance < 0.78) {
    const clipChance = clamp(
      (1 - skill) * 0.2 + speedFactor * 0.08 + (1 - angle) * 0.08 + boundedNoise(0.04),
      0.02,
      0.4,
    );
    if (Math.random() < clipChance * 0.32) return "YELLOW_CARD";
    if (Math.random() < clipChance * 0.55) return "FOUL";
  }

  const score =
    0.2 +
    skill * 0.42 +
    range * 0.16 +
    angle * 0.1 +
    (ctx.ballFirst ? 0.18 : -0.12) +
    ctx.pressure * 0.12 +
    ctx.ballExposure * 0.12 +
    clamp(ctx.closingSpeed / 8, 0, 1) * 0.06 +
    timingQ * 0.22 -
    att * 0.32 -
    ctx.fromBehind * 0.14;
  const roll = 0.5 + boundedNoise(0.22);
  const value = score * timing * (0.78 + timingQ * 0.12) * (0.82 + roll * 0.36);

  if (value > 0.76) return "CLEAN_WIN";
  if (value > 0.56) return "KNOCKED_LOOSE";
  if (value > 0.4) return "DEFLECTION";
  if (value > 0.26) return "RETAIN";
  return "MISS";
}

/** Resolve a slide onto a loose ball (intercept / retrieve). */
export function resolveLooseBallSlide(
  defender: Player,
  ball: { x: number; z: number; vx?: number; vz?: number },
  timed: boolean,
): TackleOutcome {
  const dist = defender.distTo(ball.x, ball.z);
  if (dist > SLIDE_CONTACT + 0.4) return "MISS";
  const skill = stat01(tacklingStat(defender)) * 0.55 + stat01(slideStability(defender)) * 0.25 + stat01(defender.attrs.control) * 0.2;
  const timing = timed ? 1.1 : 0.85;
  const ballSpeed = Math.hypot(ball.vx ?? 0, ball.vz ?? 0);
  const intercept = clamp(1.1 - dist, 0, 1) * 0.35 + clamp(ballSpeed / 18, 0, 1) * 0.15;
  const value = (0.28 + skill * 0.5 + intercept) * timing * (0.85 + boundedNoise(0.2));
  if (value > 0.62) return "CLEAN_WIN";
  if (value > 0.42) return "KNOCKED_LOOSE";
  return "MISS";
}

export function slideAimDir(
  defender: Player,
  target: { x: number; z: number },
): { x: number; z: number } {
  const dx = target.x - defender.x;
  const dz = target.z - defender.z;
  if (Math.hypot(dx, dz) < 0.05) {
    return { x: Math.sin(defender.facing), z: Math.cos(defender.facing) };
  }
  return normalize2(dx, dz);
}

/** Check the actual line after the defender has turned. A carrier
 * can step across the slide before the boot reaches the next touch. */
export function risksTrip(defender:Player,carrier:Player,ball:{x:number;z:number},aim:{x:number;z:number}) {
  const dx=carrier.x-defender.x, dz=carrier.z-defender.z;
  const vx=aim.x*SLIDE_SPEED-carrier.vx, vz=aim.z*SLIDE_SPEED-carrier.vz;
  const speed2=vx*vx+vz*vz;
  const closing=dx*vx+dz*vz;
  if (closing<=0 || speed2<16) return false;
  // First contact with the carrier's body, using the live collision radius.
  const discriminant=closing*closing-speed2*(dx*dx+dz*dz-.84*.84);
  if (discriminant<0) return false;
  const t=Math.max(0,(closing-Math.sqrt(discriminant))/speed2);
  if (t>.16) return false;
  const bx=ball.x-defender.x-t*vx, bz=ball.z-defender.z-t*vz;
  // Less alert defenders can misread a marginal touch. An exposed
  // ball between the players remains a legitimate target.
  const a=defender.attrs;
  const read=stat01(.55*(a.defensiveAwareness??a.defending)+.45*(a.reactions??a.defending));
  const margin=.48*(1-read);
  return Math.hypot(bx,bz)>1.05+margin && bx*aim.x+bz*aim.z>0;
}

export interface AiSlideDecision {
  attempt: boolean;
  /** Prefer sliding at the loose ball rather than the carrier. */
  forBall: boolean;
}

/** Natural slide-tackle roles — attackers and creative mids should almost never dive in. */
export function isDefensiveSlideRole(player: Player): boolean {
  const slot = player.slot;
  const pos = player.position;
  if (player.isGK) return false;
  if (slot.includes("CB") || pos === "CB") return true;
  if (slot === "LB" || slot === "RB" || pos === "LB" || pos === "RB") return true;
  if (slot === "LWB" || slot === "RWB" || pos === "LWB" || pos === "RWB") return true;
  if (slot === "DM" || slot.includes("DM") || pos === "DM") return true;
  return false;
}

/**
 * Simulated defenders slide sparingly: through-on-goal trailing, interceptions,
 * or retrieving a pass — and avoid reckless from-behind challenges.
 */
export function shouldAiAttemptTackle(
  distance: number,
  pressure: number,
  possessionTime: number,
  cooldown: number,
): boolean {
  // Legacy gate kept for tests; prefer shouldAiSlideTackle.
  if (cooldown > 0) return false;
  if (distance > 1.25) return false;
  if (possessionTime < 0.45 && pressure < 0.55) return false;
  const urge = clamp(pressure * 0.55 + (possessionTime - 1.2) * 0.12 + (1.25 - distance) * 0.4, 0, 1);
  return urge > 0.48;
}

export function shouldAiSlideTackle(opts: {
  distance: number;
  ballDistance: number;
  pressure: number;
  possessionTime: number;
  cooldown: number;
  recoverTimer: number;
  energy: number;
  fromBehind: number;
  throughOnGoal: boolean;
  ballLoose: boolean;
  tackling: number;
  /** Press/contest willingness — raises attempt rate, not success. */
  aggression?: number;
  commitment?: number;
  /** True for CB/FB/WB/DM — primary slide users. */
  defensiveRole?: boolean;
  /** Team is defending (not in possession / opponent last touch). */
  defending?: boolean;
  /** Opponent pass currently in flight (loose ball from their pass). */
  opponentPassInFlight?: boolean;
  rng?: () => number;
}): AiSlideDecision {
  const rng = opts.rng ?? Math.random;
  const no: AiSlideDecision = { attempt: false, forBall: false };
  if (opts.cooldown > 0 || opts.recoverTimer > 0) return no;
  if (opts.energy < SLIDE_MIN_ENERGY + 0.08) return no;

  const defensiveRole = opts.defensiveRole !== false;
  const defending = opts.defending !== false;
  const aggression = stat01(opts.aggression ?? opts.tackling);

  if (!defending) return no;
  if (!defensiveRole && !opts.throughOnGoal) return no;

  if (opts.ballLoose) {
    if (!opts.opponentPassInFlight) return no;
    if (!defensiveRole) return no;
    if (opts.ballDistance > 3.6 || opts.ballDistance < 0.55) return no;
    const skill = stat01(opts.tackling);
    const urge = clamp((3.1 - opts.ballDistance) * 0.26 + skill * 0.14 + aggression * 0.16, 0, 1);
    if (urge > 0.42 && rng() < 0.22 + skill * 0.12 + aggression * 0.1) return { attempt: true, forBall: true };
    return no;
  }

  if (opts.distance > SLIDE_COMMIT_RANGE + 0.35) return no;
  // Prefer the sweet-spot window — don't dive from too far or when already on top.
  const timingQ = slideTimingQuality(opts.distance);
  if (timingQ < 0.2 && !opts.throughOnGoal) return no;

  if (opts.fromBehind > 0.52 && !opts.throughOnGoal) return no;
  // Through-on-goal: prefer a standing challenge — don't auto-slide every breakaway.
  if (opts.throughOnGoal && opts.fromBehind > 0.55 && rng() < 0.72) return no;
  if (opts.fromBehind > 0.7 && opts.throughOnGoal && rng() < 0.82) return no;

  let urge = 0;
  if (opts.throughOnGoal && opts.distance < 2.8) {
    urge = 0.2 + (1 - opts.distance / 2.8) * 0.16 + (1 - opts.fromBehind) * 0.06;
    if (!defensiveRole) urge *= 0.45;
  } else if (defensiveRole && opts.distance < 2.05 && opts.pressure > 0.52 && opts.possessionTime > 0.85) {
    urge = 0.16 + opts.pressure * 0.12 + (2.05 - opts.distance) * 0.09 + aggression * 0.12;
  } else {
    return no;
  }

  // Tackling = technical willingness to complete; aggression = propensity to dive in.
  urge *= 0.48 + stat01(opts.tackling) * 0.22 + aggression * 0.18;
  urge *= 0.65 + timingQ * 0.4;
  if (!opts.throughOnGoal) urge *= opts.commitment ?? 1;
  if (opts.fromBehind > 0.45) urge *= 0.4;
  if (rng() > clamp(urge, 0, 0.62)) return no;
  return { attempt: true, forBall: false };
}

/** Rough danger zone helper for callers without full player refs. */
export function nearOwnGoal(player: Player, maxDist = 26): boolean {
  return Math.abs(player.x - player.ownGoalX()) < maxDist && Math.abs(player.x) > HALF_LENGTH - maxDist - 8;
}
