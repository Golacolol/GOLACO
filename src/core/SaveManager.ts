import { localDefaults, normalizeLocal, type LocalOptions } from "../football/controls/LocalPlayers";
import { ARGYLE_FANS_TEAM_ID } from "../data/argyleFansXi";
import { cleanMenuTitle } from "../ui/GameTitle";
import { isTableLayout, type TableLayoutId } from "../football/table/TableLayouts";
import { MATCH_LEVELS, type MatchLevel } from "../football/gameplay/GameplayTuning";
import { DEFAULT_KEY_BINDINGS, mergeKeyBindings, type KeyBindings } from "../football/controls/KeyBindings";
import { DEFAULT_CAMERA_ZOOM, DEFAULT_KICK_OFF_TIME, DEFAULT_MATCH_DURATION, DEFAULT_TEAM_ID } from "../football/constants";
import { blankPredictions, normalizePredictions, type PredictionsState } from "../football/predictions/Predictions";
import type { TeamTacticsSave } from "../football/teams/TeamTactics";
import { DEFAULT_TITLE_FONT, DEFAULT_CLUB_NAME_FONT, DEFAULT_CLUB_NAME_GLOW, DEFAULT_CLUB_NAME_GLOW_DIFFUSION, DEFAULT_CLUB_NAME_INVERT_COLORS, clampClubNameGlowDiffusion } from "../ui/TitleFonts";

export interface MatchNotifications {
  notificationsEnabled: boolean;
  showShotFeedback: boolean;
  showRestartNotifications: boolean;
  showSubNotifications: boolean;
  showTacticalNotifications: boolean;
  showMatchShortcuts: boolean;
}

export interface SavedSettings extends MatchNotifications {
  local: LocalOptions;
  matchDuration: number;
  cameraMode: "BROADCAST" | "TACTICAL" | "CLOSE";
  openBirdView: boolean;
  viewMode: "CLOSE" | "MEDIUM" | "WIDE" | "PLAYER" | "BIRD" | "BIRD_FAR";
  trackMode: "BALL" | "PLAYER" | "DYNAMIC";
  /** Shared camera zoom: 1 = original framing; higher = closer (sideline + bird). */
  cameraZoom: number;
  cameraZoomVersion: number;
  graphicsPreset: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
  debug: boolean;
  /** When true with debug, records AI decision events for analysis (off by default). */
  aiAnalysisTelemetry: boolean;
  /** Random-pool Classic Teams in Match Simulation Lab. Default OFF. */
  includeClassicInSimulations: boolean;
  formationDebug: boolean;
  masterVolume: number;
  invertShotY: boolean;
  gameplayMode: "REAL" | "ARCADE" | "TABLE" | "FLICK" | "MITEAM";
  /** TABLE foosball defaults. */
  tableLayoutId: TableLayoutId;
  tableAutoRod: boolean;
  tableResetRods: boolean;
  tableSensitivity: number;
  tableOpponent: "AI" | "HUMAN";
  matchLevel: MatchLevel;
  tableDifficulty: "EASY" | "NORMAL" | "HARD" | "EXPERT";
  tableFirstTo: number;
  tableCustomMen: [number, number, number, number];
  /** FLICK Flickball defaults. */
  flickOpponent: "AI" | "HUMAN";
  flickDifficulty: "EASY" | "NORMAL" | "HARD" | "EXPERT";
  flickFirstTo: number;
  /** Classic alternate flicks when true; open reactive play when false. */
  flickTurnBased: boolean;
  flickWalls: boolean;
  flickDisallowWallGoals: boolean;
  flickGuide: boolean;
  flickWallsChosen: boolean;
  /** Main menu Team Select kit dial — HOME or AWAY for the user club. */
  menuKitChoice: "home" | "away";
  timeOfDay: import("../football/environment/Environment").LightingChoice;
  weather: import("../football/environment/Environment").WeatherChoice;
  kickOffTime: string;
  defaultTeamId: string;
  menuTitle: string;
  titleFont: string;
  clubNameFont: string;
  clubNameGlow: boolean;
  clubNameGlowDiffusion: number;
  clubNameInvertColors: boolean;
  keyBindings: KeyBindings;
  ringEnergy: boolean;
  ringPower: boolean;
  selectionColor: string;
  selectionColorP2: string;
  homeRingColor: string;
  awayRingColor: string;
  homeHudRing: boolean;
  awayHudRing: boolean;
  homeAllRings: boolean;
  awayAllRings: boolean;
  usePlayerImages: boolean;
  playerImagesByTeam: Record<string, boolean>;
  useTeamEmblems: boolean;
  markerDefaultsVersion?: number;
  homeShowPortraits: boolean;
  awayShowPortraits: boolean;
  homePortraitOpacity: number;
  awayPortraitOpacity: number;
  homePortraitScale: number;
  awayPortraitScale: number;
  homePortraitUpright: boolean;
  awayPortraitUpright: boolean;
  homeHidePlayers: boolean;
  awayHidePlayers: boolean;
  homeShowDefLine: boolean;
  homeShowMidLine: boolean;
  homeShowAttLine: boolean;
  awayShowDefLine: boolean;
  awayShowMidLine: boolean;
  awayShowAttLine: boolean;
  homeDefLineColor: string;
  homeMidLineColor: string;
  homeAttLineColor: string;
  awayDefLineColor: string;
  awayMidLineColor: string;
  awayAttLineColor: string;
  groundCounters: boolean;
  ballGoldRing: boolean;
  /** Info overlays: help tooltips + formation pitch/bench name tips. Default off. */
  formationOverlays: boolean;
  onscreenControls?: boolean;
  mirrorTouchControls: boolean;
  soccerWalls?: boolean;
  replaysEnabled: boolean;
  broadcastEnabled: boolean;
  simulationSide?: "home" | "away";
  autoSubs?: boolean;
  manualSwap?: boolean;
  userOwnRuns?: boolean;
  switchMode?: import("../football/players/PlayerSelection").SwitchMode;
  /** Ring under the intended pass receiver while aiming. Default off. */
  showPassTargetHighlight: boolean;
  /** Visual football size: 1 = default, up to ~2.25. */
  ballScale: number;
  leagueProgression: boolean;
  audioEnabled: boolean;
  goalReactionAudio: boolean;
  extraMatchSounds: boolean;
}

