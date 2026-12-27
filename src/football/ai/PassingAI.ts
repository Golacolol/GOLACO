import { bodyAlignment } from "../ball/BodyMechanics";
import { boxTargetScore } from "./BoxMovement";
import { challengeStep } from "../players/DefensiveFootwork";
import { readPlay } from "./PlayerPerception";
import { clamp, dist2, dot2, normalize2, stat01 } from "../../core/math";
import { scorePassCandidate, type PassType } from "../ball/PassModel";
import { HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH } from "../constants";
import { inPenaltyArea } from "../pitch/PitchZones";
import { offsideDepthM, offsideLineX } from "../rules/Offside";
import type { Ball } from "../ball/Ball";
import type { Player } from "../players/Player";
import { setPieceRole } from "./SetPieceAI";
import { playStylePassWeights, type PlayStyleProfile } from "./PlayStyle";
import { TOUCHLINE_SAFE_MARGIN, clampInboundZ } from "../ThrowIn";

/** Buckland-style optimal support pocket (~12–18m). */
export function supportDistanceScore(distance: number, buildup = false): number {
  const optimal = buildup ? 13.5 : 16.5;
  const temp = Math.abs(optimal - distance);
  if (temp >= optimal) return 0;
  return (1 - temp / optimal) * (buildup ? 0.58 : 0.4);
}

/**
 * Hard FindPass gate (Buckland): lane must be pass-safe before scoring soft options.
 * Returns false when an opponent sits in the corridor.
 */
export function isPassSafe(
  passer: Player,
  toX: number,
  toZ: number,
  opponents: Player[],
  minLane = 0.4,
): boolean {
  return passingLaneQuality(passer, toX, toZ, opponents) >= minLane;
}

/**
 * CanShoot gate: clear enough lane + close enough for a forced shot decision.
 * Uses box depth (not radial distance to goal centre) so channel 1v1s qualify.
 */
export function canShoot(
  carrier: Player,
  opponents: Player[],
  opts?: { maxDist?: number; minLane?: number },
): boolean {
  const goalX = carrier.oppGoalX();
  const depth = Math.abs(goalX - carrier.x);
  const maxDepth = opts?.maxDist ?? PENALTY_AREA_LENGTH + 0.75;
  if (depth > maxDepth) return false;
  if (Math.abs(carrier.z) > PENALTY_AREA_WIDTH / 2) return false;
  // Prefer a clear lane, but allow a forced finish when only the keeper remains.
  let nearestOutfield = 40;
  for (const o of opponents) {
    if (o.isGK) continue;
    nearestOutfield = Math.min(nearestOutfield, carrier.distTo(o.x, o.z));
  }
  if (nearestOutfield > 6.5) return true;
  const minLane = opts?.minLane ?? 0.45;
  return passingLaneQuality(carrier, goalX, 0, opponents) >= minLane;
}

/** Best pass-safe teammate for a type, or null (hard filter before soft scores). */
export function findPass(
  passer: Player,
  teammates: Player[],
  opponents: Player[],
  ball: Ball,
  passType: PassType,
  opts?: { forbidIds?: string[]; style?: "attack" | "buildup"; minLane?: number },
): Player | null {
  const intentX = passer.attackSign * 20;
  const candidate = choosePassTarget(passer, teammates, opponents, ball, intentX, 0, passType, opts);
  if (!candidate) return null;
  const minLane = opts?.minLane ?? (passType === "short" ? 0.42 : 0.36);
  if (!isPassSafe(passer, candidate.x, candidate.z, opponents, minLane)) return null;
  return candidate;
}

/** Striker layover: short option back/side into midfield after a first touch. */
export function layoffOptionBonus(
  passer: Player,
  mate: Player,
  distance: number,
  forward: number,
  width: number,
): number {
  const passerSt = passer.slot.includes("ST") || passer.position === "ST";
  if (!passerSt) return 0;
  const mateMid =
    mate.slot.includes("CM") ||
    mate.slot.includes("AM") ||
    mate.slot.includes("DM") ||
    mate.position === "CM" ||
    mate.position === "AM" ||
    mate.position === "DM";
  const mateFb = mate.slot === "LB" || mate.slot === "RB" || mate.slot === "LWB" || mate.slot === "RWB";
  if (!mateMid && !mateFb) return 0;
  if (distance > 18 || distance < 3.2) return 0;
  if (forward > 6 || width > (mateFb ? 18 : 14)) return 0;
  const base = mateFb ? 0.55 : 0.78;
  return clamp(base - distance * 0.018 + (forward < 0 ? 0.16 : 0.04), 0.22, 0.92);
}

export function ownGoalX(side: "home" | "away", endsFlipped = false): number {
  return side === "home"
    ? endsFlipped
      ? HALF_LENGTH
      : -HALF_LENGTH
    : endsFlipped
      ? -HALF_LENGTH
      : HALF_LENGTH;
}

