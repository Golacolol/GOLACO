import type { PositionCode, PlayerAttributes, PlayerPhysicalFacts, PlayerRecord, RatingOverride } from "../../data/schema";
import { clamp } from "../../core/math";

type WeightMap = Partial<Record<keyof PlayerAttributes, number>>;

/**
 * Position overall weights — DISPLAY / SUMMARY ONLY.
 * Must never be used as a gameplay multiplier.
 */
export const OVERALL_WEIGHTS: Record<string, WeightMap> = {
  GK: {
    gkReflexes: 0.22,
    gkDiving: 0.2,
    gkHandling: 0.18,
    gkPositioning: 0.18,
    gkKicking: 0.08,
    reactions: 0.08,
    composure: 0.06,
  },
  CB: {
    defensiveAwareness: 0.18,
    defending: 0.16,
    tackling: 0.14,
    strength: 0.12,
    heading: 0.1,
    jumping: 0.08,
    composure: 0.08,
    reactions: 0.06,
    pace: 0.04,
    acceleration: 0.02,
    passing: 0.02,
  },
  LB: {
    pace: 0.14,
    acceleration: 0.12,
    stamina: 0.12,
    defensiveAwareness: 0.12,
    tackling: 0.1,
    crossing: 0.1,
    passing: 0.08,
    control: 0.06,
    agility: 0.06,
    reactions: 0.05,
    strength: 0.03,
    attackingAwareness: 0.02,
  },
  RB: {
    pace: 0.14,
    acceleration: 0.12,
    stamina: 0.12,
    defensiveAwareness: 0.12,
    tackling: 0.1,
    crossing: 0.1,
    passing: 0.08,
    control: 0.06,
    agility: 0.06,
    reactions: 0.05,
    strength: 0.03,
    attackingAwareness: 0.02,
  },
  LWB: {
    pace: 0.15,
    acceleration: 0.12,
    stamina: 0.13,
    crossing: 0.12,
    defensiveAwareness: 0.1,
    tackling: 0.08,
    passing: 0.08,
    control: 0.06,
    attackingAwareness: 0.06,
    agility: 0.05,
    reactions: 0.05,
  },
  RWB: {
    pace: 0.15,
    acceleration: 0.12,
    stamina: 0.13,
    crossing: 0.12,
    defensiveAwareness: 0.1,
    tackling: 0.08,
    passing: 0.08,
    control: 0.06,
    attackingAwareness: 0.06,
    agility: 0.05,
    reactions: 0.05,
  },
  DM: {
    defensiveAwareness: 0.16,
    tackling: 0.14,
    defending: 0.12,
    passing: 0.12,
    stamina: 0.1,
    reactions: 0.08,
    strength: 0.08,
    composure: 0.06,
    control: 0.06,
    longPassing: 0.05,
    aggression: 0.03,
  },
  CM: {
    passing: 0.18,
    vision: 0.16,
    control: 0.12,
    stamina: 0.1,
    composure: 0.1,
    reactions: 0.08,
    longPassing: 0.08,
    dribbling: 0.06,
    defensiveAwareness: 0.06,
    attackingAwareness: 0.04,
    agility: 0.02,
  },
  AM: {
    vision: 0.16,
    passing: 0.14,
    control: 0.12,
    dribbling: 0.12,
    attackingAwareness: 0.12,
    composure: 0.1,
    longPassing: 0.06,
    shooting: 0.06,
    longShots: 0.05,
    agility: 0.04,
    reactions: 0.03,
  },
  RM: {
    pace: 0.14,
    acceleration: 0.1,
    passing: 0.12,
    dribbling: 0.12,
    crossing: 0.12,
    stamina: 0.1,
    control: 0.08,
    attackingAwareness: 0.08,
    vision: 0.06,
    defending: 0.04,
    agility: 0.04,
  },
  LM: {
    pace: 0.14,
    acceleration: 0.1,
    passing: 0.12,
    dribbling: 0.12,
    crossing: 0.12,
    stamina: 0.1,
    control: 0.08,
    attackingAwareness: 0.08,
    vision: 0.06,
    defending: 0.04,
    agility: 0.04,
  },
  RW: {
    pace: 0.14,
    acceleration: 0.12,
    dribbling: 0.14,
    control: 0.1,
    attackingAwareness: 0.1,
    crossing: 0.1,
    passing: 0.08,
    vision: 0.06,
    finishing: 0.06,
    agility: 0.05,
    stamina: 0.03,
    longShots: 0.02,
  },
  LW: {
    pace: 0.14,
    acceleration: 0.12,
    dribbling: 0.14,
    control: 0.1,
    attackingAwareness: 0.1,
    crossing: 0.1,
    passing: 0.08,
    vision: 0.06,
    finishing: 0.06,
    agility: 0.05,
    stamina: 0.03,
    longShots: 0.02,
  },
  ST: {
    finishing: 0.18,
    attackingAwareness: 0.14,
    shooting: 0.12,
    composure: 0.1,
    control: 0.1,
    pace: 0.08,
    acceleration: 0.06,
    shotPower: 0.06,
    heading: 0.06,
    strength: 0.05,
    dribbling: 0.05,
  },
};

