/**
 * Foosball table layouts — rod positions and men counts.
 * Home attacks +x; rods ordered GK → DEF → MID → ATT for each side.
 */

export const TABLE_FORMATS = {
  FRENCH_CLASSIC: "French classic · 1-2-5-3",
  TOURNAMENT_MODERN: "Tournament · 1-2-5-3",
  AMERICAN_THREE: "American · 3-2-5-3",
  SPANISH_CLASSIC: "Spanish clásico · 1-3-3-4",
  VALENCIAN: "Valencian · 1-2-3-5",
  OPEN_CUSTOM: "Open custom",
} as const;
export type TableLayoutId = keyof typeof TABLE_FORMATS;

export function isTableLayout(value: string): value is TableLayoutId {
  return Object.prototype.hasOwnProperty.call(TABLE_FORMATS,value);
}

export type TableSkin = "wood_aged" | "tournament_slick" | "custom_matte";

/** Rod role from goalkeeper outward. */
export type RodRole = "GK" | "DEF" | "MID" | "ATT";

export interface TableDims {
  length: number;
  width: number;
  wallHeight: number;
  playY: number;
  goalWidth: number;
  goalDepth: number;
  ballRadius: number;
  manRadius: number;
  manHeight: number;
  rodRadius: number;
}

export interface RodSpec {
  role: RodRole;
  /** World X of the rod axis. */
  x: number;
  /** Number of men on this rod. */
  men: number;
  side: "home" | "away";
  /** Index 0..3 within the side. */
  index: number;
}

export interface TableLayout {
  id: TableLayoutId;
  label: string;
  skin: TableSkin;
  dims: TableDims;
  rods: RodSpec[];
  /** Default men counts [GK, DEF, MID, ATT] per side. */
  menPerRod: [number, number, number, number];
}

const BASE_DIMS: TableDims = {
  length: 12.2,
  width: 6.8,
  wallHeight: 0.55,
  playY: 0,
  goalWidth: 2.1,
  /** Deep enough that the ball can vanish into the black mouth. */
  goalDepth: 0.72,
  ballRadius: 0.17,
  manRadius: 0.16,
  manHeight: 1.18,
  rodRadius: 0.065,
};

/** Classic baby-foot 1-2-5-3. */
const FRENCH_MEN: [number, number, number, number] = [1, 2, 5, 3];

function rodXs(length: number, tight: boolean): { home: number[]; away: number[] } {
  // Eight interleaved stations. Keep role indices stable for the digit keys.
  const pitch = (length - 2*(tight ? .65 : .72))/7;
  const home = [-3.5,-2.5,-.5,1.5].map(station=>station*pitch);
  const away = home.map(x=>-x);
  return { home, away };
}

function buildRods(
  men: [number, number, number, number],
  length: number,
  tight: boolean,
): RodSpec[] {
  const roles: RodRole[] = ["GK", "DEF", "MID", "ATT"];
  const { home, away } = rodXs(length, tight);
  const rods: RodSpec[] = [];
  for (let i = 0; i < 4; i++) {
    rods.push({ role: roles[i], x: home[i], men: men[i], side: "home", index: i });
  }
  // Away keys 6–9 select individual rods and 0 selects all.
  for (let i = 0; i < 4; i++) {
    rods.push({ role: roles[i], x: away[i], men: men[i], side: "away", index: i });
  }
  return rods;
}

export function frenchClassicLayout(): TableLayout {
  return {
    id: "FRENCH_CLASSIC",
    label: "French classic",
    skin: "wood_aged",
    dims: { ...BASE_DIMS },
    menPerRod: [...FRENCH_MEN],
    rods: buildRods(FRENCH_MEN, BASE_DIMS.length, false),
  };
}

export function tournamentModernLayout(): TableLayout {
  const dims = { ...BASE_DIMS, length: 11.6, width: 6.4, goalWidth: 2.0 };
  return {
    id: "TOURNAMENT_MODERN",
    label: "Tournament modern",
    skin: "tournament_slick",
    dims,
    menPerRod: [...FRENCH_MEN],
    rods: buildRods(FRENCH_MEN, dims.length, true),
  };
}

export function openCustomLayout(menPerRod: [number, number, number, number]): TableLayout {
  const clamped: [number, number, number, number] = [
    Math.max(1, Math.min(1, menPerRod[0])), // GK always 1
    Math.max(1, Math.min(5, menPerRod[1])),
    Math.max(1, Math.min(5, menPerRod[2])),
    Math.max(1, Math.min(5, menPerRod[3])),
  ];
  return {
    id: "OPEN_CUSTOM",
    label: "Open custom",
    skin: "custom_matte",
    dims: { ...BASE_DIMS },
    menPerRod: clamped,
    rods: buildRods(clamped, BASE_DIMS.length, false),
  };
}

export function layoutById(
  id: TableLayoutId,
  customMen?: [number, number, number, number],
): TableLayout {
  if (id === "TOURNAMENT_MODERN") return tournamentModernLayout();
  if (id === "OPEN_CUSTOM") return openCustomLayout(customMen ?? FRENCH_MEN);
  if (id === "AMERICAN_THREE" || id === "SPANISH_CLASSIC" || id === "VALENCIAN") {
    const men: TableLayout["menPerRod"] = id === "AMERICAN_THREE" ? [3,2,5,3]
      : id === "SPANISH_CLASSIC" ? [1,3,3,4] : [1,2,3,5];
    const layout = id === "AMERICAN_THREE" ? tournamentModernLayout() : frenchClassicLayout();
    return { ...layout, id, label: TABLE_FORMATS[id], menPerRod: men,
      rods: buildRods(men,layout.dims.length,id==="AMERICAN_THREE") };
  }
  return frenchClassicLayout();
}

/** Leave passing lanes at rest. Sliding the whole row covers the gaps. */
export function manCenterSpacing(dims: TableDims, men = 5): number {
  return Math.min(dims.width*.34, (dims.width - .42)/men);
}

/** Max slide offset so outermost men can cover the side walls. */
export function maxSlideForRod(men: number, dims: TableDims): number {
  if (men <= 0) return 0;
  if (men === 1) return Math.max(0, dims.width / 2 - dims.manRadius - 0.14);
  const spacing = manCenterSpacing(dims,men);
  const outer = spacing * ((men - 1) / 2);
  const margin = dims.manRadius + 0.1;
  return Math.max(0, dims.width / 2 - outer - margin);
}

/** Local Z offsets of men along a rod at slide=0 (centered). */
export function manLocalZs(men: number, dims: TableDims): number[] {
  if (men <= 0) return [];
  if (men === 1) return [0];
  const spacing = manCenterSpacing(dims,men);
  const zs: number[] = [];
  const half = ((men - 1) / 2) * spacing;
  for (let i = 0; i < men; i++) {
    zs.push(-half + i * spacing);
  }
  return zs;
}

/** Clear gap on the five-player midfield rod. */
export function manClearGap(dims: TableDims): number {
  return manCenterSpacing(dims) - 2 * dims.manRadius;
}

// The mouth slopes from the pitch into the open return chute.
export function goalRamp(dims: TableDims) {
  const start = dims.length/2 - .85*dims.ballRadius;
  const run = 1.5*dims.ballRadius;
  return {start, run, drop: .46*run};
}

// Triangular bank measured in the same units as the table and ball.
export const CORNER_RUN=1.38;
export const CORNER_RISE=.14;
export function cornerHeight(dims:TableDims,x:number,z:number){
  const inset=dims.length/2-Math.abs(x)+dims.width/2-Math.abs(z);
  return Math.max(0,1-inset/CORNER_RUN)*CORNER_RISE;
}