export function isBackwardPass(passer: Player, toX: number, _toZ: number): boolean {
  const forward = (toX - passer.x) * passer.attackSign;
  // True recycle only — laterals are not "backward".
  return forward < -1.0;
}

export function isLateralPass(passer: Player, toX: number, toZ: number): boolean {
  const forward = (toX - passer.x) * passer.attackSign;
  const width = Math.abs(toZ - passer.z);
  return forward >= -1.0 && forward < 3.5 && width >= 6;
}

/**
 * Lateral switch that cuts across a penalty area — rare and risky; prefer available players instead.
 * Own-box squares are almost never selected; opposition goal-mouth squares are heavily discouraged.
 */
export function isAcrossGoalBoxPass(passer: Player, toX: number, toZ: number): boolean {
  const endsFlipped = passer.attackSign !== (passer.side === "home" ? 1 : -1);
  const own = passer.ownGoalX();
  const opp = -own;
  const lateral = Math.abs(toZ - passer.z);
  if (lateral < 11) return false;
  const crosses =
    Math.sign(passer.z || 0.01) !== Math.sign(toZ || 0.01) && Math.abs(passer.z) > 3.5 && Math.abs(toZ) > 3.5;
  if (!crosses && lateral < 16) return false;
  const nearOwn =
    (inPenaltyArea(passer.x, passer.z, passer.side, endsFlipped) || Math.hypot(passer.x - own, passer.z) < 22) &&
    (inPenaltyArea(toX, toZ, passer.side, endsFlipped) || Math.hypot(toX - own, toZ) < 22);
  const nearOpp =
    Math.hypot(passer.x - opp, passer.z) < 24 &&
    Math.hypot(toX - opp, toZ) < 24 &&
    Math.abs(passer.x - opp) < 28 &&
    Math.abs(toX - opp) < 28;
  return nearOwn || nearOpp;
}

export function isAcrossOwnGoalBoxPass(passer: Player, toX: number, toZ: number): boolean {
  if (!isAcrossGoalBoxPass(passer, toX, toZ)) return false;
  const endsFlipped = passer.attackSign !== (passer.side === "home" ? 1 : -1);
  const own = passer.ownGoalX();
  return (
    (inPenaltyArea(passer.x, passer.z, passer.side, endsFlipped) || Math.hypot(passer.x - own, passer.z) < 22) &&
    (inPenaltyArea(toX, toZ, passer.side, endsFlipped) || Math.hypot(toX - own, toZ) < 22)
  );
}

/**
 * Flat side-to-side switch with little forward progress — kills build-up.
 * Progressive diagonals (ahead + width) are allowed.
 */
export function isFlatCrossFieldPass(passer: Player, toX: number, toZ: number): boolean {
  const forward = (toX - passer.x) * passer.attackSign;
  const width = Math.abs(toZ - passer.z);
  if (width < 14) return false;
  const opposite =
    Math.sign(passer.z || 0.01) !== Math.sign(toZ || 0.01) && Math.abs(passer.z) > 8 && Math.abs(toZ) > 8;
  if (opposite && forward < 10 && width > 16) return true;
  if (width >= 20 && forward < 9) return true;
  if (width > 16 && forward < 5) return true;
  return false;
}

export function towardOwnKeeper(passer: Player, toX: number, toZ: number, teammates: Player[]): boolean {
  const gk = teammates.find((p) => p.isGK && p.side === passer.side);
  const endsFlipped = passer.attackSign !== (passer.side === "home" ? 1 : -1);
  if (!gk) return inPenaltyArea(toX, toZ, passer.side, endsFlipped);
  const closerToGk = Math.hypot(toX - gk.x, toZ - gk.z) < 12 && isBackwardPass(passer, toX, toZ);
  return closerToGk || (inPenaltyArea(toX, toZ, passer.side, endsFlipped) && isBackwardPass(passer, toX, toZ));
}

/** Keep outfield kicks from rolling back onto the goalkeeper; keep GK outlets on the pitch. */
export function safePassDestination(
  passer: Player,
  destX: number,
  destZ: number,
  teammates: Player[],
  opts?: { forceForward?: boolean; allowBackward?: boolean },
): { x: number; z: number } {
  if (passer.isGK) {
    return { x: destX, z: clampInboundZ(destZ, TOUCHLINE_SAFE_MARGIN + 1) };
  }
  if (opts?.allowBackward) return { x: destX, z: destZ };
  const fwd = passer.attackSign;
  const own = passer.ownGoalX();
  const backward = isBackwardPass(passer, destX, destZ);
  const toKeeper = towardOwnKeeper(passer, destX, destZ, teammates);
  const nearOwnGoal = Math.hypot(destX - own, destZ) < 22;
  if (toKeeper || (nearOwnGoal && backward) || (opts?.forceForward && backward)) {
    // Soft forward correction — keep lateral intent, avoid dumping into empty channels.
    const push = clamp(Math.abs(destX - passer.x), 6, 12);
    const lateral = clamp(destZ * 0.75 + passer.z * 0.25, passer.z - 9, passer.z + 9);
    return { x: passer.x + fwd * push, z: clamp(lateral, -24, 24) };
  }
  return { x: destX, z: destZ };
}