/** Alias CDM → DM, CAM → AM, CF → ST for weight lookup. */
const POSITION_ALIAS: Record<string, string> = {
  CDM: "DM",
  CAM: "AM",
  CF: "ST",
  RCB: "CB",
  LCB: "CB",
  RST: "ST",
  LST: "ST",
  LAM: "AM",
  RAM: "AM",
  LCM: "CM",
  RCM: "CM",
};

export type InferredAttrKey =
  | "acceleration"
  | "agility"
  | "balance"
  | "crossing"
  | "heading"
  | "penalties"
  | "setPieces"
  | "aggression"
  | "form"
  | "concentration"
  | "attackingAwareness"
  | "reactions"
  | "defensiveAwareness"
  | "tackling"
  | "jumping";

export interface ResolveResult {
  attrs: PlayerAttributes;
  /** Attribute keys filled from compatibility defaults (not authored). */
  inferred: InferredAttrKey[];
}

function roundStat(n: number): number {
  return Number.isFinite(n) ? Math.round(clamp(n, 1, 100)) : 60;
}

function blend(...parts: number[]): number {
  const vals = parts.filter((n) => Number.isFinite(n));
  if (!vals.length) return 60;
  return roundStat(vals.reduce((a, b) => a + b, 0) / vals.length);
}

function isAttackingPos(pos: PositionCode | string): boolean {
  const p = String(pos);
  return p.includes("ST") || p === "CF" || p === "LW" || p === "RW" || p === "AM" || p === "CAM" || p === "LAM" || p === "RAM";
}

/**
 * Resolve authored + inferred attributes. Explicit values always win.
 * Inferred keys are reported so callers never treat defaults as authoritative.
 */
