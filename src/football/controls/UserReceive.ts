import { clamp } from "../../core/math";
import type { Player } from "../players/Player";
import { InputIntent } from "./InputIntent";
import { SHOT_CANCEL } from "./ShotCharge";

/** A single instruction belongs to one receiver and one delivery. */
export class UserReceive {
  manual: boolean;
  awayTime = 0;
  handedOff = false;
  kick?: InputIntent;
  private requestedAt = 0;
  private inheritedAim: boolean;

  constructor(readonly receiver: Player, ownRuns: boolean, private readonly start: number,
    private readonly x: number, private readonly z: number) {
    this.manual = ownRuns;
    this.inheritedAim = Math.hypot(x, z) > .15;
  }

  sample(input: InputIntent, time: number) {
    const moving = Math.hypot(input.moveX, input.moveZ) > .15;
    // Give the passer a moment to release the aiming stick. A new direction
    // takes over immediately, including during this short grace period.
    if (!moving || Math.hypot(input.moveX - this.x, input.moveZ - this.z) > .2 ||
        time - this.start > .16) this.inheritedAim = false;
    if (moving && !this.inheritedAim) this.manual = true;
    if (this.handedOff) return;
    const shot = input.shoot || input.shootHeld || input.shootPressed;
    const pass = input.pass || input.passHeld || input.through || input.chip || input.cross;
    if (!shot && !pass) return;
    if (shot && input.shootHold >= SHOT_CANCEL) {
      this.kick = undefined;
      return;
    }
    if (!this.kick || this.kick.shoot !== shot || input.shootPressed ||
        (!this.kick.shootHeld && !this.kick.passHeld)) this.requestedAt = time;
    this.kick = Object.assign(new InputIntent(), input, {
      shoot: shot, pass: !shot, through: !shot && input.through,
      chip: !shot && input.chip, cross: !shot && input.cross,
      quickPass: shot ? 0 : input.quickPass || (input.loftedPass ? 1 : 0),
    });
  }

  contact(time: number) {
    if (!this.kick) return;
    return Object.assign(new InputIntent(), this.kick, {
      shootHeld: false, passHeld: false, firstTimeAge: time - this.requestedAt,
    });
  }
}

/** Early commitment and turning across the body compound the aiming error. */
export function firstTimeAccuracy(age: number | undefined, alignment: number): number {
  if (age === undefined) return 1;
  const early = clamp((age - .22) / .95, 0, 1);
  const turn = 1 - clamp(alignment, 0, 1);
  return 1 - .24 * early - .25 * turn - .19 * early * turn;
}