export function choosePassTarget(
  passer: Player,
  teammates: Player[],
  opponents: Player[],
  ball: Ball,
  intentX: number,
  intentZ: number,
  passType: PassType,
  opts?: { forbidIds?: string[]; style?: "attack" | "buildup"; playStyle?: PlayStyleProfile; extraLead?: number; preferOpen?: boolean; readRuns?: boolean },
): Player | null {
  const perception = readPlay(passer);
  const forbid = new Set(opts?.forbidIds ?? []);
  const buildup = opts?.style === "buildup" || setPieceRole(passer) === "mid";
  const styleW = opts?.playStyle
    ? playStylePassWeights(opts.playStyle, { phase: buildup ? "build" : "attack" })
    : null;
  const intentIn = normalize2(intentX, intentZ);
  const useStick = Math.hypot(intentX, intentZ) > 0.15;
  const attackX = passer.attackSign;
  const intent = useStick ? intentIn : { x: attackX, z: 0 };
  const own = passer.ownGoalX();
  let best: Player | null = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate.id === passer.id || mate.sentOff) continue;
    if (mate.isGK) continue;
    if (forbid.has(mate.id)) continue;
    // Need a real defensive line (2+ opponents) before offside filtering applies.
    const threaded=passType==="through" || passType==="chip";
    const offDepth = opponents.length >= 2 ? offsideDepthM(mate, threaded ? ball.x : passer.x, opponents) : 0;
    // AI reads the actual kick position. A manually aimed late pass can still be flagged.
    if (threaded && (mate.prone || mate.sliding || mate.getUpTimer || mate.slideRecoverTimer ||
        (opts?.readRuns && offDepth>1e-6))) continue;
    const offside = offDepth > 0.22;
    // Short/cross stay legal; through/long may target a barely-offside stretcher (risk).
    if (offside && passType !== "through" && passType !== "long") continue;
    if (offside && offDepth > 3.6) continue;
    // An attacking cross needs a playable runner, even when the winger
    // is ahead of everyone. A switch across our own box remains risky.
    const service=passType==="cross" && passer.x*attackX>24 && Math.abs(passer.z)>8;
    if (service && (mate.prone || mate.sliding || mate.getUpTimer || mate.slideRecoverTimer ||
        mate.x*attackX<27 || Math.abs(mate.z)>13 || Math.abs(mate.z)>Math.abs(passer.z)-1)) continue;
    const cutback=passType==="short" && passer.x*attackX>35 && Math.abs(passer.z)>7 &&
      Math.abs(mate.z)<7 && mate.x*attackX>35 && (passer.x-mate.x)*attackX>=0 &&
      passer.distTo(mate.x,mate.z)<22;
    const box=service || cutback ? boxTargetScore(passer,mate,opponents,service) : undefined;
    // Score lanes / alignment to the same lead point executePass aims at.
    const lead =
      passType === "through" || passType === "chip"
        ? throughBallAim(passer, mate, opponents, opts?.extraLead)
        : box?.meet ?? passLeadPoint(mate);
    const dx = lead.x - passer.x;
    const dz = lead.z - passer.z;
    const distance = Math.hypot(mate.x - passer.x, mate.z - passer.z);
    const forward = (mate.x - passer.x) * passer.attackSign;
    if (distance < 2.2) continue;
    if (passType === "short" && distance > (buildup ? 26 : 30)) continue;
    if (passType === "short" && distance < 6.5 && Math.abs(mate.z - passer.z) < 5.5 && forward < 4) continue;
    if (passType === "through" && distance < 6) continue;
    if (passType === "long" && distance < 14) continue;
    // Extreme flat dumps only — milder switches stay available but lose to short options on score.
    if (passType !== "cross" && Math.abs(mate.z - passer.z) >= 28 && forward < 5) continue;
    if (passType === "short" && Math.abs(mate.z - passer.z) > 24 && forward < 6) continue;
    if (passType === "long" && Math.abs(mate.z - passer.z) > 24 && forward < 10) continue;
    if (passType === "long" && Math.abs(mate.z - passer.z) > 18 && forward < 5) continue;
    if (!box && forward < (buildup ? -16 : -6)) continue;
    if (mate.distTo(own, 0) < 14) continue;
    if (towardOwnKeeper(passer, mate.x, mate.z, teammates)) continue;
    // Never square across your own box when another option exists; skip outright for non-crosses.
    const acrossOwn = isAcrossOwnGoalBoxPass(passer, mate.x, mate.z);
    const acrossBox = isAcrossGoalBoxPass(passer, mate.x, mate.z);
    if (acrossOwn && passType !== "cross") continue;
    if (acrossBox && passType === "long") continue;
    const dir = normalize2(dx, dz);
    const alignment = (dot2(intent.x, intent.z, dir.x, dir.z) + 1) / 2;
    if (useStick && alignment < 0.16 && passType === "short") continue;
    if (useStick && alignment < 0.26 && passType !== "short") continue;
    // A lofted cross can clear a player standing in the middle of the lane.
    const corridor = passingLaneQuality(passer, lead.x, lead.z, opponents,cutback ? box?.meet.time : 0);
    const laneClear = service ? .4+.6*corridor : corridor;
    const width = Math.abs(mate.z - passer.z);
    const space = nearestOpp(mate, opponents);
    const role = setPieceRole(mate);
    const lateral = width > 7 && forward < 10;
    const recycle = forward < 0 && (role === "cb" || role === "fb" || role === "mid");
    const wing = role === "wide" || Math.abs(mate.z) > 16;
    // Skip clogged lanes early — must find free routes, not thread bodies.
    if (passType === "short" && laneClear < (buildup ? 0.48 : 0.42)) continue;
    // Through balls: soften the hard filter when the runner is onside with space ahead.
    const aheadSpace = forward > 5 && space > 4.2;
    if (passType === "through" && laneClear < 0.28) continue;
    if (passType === "through" && laneClear < 0.5 && !aheadSpace) continue;
    if (passType !== "short" && passType !== "through" && laneClear < 0.36) continue;
    const open = space > (buildup ? 4.5 : 5.5) && laneClear > (buildup ? 0.62 : 0.68);
    const tightPingPong = distance < 9 && width < 7 && Math.abs(forward) < 6;
    const passerWide = setPieceRole(passer) === "wide" || Math.abs(passer.z) > 16;
    const oppositeWing =
      Math.sign(passer.z || 1) !== Math.sign(mate.z || 1) && Math.abs(passer.z) > 10 && Math.abs(mate.z) > 10;
    const flatReswitch = oppositeWing && forward < 10 && (passerWide || wing || width > 18);
    const crossFieldSpam = !box && width > 16 && forward < 8;
    // Reward progressive diagonals; punish flat width.
    const switchedLane =
      width > 8
        ? forward > 8
          ? buildup
            ? 0.22
            : 0.16
          : forward > 4
            ? buildup
              ? 0.06
              : 0.02
            : buildup
              ? -0.55
              : -0.72
        : 0;
    // Same-side / nearby width for build-up; opposite wing only if clearly progressive.
    const wingBonus = wing
      ? forward > 6
        ? buildup
          ? oppositeWing
            ? 0.12
            : 0.34
          : 0.32
        : forward > 2
          ? buildup
            ? oppositeWing
              ? -0.15
              : 0.22
            : 0.16
          : oppositeWing
            ? -0.45
            : 0.04
      : 0;
    // Discourage true corner dumps (wide + deep byline), not a stretch full-back outlet.
    const cornerDump =
      Math.abs(mate.z) > 22 && Math.abs(mate.x) > HALF_LENGTH - 16;
    const flatSwitch = isFlatCrossFieldPass(passer, mate.x, mate.z);
    // Progressive diagonal switch (ahead + width) can still beat a dead end — flat ones cannot.
    const progressiveSwitch = flatSwitch && forward >= 8 && width < 26;
    const shortBuild =
      buildup &&
      passType === "short" &&
      distance < 20 &&
      width < 14 &&
      forward > -2 &&
      laneClear > 0.48;
    const tactical =
      (forward > 8 ? 0.62 : forward > 2 ? 0.48 : lateral ? (buildup ? 0.1 : 0.2) : recycle ? (buildup ? 0.36 : 0.18) : 0.08) +
      (role === "st"
        ? laneClear > 0.62 && space > 5
          ? 0.16
          : space < 3.2
            ? -0.95
            : -0.12
        : 0) +
      (space < 2.8 && forward > 8 ? -0.55 : 0) +
      (role === "mid" ? (buildup ? 0.22 : 0.2) : 0) +
      (role === "cb" && buildup && forward > -4 && width < 12 ? 0.1 : 0) +
      wingBonus +
      // Open the pitch before the block can slide across. Only reward
      // progressive, playable outlets with a central runner to serve.
      (opts?.playStyle && open && wing && !passerWide && !oppositeWing &&
        (passType==="short" || passType==="through") && forward>3 && distance<26 &&
        mate.x*attackX>16 && Math.abs(mate.z)>13 && Math.abs(mate.z)<27 &&
        teammates.some(q=>q!==passer && q!==mate && !q.sentOff && !q.isGK &&
          Math.abs(q.z)<11 && q.x*attackX>=mate.x*attackX-6)
        ? .45+.6*opts.playStyle.stretchBias+.32*stat01(passer.attrs.vision) : 0) +
      (recycle && buildup ? 0.06 : 0) +
      (open ? (buildup ? 0.55 : 0.38) : space < 3.2 ? -0.35 : 0) +
      // Continuous reward for clear corridors so free routes beat sticky triangles.
      (laneClear - 0.5) * (buildup ? 0.78 : 0.42) +
      switchedLane +
      (!box && flatReswitch ? -1.95 : 0) +
      (crossFieldSpam ? (passType === "short" ? -1.7 : -2.35) : 0) +
      (!box && flatSwitch ? (progressiveSwitch ? -1.05 : passType === "short" ? -2.1 : -2.65) : 0) +
      (!box && oppositeWing && forward < 12 ? -1.15 : 0) +
      (!box && width > 14 && forward < 5 && !(role === "wide" && !oppositeWing && Math.abs(mate.z) > 16) ? -1.35 : 0) +
      // Same-side wide stretch (RB/LB/W available for a switch-out lane).
      (role === "wide" && !oppositeWing && passType === "short" && Math.abs(mate.z) > 16 && width > 8 && forward > -3 && forward < 12
        ? 0.38 + clamp((Math.abs(mate.z) - 16) / 12, 0, 0.22)
        : 0) +
      // Early ball into an overlapping full-back (ahead + wide).
      ((mate.slot === "LB" || mate.slot === "RB" || mate.slot === "LWB" || mate.slot === "RWB") &&
      !oppositeWing &&
      (passType === "short" || passType === "through") &&
      Math.abs(mate.z) > 11 &&
      forward > 0 &&
      forward < 28 &&
      laneClear > 0.3
        ? 0.88 +
          clamp(forward / 14, 0, 0.42) +
          (Math.abs(mate.z) > 20 ? 0.24 : 0) +
          (passType === "through" ? 0.18 : 0) +
          // Reward FBs who have already joined the final third.
          (Math.abs(mate.x) > HALF_LENGTH * 0.45 ? 0.22 : 0)
        : 0) +
      (tightPingPong ? -0.85 : 0) +
      (acrossOwn ? -1.55 : acrossBox && !box ? -1.35 : 0) +
      (cornerDump ? (passType === "short" ? -0.28 : -0.65) : 0) +
      // Low-pressure backwards / lateral dumps are not "safe football".
      (box ? 0 : forward < -3 && !buildup ? -0.65 : forward < -3 && buildup ? -0.35 : 0) +
      (!box && passType === "short" && forward < 1 && width > 10 ? -0.55 : 0) +
      (passType === "long"
        ? clamp(space / 10, 0, 0.22) +
          clamp(forward / 28, 0, 0.35) -
          clamp(width / 18, 0, 0.95) -
          (oppositeWing && forward < 10 ? 0.55 : 0) -
          (forward < 8 ? 0.35 : 0)
        : 0) +
      (passType === "through" ? -clamp((width - 12) / 14, 0, 0.85) : 0) +
      (shortBuild ? 0.28 : 0) +
      (buildup && passType === "short" && distance < 16 && width < 11 && forward >= 0 ? 0.18 : 0) +
      (passType === "short" && distance < 12 && width < 9 && forward > 1 ? 0.14 : 0) +
      (passType === "through" && aheadSpace && laneClear >= 0.5 && width < 14 ? (buildup ? 0.22 : 0.38) : 0) +
      (buildup && passType === "through" && wing && forward > 5 && !oppositeWing ? 0.1 : 0) +
      (buildup && passType === "long" && forward > 10 ? 0.08 : buildup && passType === "long" ? -0.28 : 0) +
      (passType === "long" && !buildup ? 0.06 : 0) +
      (passType === "through" && role === "wide" && forward > 6 && !oppositeWing ? (buildup ? 0.1 : 0.18) : 0) +
      // Risky through/long into a barely-offside stretcher — playable but heavily discounted.
      (offside ? -1.15 - offDepth * 0.55 : 0) +
      // Support pocket + striker layoff (Buckland Simple Soccer ideas).
      supportDistanceScore(distance, buildup) +
      layoffOptionBonus(passer, mate, distance, forward, width) +
      (role === "st" && open && forward > 4 && laneClear > 0.55
        ? passType === "through"
          ? 0.48
          : 0.14
        : 0) +
      (styleW
        ? passType === "short"
          ? styleW.shortBonus * 1.35
          : passType === "through"
            ? styleW.throughBonus * 1.25 + (aheadSpace ? 0.14 : 0)
            : passType === "long"
              ? styleW.longBonus * 1.2 +
                (forward > 12 ? 0.18 : 0) +
                (buildup ? -styleW.buildupCrush * 0.35 : 0)
              : 0
        : 0);
    const scored = scorePassCandidate({
      alignment: useStick ? alignment : buildup ? Math.max(alignment, 0.4) : alignment,
      distance,
      // Prefer truly clear lanes; do not inflate mediocre ones in buildup.
      laneClear: buildup ? (open ? Math.max(laneClear, 0.65) : laneClear * 0.88) : laneClear,
      tactical,
      passType,
      vision: stat01(passer.attrs.vision),
    });
    // High vision unlocks ambitious options; low vision prefers safer short lanes.
    let visionBias = 0;
    if (passType === "through" || passType === "long") {
      visionBias = (stat01(passer.attrs.vision) - 0.5) * 0.55;
    } else if (passType === "short" && open && forward > 2) {
      visionBias = (stat01(passer.attrs.vision) - 0.45) * 0.18;
    }
    // Penalise a defender moving into a currently open ground lane.
    const future = passType==="short" || passType==="through"
      ? passingLaneQuality(passer,lead.x,lead.z,opponents,perception.horizon) : laneClear;
    // Reward the timing of an unmarked run only when the projected lane
    // stays open. Explicit directional passes retain their normal weighting.
    const run = mate.supportRun;
    const timed = opts?.readRuns && run?.carrierId===passer.id && !run.delay && !offside && space>3 && future>.6 &&
      (run.kind==="check" ? passType==="short" : passType==="through" && mate.vx*attackX>2);
    const window=passType==="through" && offDepth<=1e-6 && alignment>.55
      ? throughWindow(passer,mate,opponents,ball.x,lead) : 0;
    const runBonus = (timed ? .4*perception.read*future : 0)+window*(opts?.readRuns ? .65 : .32);
    const total = scored.total + (box ? box.score*(.5+.5*perception.read) : 0) + visionBias + runBonus + (opts?.preferOpen && open ? 1 : 0) - .55*perception.read*Math.max(0,laneClear-future);
    if (total > bestScore) {
      bestScore = total;
      best = mate;
    }
  }
  return best;
}