export function resolveAttributesDetailed(
  player: PlayerRecord | (Partial<PlayerAttributes> & { primaryPosition?: PositionCode }),
): ResolveResult {
  const pos = ("primaryPosition" in player && player.primaryPosition) || "CM";
  const inferred: InferredAttrKey[] = [];
  const take = <K extends InferredAttrKey>(key: K, fallback: number): number => {
    const raw = (player as PlayerAttributes)[key];
    if (typeof raw === "number" && Number.isFinite(raw)) return roundStat(raw);
    inferred.push(key);
    return roundStat(fallback);
  };

  const pace = roundStat(player.pace ?? 60);
  const passing = roundStat(player.passing ?? 60);
  const longPassing = roundStat(player.longPassing ?? passing);
  const vision = roundStat(player.vision ?? 60);
  const control = roundStat(player.control ?? 60);
  const dribbling = roundStat(player.dribbling ?? 60);
  const shooting = roundStat(player.shooting ?? 60);
  const finishing = roundStat(player.finishing ?? 60);
  const shotPower = roundStat(player.shotPower ?? 60);
  const longShots = roundStat(player.longShots ?? 60);
  const defending = roundStat(player.defending ?? 60);
  const strength = roundStat(player.strength ?? 60);
  const stamina = roundStat(player.stamina ?? 60);
  const composure = roundStat(player.composure ?? 60);

  // Missing values are estimates, not new facts about a player. Keep the
  // primary skill dominant, and limit the influence of build on mobility.
  const height = "heightCm" in player ? player.heightCm : undefined;
  const weight = "weightKg" in player ? player.weightKg : undefined;
  const stature = Number.isFinite(height) ? clamp((height! - 180)/10,-1,1) : 0;
  const mass = Number.isFinite(weight) ? clamp((weight! - 76)/12,-1,1) : 0;
  const attacking = isAttackingPos(pos);
  const keeper = pos === "GK";
  const acceleration = take("acceleration", pace + clamp(
    .17*(dribbling-pace) + .09*(control-pace) - 1.5*stature - mass,-7,7));
  const agility = take("agility", .4*dribbling + .35*control + .25*acceleration - 2*stature - mass);
  const balance = take("balance", .45*strength + .35*control + .2*agility - 1.5*stature);
  const reactions = take("reactions", .4*composure + .3*vision +
    .3*(keeper ? player.gkReflexes ?? composure : attacking ? finishing : defending));
  const defendingRead = take("defensiveAwareness", .75*defending + .15*vision + .1*composure);
  const attrs: PlayerAttributes = {
    pace,
    passing,
    longPassing,
    vision,
    control,
    dribbling,
    shooting,
    finishing,
    shotPower,
    longShots,
    defending,
    strength,
    stamina,
    composure,
    acceleration, agility, balance, reactions,
    crossing: take("crossing", .5*longPassing + .35*passing + .15*control),
    // Winning an aerial duel and directing the header are separate skills.
    heading: take("heading", .6*(attacking ? finishing : defending)+.22*strength+.18*composure),
    penalties: take("penalties", .5*finishing + .35*composure + .15*shooting),
    setPieces: take("setPieces", .4*longPassing + .3*longShots + .2*shooting + .1*control),
    aggression: take("aggression", .42*defending + .38*strength + .2*stamina),
    // Without current form data, leave the pressure response neutral.
    form: take("form", composure),
    concentration: take("concentration", composure),
    attackingAwareness: take("attackingAwareness", attacking
      ? .4*finishing + .35*vision + .25*reactions : .5*vision + .3*composure + .2*reactions),
    defensiveAwareness: defendingRead,
    tackling: take("tackling", .78*defending + .12*balance + .1*reactions),
    jumping: take("jumping", .55*strength + .3*acceleration + .15*balance),
    gkDiving: typeof player.gkDiving === "number" ? roundStat(player.gkDiving) : player.gkDiving,
    gkHandling: typeof player.gkHandling === "number" ? roundStat(player.gkHandling) : player.gkHandling,
    gkPositioning: typeof player.gkPositioning === "number" ? roundStat(player.gkPositioning) : player.gkPositioning,
    gkReflexes: typeof player.gkReflexes === "number" ? roundStat(player.gkReflexes) : player.gkReflexes,
    gkKicking: typeof player.gkKicking === "number" ? roundStat(player.gkKicking) : player.gkKicking,
  };

  return { attrs, inferred };
}

export function resolveAttributes(player: PlayerRecord | (Partial<PlayerAttributes> & { primaryPosition?: PositionCode })): PlayerAttributes {
  return resolveAttributesDetailed(player).attrs;
}

/** Players still relying on inferred defaults for one or more V1 fields. */
export function playersWithInferredDefaults(players: Iterable<PlayerRecord>): { id: string; name: string; inferred: InferredAttrKey[] }[] {
  const out: { id: string; name: string; inferred: InferredAttrKey[] }[] = [];
  for (const p of players) {
    const { inferred } = resolveAttributesDetailed(p);
    if (inferred.length) out.push({ id: p.id, name: p.name, inferred });
  }
  return out;
}

