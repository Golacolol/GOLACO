/**
 * Legacy Match tuning for simulation tools. Live SOCCER runs its own engine.
 * TABLE is a separate foosball engine (`src/football/table/`) — no Match AI path.
 * FLICK is Subbuteo-style Flickball (`src/football/flick/`) — no Match AI path.
 * MITEAM is user pack-building football (Match AI via REAL tuning).
 */
export type GameplayMode = "REAL" | "ARCADE" | "TABLE" | "FLICK" | "MITEAM";

export interface GameplayTuning {
  id: GameplayMode;
  movementAccelerationMultiplier: number;
  maxSpeedMultiplier: number;
  turnMultiplier: number;
  passSpeedMultiplier: number;
  passErrorMultiplier: number;
  shotPowerMultiplier: number;
  shotErrorMultiplier: number;
  staminaDrainMultiplier: number;
  firstTouchErrorMultiplier: number;
  tackleWindowMultiplier: number;
  longShotDecisionMultiplier: number;
  attackingRunMultiplier: number;
  keeperReactionMultiplier: number;
  ballFrictionMultiplier: number;
  celebrationDurationMultiplier: number;
  passUrgencyMultiplier: number;
  /** Open-play dribble magnet (1 = sticky; lower = freer ball between touches). */
  dribbleMagnetMultiplier: number;
  /** Close defenders poke / redirect the ball without a slide. */
  defenderDisturbMultiplier: number;
  /** Sharp-turn spill while carrying. */
  turnLooseMultiplier: number;
  /** Ground duel upset / dice weight when both sides contest a loose ball. */
  groundContestUpsetMultiplier: number;
  /** Post-kick aftertouch / banana curve strength. */
  aftertouchMultiplier: number;
  /** Aerial duel upset / dice weight (headers). */
  headerContestUpsetMultiplier: number;
  /** How strongly jump timing + height decide header winners. */
  headerTimingMultiplier: number;
  /** Lateral dive stretch on shots. */
  keeperDiveReachMultiplier: number;
  /** Higher = more held catches vs punched/parried saves. */
  keeperHoldBiasMultiplier: number;
  /** Length of post-turnover counter-press window. */
  counterPressWindowMultiplier: number;
  /** How hard defenders hunt during that window. */
  counterPressAggressionMultiplier: number;
}

export const REAL_TUNING: GameplayTuning = {
  id: "REAL",
  movementAccelerationMultiplier: 0.9,
  maxSpeedMultiplier: 0.9,
  turnMultiplier: 1,
  passSpeedMultiplier: 1,
  passErrorMultiplier: 0.62,
  shotPowerMultiplier: 0.94,
  shotErrorMultiplier: 1.12,
  staminaDrainMultiplier: 1,
  firstTouchErrorMultiplier: 0.72,
  tackleWindowMultiplier: 1,
  longShotDecisionMultiplier: 0.68,
  attackingRunMultiplier: 1.05,
  keeperReactionMultiplier: 1.06,
  ballFrictionMultiplier: 1,
  celebrationDurationMultiplier: 1,
  passUrgencyMultiplier: 0.58,
  dribbleMagnetMultiplier: 1.28,
  defenderDisturbMultiplier: 0.28,
  turnLooseMultiplier: 0.3,
  groundContestUpsetMultiplier: 0.82,
  aftertouchMultiplier: 1,
  headerContestUpsetMultiplier: 1,
  headerTimingMultiplier: 1.08,
  keeperDiveReachMultiplier: 1.05,
  keeperHoldBiasMultiplier: 0.94,
  counterPressWindowMultiplier: 0.85,
  counterPressAggressionMultiplier: 0.92,
};

/** ARCADE stays multiplier-only off the same AI — faster, freer, more chaos. */
export const ARCADE_TUNING: GameplayTuning = {
  id: "ARCADE",
  movementAccelerationMultiplier: 1.28,
  maxSpeedMultiplier: 1.08,
  turnMultiplier: 1.28,
  passSpeedMultiplier: 1.2,
  passErrorMultiplier: 0.68,
  shotPowerMultiplier: 1.28,
  shotErrorMultiplier: 0.74,
  staminaDrainMultiplier: 0.58,
  firstTouchErrorMultiplier: 0.66,
  tackleWindowMultiplier: 1.16,
  longShotDecisionMultiplier: 1.55,
  attackingRunMultiplier: 1.32,
  keeperReactionMultiplier: 0.86,
  ballFrictionMultiplier: 0.88,
  celebrationDurationMultiplier: 0.85,
  passUrgencyMultiplier: 1.14,
  dribbleMagnetMultiplier: 0.94,
  defenderDisturbMultiplier: 0.68,
  turnLooseMultiplier: 0.54,
  groundContestUpsetMultiplier: 0.66,
  aftertouchMultiplier: 1.18,
  headerContestUpsetMultiplier: 0.68,
  headerTimingMultiplier: 0.82,
  keeperDiveReachMultiplier: 1.22,
  keeperHoldBiasMultiplier: 1.14,
  counterPressWindowMultiplier: 1.32,
  counterPressAggressionMultiplier: 1.35,
};

export function tuningFor(mode: GameplayMode | undefined): GameplayTuning {
  return mode === "ARCADE" ? ARCADE_TUNING : REAL_TUNING;
}

export const MODE_BLURBS: Record<GameplayMode, string> = {
  REAL: "Tactical, ratings-driven, measured football.",
  ARCADE: "Indoor 7 v 7 with rebound walls and seven-second shootouts from halfway.",
  TABLE: "Foosball rods — twist, slide, spin. AI or hotseat 2P.",
  FLICK: "Subbuteo Flickball — pull back and flick. You keep your GK vs AI.",
  MITEAM: "Build a User XI from silver packs, then play friendlies.",
};


export const MATCH_LEVELS = ["EASY", "NORMAL", "HARD"] as const;
export type MatchLevel = typeof MATCH_LEVELS[number];

export function opponentTuning(base: GameplayTuning, level: MatchLevel): GameplayTuning {
  if (level === "NORMAL") return base;
  const easy = level === "EASY";
  return {
    ...base,
    passErrorMultiplier: base.passErrorMultiplier * (easy ? 1.45 : .78),
    shotErrorMultiplier: base.shotErrorMultiplier * (easy ? 1.35 : .8),
    firstTouchErrorMultiplier: base.firstTouchErrorMultiplier * (easy ? 1.25 : .85),
    counterPressWindowMultiplier: base.counterPressWindowMultiplier * (easy ? .65 : 1.25),
    counterPressAggressionMultiplier: base.counterPressAggressionMultiplier * (easy ? .72 : 1.2),
  };
}