/** Lead point matching Match.executePass ground-pass aim (desired/velocity blend). */
export function passLeadPoint(mate: Player): { x: number; z: number } {
  return {
    x:
      mate.x +
      (mate.desiredX !== 0 ? (mate.desiredX - mate.x) * 0.35 : mate.vx * 0.45) +
      mate.vx * 0.25,
    z:
      mate.z +
      (mate.desiredZ !== 0 ? (mate.desiredZ - mate.z) * 0.35 : mate.vz * 0.45) +
      mate.vz * 0.25,
  };
}

export function throughBallAim(
  passer: Player,
  mate: Player,
  opponents: Player[] = [],
  extraLead = 0,
): { x: number; z: number } {
  const fwd = passer.attackSign;
  const pace01 = mate.attrs.pace / 100;
  const vision01 = passer.attrs.vision / 100;
  // Offside is judged at release. Lead an onside run beyond the line,
  // reducing space only when the keeper is favourite to sweep it up.
  const distance = passer.distTo(mate.x, mate.z);
  const horizon = clamp(0.25 + distance / 22, .45, 1.45);
  const speed = Math.max(0, mate.vx * fwd);
  const line = opponents.length >= 2 ? offsideLineX(opponents, fwd) : mate.x;
  const gap=(line-mate.x)*fwd;
  const run=mate.supportRun;
  const staged=run?.carrierId===passer.id && run.kind!=="check";
  const breaking = gap<5 && (speed>2 || (staged && !run.delay));
  const facing=bodyAlignment(mate.facing,fwd,0);
  const acceleration=stat01(mate.attrs.acceleration ?? mate.attrs.pace);
  const read=stat01(mate.attrs.attackingAwareness ?? mate.attrs.vision);
  const prepared=.38*facing+.24*acceleration+.23*read+.15*mate.energy.value;
  const delivery=.5*bodyAlignment(passer.facing,mate.x-passer.x,mate.z-passer.z)
    +.25*vision01+.25*stat01(passer.attrs.passing);
  const lead = clamp((2.4 + pace01 * 2.5 + speed * .48) * horizon * (.8 + vision01 * .25)
    + (breaking ? 1.3 : 0), 2.2, 12) *
    (.52+.33*prepared+.15*delivery) + extraLead;
  let x = mate.x + fwd * lead;
  const keeper = opponents.find(p => p.isGK && !p.sentOff);
  if (keeper && (keeper.x - mate.x) * fwd > 0) {
    const rush=clamp(-keeper.vx*fwd,0,7)*.32;
    const cushion = Math.min(lead, Math.max(0, (keeper.x - mate.x) * fwd - 4.5-rush));
    x = mate.x + fwd * cushion;
  }
  // A committed inward run can supersede the original channel call.
  // Follow the current stride, including a destination on the centre line.
  const inward=breaking && x*fwd>36 && Math.abs(mate.desiredZ)<7 && Math.abs(mate.z)>4 &&
    mate.vz*Math.sign(mate.z)<-1.5 && Math.abs(mate.desiredZ)<Math.abs(mate.z)-1;
  const lane=inward ? mate.desiredZ : staged ? run.z : mate.desiredZ || mate.z;
  // A runner travelling parallel to the line will turn into the gap on release.
  const z = inward ? mate.z+Math.sign(mate.vz)*Math.min(Math.abs(lane-mate.z),Math.abs(mate.vz)*horizon+.6*read) :
    mate.z + mate.vz*horizon*(staged ? .38 : .72) + clamp(lane-mate.z,-5,5)*(staged ? .48 : .28);
  return { x: clamp(x, -HALF_LENGTH + 2, HALF_LENGTH - 2), z: clampInboundZ(z, 2.5) };
}

