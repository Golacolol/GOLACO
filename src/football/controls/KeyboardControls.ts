import type { InputIntent } from "./InputIntent";
import { DEFAULT_KEY_BINDINGS, type KeyBindings, mergeKeyBindings } from "./KeyBindings";

export class KeyboardControls {
  split = false;
  secondary = false;
  private keys = new Set<string>();
  private consumed = new Set<string>();

  /** Keep a presentation skip from becoming a kick or skipping the celebration. */
  consumePresentationKeys() {
    for (const key of ["Enter",this.bindings.pass,this.bindings.shoot,this.bindings.special]) {
      if (this.keys.delete(key)) this.consumed.add(key);
    }
    this.passLatch = this.shootLatch = false;
  }
  private quickLatch = 0;
  private passLatch = false;
  private shootLatch = false;
  private specialLatch = false;
  private throughLatch = false;
  private chipLatch = false;
  private switchLatch = false;
  private pauseLatch = false;
  private crossLatch = false;
  private tackleLatch = false;
  private viewLatch = false;
  private trackLatch = false;
  private homePortraitsLatch = false;
  private awayPortraitsLatch = false;
  private homePlayersLatch = false;
  private awayPlayersLatch = false;
  bindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };

  constructor() {
    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);
  }

  setBindings(next: Partial<KeyBindings> | null | undefined): void {
    this.bindings = mergeKeyBindings(next);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
  }

  private onDown = (e: KeyboardEvent): void => {
    if (!this.consumed.has(e.code)) this.keys.add(e.code);
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  };

  private onUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.consumed.delete(e.code);
  };

  private held(code: string): boolean {
    if (code === "Space" && this.skippingCollection) return false;
    if (this.split) return this.keys.has(code);
    if (code === "ShiftLeft" || code === "ShiftRight") return this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    if (code === "ControlLeft" || code === "ControlRight") return this.keys.has("ControlLeft") || this.keys.has("ControlRight");
    return this.keys.has(code);
  }

  private spaceDown = false;
  private skippingCollection = false;

  poll(intent: InputIntent, dt: number, collecting = false): void {
    const downNow = !this.secondary && this.keys.has("Space");
    if (collecting && downNow && !this.spaceDown) {
      this.skippingCollection = true;
      intent.skipCollection = true;
    }
    this.spaceDown = downNow;
    if (!downNow) this.skippingCollection = false;
    const b = this.bindings;
    const up = this.held(b.up) || !this.split && this.keys.has("ArrowUp");
    const down = this.held(b.down) || !this.split && this.keys.has("ArrowDown");
    const left = this.held(b.left) || !this.split && this.keys.has("ArrowLeft");
    const right = this.held(b.right) || !this.split && this.keys.has("ArrowRight");
    intent.moveX += (right ? 1 : 0) - (left ? 1 : 0);
    // Screen-up (W / ↑) is −Z with the sideline camera on +Z looking toward −Z.
    intent.moveZ += (down ? 1 : 0) - (up ? 1 : 0);
    intent.aimX += intent.moveX;
    intent.aimY += (down ? 1 : 0) - (up ? 1 : 0);
    intent.boost = intent.boost || this.held(b.boost);
    intent.sprint = intent.sprint || this.held(b.sprint) || intent.boost;
    intent.jockey = intent.jockey || this.held(b.jockey);

    const space = this.held(b.pass);
    const throughMod = this.held(b.through);
    const throughIsModifier = b.through.startsWith("Shift") || b.through.startsWith("Control") || b.through.startsWith("Alt");
    if (space) {
      intent.passHeld = true;
      intent.passHold += dt;
      if (throughIsModifier && throughMod && !this.throughLatch) {
        intent.through = true;
        this.throughLatch = true;
      }
    } else if (this.passLatch && intent.passHold > 0) {
      if (!this.throughLatch) intent.pass = true;
    }
    if (!space) {
      this.passLatch = false;
      if (throughIsModifier) this.throughLatch = false;
    } else this.passLatch = true;
    if (!throughIsModifier && throughMod && !this.throughLatch) {
      intent.through = true;
      this.throughLatch = true;
    }
    if (!throughIsModifier && !throughMod) this.throughLatch = false;

    const chip = this.held(b.chip);
    if (chip && !this.chipLatch) intent.chip = true;
    this.chipLatch = chip;

    intent.keeperCharge = this.held(b.keeperCharge);
    intent.secondaryPressHeld = this.held(b.secondaryPress);

    const special = this.held(b.special);
    const shootKey = this.held(b.shoot) || special;
    if (special || (!shootKey && this.shootLatch && this.specialLatch)) intent.creativeShot = true;
    this.specialLatch = special;
    if (shootKey && !this.shootLatch) intent.shootPressed = true;
    if (shootKey) {
      intent.shootHeld = true;
      intent.shootHold += dt;
    } else if (this.shootLatch && intent.shootHold > 0) {
      intent.shoot = true;
    }
    if (!shootKey) this.shootLatch = false;
    else this.shootLatch = true;

    const quick = this.held(b.quickBack) ? -1 : this.held(b.quickForward) ? 1 : 0;
    if (quick && quick !== this.quickLatch) intent.quickPass = quick;
    if (quick) intent.shouldersHeld = true;
    this.quickLatch = quick;
    const cross = this.held(b.cross);
    if (cross && !this.crossLatch) intent.cross = true;
    this.crossLatch = cross;

    const sw = this.held(b.switch);
    if (sw && !this.switchLatch) intent.switchPlayer = true;
    this.switchLatch = sw;

    const tackle = this.held(b.tackle);
    if (tackle && !this.tackleLatch) intent.tackle = true;
    this.tackleLatch = tackle;

    const view = this.held(b.view);
    if (view && !this.viewLatch) intent.cycleView = true;
    this.viewLatch = view;

    const track = this.held(b.track);
    if (track && !this.trackLatch) intent.cycleTrack = true;
    this.trackLatch = track;

    const homePortraits = this.held(b.homePortraits);
    if (homePortraits && !this.homePortraitsLatch) intent.toggleHomePortraits = true;
    this.homePortraitsLatch = homePortraits;

    const awayPortraits = this.held(b.awayPortraits);
    if (awayPortraits && !this.awayPortraitsLatch) intent.toggleAwayPortraits = true;
    this.awayPortraitsLatch = awayPortraits;

    const homePlayers = this.held(b.homePlayers);
    if (homePlayers && !this.homePlayersLatch) intent.toggleHomePlayers = true;
    this.homePlayersLatch = homePlayers;

    const awayPlayers = this.held(b.awayPlayers);
    if (awayPlayers && !this.awayPlayersLatch) intent.toggleAwayPlayers = true;
    this.awayPlayersLatch = awayPlayers;

    const esc = this.held(b.pause);
    if (esc && !this.pauseLatch) intent.pause = true;
    this.pauseLatch = esc;

    if (!this.secondary && (this.keys.has("KeyZ") || this.keys.has("Digit1"))) intent.celebrateA = true;
    if (chip) intent.celebrateB = true;
    if (!this.secondary && this.keys.has("KeyH")) intent.celebrateY = true;
    if ((!this.split && this.keys.has("Enter")) || space) intent.skip = true;

    if (!this.secondary && (this.keys.has("Equal") || this.keys.has("NumpadAdd"))) intent.zoomIn = true;
    if (!this.secondary && (this.keys.has("Minus") || this.keys.has("NumpadSubtract"))) intent.zoomOut = true;

    if (up || down || left || right || space || shootKey || intent.chip || intent.keeperCharge || cross || sw || tackle || intent.sprint || intent.boost || intent.jockey) {
      intent.anyGameplay = true;
    }
  }

  get hasAnyKey(): boolean {
    return this.keys.size > 0;
  }
}
