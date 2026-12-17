import { clamp } from "../../core/math";
import { HALF_LENGTH } from "../constants";
import type { Player } from "../players/Player";

/**
 * Second-last opponent X (offside line), including the goalkeeper.
 * Uses attack direction so half-time end swaps stay correct.
 */
export function offsideLineX(opponents: Player[], attackSign: number): number {
  const active = opponents.filter(p => !p.sentOff);
  if (active.length < 2) return 0;
  const depths = active.map(p => p.x * attackSign).sort((a,b) => b-a);
  return depths[1]! * attackSign;
}

/** Metres beyond the offside line in the attack direction (0 if onside / N/A). */
export function offsideDepthM(
  attacker: Player,
  ballX: number,
  opponents: Player[],
): number {
  if (attacker.sentOff) return 0;
  const dir = attacker.attackSign;
  // All positions are simulation centres. Level with any of the three
  // boundaries is onside, including when the goalkeeper has come out.
  const limit = Math.max(0, ballX * dir, offsideLineX(opponents, dir) * dir);
  return Math.max(0, attacker.x * dir - limit);
}

/** True if the attacker is in an offside position relative to the ball and defenders. */
export function isInOffsidePosition(
  attacker: Player,
  ballX: number,
  opponents: Player[],
): boolean {
  return offsideDepthM(attacker, ballX, opponents) > 1e-6;
}

export function playersOffsideAtPass(
  passer: Player,
  teammates: Player[],
  opponents: Player[],
  ballX: number,
): string[] {
  const ids: string[] = [];
  for (const t of teammates) {
    if (t.id === passer.id || t.sentOff) continue;
    if (isInOffsidePosition(t, ballX, opponents)) ids.push(t.id);
  }
  return ids;
}

/** Drop just onside of the current offside line. */
export function offsideRetreatTarget(
  attacker: Player,
  opponents: Player[],
): { x: number; z: number } {
  const dir = attacker.attackSign;
  const line = offsideLineX(opponents, dir);
  const x = clamp(line - dir * 1.05, -HALF_LENGTH + 2, HALF_LENGTH - 2);
  return { x, z: attacker.z * 0.92 };
}