export function applyOverride(base: PlayerAttributes, override?: RatingOverride): PlayerAttributes {
  if (!override) return { ...base };
  const next = { ...base };
  for (const key of Object.keys(override) as (keyof RatingOverride)[]) {
    if (key === "overall") continue;
    const value = override[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      (next as Record<string, number | undefined>)[key] = roundStat(value);
    }
  }
  return next;
}

/** Apply team-specific facts before inferring missing ratings. Never write
 * inferred values or a club's overrides back into the base player record. */
export function resolvePlayerRatings(player: PlayerRecord, override?: RatingOverride): PlayerRecord & { overall: number } {
  const attrs = resolveAttributes({ ...applyOverride(player, override), primaryPosition: player.primaryPosition });
  const overall = typeof override?.overall === "number" && Number.isFinite(override.overall)
    ? roundStat(override.overall) : deriveOverall(player.primaryPosition,attrs);
  return { ...player, ...attrs, overall };
}

function attr(source: PlayerAttributes, key: keyof PlayerAttributes): number {
  const value = source[key];
  if (typeof value === "number") return value;
  if (key === "form" || key === "concentration") return source.composure;
  if (String(key).startsWith("gk")) return source.composure;
  return 60;
}

/** Composure blended with form + focus for pressure / decision feel. */
export function effectiveComposure(attrs: PlayerAttributes): number {
  const base = attrs.composure;
  const form = attrs.form ?? base;
  const focus = attrs.concentration ?? base;
  return roundStat(base * 0.55 + form * 0.25 + focus * 0.2);
}

/** Six display axes for the formation hex / comparison chart (not gameplay multipliers). */
export const PROFILE_AXIS_IDS = ["attack", "defence", "passing", "fitness", "mental", "technique"] as const;
export type ProfileAxisId = (typeof PROFILE_AXIS_IDS)[number];

export const PROFILE_AXIS_LABELS: Record<ProfileAxisId, string> = {
  attack: "Attack",
  defence: "Defence",
  passing: "Passing",
  fitness: "Fitness",
  mental: "Mental",
  technique: "Technique",
};

/** Compact hex tags — avoid awkward clips like MEN for Mental. */
export const PROFILE_AXIS_SHORT: Record<ProfileAxisId, string> = {
  attack: "ATT",
  defence: "DEF",
  passing: "PAS",
  fitness: "FIT",
  mental: "PSY",
  technique: "TEC",
};

export type ProfileAxes = Record<ProfileAxisId, number>;

/**
 * Full radar spokes — one vertex per authored gameplay attribute.
 * Add / remove entries here when PlayerAttributes grows; the full-shape view
 * rebuilds from this list so the polygon always matches the live stat set.
 */
export const PROFILE_ATTR_SPOKES: ReadonlyArray<{
  key: keyof PlayerAttributes;
  short: string;
  label: string;
  /** Keeper-only — omitted for outfielders unless they have GK ratings set. */
  gk?: boolean;
}> = [
  { key: "pace", short: "PAC", label: "Pace" },
  { key: "acceleration", short: "ACC", label: "Acceleration" },
  { key: "agility", short: "AGI", label: "Agility" },
  { key: "balance", short: "BAL", label: "Balance" },
  { key: "stamina", short: "STA", label: "Stamina" },
  { key: "strength", short: "STR", label: "Strength" },
  { key: "jumping", short: "JMP", label: "Jumping" },
  { key: "passing", short: "PAS", label: "Passing" },
  { key: "longPassing", short: "LPA", label: "Long Passing" },
  { key: "vision", short: "VIS", label: "Vision" },
  { key: "crossing", short: "CRO", label: "Crossing" },
  { key: "control", short: "CTL", label: "Control" },
  { key: "dribbling", short: "DRI", label: "Dribbling" },
  { key: "shooting", short: "SHO", label: "Shooting" },
  { key: "finishing", short: "FIN", label: "Finishing" },
  { key: "shotPower", short: "POW", label: "Shot Power" },
  { key: "longShots", short: "LSH", label: "Long Shots" },
  { key: "heading", short: "HEA", label: "Heading" },
  { key: "penalties", short: "PEN", label: "Penalties" },
  { key: "setPieces", short: "SET", label: "Set Pieces" },
  { key: "defending", short: "DEF", label: "Defending" },
  { key: "defensiveAwareness", short: "DAW", label: "Def Awareness" },
  { key: "tackling", short: "TAC", label: "Tackling" },
  { key: "aggression", short: "AGG", label: "Aggression" },
  { key: "composure", short: "CMP", label: "Composure" },
  { key: "form", short: "FRM", label: "Form" },
  { key: "concentration", short: "FOC", label: "Concentration" },
  { key: "attackingAwareness", short: "AAW", label: "Att Awareness" },
  { key: "reactions", short: "REA", label: "Reactions" },
  { key: "gkDiving", short: "DIV", label: "GK Diving", gk: true },
  { key: "gkHandling", short: "HAN", label: "GK Handling", gk: true },
  { key: "gkPositioning", short: "POS", label: "GK Positioning", gk: true },
  { key: "gkReflexes", short: "REF", label: "GK Reflexes", gk: true },
  { key: "gkKicking", short: "KIC", label: "GK Kicking", gk: true },
];