/** A short release window while the receiver can break beyond the line.
 * Keep judgement of offside at the kick independent of the projected meet. */
export function throughWindow(passer:Player, runner:Player, opponents:Player[], ballX:number,
    aim=throughBallAim(passer,runner,opponents)) {
  const dir=passer.attackSign;
  const gap=Math.max(0,ballX*dir,offsideLineX(opponents,dir)*dir)-runner.x*dir;
  // A short diagonal can split a retreating line without five metres
  // of vertical separation. Still require a real lead beyond the line.
  const split=aim.x*dir>36 && Math.abs(aim.z)<7 && runner.vx*dir>3 &&
    Math.abs(passer.z-runner.z)>3 && passer.distTo(runner.x,runner.z)>5;
  if (gap< -1e-6 || gap>(split?7:5) || (runner.x-passer.x)*dir<(split?2:5) || (aim.x-runner.x)*dir<gap+1 ||
      runner.stumble>0 || runner.prone || runner.sliding || runner.energy.value<.18) return 0;
  const run=runner.supportRun;
  const staged=run?.carrierId===passer.id && run.kind!=="check" && !run.delay;
  if (!staged && runner.vx*dir<2) return 0;
  const open=bodyAlignment(passer.facing,aim.x-passer.x,aim.z-passer.z);
  const turn=bodyAlignment(runner.facing,aim.x-runner.x,aim.z-runner.z);
  if (open<.62 || turn<.38) return 0;
  const lane=passingLaneQuality(passer,aim.x,aim.z,opponents,.55);
  if (lane<.55 || opponents.some(o=>!o.sentOff &&
      Math.hypot(o.x+o.vx*.45-aim.x,o.z+o.vz*.45-aim.z)<(o.isGK ? 3.1 : 1.8))) return 0;
  const read=stat01(.4*passer.attrs.vision+.3*passer.attrs.passing+.3*passer.attrs.composure);
  const timing=stat01(runner.attrs.attackingAwareness ?? runner.attrs.vision);
  return lane*open*(.4+.6*turn)*(.55*read+.25*timing+.2*runner.energy.value);
}