export type SetPieceChoices = Record<string, { penalty?: string; freeKick?: string }>;

export interface SaveData {
  setPiecesByTeam?: SetPieceChoices;
  captainByTeam?: Record<string, string>;
  settings: SavedSettings;
  teams: unknown[];
  players: unknown[];
  memberships: unknown[];
  fixtures: unknown[];
  advertising: unknown[];
  fansTeam: unknown | null;
  playedListedFixture: boolean;
  predictions: PredictionsState;
  /** Per-team formation / play-style / USER custom tactics. */
  teamTactics: Record<string, TeamTacticsSave>;
  /** One MiTeam pack-built club per browser (null = none). */
  miteam: MiTeamSave | null;
}

export type MiTeamRosterSlot = {
  playerId: string;
  slot: string;
  shirtNumber: number;
  /** Origin club the player was packed from (for card / counter colours). */
  sourceTeamId?: string | null;
};

export type MiTeamSave = {
  teamId: string;
  clubName: string;
  /**
   * Crest URL (pack path or data URL).
   * Null = unset — player cards use each origin club crest until the user picks one.
   */
  badgeAsset: string | null;
  /**
   * Optional MiTeam shell kit colours.
   * Null = unset — players keep origin club colours on cards/kits until set.
   */
  primaryColor: string | null;
  secondaryColor: string | null;
  roster: MiTeamRosterSlot[];
  nextFixtureId: string | null;
};

const KEY = "argyle-football-save-v05";

export const DEFAULT_MARKER_SCALE = 1.55;