export type ProfileAttrSpoke = {
  key: keyof PlayerAttributes;
  short: string;
  label: string;
  value: number;
};

/** Live spoke list for the full radar — length tracks PROFILE_ATTR_SPOKES (+ GK when relevant). */
export function listProfileAttrSpokes(attrs: PlayerAttributes): ProfileAttrSpoke[] {
  const includeGk = PROFILE_ATTR_SPOKES.some(
    (s) => s.gk && typeof attrs[s.key] === "number" && Number.isFinite(attrs[s.key] as number),
  );
  const out: ProfileAttrSpoke[] = [];
  for (const s of PROFILE_ATTR_SPOKES) {
    if (s.gk && !includeGk) continue;
    out.push({
      key: s.key,
      short: s.short,
      label: s.label,
      value: attr(attrs, s.key),
    });
  }
  return out;
}

function weightedMean(attrs: PlayerAttributes, parts: { key: keyof PlayerAttributes; w: number }[]): number {
  let sum = 0;
  let total = 0;
  for (const { key, w } of parts) {
    sum += attr(attrs, key) * w;
    total += w;
  }
  return Math.round(clamp(sum / Math.max(1e-6, total), 1, 100));
}

/**
 * Six overalls from accumulated attrs — Attack / Defence / Passing / Fitness / Mental / Technique.
 * Technique = on-the-ball craft (control, dribble, first-touch feel). Display only.
 */
export function deriveProfileAxes(attrs: PlayerAttributes): ProfileAxes {
  return {
    attack: weightedMean(attrs, [
      { key: "finishing", w: 0.22 },
      { key: "shooting", w: 0.18 },
      { key: "shotPower", w: 0.14 },
      { key: "longShots", w: 0.14 },
      { key: "heading", w: 0.12 },
      { key: "attackingAwareness", w: 0.12 },
      { key: "penalties", w: 0.08 },
    ]),
    defence: weightedMean(attrs, [
      { key: "defending", w: 0.28 },
      { key: "defensiveAwareness", w: 0.24 },
      { key: "tackling", w: 0.22 },
      { key: "aggression", w: 0.14 },
      { key: "strength", w: 0.12 },
    ]),
    passing: weightedMean(attrs, [
      { key: "passing", w: 0.32 },
      { key: "longPassing", w: 0.22 },
      { key: "vision", w: 0.22 },
      { key: "crossing", w: 0.16 },
      { key: "setPieces", w: 0.08 },
    ]),
    fitness: weightedMean(attrs, [
      { key: "pace", w: 0.24 },
      { key: "acceleration", w: 0.16 },
      { key: "stamina", w: 0.24 },
      { key: "strength", w: 0.16 },
      { key: "agility", w: 0.1 },
      { key: "jumping", w: 0.1 },
    ]),
    mental: weightedMean(attrs, [
      { key: "composure", w: 0.22 },
      { key: "form", w: 0.16 },
      { key: "vision", w: 0.14 },
      { key: "reactions", w: 0.14 },
      { key: "concentration", w: 0.12 },
      { key: "attackingAwareness", w: 0.11 },
      { key: "defensiveAwareness", w: 0.11 },
    ]),
    technique: weightedMean(attrs, [
      { key: "control", w: 0.32 },
      { key: "dribbling", w: 0.28 },
      { key: "balance", w: 0.14 },
      { key: "agility", w: 0.14 },
      { key: "setPieces", w: 0.12 },
    ]),
  };
}

