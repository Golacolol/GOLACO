import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { offsideLineX, offsideDepthM } from "../rules/Offside";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";
import { HALF_WIDTH } from "../constants";

export interface Combination {
  runner: Player;
  receiver: Player;
  startX: number;
  channel: number;
  third?: { player: Player; depth: number; z: number };
}

/** Choose a shoulder once at release so moving markers don't flip the run each frame. */
export function planCombination(runner: Player, receiver: Player, opponents: Player[], teammates: Player[] = []): Combination | null {
  const dir = runner.attackSign;
  const depth = runner.x * dir;
  const distance = runner.distTo(receiver.x, receiver.z);
  if (runner.isGK || receiver.isGK || depth < -22 || depth > 35 || distance < 5 || distance > 19 ||
      (receiver.x - runner.x) * dir > 5 || runner.energy.value < .28 ||
      ["CB", "DM"].includes(classifyFootballRole(runner))) return null;
  const outside = Math.sign(runner.z - receiver.z || runner.z || 1);
  let channel = runner.z;
  let best = -Infinity;
  for (const offset of [outside * 3, 0, -outside * 3]) {
    const z = clamp(runner.z + offset, 3 - HALF_WIDTH, HALF_WIDTH - 3);
    const x = runner.x + dir * 7;
    let space = 6;
    for (const p of opponents) {
      if (!p.sentOff) space = Math.min(space, p.distTo(x, z));
    }
    const score = space + Math.min(8, Math.abs(receiver.z - z)) * .25 - Math.abs(offset) * .12;
    if (score > best) { best = score; channel = z; }
  }
  // Pick one supporting runner at release, away from the return lane.
  // The receiver still chooses the next pass according to live pressure.
  const play: Combination = { runner, receiver, startX: runner.x, channel };
  let bestThird = 0;
  for (const p of teammates) {
    if (p === runner || p === receiver || p.isGK || p.sentOff || p.sliding || p.slideRecoverTimer > 0 ||
        p.energy.value < .28 || ["CB","DM","FB"].includes(classifyFootballRole(p))) continue;
    const ahead = (p.x-receiver.x)*dir;
    const gap = p.distTo(receiver.x,receiver.z);
    if (gap < 5 || gap > 19 || ahead < -4 || ahead > 12 || offsideDepthM(p,runner.x,opponents)>0) continue;
    const z = clamp(p.z+Math.sign(p.z-channel || 1)*2,3-HALF_WIDTH,HALF_WIDTH-3);
    if (Math.abs(z-channel)<7) continue;
    const depth = p.x*dir + 5 + stat01(p.attrs.attackingAwareness ?? p.attrs.vision)*4;
    if (opponents.some(o => !o.sentOff && o.distTo(depth*dir,z)<2.5)) continue;
    const lane = passingLaneQuality(receiver,depth*dir,z,opponents);
    const score = lane + stat01(p.attrs.attackingAwareness ?? p.attrs.vision)*.35 - Math.abs(gap-11)*.035;
    if (lane>.52 && score>bestThird) {
      play.third = {player:p,depth,z};
      bestThird = score;
    }
  }
  return play;
}

export function combinationTarget(play: Combination, opponents: Player[], ballX: number) {
  const { runner, receiver, startX, channel } = play;
  const dir = runner.attackSign;
  const line = Math.max(0, ballX * dir, offsideLineX(opponents, dir) * dir);
  const ready = receiver.hasBall && receiver.firstTouchTimer < .15 && receiver.kickTimer <= 0;
  const brake = Math.max(0, runner.vx * dir) * .22;
  const depth = Math.min(startX * dir + 12, line - (ready ? .65 : 1.6) - brake);
  return { x: dir * depth, z: channel };
}

export function canReturn(play: Combination, opponents: Player[], ballX: number): boolean {
  const { runner, receiver, startX } = play;
  const dir = runner.attackSign;
  if (!receiver.hasBall || runner.giveAndGoTimer <= .15 || runner.sentOff || runner.sliding ||
      runner.slideRecoverTimer > 0 || (runner.x - startX) * dir < 2 ||
      (runner.x - receiver.x) * dir < 3.5 || runner.vx * dir < 1 ||
      offsideDepthM(runner, ballX, opponents) > 0) return false;
  const distance = receiver.distTo(runner.x, runner.z);
  if (distance < 6 || distance > 21) return false;
  const lead = Math.min(.26, distance / 50);
  const x = runner.x + runner.vx * lead, z = runner.z + runner.vz * lead;
  const active = opponents.filter(p => !p.sentOff);
  return !active.some(p => p.distTo(x, z) < 1.65) &&
    passingLaneQuality(receiver, x, z, active) >= .74;
}

export function releaseDelay(receiver: Player): number {
  const read = stat01(receiver.attrs.vision) * .55 + stat01(receiver.attrs.composure) * .45;
  return .18 + .42 * (1 - read) + .12 * (1 - receiver.energy.value);
}