export const DEFAULT_SETTINGS: SavedSettings = {
  local: localDefaults,
  matchDuration: DEFAULT_MATCH_DURATION,
  cameraMode: "BROADCAST",
  openBirdView: false,
  viewMode: "WIDE",
  trackMode: "DYNAMIC",
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  cameraZoomVersion: 2,
  graphicsPreset: "VERY_HIGH",
  debug: false,
  aiAnalysisTelemetry: false,
  includeClassicInSimulations: false,
  formationDebug: false,
  masterVolume: 0.7,
  invertShotY: false,
  gameplayMode: "REAL",
  tableLayoutId: "FRENCH_CLASSIC",
  tableAutoRod: false,
  tableResetRods:false,
  tableSensitivity: 100,
  tableOpponent: "AI",
  matchLevel: "NORMAL",
  tableDifficulty: "NORMAL",
  tableFirstTo: 5,
  tableCustomMen: [1, 2, 5, 3],
  flickOpponent: "AI",
  flickDifficulty: "NORMAL",
  flickFirstTo: 5,
  flickTurnBased: true,
  flickWalls: true,
  flickDisallowWallGoals: false,
  flickGuide: true,
  flickWallsChosen: false,
  menuKitChoice: "home",
  timeOfDay: "RANDOM",
  weather: "FORECAST",
  kickOffTime: DEFAULT_KICK_OFF_TIME,
  defaultTeamId: DEFAULT_TEAM_ID,
  menuTitle: "",
  titleFont: DEFAULT_TITLE_FONT,
  clubNameFont: DEFAULT_CLUB_NAME_FONT,
  clubNameGlow: DEFAULT_CLUB_NAME_GLOW,
  clubNameGlowDiffusion: DEFAULT_CLUB_NAME_GLOW_DIFFUSION,
  clubNameInvertColors: DEFAULT_CLUB_NAME_INVERT_COLORS,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  ringEnergy: true,
  ringPower: true,
  selectionColor: "",
  selectionColorP2: "",
  homeRingColor: "",
  awayRingColor: "",
  homeHudRing: false,
  awayHudRing: false,
  homeAllRings: false,
  awayAllRings: false,
  usePlayerImages: false,
  playerImagesByTeam: { [ARGYLE_FANS_TEAM_ID]: true },
  useTeamEmblems: true,
  markerDefaultsVersion: 1,
  homeShowPortraits: true,
  awayShowPortraits: true,
  homePortraitOpacity: 0.85,
  awayPortraitOpacity: 0.85,
  homePortraitScale: DEFAULT_MARKER_SCALE,
  awayPortraitScale: DEFAULT_MARKER_SCALE,
  homePortraitUpright: false,
  awayPortraitUpright: false,
  homeHidePlayers: false,
  awayHidePlayers: false,
  homeShowDefLine: false,
  homeShowMidLine: false,
  homeShowAttLine: false,
  awayShowDefLine: false,
  awayShowMidLine: false,
  awayShowAttLine: false,
  homeDefLineColor: "#3db7ff",
  homeMidLineColor: "#ffd24a",
  homeAttLineColor: "#ff5a6a",
  awayDefLineColor: "#7ad0ff",
  awayMidLineColor: "#ffc14d",
  awayAttLineColor: "#ff8a9a",
  groundCounters: false,
  ballGoldRing: false,
  formationOverlays: false,
  mirrorTouchControls: false,
  soccerWalls: true,
  replaysEnabled: false,
  broadcastEnabled: false,
  simulationSide: "home",
  autoSubs: true,
  manualSwap: false,
  userOwnRuns: false,
  notificationsEnabled: false,
  showShotFeedback: false,
  showRestartNotifications: true,
  showSubNotifications: true,
  showTacticalNotifications: true,
  showMatchShortcuts: true,
  showPassTargetHighlight: false,
  ballScale: 1,
  leagueProgression: false,
  audioEnabled: true,
  goalReactionAudio: true,
  extraMatchSounds: false,
};

export class SaveManager {
  data: SaveData;

  constructor(bundledOnly = false) {
    this.data = bundledOnly ? this.blank() : this.load();
  }