export function passingLaneQuality(from: Player, toX: number, toZ: number, opponents: Player[], horizon=0): number {
  let min = 1;
  const dx = toX - from.x;
  const dz = toZ - from.z;
  const len = Math.hypot(dx, dz) || 1;
  // Tight corridor — bodies near the line tank quality hard.
  const corridor = 2.35;
  for (const op of opponents) {
    if (op.isGK || op.sentOff) continue;
    const along = ((op.x-from.x)*dx + (op.z-from.z)*dz)/len;
    const time = clamp(along/14,0,horizon);
    const x = op.x+op.vx*time, z = op.z+op.vz*time;
    const t = ((x-from.x)*dx + (z-from.z)*dz)/(len*len);
    if (t < .02 || t > .98) continue;
    const d = dist2(x,z,from.x+dx*t,from.z+dz*t);
    if (d < corridor) {
      // Nonlinear falloff so near-misses are not "good enough".
      const q = (d / corridor) * (d / corridor);
      min = Math.min(min, q);
    }
  }
  return min;
}

/** After a regain, favour an open short lane away from the challenger.
 * A return pass is legal here even when the usual attack avoids recycling. */
export function regainOutlet(carrier:Player, challenger:Player, teammates:Player[], opponents:Player[], ballX:number) {
  const limit = Math.max(0,ballX*carrier.attackSign,offsideLineX(opponents,carrier.attackSign)*carrier.attackSign);
  const cx = challenger.x-carrier.x, cz = challenger.z-carrier.z;
  const gap = Math.max(.25, Math.hypot(cx,cz));
  let best:Player|null = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate===carrier || mate.isGK || mate.sentOff || mate.sliding || mate.slideRecoverTimer>0 ||
        mate.x*carrier.attackSign>limit || mate.distTo(carrier.ownGoalX(),0)<10) continue;
    const dx=mate.x-carrier.x, dz=mate.z-carrier.z;
    const distance=Math.hypot(dx,dz);
    const toward=(cx*dx+cz*dz)/(gap*distance);
    if (distance<4 || distance>19 || toward>.45) continue;
    const lane=passingLaneQuality(carrier,mate.x,mate.z,opponents,.36);
    if (lane<.5) continue;
    let space=6;
    for(const op of opponents) {
      if (!op.sentOff) space=Math.min(space,mate.distTo(op.x+.4*op.vx,op.z+.4*op.vz));
    }
    if (space<2.7) continue;
    const score=lane+space*.18-toward*.35-Math.abs(distance-10)*.05+dx*carrier.attackSign*.014;
    if (score>bestScore) {best=mate; bestScore=score;}
  }
  return best;
}

