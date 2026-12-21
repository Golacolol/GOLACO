import { clamp } from "../../core/math";
import type { Player } from "../players/Player";
import { InputIntent } from "./InputIntent";
import { SHOT_CANCEL } from "./ShotCharge";

/** A single instruction belongs to one receiver and one delivery. */
export class UserReceive {
  get manual() { return this.ownRuns && !this.kick; }
  awayTime = 0;
  handedOff = false;
  kick?: InputIntent;
  private requestedAt = 0;

  constructor(readonly receiver: Player, private readonly ownRuns: boolean) {}

  sample(input: InputIntent, time: number) {
    const shot = input.shoot || input.shootHeld || input.shootPressed;
    const pass = input.quickPass || input.pass || input.passHeld || input.through || input.chip || input.cross;
    if (!shot && !pass) return;
    if (shot && input.shootHold >= SHOT_CANCEL) {
      this.kick = undefined;
      return;
    }
    if (!this.kick || this.kick.shoot !== shot || input.shootPressed ||
        (!this.kick.shootHeld && !this.kick.passHeld)) this.requestedAt = time;
    this.kick = Object.assign(new InputIntent(), input, {
      shoot: shot, pass: !shot, through: !shot && (input.through || input.throughHeld),
      chip: !shot && input.chip, cross: !shot && input.cross,
      quickPass: shot ? 0 : input.quickPass || (input.loftedPass ? 1 : 0),
    });
  }

  contact(time: number) {
    if (!this.kick) return;
    return Object.assign(new InputIntent(), this.kick, {
      shootHeld: false, passHeld: false, throughHeld: false, firstTimeAge: time - this.requestedAt,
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