  load(): SaveData {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return this.blank();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const rawSettings = (parsed.settings ?? {}) as Partial<SavedSettings> & { hudPlayerRings?: boolean };
      const settings = { ...DEFAULT_SETTINGS, ...rawSettings, keyBindings: mergeKeyBindings(rawSettings.keyBindings) };
      settings.local = normalizeLocal(rawSettings.local);
      // Legacy saves always wrote the global PNG default. Preserve an explicit opt-out.
      if (!rawSettings.playerImagesByTeam) {
        settings.usePlayerImages = false;
        if (rawSettings.usePlayerImages === false) settings.playerImagesByTeam = {};
      }
      if (!rawSettings.flickWallsChosen) settings.flickWalls = true;
      settings.menuTitle = cleanMenuTitle(settings.menuTitle);
      if (settings.titleFont === "anton") settings.titleFont = DEFAULT_TITLE_FONT;
      if (!("homeHudRing" in rawSettings) && rawSettings.hudPlayerRings) {
        settings.homeHudRing = true;
        settings.awayHudRing = true;
      }
      // Old saves wrote both disabled even if Display was never opened.
      // Only migrate the old default pair, once. Keep team-specific edits.
      if (!rawSettings.markerDefaultsVersion && !settings.homeShowPortraits && !settings.awayShowPortraits &&
          settings.homePortraitScale===DEFAULT_MARKER_SCALE && settings.awayPortraitScale===DEFAULT_MARKER_SCALE &&
          settings.homePortraitOpacity===.85 && settings.awayPortraitOpacity===.85 &&
          !settings.homePortraitUpright && !settings.awayPortraitUpright && !settings.homeHidePlayers && !settings.awayHidePlayers) {
        settings.homeShowPortraits=settings.awayShowPortraits=true;
      }
      settings.markerDefaultsVersion=1;
      settings.homePortraitOpacity = clamp01(settings.homePortraitOpacity);
      settings.awayPortraitOpacity = clamp01(settings.awayPortraitOpacity);
      settings.homePortraitScale = clampScale(settings.homePortraitScale);
      settings.awayPortraitScale = clampScale(settings.awayPortraitScale);
      settings.clubNameGlowDiffusion = clampClubNameGlowDiffusion(settings.clubNameGlowDiffusion);
      settings.clubNameGlow = settings.clubNameGlow !== false;
      settings.clubNameInvertColors = settings.clubNameInvertColors === true;
      // Old saves stored 100% even if the player never opened Settings.
      // Once saved again, an explicit choice of 100% must survive reload.
      if (!rawSettings.cameraZoomVersion && settings.viewMode === "MEDIUM" && rawSettings.cameraZoom === 1) {
        settings.cameraZoom = DEFAULT_CAMERA_ZOOM;
      }
      settings.cameraZoom = clampCameraZoomSetting(settings.cameraZoom);
      settings.ballScale = clampBallScaleSetting(settings.ballScale);
      settings.homeDefLineColor = clampHex(settings.homeDefLineColor, DEFAULT_SETTINGS.homeDefLineColor);
      settings.homeMidLineColor = clampHex(settings.homeMidLineColor, DEFAULT_SETTINGS.homeMidLineColor);
      settings.homeAttLineColor = clampHex(settings.homeAttLineColor, DEFAULT_SETTINGS.homeAttLineColor);
      settings.awayDefLineColor = clampHex(settings.awayDefLineColor, DEFAULT_SETTINGS.awayDefLineColor);
      settings.awayMidLineColor = clampHex(settings.awayMidLineColor, DEFAULT_SETTINGS.awayMidLineColor);
      settings.awayAttLineColor = clampHex(settings.awayAttLineColor, DEFAULT_SETTINGS.awayAttLineColor);
      if (
        settings.gameplayMode !== "REAL" &&
        settings.gameplayMode !== "ARCADE" &&
        settings.gameplayMode !== "TABLE" &&
        settings.gameplayMode !== "FLICK"
      ) {
        // Drop legacy MITEAM chip mode — MiTeam is a main-menu entry now.
        settings.gameplayMode = "REAL";
      }
      if (settings.flickOpponent !== "AI" && settings.flickOpponent !== "HUMAN") settings.flickOpponent = "AI";
      if (
        settings.flickDifficulty !== "EASY" &&
        settings.flickDifficulty !== "NORMAL" &&
        settings.flickDifficulty !== "HARD" &&
        settings.flickDifficulty !== "EXPERT"
      ) {
        settings.flickDifficulty = "NORMAL";
      }
      settings.flickFirstTo = Math.max(1, Math.min(21, Number(settings.flickFirstTo) || 5));
      if (typeof settings.flickTurnBased !== "boolean") settings.flickTurnBased = true;
      if (settings.menuKitChoice !== "home" && settings.menuKitChoice !== "away") {
        settings.menuKitChoice = "home";
      }
      if (!isTableLayout(settings.tableLayoutId)) {
        settings.tableLayoutId = "FRENCH_CLASSIC";
      }
      if (settings.tableOpponent !== "AI" && settings.tableOpponent !== "HUMAN") settings.tableOpponent = "AI";
      if (!MATCH_LEVELS.includes(settings.matchLevel)) settings.matchLevel = "NORMAL";
      if (!["EASY", "NORMAL", "HARD", "EXPERT"].includes(settings.tableDifficulty)) {
        settings.tableDifficulty = "NORMAL";
      }
      settings.tableFirstTo = Math.max(1, Math.min(21, Number(settings.tableFirstTo) || 5));
      {
        const m = settings.tableCustomMen;
        settings.tableCustomMen = [
          1,
          Math.max(1, Math.min(5, Number(m?.[1]) || 2)),
          Math.max(1, Math.min(5, Number(m?.[2]) || 5)),
          Math.max(1, Math.min(5, Number(m?.[3]) || 3)),
        ];
      }
      return {
        ...this.blank(),
        ...parsed,
        settings,
        playedListedFixture: Boolean(parsed.playedListedFixture),
        predictions: normalizePredictions(parsed.predictions),
        teamTactics:
          parsed.teamTactics && typeof parsed.teamTactics === "object"
            ? (parsed.teamTactics as Record<string, TeamTacticsSave>)
            : {},
        miteam: normalizeMiTeamSave(parsed.miteam),
      };
    } catch {
      return this.blank();
    }
  }

  save(): void {
    localStorage.setItem(KEY, JSON.stringify(this.data));
  }

  resetDefaults(): void {
    this.data = this.blank();
    this.save();
  }

  private blank(): SaveData {
    return {
      settings: { ...DEFAULT_SETTINGS },
      teams: [],
      players: [],
      memberships: [],
      fixtures: [],
      advertising: [],
      fansTeam: null,
      playedListedFixture: false,
      predictions: blankPredictions(),
      teamTactics: {},
      miteam: null,
    };
  }
}

