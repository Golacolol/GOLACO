/** Request a single AI action without converting a watched fixture to manual play. */
export function takesOverSimulation(input: InputIntent): boolean {
  if (!input.anyGameplay) return false;
  if (input.moveX || input.moveZ || input.keeperCharge || input.passHeld || input.sprint || input.jockey ||
      input.creativeShot || input.loftedPass || input.chip || input.through || input.cross) return true;
  return !(input.quickPass || input.shouldersHeld || input.shootPressed || input.shootHeld || input.shoot);
}

export class InputIntent {
  moveX = 0;
  moveZ = 0;
  aimX = 0;
  aimY = 0;
  independentAim = false;
  sprint = false;
  boost = false;
  jockey = false;
  attemptDive = false;
  pull = false;
  quickPass: -1 | 0 | 1 = 0;
  pass = false;
  passHeld = false;
  keeperCharge = false;
  secondaryPressHeld = false;
  doublePressHeld = false;
  through = false;
  throughHeld = false;
  /** Explicit lofted chip (separate from through). */
  chip = false;
  shootPressed = false;
  shouldersHeld = false;
  shoot = false;
  shootHeld = false;
  cross = false;
  creativeShot = false;
  loftedPass = false;
  standingTackle = false;
  switchDirection: -1 | 0 | 1 = 0;
  switchPlayer = false;
  pause = false;
  celebrateA = false;
  celebrateB = false;
  celebrateX = false;
  celebrateY = false;
  skipCollection = false;
  skip = false;
  anyGameplay = false;
  firstTimeAge?: number;
  passHold = 0;
  shootHold = 0;
  tackle = false;
  cycleView = false;
  cycleTrack = false;
  toggleHomePortraits = false;
  toggleAwayPortraits = false;
  toggleHomePlayers = false;
  toggleAwayPlayers = false;
  zoomDelta = 0;
  zoomIn = false;
  zoomOut = false;

  resetEdges(): void {
    this.attemptDive = false;
    this.pull = false;
    this.keeperCharge = false;
    this.quickPass = 0;
    this.pass = false;
    this.through = false;
    this.throughHeld = false;
    this.chip = false;
    this.shootPressed = false;
    this.shouldersHeld = false;
    this.shoot = false;
    this.cross = false;
    this.zoomDelta = 0;
    this.creativeShot = this.loftedPass = this.standingTackle = false;
    this.switchDirection = 0;
    this.switchPlayer = false;
    this.pause = false;
    this.celebrateA = false;
    this.celebrateB = false;
    this.celebrateX = false;
    this.celebrateY = false;
    this.skipCollection = false;
    this.skip = false;
    this.anyGameplay = false;
    this.tackle = false;
    this.cycleView = false;
    this.cycleTrack = false;
    this.toggleHomePortraits = false;
    this.toggleAwayPortraits = false;
    this.toggleHomePlayers = false;
    this.toggleAwayPlayers = false;
  }
}