/** Physical contact only. The predicted pass lane belongs to the movement planner. */
export function interceptionReach(p:Player,ball:{x:number;z:number;y:number},speed:number) {
  if (p.isGK || p.sentOff || p.sliding || p.slideRecoverTimer>0 || p.prone || p.getUpTimer>0 ||
      p.kickTimer>0 || p.ballControlLockout>0 || p.celebrating || ball.y>=1.45) return 0;
  const step=challengeStep(p,ball);
  const read=stat01(p.attrs.defensiveAwareness ?? p.attrs.defending);
  const reactions=stat01(p.attrs.reactions ?? p.attrs.composure);
  const driven=clamp((speed-11)/14,0,1);
  const high=clamp((ball.y-.5)/.8,0,1);
  const behind=clamp(-step.forward/.6,0,1);
  return clamp(.42+.44*step.ready+.15*read+.12*reactions
    -.22*behind-.28*high-driven*(.33-.19*reactions),.3,1.08);
}

export function interceptCandidate(ball:Ball, opponents:Player[]):Player|null {
  const speed=Math.hypot(ball.vx,ball.vz);
  let best:Player|null=null, margin=0;
  for (const p of opponents) {
    const distance=p.distTo(ball.x,ball.z);
    if (distance>1.08) continue;
    const spare=interceptionReach(p,ball,speed)-distance;
    if (spare>margin) { best=p; margin=spare; }
  }
  return best;
}