export const MITEAM_TEAM_ID = "miteam_user";
export const MITEAM_DEFAULT_CLUB_NAME = "MiTeam";
export const MITEAM_DEFAULT_BADGE = "/golaco-logo.png";
export const MITEAM_DEFAULT_PRIMARY = "#A8B0BC";
export const MITEAM_DEFAULT_SECONDARY = "#1B2430";
export const MITEAM_ERA = "2025/26";
export const MITEAM_LINEUP_ID = "miteam_user_lineup";
export const MITEAM_FORMATION = "4-4-2";
export const MITEAM_BENCH_SLOTS = 7;

function normalizeHexColor(value: unknown, fallback: string | null = null): string | null {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

function normalizeMiTeamSave(raw: unknown): MiTeamSave | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<MiTeamSave>;
  if (typeof o.teamId !== "string" || !o.teamId) return null;
  const clubName =
    typeof o.clubName === "string" && o.clubName.trim() ? o.clubName.trim() : MITEAM_DEFAULT_CLUB_NAME;
  const badgeAsset =
    typeof o.badgeAsset === "string" && o.badgeAsset.trim() ? o.badgeAsset.trim() : null;
  const roster = Array.isArray(o.roster)
    ? o.roster
        .filter(
          (r): r is MiTeamRosterSlot =>
            !!r &&
            typeof r === "object" &&
            typeof (r as MiTeamRosterSlot).playerId === "string" &&
            typeof (r as MiTeamRosterSlot).slot === "string" &&
            Number.isFinite(Number((r as MiTeamRosterSlot).shirtNumber)),
        )
        .map((r) => ({
          playerId: r.playerId,
          slot: r.slot,
          shirtNumber: Math.max(1, Math.min(99, Math.round(Number(r.shirtNumber)))),
          sourceTeamId:
            typeof r.sourceTeamId === "string" && r.sourceTeamId.trim() ? r.sourceTeamId.trim() : null,
        }))
    : [];
  return {
    teamId: o.teamId,
    clubName,
    badgeAsset,
    primaryColor: normalizeHexColor(o.primaryColor, null),
    secondaryColor: normalizeHexColor(o.secondaryColor, null),
    roster,
    nextFixtureId: typeof o.nextFixtureId === "string" ? o.nextFixtureId : null,
  };
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.85;
  return Math.min(1, Math.max(0, n));
}

function clampCameraZoomSetting(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_CAMERA_ZOOM;
  return Math.min(1.85, Math.max(0.7, n));
}

function clampBallScaleSetting(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(2.25, Math.max(1, n));
}

function clampScale(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_MARKER_SCALE;
  return Math.min(5, Math.max(0.4, n));
}

function clampHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
