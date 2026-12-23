import type { InputIntent } from "../controls/InputIntent";
import { movePlayer } from "./PlayerMovement";
import type { Player } from "./Player";

export function controlPlayer(
  player: Player,
  intent: InputIntent,
  dt: number,
  pressure = 0,
  extras?: { facingHints?: import("./FacingControl").FacingHint[]; accelMul?: number; speedMul?: number; turnMul?: number; drainMul?: number; grip?: number },
): void {
  if (player.hasBall && intent.jockey && !player.jockeying) {
    // Cushion on the next reachable touch when braking out of a sprint.
    player.touchTimer = Math.min(player.touchTimer, .055);
  }
  movePlayer(player, dt, intent.moveX, intent.moveZ, intent.sprint || intent.boost, intent.jockey, {
    hasBall: player.hasBall,
    pressure,
    boost: intent.boost,
    ...extras,
    speedMul: (extras?.speedMul ?? 1) * Math.min(1, Math.hypot(intent.moveX, intent.moveZ)),
  });
}
