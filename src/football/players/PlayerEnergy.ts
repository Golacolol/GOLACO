import { clamp, lerp } from "../../core/math";
import { DEFAULT_MATCH_DURATION, SPEED_BURST_MIN_ENERGY } from "../constants";

/** A close finish can unlock one last effort, without resetting accumulated fatigue. */
export function lateMatchEffort(elapsed: number, duration: number, goalDifference: number): boolean {
  return duration > 0 && elapsed >= duration * 80/90 && Math.abs(goalDifference) <= 1;
}

export class PlayerEnergy {
  value = 1;
  private ceiling = 1;
  private reserve = 1;
  private exhausted = false;
  private recoveryDelay = 0;
  private urgent = false;
  private lastEffort: number;
  private readonly effortDuration: number;
  private readonly fitness: number;
  private readonly recovery: number;
  private wearScale = 1;
  private pending = false;
  private demand = 0;
  private sprint = false;
  private boost = false;
  private scale = 1;

  constructor(stamina: number, balance = stamina, composure = stamina) {
    this.fitness = clamp(stamina/100, 0, 1);
    this.recovery = .7 + .45*this.fitness + .12*clamp(balance/100,0,1);
    this.lastEffort = this.effortDuration = 1.5 + 1.25*clamp(composure/100,0,1);
  }

  /** A player can be steered by several systems or sit out a restart. Account
   * for the highest effort once per simulation tick, including stationary rest. */
  beginStep(duration: number, urgent: boolean): void {
    this.pending = true;
    this.urgent = urgent;
    this.wearScale = DEFAULT_MATCH_DURATION / Math.max(120,duration);
    this.demand = 0;
    this.sprint = this.boost = false;
    this.scale = 1;
  }

  movement(dt: number, intensity: number, sprint: boolean, boost: boolean, scale: number): void {
    if (!this.pending) {
      this.update(dt,intensity,boost ? .08 : .12,scale,sprint,boost);
      return;
    }
    this.demand = Math.max(this.demand,intensity);
    this.sprint ||= sprint;
    this.boost ||= boost;
    this.scale = scale;
  }

  endStep(dt: number): void {
    this.pending = false;
    this.update(dt,this.demand,this.boost ? .08 : .12,this.scale,this.sprint,this.boost);
  }

  update(dt: number, intensity: number, floor = .12, matchDrainScale = 1,
    sprint = intensity >= .85, boost = intensity >= 3): void {
    if (dt <= 0) return;
    const cost = lerp(1.25,.7,this.fitness);
    // Lasting wear follows match length. A sprint always costs real seconds.
    const work = Math.max(0,intensity-.12);
    this.ceiling = Math.max(.32,this.ceiling - dt*this.wearScale*cost*(.00135*work + (sprint ? .00052 : 0)));
    const minimum = Math.min(floor,this.value);
    if (intensity > .48) {
      this.value -= dt*intensity*.016*cost*matchDrainScale;
    } else {
      const rest = .48-intensity;
      this.value += dt*rest*.028*this.recovery*(intensity < .08 ? 1.55 : intensity < .18 ? 1.25 : 1);
    }
    this.value = clamp(this.value,minimum,this.ceiling);

    if (sprint) {
      this.recoveryDelay = .85;
      if (this.secondWind) {
        this.lastEffort = Math.max(0,this.lastEffort-dt);
      } else {
        const seconds = (5.2+5.8*this.fitness)*(.55+.45*this.value);
        this.reserve = Math.max(0,this.reserve-dt*(boost ? 2.65 : clamp(intensity/.9,.85,1.45))/seconds);
        if (this.reserve <= 0) this.exhausted = true;
      }
    } else {
      const restTime = Math.max(0,dt-this.recoveryDelay);
      this.recoveryDelay = Math.max(0,this.recoveryDelay-dt);
      const rate = intensity < .08 ? .16 : intensity < .2 ? .105 : intensity < .4 ? .055 : intensity <= .48 ? .019 : 0;
      this.reserve = Math.min(this.sprintCapacity,this.reserve + restTime*rate*this.recovery*(.55+.45*this.value));
      if (this.reserve >= .42*this.sprintCapacity) this.exhausted = false;
    }
    this.reserve = Math.min(this.reserve,this.sprintCapacity);
  }

  restoreHalfTime(): void {
    this.value = Math.min(this.ceiling,this.value + (this.ceiling-this.value)*.65 + .08);
    this.reserve = this.sprintCapacity;
    this.exhausted = false;
    this.recoveryDelay = 0;
  }

  get capacity(): number { return this.ceiling; }
  get sprintCapacity(): number { return .25 + .75*this.ceiling; }
  get sprintReserve(): number { return this.reserve; }
  get secondWind(): boolean { return (this.exhausted || this.value <= SPEED_BURST_MIN_ENERGY) && this.urgent && this.lastEffort > 0; }
  get effortRemaining(): number { return this.lastEffort/this.effortDuration; }
  get canSprint(): boolean { return this.secondWind || (!this.exhausted && this.value > SPEED_BURST_MIN_ENERGY); }
  get canBoost(): boolean { return this.canSprint && !this.secondWind; }
  get fatigueMultiplier(): number { return lerp(1.22,1,this.value); }
  get speedMultiplier(): number {
    const baseline = lerp(.78,1,this.value);
    if (this.secondWind) return Math.max(.92,baseline);
    const breath = clamp(this.reserve / (.36*this.sprintCapacity),0,1);
    return baseline*(this.exhausted ? .82+.1*breath : .86+.14*breath);
  }
  get accelMultiplier(): number {
    return this.secondWind ? .94 : lerp(.72,1,this.value)*(this.exhausted ? .76 : 1);
  }
  get pressMultiplier(): number { return lerp(.78,1,this.value); }
  get percent(): number { return Math.round(this.value*100); }

  spend(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.value = Math.max(.08,this.value-amount);
    this.reserve = Math.max(0,this.reserve-amount);
    this.recoveryDelay = .85;
    if (!this.reserve) this.exhausted = true;
  }
}

/** Short matches soften temporary energy drain, independently of sprint duration. */
export function staminaMatchDrainScale(matchDurationSeconds: number): number {
  return clamp(Math.max(120,matchDurationSeconds)/DEFAULT_MATCH_DURATION*.7,.38,1.55);
}
