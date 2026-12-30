import { CENTRE_CIRCLE_RADIUS, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { setPieceRole } from "./SetPieceAI";

export function celebrationCorner(scorer: Player): { x: number; z: number } {
  const goalX = scorer.oppGoalX() - Math.sign(scorer.attackSign || 1) * 1.2;
  const z = (scorer.z >= 0 ? 1 : -1) * (HALF_WIDTH - 1.1);
  return { x: goalX, z };
}

/** Opening kick: a short tap to midfield, a winger, or the other striker — not a dump to the last line. */
export function chooseKickOffReceiver(
  kicker: Player,
  teammates: Player[],
  rng: () => number = Math.random,
): Player | null {
  const back = -kicker.attackSign;
  const scored: { player: Player; weight: number }[] = [];
  for (const mate of teammates) {
    if (mate.id === kicker.id || mate.isGK || mate.sentOff) continue;
    const distance = mate.distTo(kicker.x, kicker.z);
    // Allow the partner striker (~3–6 m) — old 4.5 m floor excluded them and forced a long soft tap.
    if (distance < 2.15 || distance > 26) continue;
    const behind = (mate.x - kicker.x) * back;
    if (behind > 18) continue;
    const role = setPieceRole(mate);
    let weight =
      role === "mid" ? 4.4 : role === "wide" ? 3.6 : role === "st" ? 3.2 : role === "fb" ? 1.1 : 0.12;
    if (behind > 12) weight *= 0.28;
    if (distance >= 7 && distance <= 16) weight += 0.7;
    if (weight >= 0.4) scored.push({ player: mate, weight });
  }
  if (!scored.length) {
    return teammates.find((p) => p.id !== kicker.id && !p.isGK && !p.sentOff && setPieceRole(p) !== "cb")
      ?? teammates.find((p) => p.id !== kicker.id && !p.isGK && !p.sentOff)
      ?? null;
  }
  scored.sort((a, b) => b.weight - a.weight);
  const top = scored.slice(0, Math.min(3, scored.length));
  const i = Math.min(top.length - 1, Math.floor(rng() * top.length));
  return top[i]!.player;
}

/** Preview the restart without moving anyone during the celebration. */
export function kickOffPositions(players: Player[], kicking: boolean, fromAnchors = false) {
  const positions = new Map(players.map(p => [p, {
    x: fromAnchors ? p.anchorX : p.x, z: fromAnchors ? p.anchorZ : p.z,
  }]));
  const distance = (p: Player) => {
    const point = positions.get(p)!;
    return Math.hypot(point.x,point.z);
  };
  const own = -(players[0]?.attackSign ?? 1);
  const eligible = players.filter(p => !p.sentOff && !p.isGK);
  const strikers = eligible.filter(p => p.slot.includes("ST")).slice(0, 2);
  if (!strikers.length && eligible.length) {
    strikers.push(eligible.sort((a,b) => distance(a) - distance(b))[0]!);
  }
  const circle = CENTRE_CIRCLE_RADIUS + 1.35;
  for (const [p, point] of positions) {
    if (p.isGK) continue;
    if (kicking && p === strikers[0]) {
      point.x = point.z = 0;
    } else if (kicking && p === strikers[1]) {
      point.x = own * 4.2;
      point.z = -3.6;
    } else {
      // Compress into the own half while preserving depth order.
      const depth = point.x * own;
      const compressed = depth > 24 ? depth : Math.max(2, 15 + depth*.375);
      const clearCircle = Math.sqrt(Math.max(0,circle*circle-point.z*point.z));
      point.x = own * Math.max(compressed, clearCircle);
    }
  }
  return positions;
}

export function applyKickOffShape(players: Player[], kicking: boolean): void {
  const positions = kickOffPositions(players, kicking);

  for (const p of players) {
    p.vx = 0;
    p.vz = 0;
    p.hasBall = p.sliding = p.sprinting = p.boosting = p.jockeying = false;
    p.distribution=p.counterRunnerId=undefined;
    p.claimJump=undefined;
    p.crossReadAge=0;
    p.reflexBlock=undefined;
    p.recoveryLean=0;
    p.kickPreparation=undefined;
    p.shieldSide = p.shieldTime = p.shieldCooldown = p.keeperReset = 0;
    p.touchTimer = 0.3;
    p.touchAge = Infinity;
    p.turnLean = 0;
    p.carryX = p.carryZ = 0;
    p.landing = p.headerKind = undefined;
    p.pokeTimer = p.contactPitch = p.contactLean = p.tripSide = p.slideDuration = 0;
    p.slideTimer = p.slideRecoverTimer = p.slideRecoverMax = p.tackleCooldown = 0;
    p.kickTimer = p.kickDuration = p.ballControlLockout = p.firstTouchTimer = 0;
    p.jumpTimer = p.getUpTimer = p.diveTimer = p.throwTimer = p.headerCooldown = p.keeperReadTime = p.keeperAlert = 0;
    p.trackedRunnerId=null;
    p.runnerMemory=0;
    p.runnerMotion=undefined;
    p.supportRun=null;
    p.runScan=0;
    p.skillMove=undefined;
    p.skillStick=undefined;
    p.skillCooldown=0;
    p.aerialFinish = undefined;
    p.jumpRecovery = p.headerFollow = p.headerTurn = 0;
    p.headerLoad=p.headerBrace=0;
    p.headerLeap=undefined;
    p.divePush = 1;
    p.keeperPreparation=undefined;
    p.shotStance=undefined;
    p.keeperSpread=p.keeperSet=p.keeperLoad=0;
    p.runTargetX = p.runTargetZ = p.giveAndGoTimer = p.y = 0;
    const point = positions.get(p)!;
    p.x = point.x;
    p.z = point.z;
    // The taker faces the tap-back, everyone else faces the ball.
    p.facing = p.x || p.z ? Math.atan2(-p.x, -p.z) : -p.attackSign * Math.PI / 2;
  }
}

/** User goals: long window — skip (Enter/Space) ends early; timer is a safety cap. */
export const USER_CELEBRATION_MAX = 22;
/** AI / autoplay goals: enough time for a full routine before kick-off. */
export const AI_CELEBRATION_SECONDS = 11;
export const KICK_OFF_PASS_DELAY = 0.55;
