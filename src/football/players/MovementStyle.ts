import { clamp } from "../../core/math";
import type { PlayerAttributes } from "../../data/schema";

/** Relative strengths shape the gait independently of overall rating and position.
 * Build affects presentation only. No extra top speed or stamina bonuses. */
export function movementStyle(a: PlayerAttributes, height: number, keeper: boolean) {
  const trait = (difference: number) => keeper || !Number.isFinite(difference) ? 0 : clamp(difference / 34, -1, 1);
  const agility = a.agility ?? (a.dribbling + a.pace) / 2;
  const balance = a.balance ?? (a.control + a.strength) / 2;
  const quick = trait((agility + (a.acceleration ?? a.pace)) / 2 - a.strength);
  const precise = trait((a.control + a.dribbling + a.composure) / 3 - a.pace);
  const poised = trait((a.vision + a.composure) / 2 - a.pace);
  const cut = trait((agility + balance) / 2 - a.strength);
  // Compare the burst out of a standing start with sustained pace.
  // A fast long-strider can still be explosive over the first few metres.
  const burst = trait((a.acceleration ?? a.pace) - a.pace);
  const elastic = trait((a.pace + a.strength) / 2 - agility);
  const turn = trait(.55*agility + .45*balance - a.pace);
  // Keeper tendencies compare skills within a player. A balanced keeper
  // stays neutral regardless of overall rating or missing specialist data.
  const tendency = (delta:number) => keeper && Number.isFinite(delta) ? clamp(delta/26,-1,1) : 0;
  const reflex = a.gkReflexes ?? a.composure;
  const position = a.gkPositioning ?? reflex;
  const hands = a.gkHandling ?? reflex;
  const dive = a.gkDiving ?? reflex;
  const stature = keeper ? 0 : clamp(height - 1, -.08, .08);
  return {
    keeperAdvance: tendency(.55*((a.acceleration ?? position)-position)+.45*(reflex-position)),
    keeperSpring: tendency(.6*(dive-hands)+.4*(reflex-position)),
    keeperGather: tendency(hands-.55*reflex-.45*dive),
    // Relative strengths distinguish a mobile marker from a physical stopper.
    shuffle: trait(.55*agility + .45*(a.reactions ?? a.defending) - a.strength),
    patience: trait(.6*(a.defensiveAwareness ?? a.defending) + .4*a.composure - (a.aggression ?? a.defending)),
    hook: trait(.6*(a.tackling ?? a.defending) + .4*agility - a.strength),
    // Time to settle after a change of action, independent of ball timing.
    settle: .14 - .022 * quick - .014 * cut + .14 * stature,
    cadence: 1 + .065 * quick - .7 * stature,
    pickup: .085*burst + .04*quick,
    recoveryLift: .044*elastic + .025*burst,
    swingReach: .046*elastic - .025*precise,
    shoulderTurn: 1 + .22*elastic - .15*poised,
    startLean: .055*burst + .026*quick,
    corner: .65*turn + .35*cut,
    forwardLean: -.055 * poised + .025 * quick,
    armDrive: 1 - .12 * poised - .06 * quick,
    armSpread: -.065 * quick,
    bank: 1 + .18 * quick,
    launch: 1 + .07 * quick + .055 * burst,
    pivot: 1 + .08 * cut,
    // A receiver can favour a soft stop, opening up or accelerating through
    // the pass. Which of these is possible depends on the contact itself.
    cushion: trait(.55*a.control+.45*a.composure-(a.acceleration??a.pace)),
    openOut: trait(.45*a.vision+.3*agility+.25*a.passing-a.strength),
    runOn: trait(.5*a.pace+.5*(a.acceleration??a.pace)-.6*a.control-.4*a.composure),
    // A close technician cushions with the instep, a direct carrier
    // pushes into space. Neither style overrides which boot is available.
    carry: .55*precise + .3*quick + .15*turn,
    touchTime: 1 - .045 * quick - .055 * precise,
    touchReach: 1 - .065 * precise - .035 * quick,
  };
}