/**
 * Display/summary overall only — NEVER multiply into gameplay systems.
 */
export function deriveOverall(position: PositionCode | string, attrs: PlayerAttributes): number {
  const key = POSITION_ALIAS[position] ?? position;
  const weights = OVERALL_WEIGHTS[key] ?? OVERALL_WEIGHTS.CM;
  let sum = 0;
  let weightTotal = 0;
  for (const [attrKey, weight] of Object.entries(weights)) {
    if (!weight) continue;
    sum += attr(attrs, attrKey as keyof PlayerAttributes) * weight;
    weightTotal += weight;
  }
  return Math.round(clamp(sum / Math.max(1e-6, weightTotal), 1, 100));
}

export function passStatForDistance(attrs: PlayerAttributes, distance: number): number {
  const blendT = clamp((distance - 12) / 28, 0, 1);
  return attrs.passing + (attrs.longPassing - attrs.passing) * blendT;
}

export function crossingStat(attrs: PlayerAttributes): number {
  return attrs.crossing ?? blend(attrs.passing, attrs.longPassing);
}

export function normalizePreferredFoot(foot?: string | null): "L" | "R" {
  if (!foot) return "R";
  const f = foot.toLowerCase();
  if (f === "l" || f === "left") return "L";
  return "R";
}

export interface AttributeValidationIssue {
  field: string;
  message: string;
  value: unknown;
}

/** Validate ratings 1–100 and sensible physical facts. */
export function validatePlayerAttributes(
  player: Partial<PlayerAttributes> & PlayerPhysicalFacts & { id?: string },
): AttributeValidationIssue[] {
  const issues: AttributeValidationIssue[] = [];
  const ratingKeys: (keyof PlayerAttributes)[] = [
    "pace", "acceleration", "agility", "balance", "passing", "longPassing", "vision", "crossing",
    "control", "dribbling", "shooting", "finishing", "shotPower", "longShots", "heading", "penalties",
    "setPieces", "defending", "defensiveAwareness", "tackling", "jumping", "aggression", "strength",
    "stamina", "composure", "form", "concentration", "attackingAwareness", "reactions",
    "gkDiving", "gkHandling", "gkPositioning", "gkReflexes", "gkKicking",
  ];
  for (const key of ratingKeys) {
    const v = player[key];
    if (v === undefined || v === null) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 1 || v > 100) {
      issues.push({ field: key, message: "rating must be 1–100", value: v });
    }
  }
  if (player.heightCm !== undefined) {
    if (typeof player.heightCm !== "number" || player.heightCm < 150 || player.heightCm > 220) {
      issues.push({ field: "heightCm", message: "expected 150–220 cm", value: player.heightCm });
    }
  }
  if (player.weightKg !== undefined) {
    if (typeof player.weightKg !== "number" || player.weightKg < 50 || player.weightKg > 120) {
      issues.push({ field: "weightKg", message: "expected 50–120 kg", value: player.weightKg });
    }
  }
  if (player.preferredFoot !== undefined) {
    const f = String(player.preferredFoot).toLowerCase();
    if (!["l", "r", "left", "right"].includes(f)) {
      issues.push({ field: "preferredFoot", message: "expected L/R/left/right", value: player.preferredFoot });
    }
  }
  return issues;
}