function nearestOpp(mate: Player, opponents: Player[]): number {
  let best = 20;
  for (const op of opponents) {
    const d = mate.distTo(op.x, op.z);
    if (d < best) best = d;
  }
  return best;
}

/** Shoulder passes use the attack axis, independent of the carrier's hips. */
export function quickPassTarget(
  passer: Player, teammates: Player[], opponents: Player[], ballX: number,
  direction: -1 | 1, lateral: number, range = 0,
): Player | null {
  let best: Player | null = null;
  let score = -Infinity;
  // At the head of the attack, K also permits a square ball or a lay-off.
  // Keep a true forward option first, even when support is closer.
  const allowSupport = direction === 1 && !passer.isGK &&
    (setPieceRole(passer) === "st" || passer.slot === "CF" || passer.x*passer.attackSign > HALF_LENGTH/3);
  let support: Player | null = null;
  let supportScore = -Infinity;
  const rivals = opponents.filter(p => !p.sentOff);
  for (const p of teammates) {
    if (p.id === passer.id || p.isGK || p.sentOff || p.sliding || p.side !== passer.side) continue;
    const progress = (p.x - passer.x) * direction * passer.attackSign;
    const d = passer.distTo(p.x, p.z);
    if ((progress < .8 && !allowSupport) || d < 2 || d > 36 + 12 * range || offsideDepthM(p, ballX, rivals) > 0) continue;
    if ((direction < 0 || progress < .8) && isAcrossOwnGoalBoxPass(passer, p.x, p.z)) continue;
    const lane = passingLaneQuality(passer, p.x, p.z, rivals);
    const space = rivals.reduce((gap, r) => Math.min(gap, r.distTo(p.x, p.z)), 5);
    const quality = lane * 3.8 + space * .25 + progress / d * 1.4
      + lateral * (p.z - passer.z) / d * 2.7 - Math.abs(d - (11 + 26 * range)) * (.09 + .12 * range);
    if (progress < .8) {
      const arrival = clamp(p.vx*passer.attackSign/6,0,1);
      const value = quality + arrival - Math.max(0,-progress)*.12;
      if (value > supportScore) { support = p; supportScore = value; }
      continue;
    }
    if (quality > score) { best = p; score = quality; }
  }
  if (!best && direction < 0 && !passer.isGK) {
    return teammates.find(p => p.isGK && p.side === passer.side && !p.sentOff &&
      !p.keeperGrounded && passer.distTo(p.x,p.z) < 42) ?? null;
  }
  return best ?? support;
}
