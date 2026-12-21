export const SIMULATION_IDLE_SECONDS = 10;

/** A simulator lends the user side to the player for ten seconds after input. */
export class SimulationControl {
  private remaining = 0;

  constructor(readonly enabled: boolean) {}

  get automatic(): boolean {
    return this.enabled && this.remaining === 0;
  }

  reset(): void {
    this.remaining = 0;
  }

  update(dt: number, playing: boolean): void {
    if (!this.enabled) return;
    if (playing) this.remaining = SIMULATION_IDLE_SECONDS;
    else if (this.remaining > 0) {
      this.remaining -= dt;
      if (this.remaining < 1e-8) this.reset();
    }
  }
}