/** Map measured height (cm) onto the procedural mesh heightScale (180cm ≈ 1.0). */
export function heightScaleFromCm(heightCm?: number): number {
  if (heightCm === undefined || !Number.isFinite(heightCm)) return 1;
  const t = (heightCm - 165) / 35;
  return clamp(0.92 + t * 0.2, 0.88, 1.16);
}

/** BMI-ish build label from height + weight (falls back to height-only bands). */
export function bodyTypeFromPhysical(
  heightCm?: number,
  weightKg?: number,
): "lean" | "standard" | "stocky" {
  if (weightKg != null && Number.isFinite(weightKg) && heightCm != null && heightCm > 0) {
    const bmi = weightKg / (heightCm / 100) ** 2;
    if (bmi < 21.2) return "lean";
    if (bmi > 24.8) return "stocky";
    return "standard";
  }
  if (heightCm != null && Number.isFinite(heightCm)) {
    if (heightCm <= 175) return "lean";
    if (heightCm >= 188) return "stocky";
  }
  return "standard";
}

/**
 * Continuous XZ girth for the procedural mesh.
 * Use a reference height when only weight is known.
 */
export function bodyWidthFromPhysical(
  heightCm?: number,
  weightKg?: number,
  bodyType?: "lean" | "standard" | "stocky" | string,
): number {
  if (weightKg != null && Number.isFinite(weightKg)) {
    // Soft limits keep the whole editor range responsive. Allow a little
    // more breadth above the reference weight than below it.
    const height = heightCm && Number.isFinite(heightCm) && heightCm > 0 ? heightCm : 180;
    const delta = weightKg / (height/100)**2 - 23.4;
    const limit = delta < 0 ? .17 : .31;
    return 1 + limit*Math.tanh(delta*.026/limit);
  }
  const type = bodyType ?? bodyTypeFromPhysical(heightCm, weightKg);
  if (type === "stocky") return 1.1;
  if (type === "lean") return 0.92;
  return 1;
}

/** Sync appearance heightScale / bodyType / bodyWidth from measured physical facts. */
export function applyPhysicalToAppearance<T extends {
  heightScale?: number;
  bodyType?: "lean" | "standard" | "stocky" | string;
  bodyWidth?: number;
}>(
  appearance: T,
  heightCm?: number | null,
  weightKg?: number | null,
): T {
  const next = { ...appearance };
  const h = heightCm == null || !Number.isFinite(heightCm) || heightCm<=0 ? undefined : heightCm;
  const w = weightKg == null || !Number.isFinite(weightKg) ? undefined : weightKg;
  if (h != null) next.heightScale = heightScaleFromCm(h);
  if (w != null || h != null) {
    // Weight drives build when present; height-only only fills a missing bodyType.
    const reference = h ?? (next.heightScale ? 165+(next.heightScale-.92)*175 : 180);
    if (w != null) next.bodyType = bodyTypeFromPhysical(reference, w);
    else if (next.bodyType == null) next.bodyType = bodyTypeFromPhysical(h, w);
    next.bodyWidth = bodyWidthFromPhysical(reference, w, next.bodyType as string | undefined);
  }
  return next;
}

/** Soft contact mass factor from weight + strength (1 = average). */
export function contactMassFactor(attrs: PlayerAttributes, weightKg?: number): number {
  const w = weightKg ?? 75;
  const weightTerm = clamp((w - 70) / 40, -0.2, 0.25);
  const strengthTerm = (stat01Safe(attrs.strength) - 0.5) * 0.35;
  return clamp(1 + weightTerm + strengthTerm, 0.75, 1.35);
}

function stat01Safe(n: number): number {
  return clamp(n / 100, 0, 1);
}

/** Aerial reach index (not heading accuracy). */
export function aerialReachIndex(attrs: PlayerAttributes, heightCm?: number): number {
  const h = heightCm ?? 180;
  const heightTerm = clamp((h - 170) / 40, 0, 1);
  return clamp(
    heightTerm * 0.35 + stat01Safe(attrs.jumping ?? 60) * 0.4 + stat01Safe(attrs.reactions ?? 60) * 0.25,
    0,
    1,
  );
}
