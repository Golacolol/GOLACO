import { GamepadControls } from "./GamepadControls";
import type { TouchControls } from "./TouchControls";
import { InputIntent } from "./InputIntent";
import { KeyboardControls } from "./KeyboardControls";
import { clamp } from "../../core/math";

export class InputManager {
  readonly intent = new InputIntent();
  readonly keyboard = new KeyboardControls();
  readonly gamepad = new GamepadControls();
  lastInputAt = performance.now();

  update(dt: number, touch?: TouchControls, collecting = false, route?:{keyboard:boolean;pad?:number}): InputIntent {
    const prevHoldPass = this.intent.passHold;
    const prevHoldShoot = this.intent.shootHold;
    this.intent.resetEdges();
    this.intent.moveX = 0;
    this.intent.moveZ = 0;
    this.intent.aimX = 0;
    this.intent.aimY = 0;
    this.intent.independentAim = false;
    this.intent.sprint = false;
    this.intent.boost = false;
    this.intent.jockey = false;
    this.intent.passHeld = false;
    this.intent.shootHeld = false;
    this.intent.secondaryPressHeld = false;
    this.intent.doublePressHeld = false;
    this.intent.zoomIn = false;
    this.intent.zoomOut = false;
    this.intent.passHold = prevHoldPass;
    this.intent.shootHold = prevHoldShoot;
    if (!route || route.keyboard) this.keyboard.poll(this.intent, dt, collecting);
    if (!route || route.pad!==undefined) this.gamepad.poll(this.intent, dt,route?.pad);
    touch?.poll(this.intent, dt);
    // Keep analogue travel below full deflection. Only cap diagonals.
    const scale = Math.max(1, Math.hypot(this.intent.moveX, this.intent.moveZ));
    this.intent.moveX /= scale;
    this.intent.moveZ /= scale;
    this.intent.aimX = clamp(this.intent.aimX, -1, 1);
    this.intent.aimY = clamp(this.intent.aimY, -1, 1);
    if (!this.intent.passHeld && !this.intent.pass && !this.intent.through) this.intent.passHold = 0;
    if (!this.intent.shootHeld && !this.intent.shoot) this.intent.shootHold = 0;
    if (this.intent.anyGameplay || this.keyboard.hasAnyKey) this.lastInputAt = performance.now();
    return this.intent;
  }

  idleSeconds(): number {
    return (performance.now() - this.lastInputAt) / 1000;
  }

  dispose(): void {
    this.keyboard.dispose();
  }
}
