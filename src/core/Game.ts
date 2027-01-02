import { RenderBudget, renderRatio } from "./RenderBudget";
import { LocalPlayers, opposite, layouts, sharedHelp } from "../football/controls/LocalPlayers";
import { Team } from "../football/teams/Team";
import { openKitEditor, saveKitPlayer } from "../ui/KitPlayerEditor";
import { applyImageSettings } from "../ui/Portrait";
import * as THREE from "three";
import { AppState } from "./AppState";
import { AssetManager } from "./AssetManager";
import { AudioManager } from "./AudioManager";
import { GameDatabase } from "./Database";
import { EventBus } from "./EventBus";
import { GameLoop } from "./Loop";
import { GameMode } from "./GameMode";
import { SaveManager } from "./SaveManager";
import { SceneManager } from "./SceneManager";
import { AUTOPLAY_IDLE_SECONDS, AUTOPLAY_NEXT_MATCH_HOLD, DEFAULT_KICK_OFF_TIME, DEFAULT_TEAM_ID, HALF_LENGTH, HALF_WIDTH, PRE_MATCH_CARD_SECONDS, SIM_BANNER_DELAY_SECONDS, clampMatchDuration, kickOffRemainingSeconds } from "../football/constants";
import { MatchCamera } from "../football/camera/MatchCamera";
import { TouchControls } from "../football/controls/TouchControls";
import { InputManager } from "../football/controls/InputManager";
import { Match } from "../football/Match";
import { isRestartState } from "../football/Restarts";
import { FootballState } from "../football/FootballState";
import { MatchHUD } from "../football/ui/MatchHUD";
import { takesOverSimulation } from "../football/controls/InputIntent";
import { renderMatchShortcuts } from "../ui/MatchShortcuts";
import { mergeKeyBindings } from "../football/controls/KeyBindings";
import { DebugOverlay } from "../football/ui/DebugOverlay";
import { decisionTelemetry } from "../football/ai/DecisionTelemetry";
import { FormationDebug } from "../football/ui/FormationDebug";
import { UnitLines, type UnitLineSettings } from "../football/ui/UnitLines";
import { resolveMatchKits } from "../football/teams/KitClash";
import { USER_FORMATION } from "../football/teams/Formation";
import { applyTacticsToLineup, normalizeFormationName } from "../football/teams/TeamTactics";
import { Stadium } from "../football/stadium/Stadium";
import { createPlayerVisual } from "../football/players/PlayerVisual";
import { DEFAULT_PLAYER_MODEL, preloadPlayerModels } from "../football/players/PlayerModelLoader";
import { Player } from "../football/players/Player";
import { applyPhysicalToAppearance, resolvePlayerRatings } from "../football/players/PlayerStats";
import { applyClubNameAppearance, applyTitleFont } from "../ui/TitleFonts";
import { setInfoOverlaysEnabled } from "../ui/infoOverlays";
import { MainMenu } from "../ui/MainMenu";
import {
  CharacterSelect,
  type FormationSide,
  type FormationSideConfig,
  type SquadPlayerEdit,
} from "../ui/CharacterSelect";
import { MiTeamBuilder } from "../ui/MiTeamBuilder";
import { KitPanelPreview } from "../ui/KitPanelPreview";
import {
  applyMiTeamToDb,
  buildMiTeamPlayerClubLooks,
  ensureMiTeamSave,
  randomMiTeamFixture,
  xiComplete,
} from "../football/miteam/MiTeam";
import { DEFAULT_MARKER_SCALE, MITEAM_TEAM_ID } from "./SaveManager";
import { MatchPresentation } from "../football/camera/MatchPresentation";
import { PauseMenu } from "../ui/PauseMenu";
import { SettingsMenu, type OptionsSection } from "../ui/Settings";
import { TeamEditor } from "../ui/TeamEditor";
import { PlayerDatabaseEditor } from "../ui/PlayerDatabaseEditor";
import { MatchCard } from "../ui/MatchCard";
import {
  buildMenuTeamOptions,
  oppositionRollOptions,
  oppositionRollLabel,
} from "../ui/menuTeamSelect";
import { MatchSimulationLabMenu } from "../ui/MatchSimulationLabMenu";
import { rotateSeven, type SoccerLineup } from "../football/soccer/SoccerLineup";
import { isSoccerFormation } from "../football/teams/Formation";
import { SoccerMatch } from "../football/soccer/SoccerMatch";
import { TableMatch, normalizeTableConfig, type TableMatchConfig } from "../football/table";
import { FlickMatch, normalizeFlickConfig, type FlickMatchConfig } from "../football/flick";
import {
  runSimulationLab,
  exportReportJson,
  exportReportCsv,
  CLASSIC_STRESS_FIXTURES,
  type SimulationLabOptions,
} from "../football/simulation/MatchSimulationLab";
import type { EnglishLeague, FixtureRecord, KitChoice, PlayerRecord, TeamMembership } from "../data/schema";
import { weatherChoicesAt, clampWeatherForTime, resolveEnvironment, matchLighting, type LightingChoice, type WeatherChoice } from "../football/environment/Environment";
import { defaultSpotKick, practicePosition } from "../football/practice/SpotKick";
import { todayIso } from "../data/leagueSchedule";
import { isEnglishLeagueCompetition, leagueForTeam } from "../football/league/Standings";
import { applyUserMatchweek, cachedStrength, simulateDatesBefore } from "../football/league/Simulate";
import { ensurePredictionWeek } from "../football/predictions/Predictions";

export class Game {
  readonly events = new EventBus();
  readonly save = new SaveManager();
  readonly assets = new AssetManager();
  readonly scenes = new SceneManager();
  readonly audio = new AudioManager();
  readonly input = new InputManager();
  private readonly touch: TouchControls;
  private readonly touchDevice = navigator.maxTouchPoints > 0 || !!window.matchMedia?.("(any-pointer: coarse)")?.matches;
  private readonly mobile = this.touchDevice && !window.matchMedia?.("(pointer: fine) and (hover: hover)")?.matches;
  private get onscreenControls() {
    return this.save.data.settings.onscreenControls ?? this.touchDevice;
  }
  db!: GameDatabase;
  appState: AppState = AppState.BOOT;
  match: Match | null = null;
  tableMatch: TableMatch | null = null;
  private soccerLineups = new Map<string,SoccerLineup>();
  private autoSevens = new Map<string,SoccerLineup>();
  private lastSeven = new Map<string,string[]>();
  private soccer: SoccerMatch | null = null;
  flickMatch: FlickMatch | null = null;
  private flickSides?: Record<FormationSide,FormationSideConfig>;
  preferredPlayerId: string | null = null;
  private teamControl = false;
  /** Listed fixture started via SIMULATE (AI watch); do not chain attract matches. */
  private fixtureSim = false;
  /** True while the listed fixture is still AI-only; used to mark the league result simulated. */
  private watchSim = false;
  private charTeamId = DEFAULT_TEAM_ID;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: MatchCamera;
  private loop: GameLoop;
  private ui: HTMLElement;
  private menu!: MainMenu;
  private chars!: CharacterSelect;
  private miteam!: MiTeamBuilder;
  private pause!: PauseMenu;
  private presentation: MatchPresentation;
  private pauseFormationOpen: false | "pause" | "radar" = false;
  private settings!: SettingsMenu;
  private teams!: TeamEditor;
  private players!: PlayerDatabaseEditor;
  private simLab!: MatchSimulationLabMenu;
  private matchCard!: MatchCard;
  private hud: MatchHUD | null = null;
  private debug!: DebugOverlay;
  private formDebug = new FormationDebug();
  private unitLines = new UnitLines();
  private menuStadium: Stadium | null = null;
  private preview: THREE.Group | null = null;
  private kitPreview = new KitPanelPreview();
  private menuNav = 0;
  // Held gameplay input can persist across Back. Only menu activity renews this deadline.
  private menuSimAt = 0;
  private practice: "none" | "spot" = "none";
  private preMatchT = 0;
  private pendingFixture: FixtureRecord | null = null;
  private menuVenue: string | null = null;
  /** Menu opposition dial override — null means use the listed/career fixture opponent. */
  private menuOppositionId: string | null = null;
  private leagueFixtureId: string | null = null;
  /** Club to restore when leaving the MiTeam builder without starting a match. */
  private clubBeforeMiTeam: string | null = null;
  private attractHold = 0;
  private simBannerPlayT = 0;
  private readonly renderBudget=new RenderBudget();
  private lastExposure = 1.05;
  private escapeClosedOverlay = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    applyImageSettings(this.save.data.settings);
    this.ui = ui;
    this.presentation = new MatchPresentation(ui);
    this.touch = new TouchControls(ui, canvas);
    this.touch.setMirrored(this.save.data.settings.mirrorTouchControls);
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new MatchCamera(innerWidth / innerHeight);
    this.loop = new GameLoop(this.update, this.render, this.ai);
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", () => this.audio.unlock());
    window.addEventListener("pointerdown", () => this.audio.unlock());
    window.addEventListener("pointerup", () => this.audio.unlock());
    window.addEventListener("touchend", () => this.audio.unlock(), { passive: true });
  }

  async start(): Promise<void> {
    this.db = await GameDatabase.load(this.save);
    // The standard footballer is built locally. Load only authored alternatives.
    const models = new Set<string>();
    for (const { appearance } of this.db.players.values()) {
      const id = appearance?.modelId?.replace(/\.glb$/i, "");
      const url = appearance?.fullBodyAsset?.replace(/^\//, "") || (id && 'assets/players/' + id + '.glb');
      if (url && url !== DEFAULT_PLAYER_MODEL) models.add(url);
    }
    if (models.size) await preloadPlayerModels([...models]);
    this.menu = new MainMenu(this.ui);
    this.menu.onEnvironment = (time,weather) => this.setMenuEnvironment(time,weather);
    this.menu.onLevel = level => {
      const settings = this.save.data.settings;
      if (settings.gameplayMode === "TABLE") settings.tableDifficulty = level;
      else if (settings.gameplayMode === "FLICK") settings.flickDifficulty = level;
      else if (level !== "EXPERT") settings.matchLevel = level;
      this.save.save();
      this.resetMenuIdleTimer();
    };
    this.menu.onHalf = (seconds) => this.setMenuHalfLength(seconds);
    this.menu.onKitChange = (choice) => {
      this.save.data.settings.menuKitChoice = choice;
      this.save.save();
      this.resetMenuIdleTimer();
    };
    this.menu.onClubChange = (teamId) => this.setDefaultClub(teamId);
    this.menu.onOppositionChange = (teamId) => this.setMenuOpposition(teamId);
    this.menu.onPredictionsChange = (state) => {
      this.save.data.predictions = state;
      this.save.save();
      this.paintMainMenu();
    };
    this.menu.onPredictionsRefresh = () => this.paintMainMenu();
    this.chars = new CharacterSelect(this.ui);
    this.chars.onKitRendered = models => this.refreshKitPanelPreview(models);
    this.chars.captainByTeam = { ...this.save.data.captainByTeam };
    this.chars.setPiecesByTeam = this.db.setPiecesByTeam;
    this.chars.onSetPieceChange = () => {
      this.save.data.setPiecesByTeam = this.db.setPiecesByTeam;
      this.save.save();
    };
    this.chars.onCaptainChange = () => {
      this.save.data.captainByTeam = { ...this.chars.captainByTeam };
      this.save.save();
    };
    this.chars.onPlayerImagesChange = (enabled, teamId) => {
      const settings = this.save.data.settings;
      settings.playerImagesByTeam = { ...settings.playerImagesByTeam, [teamId]: enabled };
      this.save.save();
    };
    this.chars.onSquadPlayerSave = (edit) => this.persistSquadPlayerEdit(edit);
    this.chars.onTabletopSettingsChange = () => this.persistTabletopSettingsFromFormation();
    this.chars.onOppositionChange = (teamId) => this.onQuickOppositionChange(teamId);
    this.miteam = new MiTeamBuilder(this.ui);
    this.miteam.onAction = (act) => this.handleMiTeamAction(act);
    this.pause = new PauseMenu(this.ui);
    this.settings = new SettingsMenu(this.ui, this.mobile);
    this.touch.bindingKey = () => this.settings.isListening;
    // Changing clubs rebuilds the embedded Display panel from saved settings.
    // Commit this global preference without saving unrelated draft controls.
    this.settings.onClubNameFontChange = font => {
      this.save.data.settings.clubNameFont = font;
      this.save.save();
    };
    this.settings.onSectionChange = (section) => {
      if (this.menu.panel === "options") this.menu.optionsSection = section;
    };
    this.teams = new TeamEditor(this.ui);
    this.players = new PlayerDatabaseEditor(this.ui);
    this.players.onPlayerSave = (edit) => this.persistSquadPlayerEdit(edit);
    this.simLab = new MatchSimulationLabMenu(this.ui);
    this.matchCard = new MatchCard(this.ui, this.mobile);
    // The scorer list accepts scrolling, so taps here do not reach the canvas.
    if (this.touchDevice) this.matchCard.root.addEventListener("click", () => this.touch.tapGoalCard());
    this.debug = new DebugOverlay(this.ui);
    this.applyGraphics();
    applyTitleFont(this.save.data.settings.titleFont);
    applyClubNameAppearance(this.save.data.settings);
    this.applyInfoOverlaysSetting();
    this.input.keyboard.setBindings(this.save.data.settings.keyBindings);
    this.applyAudioSettings();
    this.bindUi();
    // Wait for a single touch to finish before placing a practice ball.
    this.touch.onPitchTap = this.onPitchPointer;
    this.canvas.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch") this.onPitchPointer(e);
    });
    window.addEventListener("keydown", (e) => {
      if (!e.repeat) this.resetMenuIdleTimer();
      if (e.code !== "Escape") return;
      if (this.settings.isListening) return;
      if (this.dismissOverlay()) {
        this.escapeClosedOverlay = true;
        e.preventDefault();
        return;
      }
      if (this.appState === AppState.MATCH && this.match) {
        this.enterPausedState();
        this.match.enterPause();
        this.pause.reset();
        this.renderPause();
        this.escapeClosedOverlay = true;
        e.preventDefault();
      } else if (this.appState === AppState.MATCH && this.soccer) {
        this.enterPausedState();
        this.pause.reset();
        this.renderPause();
        this.escapeClosedOverlay = true;
        e.preventDefault();
      } else if (this.appState === AppState.MATCH && this.tableMatch) {
        this.enterPausedState();
        this.tableMatch.paused = true;
        this.pause.reset();
        this.renderPause();
        this.escapeClosedOverlay = true;
        e.preventDefault();
      } else if (this.appState === AppState.MATCH && this.flickMatch) {
        this.enterPausedState();
        this.flickMatch.paused = true;
        this.pause.reset();
        this.renderPause();
        this.escapeClosedOverlay = true;
        e.preventDefault();
      }
    });
    this.events.on("GOAL", (e) => {
      this.audio.whistle();
      this.audio.goal(e.scoringTeam === "home" ? "HOME" : "AWAY");
    });
    this.events.on("SAVE", () => this.audio.crowdReaction("applause"));
    this.events.on("NEAR_MISS", () => this.audio.crowdReaction("gasp"));
    this.events.on("SHOT", () => this.audio.kick());
    // Restarts (foul FK/pen, throw, corner, GK) — one blast via Match.beginRestart.
    this.events.on("REFEREE_WHISTLE", () => this.audio.whistle());
    this.events.on("FULL_TIME", (e) => {
      this.audio.whistle("full");
      this.recordLeagueResult(e.home, e.away);
      if (!this.local) this.queueMiTeamNextFixture();
    });
    this.events.on("HALF_TIME", () => this.audio.whistle("half"));
    this.events.on("KICKOFF", () => this.audio.whistle("kickoff"));
    if (!this.save.data.settings.leagueProgression) {
      this.catchUpLeague(false);
    } else if (!this.save.data.fixtures.length) {
      this.catchUpLeague(false);
    }
    this.normalizeLeagueMode();
    if (!this.save.data.settings.leagueProgression) {
      this.enterCasualFixtures();
    }
    this.goMenu();
    this.applyUrlParams();
    if (this.appState === AppState.MAIN_MENU) this.applyMenuEnvironment();
    this.loop.start();
  }

  private applyAudioSettings(): void {
    const settings = this.save.data.settings;
    this.audio.setGoalReactionAudio(settings.goalReactionAudio !== false);
    this.audio.setExtraMatchSounds(settings.extraMatchSounds === true);
    this.audio.setVolume(settings.masterVolume);
    this.audio.setEnabled(settings.audioEnabled !== false);
  }

  private bindUi(): void {
    this.menu.onVenue = id => {
      if (this.appState!==AppState.MAIN_MENU || (id && !this.db.stadiums.has(id))) return;
      this.menuVenue=id;
      this.buildMenuWorld();
      this.applyMenuEnvironment();
      this.resetMenuIdleTimer();
    };
    this.ui.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn) return;
      this.audio.ui();
      this.resetMenuIdleTimer();
      this.input.lastInputAt = performance.now();
      const act = btn.getAttribute("data-act");
      const id = btn.getAttribute("data-id");
      const mode = btn.getAttribute("data-mode");
      const clubId = btn.getAttribute("data-club-id");
      if (act==="spot-reset" || act==="spot-repeat" || act==="spot-place") {
        if(this.appState!==AppState.MATCH || this.practice!=="spot" || !this.match) return;
        if(act==="spot-reset") this.match.resetSpotKick();
        else if(act==="spot-repeat") this.match.repeatSpotKick();
        else if(id==="left" || id==="right" || id==="penalty"){
          const spot=practicePosition(id,this.match.userSide);
          this.match.setupSpotKick(spot.x,spot.z);
        }
        return;
      }
      if (this.appState === AppState.MAIN_MENU && clubId) {
        this.setDefaultClub(clubId);
        return;
      }
      if (
        this.appState === AppState.MAIN_MENU &&
        (mode === "REAL" || mode === "ARCADE" || mode === "LEAGUE" || mode === "TABLE" || mode === "FLICK")
      ) {
        this.setMenuPlayMode(mode);
        return;
      }
      if (this.appState === AppState.MAIN_MENU && act === "panel-back") {
        this.settings.hide();
        this.menu.setPanel("menu", true);
        this.paintMainMenu();
        return;
      }
      if (this.appState === AppState.MAIN_MENU && act === "options-back") {
        this.settings.hide();
        this.menu.openOptions();
        this.paintMainMenu();
        return;
      }
      const optionsSection = btn.getAttribute("data-options-section") as OptionsSection | null;
      if (this.appState === AppState.MAIN_MENU && optionsSection) {
        this.menu.openOptionsSection(optionsSection);
        this.paintMainMenu();
        return;
      }
      const lfTab = btn.getAttribute("data-lf") as "league" | "fixtures" | null;
      if (this.appState === AppState.MAIN_MENU && act === "lf-tab" && (lfTab === "league" || lfTab === "fixtures")) {
        this.menu.setLeagueFixturesTab(lfTab, leagueForTeam(this.db.getTeam(this.defaultClubId())));
        this.paintMainMenu();
        return;
      }
      const predAct = btn.getAttribute("data-pred");
      if (this.appState === AppState.MAIN_MENU && predAct) {
        const next = this.menu.handlePredictionAction(
          predAct,
          this.db,
          this.save.data.predictions,
          btn.getAttribute("data-fixture"),
        );
        this.save.data.predictions = next;
        this.save.save();
        this.paintMainMenu();
        return;
      }
      const leagueTab = btn.getAttribute("data-league") as EnglishLeague | null;
      if (this.appState === AppState.MAIN_MENU && leagueTab) {
        this.menu.setLeagueTab(leagueTab);
        this.paintMainMenu();
        return;
      }
      const week = btn.getAttribute("data-week");
      if (this.appState === AppState.MAIN_MENU && (week === "prev" || week === "next")) {
        this.menu.stepWeek(this.db, week);
        this.paintMainMenu();
        return;
      }
      if (this.appState === AppState.MAIN_MENU && id) this.menuAction(id);
      const labAct = btn.getAttribute("data-lab");
      if (labAct && this.simLab.isOpen) {
        void this.handleSimLabAction(labAct);
        return;
      }
      if (this.appState === AppState.CHARACTER_SELECT || this.pauseFormationOpen) {
        const char = btn.getAttribute("data-char");
        if (char==="best-seven" || char==="rotate-seven") {
          const rotate=char==="rotate-seven";
          this.chars.selectBestSeven(undefined,rotate);
          // Rotate also returns a previously hand-picked club to automatic
          // selection. Further edits on the board still take precedence.
          if (rotate && this.chars.teamId) {
            const {formation,starters}=this.chars.getEditedLineup();
            this.soccerLineups.delete(this.chars.teamId);
            this.autoSevens.set(this.chars.teamId,{formation,starters});
          }
          this.chars.render();
          return;
        }
        if (this.pauseFormationOpen) {
          if (char === "pause-back") {
            this.closePauseFormation(false);
            return;
          }
          if (char === "pause-apply") {
            this.closePauseFormation(true);
            return;
          }
          if (char === "form-side") {
            if (btn.hasAttribute("data-side-toggle")) {
              this.chars.toggleFormationSide();
              this.chars.render();
            } else {
              const side = btn.getAttribute("data-side");
              if (side === "home" || side === "away") {
                this.chars.setFormationSide(side);
                this.chars.render();
              }
            }
            return;
          }
          if (char === "form") {
            const form = btn.getAttribute("data-form");
            if (form) {
              this.chars.setFormation(form);
              this.chars.render();
            }
            return;
          }
          if (char === "chalk") {
            this.chars.toggleChalkMode();
            return;
          }
          if (char === "play-style") {
            const style = btn.getAttribute("data-style");
            if (style === "auto" || style === "possession" || style === "balanced" || style === "counter" || style === "direct" || style === "routeOne") {
              this.chars.setPlayStyle(style);
              this.chars.render();
            }
            return;
          }
          if (char === "pick") {
            const id = btn.getAttribute("data-id");
            if (id) {
              this.chars.selectPlayerId(id);
              this.chars.refreshTeamSelection();
            }
            return;
          }
          return;
        }
        if (char === "prev") {
          this.chars.move(-1);
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "next") {
          this.chars.move(1);
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "mode-player") {
          this.chars.setControlMode("PLAYER");
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "mode-setup") {
          this.chars.setControlMode("SETUP");
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "mode-team") {
          this.chars.setControlMode("TEAM");
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "mode-kit") {
          this.chars.setControlMode("KIT");
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "mode-miteam") {
          this.chars.setControlMode("MITEAM");
          this.chars.render();
          this.refreshCharacterPreview();
        }
        if (char === "form-side") {
          if (btn.hasAttribute("data-side-toggle")) {
            this.chars.toggleFormationSide();
            this.chars.render();
          } else {
            const side = btn.getAttribute("data-side");
            if (side === "home" || side === "away") {
              this.chars.setFormationSide(side);
              this.chars.render();
            }
          }
        }
        if (char === "form-side" && this.chars.localFirst) this.refreshCharacterPreview();
        if (char === "form") {
          const form = btn.getAttribute("data-form");
          if (form) {
            this.chars.setFormation(form);
            this.chars.render();
          }
        }
        if (char === "chalk") {
          this.chars.toggleChalkMode();
        }
        if (char === "play-style") {
          const style = btn.getAttribute("data-style");
          if (style === "auto" || style === "possession" || style === "balanced" || style === "counter" || style === "direct" || style === "routeOne") {
            this.chars.setPlayStyle(style);
            this.chars.render();
          }
        }
        if (char === "kit-edit") {
          const model = this.chars.kitModels().find(m => m.selected);
          if (!model || this.kitPreview.editing) return;
          let saved: typeof model.sp | undefined;
          openKitEditor(this.ui,model,this.kitPreview,draft => {
            saved = saveKitPlayer(this.db,this.save,draft);
          }, () => {
            if (saved) {
              this.chars.refreshKitPlayer(saved);
              this.audio.ui();
            } else this.refreshKitPanelPreview(this.chars.kitModels());
            this.chars.root.querySelector<HTMLElement>('[data-char="kit-edit"]')?.focus();
          });
          return;
        }
        if (char === "kit-preview") {
          this.kitPreview.toggle(btn.dataset.preview ?? "");
          return;
        }
        if (char === "kit-angle") {
          this.kitPreview.angle(btn.dataset.angle ?? "front");
          return;
        }
        if (char === "kit") {
          const kit = btn.getAttribute("data-kit");
          if (kit === "auto" || kit === "home" || kit === "away") {
            this.chars.setKitChoice(kit);
            this.chars.render();
            this.refreshCharacterPreview();
          }
        }
        if (char === "pick") {
          const id = btn.getAttribute("data-id");
          if (id) {
            this.chars.selectPlayerId(id);
            this.chars.refreshTeamSelection();
            this.refreshCharacterPreview();
          }
        }
        if (char === "start") this.beginPreMatch();
        if (char === "back") {
          this.goMenu();
          return;
        }
        if (char === "simulate") this.simulatePendingFixture();
      }
      if (act === "back") {
        if (this.match) {
          this.settings.hide();
          this.enterPausedState();
          this.match.enterPause();
          this.renderPause();
          return;
        }
        this.goMenu();
      }
      if (act === "save") this.saveCurrent();
      if (act === "sim-lab") {
        this.openSimLab();
        return;
      }
      if (act === "reset") {
        this.save.resetDefaults();
        this.chars.captainByTeam = {};
        this.chars.setPiecesByTeam = this.db.setPiecesByTeam = {};
        applyImageSettings(this.save.data.settings);
        this.touch.setMirrored(this.save.data.settings.mirrorTouchControls);
        this.input.keyboard.setBindings(this.save.data.settings.keyBindings);
        this.hud?.setBindings(this.save.data.settings.keyBindings);
        this.enterCasualFixtures();
        applyTitleFont(this.save.data.settings.titleFont);
        applyClubNameAppearance(this.save.data.settings);
        this.applyAudioSettings();
        if (this.match) {
          this.renderMatchOptions();
        } else if (this.menu.panel === "options" && this.menu.optionsSection) {
          this.paintMainMenu();
        } else if (this.settings.isOpen && !this.settings.isEmbedded) {
          this.settings.render(this.save.data.settings, this.db.advertising);
        }
        if (!this.match) {
          this.buildMenuWorld();
          this.applyMenuEnvironment();
          if (!(this.menu.panel === "options" && this.menu.optionsSection)) {
            this.paintMainMenu();
          }
        }
      }
      if (this.appState === AppState.PAUSED) {
        const pauseAct = btn.getAttribute("data-pause");
        if (pauseAct) this.handlePauseAction(pauseAct, btn);
      }
    });
  }

  private saveCurrent(): void {
    if (this.settings.isOpen) {
      const prior = this.save.data.settings;
      const patch = this.settings.read();
      if (this.match && !this.local && patch.simulationSide) {
        this.match.selectUserSide(patch.simulationSide);
        if (!this.match.startedInSimulation) delete patch.simulationSide;
      }
      const next = { ...prior, ...patch };
      if (next.homePortraitUpright !== prior.homePortraitUpright || next.awayPortraitUpright !== prior.awayPortraitUpright) {
        next.groundCounters = false;
      }
      this.save.data.settings = next;
      this.touch.setMirrored(this.save.data.settings.mirrorTouchControls);
      applyImageSettings(this.save.data.settings);
      this.save.data.settings.matchDuration = clampMatchDuration(this.save.data.settings.matchDuration);
      this.save.data.settings.keyBindings = mergeKeyBindings(this.save.data.settings.keyBindings);
      this.input.keyboard.setBindings(this.save.data.settings.keyBindings);
      this.hud?.setBindings(this.save.data.settings.keyBindings);
      const ads = this.settings.readAds();
      if (ads.length) {
        this.db.advertising = ads;
        this.save.data.advertising = ads;
        const stadium = this.match?.stadium ?? this.tableMatch?.stadium ?? this.flickMatch?.stadium ?? this.soccer?.stadium;
        stadium?.ads.applyRecords(ads);
        this.menuStadium?.ads.applyRecords(ads);
      }
      if (this.soccer) this.soccer.setSelectionColors(next);
      this.applyGraphics();
      applyTitleFont(this.save.data.settings.titleFont);
      applyClubNameAppearance(this.save.data.settings);
      this.applyAudioSettings();
      if (this.match) {
        this.match.ringEnergy = this.save.data.settings.ringEnergy;
        this.match.ringPower = this.save.data.settings.ringPower;
        this.match.selectionColor = next.selectionColor;
        this.match.selectionColorP2 = next.selectionColorP2;
        this.match.homeRingColor = this.save.data.settings.homeRingColor;
        this.match.awayRingColor = this.save.data.settings.awayRingColor;
        this.match.homeHudRing = this.save.data.settings.homeHudRing;
        this.match.awayHudRing = this.save.data.settings.awayHudRing;
        this.match.homeAllRings = this.save.data.settings.homeAllRings;
        this.match.awayAllRings = this.save.data.settings.awayAllRings;
        this.match.groundCounters = this.save.data.settings.groundCounters;
        this.match.homeShowPortraits = this.save.data.settings.homeShowPortraits;
        this.match.awayShowPortraits = this.save.data.settings.awayShowPortraits;
        this.match.homePortraitOpacity = this.save.data.settings.homePortraitOpacity ?? 0.85;
        this.match.awayPortraitOpacity = this.save.data.settings.awayPortraitOpacity ?? 0.85;
        this.match.homePortraitScale = this.save.data.settings.homePortraitScale ?? DEFAULT_MARKER_SCALE;
        this.match.awayPortraitScale = this.save.data.settings.awayPortraitScale ?? DEFAULT_MARKER_SCALE;
        this.match.homePortraitUpright = this.save.data.settings.homePortraitUpright;
        this.match.awayPortraitUpright = this.save.data.settings.awayPortraitUpright;
        this.match.homeHidePlayers = this.save.data.settings.homeHidePlayers;
        this.match.awayHidePlayers = this.save.data.settings.awayHidePlayers;
        this.match.ballGoldRing = this.save.data.settings.ballGoldRing;
        this.match.showPassTargetHighlight = this.save.data.settings.showPassTargetHighlight;
        this.applyInfoOverlaysSetting();
        if (!this.chars.root.hidden) this.chars.render();
        this.unitLines.update(this.scene, this.match, this.unitLineSettings());
      }
    }
    // The bundled database and calendar exceed the browser storage quota.
    // Only persist editor changes here. Career progress has its own save path.
    if (this.appState === AppState.TEAM_EDITOR) {
      this.teams.apply(this.db);
      this.save.data.teams = [...this.db.teams.values()];
    }
    if (this.appState === AppState.PLAYER_DATABASE) this.players.apply(this.db);
    this.save.save();
    this.audio.ui();
    if (!this.settings.isOpen) return;
    const embedded = this.settings.isEmbedded;
    this.settings.hide();
    if (this.match) {
      this.renderPause();
    } else if (embedded) {
      this.menu.openOptions();
      this.paintMainMenu();
    } else {
      this.goMenu();
    }
  }

  private applyGraphics(): void {
    const preset = this.save.data.settings.graphicsPreset;
    const ratio=this.renderBudget.reset(renderRatio(preset,innerWidth,innerHeight,devicePixelRatio));
    const stadium=this.match?.stadium??this.soccer?.stadium??this.tableMatch?.stadium??this.flickMatch?.stadium??this.menuStadium;
    stadium?.setGraphicsQuality(preset);
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = preset !== "LOW";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMappingExposure = this.match?.env.exposure ?? (preset === "VERY_HIGH" ? 0.92 : 0.88);
    this.debug.enabled = this.save.data.settings.debug;
    if (this.match) {
      this.match.camera.setViewMode(this.save.data.settings.viewMode ?? "WIDE");
      this.match.camera.trackMode = this.save.data.settings.trackMode ?? "DYNAMIC";
      this.match.camera.setCameraZoom(this.save.data.settings.cameraZoom);
      this.match.camera.mode = "BROADCAST";
      this.match.ball.setVisualScale(this.save.data.settings.ballScale ?? 1);
      this.match.ballGoldRing = this.save.data.settings.ballGoldRing;
    }
  }

  private local?: LocalPlayers;
  private localKits?: {homeChoice:KitChoice;awayChoice:KitChoice};
  private pauseSide?: FormationSide;
  private ready = [false,false];
  private localPanel?: HTMLElement;

  private endLocal() {
    this.localPanel?.remove();
    this.localPanel=undefined;
    this.local?.dispose();
    this.local=undefined;
    this.localKits=undefined;
    this.pauseSide=undefined;
    this.ready=[false,false];
  }

  private localGate(dt:number,full:boolean) {
    const local=this.local!;
    const missing=full ? 0 : local.missing;
    if (missing) this.ready=[false,false];
    if (!full && !missing && this.ready.every(Boolean)) {
      this.localPanel?.remove();
      this.localPanel=undefined;
      return false;
    }
    const {firstSide,devices,coop}=local.options;
    const panel=this.localPanel ??= document.createElement("div");
    const key=[full,missing,...this.ready].join("-");
    if (panel.dataset.state!==key) {
      panel.className="versus-panel";
      panel.dataset.state=key;
      panel.classList.toggle("finished",full);
      panel.innerHTML=full ? '<button data-replay>Rematch</button>' :
         '<strong>LOCAL '+(coop?'CO-OP':'VERSUS')+' · '+layouts[devices]+'</strong>'+
        (missing ? '<p>Connect '+missing+' gamepad'+(missing===1?'':'s')+' and press a button to join.</p>' :
        (coop ? '<p>Quick Forward passes to your partner in open play. Use RB, Loft or Long on touch, or '+(devices==="shared" ? 'K for P1 and 9 for P2' : 'your Quick Forward key')+'.</p>' : '')+
        (devices==="shared" ? '<p>'+sharedHelp+'</p>' : '')+
        '<p>Press pass or tap to get ready</p>');
      if (!missing && !full) this.ready.forEach((ready,i)=>{
        const button=document.createElement("button");
        button.textContent='P'+(i+1)+' · '+(i && !coop?opposite(firstSide):firstSide).toUpperCase()+(ready?' ✓':' · Ready');
        button.onclick=()=>{this.ready[i]=true;};
        panel.append(button);
      });
      panel.querySelector("button[data-replay]")?.addEventListener("click",()=>{
        const fixture=this.pendingFixture!, kits=this.localKits!;
        this.clearMatch();
        this.endLocal();
        this.pendingFixture=fixture;
        this.openCharacterSelect(fixture.homeTeamId,{quickMatch:true});
        this.chars.localKits={home:kits.homeChoice,away:kits.awayChoice};
        this.beginPreMatch();
      });
      const menu=document.createElement("button");
      menu.textContent="Menu";
      menu.onclick=()=>this.goMenu();
      panel.append(menu);
      panel.onclick=e=>e.stopPropagation();
      this.ui.append(panel);
    }
    if (!missing) {
      const {p1,p2}=local.poll(dt);
      if (p1.pause || p2.pause) this.goMenu();
      else if (full) {
        if (p1.pass || p2.pass) panel.querySelector<HTMLButtonElement>("[data-replay]")?.click();
      } else {
        this.ready[0] ||= p1.pass;
        this.ready[1] ||= p2.pass;
      }
    }
    return true;
  }

  private goMenu(): void {
    this.autoSevens.clear();
    this.endLocal();
    this.ui.querySelectorAll(".attract-banner").forEach((el) => el.remove());
    this.attractHold = 0;
    this.simBannerPlayT = 0;
    this.fixtureSim = false;
    this.watchSim = false;
    this.audio.stopStadiumAmbience();
    this.clearMatch();
    this.debug.el.hidden = true;
    this.hideEditors();
    this.pauseFormationOpen = false;
    this.chars.setContext("select");
    this.chars.hide();
    this.miteam.hide();
    this.simLab.hide();
    this.pause.hide();
    this.scenes.mode = GameMode.FOOTBALL;
    this.appState = AppState.MAIN_MENU;
    this.buildMenuWorld();
    this.db.userTeamId = this.defaultClubId();
    applyTitleFont(this.save.data.settings.titleFont);
    applyClubNameAppearance(this.save.data.settings);
    this.menu.selected = 0;
    this.menu.setPanel("menu", false);
    this.menu.unlockTeamSelect();
    this.paintMainMenu();
    this.resetMenuIdleTimer();
    this.matchCard.hide();
  }

  private defaultClubId(): string {
    const id = this.save.data.settings.defaultTeamId;
    return id && this.db.teams.has(id) ? id : DEFAULT_TEAM_ID;
  }

  // A session-only venue selection must never edit the league calendar.
  private atMenuVenue(f:FixtureRecord): FixtureRecord {
    return this.menuVenue ? {...f,venueId:this.menuVenue} : f;
  }

  private listedFixture(): FixtureRecord {
    return this.atMenuVenue(this.defaultMenuFixture());
  }

  private defaultMenuFixture(): FixtureRecord {
    const clubId = this.defaultClubId();
    if (
      this.menuOppositionId &&
      this.db.teams.has(this.menuOppositionId) &&
      this.menuOppositionId !== clubId
    ) {
      return this.db.friendlyVs(clubId, this.menuOppositionId);
    }
    const fixture = this.db.nextFixture(clubId, true);
    // In casual play preview and play at the selected club’s ground even on an away date.
    if (!this.save.data.settings.leagueProgression) {
      return {...fixture,venueId:this.db.getTeam(clubId).defaultStadiumId};
    }
    return fixture;
  }

  private userSideFor(fixture: FixtureRecord): "home" | "away" {
    return fixture.awayTeamId === this.defaultClubId() && fixture.homeTeamId !== this.defaultClubId() ? "away" : "home";
  }

  /** Any main-menu option tweak restarts the Simulator 60s idle clock. */
  private resetMenuIdleTimer(): void {
    if (this.appState !== AppState.MAIN_MENU) return;
    this.menuSimAt = performance.now() + AUTOPLAY_IDLE_SECONDS * 1000;
    this.menu.attract = false;
  }

  private setDefaultClub(teamId: string): void {
    // Ignore late dial commits once a match / pre-match flow has begun.
    if (this.appState !== AppState.MAIN_MENU) return;
    if (!this.db.teams.has(teamId)) return;
    if (teamId!==this.defaultClubId()) this.menuVenue=null;
    this.menuOppositionId = null;
    if (teamId !== MITEAM_TEAM_ID) this.clearQueuedMiTeamFixture();
    this.save.data.settings.defaultTeamId = teamId;
    this.db.userTeamId = teamId;
    this.save.save();
    this.buildMenuWorld();
    this.applyMenuEnvironment();
    this.paintMainMenu();
    this.resetMenuIdleTimer();
  }

  private setMenuOpposition(teamId: string): void {
    if (this.appState !== AppState.MAIN_MENU) return;
    const clubId = this.defaultClubId();
    if (!this.db.teams.has(teamId) || teamId === clubId) return;
    const natural = this.db.nextFixture(clubId, true);
    const naturalOpp =
      natural.homeTeamId === clubId ? natural.awayTeamId : natural.homeTeamId;
    this.menuOppositionId = teamId === naturalOpp ? null : teamId;
    this.buildMenuWorld();
    this.applyMenuEnvironment();
    this.paintMainMenu();
    this.resetMenuIdleTimer();
  }

  private paintMainMenu(): void {
    const base = this.defaultMenuFixture();
    const f = this.atMenuVenue(base);
    const saved = this.save.data.settings;
    const club = this.db.getTeam(this.defaultClubId());
    this.save.data.predictions = ensurePredictionWeek(this.save.data.predictions, this.db.fixtures);
    this.save.data.predictions = ensurePredictionWeek(
      this.save.data.predictions,
      this.db.fixtures,
      todayIso(),
      this.menu.predictionsViewWeek,
    );
    this.menu.render(f, this.db.getTeam(f.homeTeamId), this.db.getTeam(f.awayTeamId), {
      menuTitle: saved.menuTitle,
      timeOfDay: saved.timeOfDay,
      weather: saved.weather,
      level: saved.gameplayMode === "TABLE" ? saved.tableDifficulty :
        saved.gameplayMode === "FLICK" ? saved.flickDifficulty : saved.matchLevel,
      gameplayMode: saved.gameplayMode,
      playMode: saved.leagueProgression ? "LEAGUE" : saved.gameplayMode,
      showLeague: this.hasUserLeagueProgress(),
      kickOffTime: f.time || DEFAULT_KICK_OFF_TIME,
      matchDuration: clampMatchDuration(saved.matchDuration),
      kitChoice: saved.menuKitChoice === "away" ? "away" : "home",
    }, {
      team: club,
      homeGround: this.db.getStadium(club.defaultStadiumId),
      matchGround: this.db.getStadium(base.venueId),
      venueOverride: this.menuVenue,
      teams: [...this.db.teams.values()],
    }, this.db, this.save.data.predictions);
    const title = this.menu.root.querySelector<HTMLElement>(".menu-hero-stack > h1");
    if (this.touchDevice && title) this.touch.mountFullscreen(title);
    if (this.menu.panel === "options" && this.menu.optionsSection) {
      const host = this.menu.root.querySelector<HTMLElement>("[data-options-embed]");
      if (host) {
        this.settings.render(this.save.data.settings, this.db.advertising, {
          embedHost: host,
          section: this.menu.optionsSection,
        });
      }
    } else if (this.settings.isEmbedded) {
      this.settings.hide();
    }
  }

  private menuEnvironment() {
    const saved = this.save.data.settings;
    // Preview stays steady while the match weather is undecided.
    return resolveEnvironment(saved.timeOfDay === "RANDOM" ? "EVENING" : saved.timeOfDay, saved.weather === "FORECAST" ? "MILD" : saved.weather);
  }

  private applyMenuEnvironment(): void {
    const env = this.menuEnvironment();
    this.menuStadium?.setLighting(env, this.save.data.settings.graphicsPreset);
    this.renderer.toneMappingExposure = env.exposure;
    this.lastExposure = env.exposure;
  }

  private setMenuEnvironment(time: LightingChoice, weather: WeatherChoice): void {
    const saved = this.save.data.settings;
    saved.timeOfDay = time;
    saved.weather = clampWeatherForTime(time, weather);
    this.save.save();
    this.applyMenuEnvironment();
    this.resetMenuIdleTimer();
  }

  private setMenuPlayMode(mode: "REAL" | "ARCADE" | "LEAGUE" | "TABLE" | "FLICK"): void {
    if (mode === "LEAGUE" && !this.hasUserLeagueProgress()) {
      this.paintMainMenu();
      this.resetMenuIdleTimer();
      return;
    }
    // FOOSBALL / FLICKBALL are gameplay modes like REAL / ARCADE — selecting them
    // only stores the choice; Play Next / Simulator / Quick Match launch the engine.
    // LEAGUE is career-calendar mode for the dialed English club (not MiTeam).
    const wasLeague = this.save.data.settings.leagueProgression;
    if (wasLeague !== (mode === "LEAGUE")) this.menuVenue=null;
    if (mode === "LEAGUE") {
      this.menuOppositionId = null;
      this.clearQueuedMiTeamFixture();
      this.ensureCareerClubSelected();
      this.save.data.settings.leagueProgression = true;
      this.save.data.settings.gameplayMode = "REAL";
      this.restoreCareerFixtures();
    } else {
      if (wasLeague && this.hasUserLeagueProgress()) this.snapshotCareerFixtures();
      this.save.data.settings.leagueProgression = false;
      this.save.data.settings.gameplayMode = mode;
      this.enterCasualFixtures();
    }
    this.save.save();
    this.buildMenuWorld();
    this.applyMenuEnvironment();
    this.paintMainMenu();
    this.resetMenuIdleTimer();
  }

  /** LEAGUE / Play Next need an English-calendar club — not the MiTeam shell. */
  private ensureCareerClubSelected(): void {
    const id = this.defaultClubId();
    if (id !== MITEAM_TEAM_ID && this.db.teams.has(id) && this.db.getTeam(id).teamType === "CURRENT_TEAM") {
      return;
    }
    const restore =
      (this.clubBeforeMiTeam &&
        this.clubBeforeMiTeam !== MITEAM_TEAM_ID &&
        this.db.teams.has(this.clubBeforeMiTeam) &&
        this.db.getTeam(this.clubBeforeMiTeam).teamType === "CURRENT_TEAM" &&
        this.clubBeforeMiTeam) ||
      [...this.db.teams.values()].find((t) => t.teamType === "CURRENT_TEAM" && t.league)?.id ||
      DEFAULT_TEAM_ID;
    this.save.data.settings.defaultTeamId = restore;
    this.db.userTeamId = restore;
    this.clubBeforeMiTeam = null;
  }

  private clearQueuedMiTeamFixture(): void {
    const mt = this.save.data.miteam;
    if (!mt?.nextFixtureId) return;
    mt.nextFixtureId = null;
    this.save.save();
  }

  private flickConfigFromSave(): FlickMatchConfig {
    const s = this.save.data.settings;
    const draft = this.chars.tabletopKind === "FLICK" ? this.chars.flickSetup : null;
    return normalizeFlickConfig({
      opponent: draft?.opponent ?? s.flickOpponent,
      difficulty: draft?.difficulty ?? s.flickDifficulty,
      firstTo: draft?.firstTo ?? s.flickFirstTo,
      walls: s.flickWalls,
      disallowWallGoals:s.flickDisallowWallGoals,
      guide: s.flickGuide,

      turnBased: draft ? draft.turnBased !== false : s.flickTurnBased !== false,
      humanSide: this.userSideFor(this.pendingFixture ?? this.listedFixture()),
    });
  }

  private tableConfigFromSave(): TableMatchConfig {
    const s = this.save.data.settings;
    const draft = this.chars.tabletopKind === "TABLE" ? this.chars.tableSetup : null;
    return normalizeTableConfig({
      autoRod: s.tableAutoRod,
      resetRods: s.tableResetRods,
      humanSide: this.userSideFor(this.pendingFixture ?? this.listedFixture()),
      sensitivity: s.tableSensitivity,
      layoutId: draft?.layoutId ?? s.tableLayoutId,
      opponent: draft?.opponent ?? s.tableOpponent,
      difficulty: draft?.difficulty ?? s.tableDifficulty,
      firstTo: draft?.firstTo ?? s.tableFirstTo,
      customMen: draft?.customMen ?? s.tableCustomMen,
    });
  }

  private persistTabletopSettingsFromFormation(): void {
    const s = this.save.data.settings;
    if (this.chars.tabletopKind === "FLICK") {
      const d = this.chars.flickSetup;
      s.flickOpponent = d.opponent;
      s.flickDifficulty = d.difficulty;
      s.flickFirstTo = d.firstTo;
      s.flickTurnBased = d.turnBased !== false;
      this.save.save();
      return;
    }
    if (this.chars.tabletopKind === "TABLE") {
      const d = this.chars.tableSetup;
      s.tableLayoutId = d.layoutId;
      s.tableOpponent = d.opponent;
      s.tableDifficulty = d.difficulty;
      s.tableFirstTo = d.firstTo;
      s.tableCustomMen = [...d.customMen] as [number, number, number, number];
      this.save.save();
    }
  }

  /**
   * When gameplay is TABLE or FLICK, start that engine with Options defaults.
   * Returns true if a non-football match was launched.
   */
  private launchTableOrFlick(fixture?: FixtureRecord, simulation = false): boolean {
    const mode = this.save.data.settings.gameplayMode;
    if (mode !== "TABLE" && mode !== "FLICK") return false;
    this.menu.hide();
    if (fixture) this.pendingFixture = fixture;
    if (mode === "TABLE") this.beginTableMatch(this.tableConfigFromSave(), simulation);
    else this.beginFlickMatch(this.flickConfigFromSave(), simulation);
    return true;
  }

  // Freeze the preview through kick-off and pause. Online uses its own
  // deterministic lineup on both peers, never this local random selection.
  private sevenFor(teamId:string):SoccerLineup {
    const saved=this.soccerLineups.get(teamId) ?? this.autoSevens.get(teamId);
    if (saved) return saved;
    const pick=rotateSeven(this.db.getSquad(teamId),"2-3-1",this.lastSeven.get(teamId));
    this.autoSevens.set(teamId,pick);
    return pick;
  }

  private beginSoccer(fixture:FixtureRecord, simulation=false) {
    this.menu.hide();
    this.chars.hide();
    this.pause.hide();
    this.clearMatch();
    this.scenes.mode = GameMode.ARCADE;
    const saved = this.save.data.settings;
    this.pendingFixture = fixture;
    this.attractHold = 0;
    this.fixtureSim = simulation;
    const sevens=new Map<string,SoccerLineup>();
    for (const id of [fixture.homeTeamId,fixture.awayTeamId]) {
      const seven=this.sevenFor(id);
      sevens.set(id,seven);
      this.lastSeven.set(id,seven.starters.map(s=>s.playerId));
    }
    this.soccer = new SoccerMatch(this.scene,this.ui,this.db,
      {...fixture,durationSeconds:clampMatchDuration(saved.matchDuration)},saved,
      this.local?.options.firstSide ?? this.userSideFor(fixture),simulation,sevens,
      simulation ? "auto" : this.chars.kitChoice,this.localKits,this.local?.options.coop);
    this.soccer.engine.onSound = (event,side) => {
      if (event==="goal") this.audio.goal(side==="home"?"HOME":"AWAY");
      else if (event==="save") this.audio.crowdReaction("applause");
      else if (event==="whistle") this.audio.whistle();
      else this.audio.kick();
    };
    this.soccer.onFormation = () => {
      if(this.appState!==AppState.MATCH || this.soccer?.engine.phase==="full") return;
      this.enterPausedState();
      this.pause.reset();
      this.renderPause();
      this.openPauseFormation("radar");
    };
    this.soccer.onMenu = () => this.goMenu();
    this.soccer.onRematch = () => {
      this.autoSevens.clear();
      if (this.local) this.ready=[false,false];
      this.beginSoccer(fixture,simulation);
    };
    this.touch.mountFullscreen();
    this.appState = AppState.MATCH;
    void this.audio.startStadiumAmbience();
  }

  private tabletopKits(fixture: FixtureRecord, simulation: boolean, choice?: KitChoice) {
    const selected = simulation ? "auto" : choice ?? (this.save.data.settings.menuKitChoice === "away" ? "away" : "auto");
    return resolveMatchKits(this.db.getTeam(fixture.homeTeamId), this.db.getTeam(fixture.awayTeamId),
      this.userSideFor(fixture) === "away" ? {awayChoice:selected} : {homeChoice:selected});
  }

  private beginTableMatch(cfg: TableMatchConfig, simulation = false, choice?: KitChoice): void {
    this.save.data.settings.tableLayoutId = cfg.layoutId;
    this.save.data.settings.tableOpponent = cfg.opponent;
    this.save.data.settings.tableDifficulty = cfg.difficulty;
    this.save.data.settings.tableFirstTo = cfg.firstTo;
    this.save.data.settings.tableCustomMen = cfg.customMen;
    this.save.data.settings.gameplayMode = "TABLE";
    this.save.save();
    this.clearMatch();
    this.clearWorld();
    this.scenes.mode = GameMode.TABLE;
    const fixture = this.atMenuVenue(this.pendingFixture ?? this.listedFixture());
    const home = this.db.getTeam(fixture.homeTeamId);
    const away = this.db.getTeam(fixture.awayTeamId);
    const saved = this.save.data.settings;
    this.audio.prepareStadiumAmbience();
    const squad = (teamId:string,lineupId?:string)=>{
      const xi=this.db.getStartingSquad(this.db.getLineup(lineupId,teamId));
      const ids=new Set(xi.map(p=>p.player.id));
      return [...xi,...this.db.getSquad(teamId).filter(p=>!ids.has(p.player.id))];
    };
    const kits = this.tabletopKits(fixture, simulation, choice);
    this.tableMatch = new TableMatch(this.scene, innerWidth / innerHeight, this.ui, cfg, {
      teams:{
        home:new Team(home,this.db.getLineup(fixture.homeLineupId,home.id),"home",this.db.getSquad(home.id),[],kits.home),
        away:new Team(away,this.db.getLineup(fixture.awayLineupId,away.id),"away",this.db.getSquad(away.id),[],kits.away),
      },
      simulation,
      players:{home:squad(home.id,fixture.homeLineupId),away:squad(away.id,fixture.awayLineupId)},
      onSensitivity:value=>{this.save.data.settings.tableSensitivity=value;this.save.save();},
      onNewGame:()=>this.quitMatch(),
      onFormation:()=>{
        if (!this.tableMatch || this.appState!==AppState.MATCH) return;
        this.enterPausedState();
        this.tableMatch.paused=true;
        this.pause.reset();
        this.openPauseFormation("radar");
      },
      stadium: this.db.getStadium(fixture.venueId),
      advertising: this.db.advertising,
      kits,
      homePrimary: home.primaryColor, awayPrimary: away.primaryColor,
      homeName: home.name, awayName: away.name,
      homeAbbr: home.abbreviation, awayAbbr: away.abbreviation,
      timeOfDay: matchLighting(saved.timeOfDay,"MILD"),
      graphics: saved.graphicsPreset ?? "HIGH",
    });
    this.tableMatch.attachCanvas(this.canvas);
    this.touch.mountFullscreen(undefined, this.tableMatch.hud.root);
    this.appState = AppState.MATCH;
    this.audio.ui();
  }

  private beginFlickMatch(cfg: FlickMatchConfig, simulation = false, choice?: KitChoice): void {
    this.save.data.settings.flickOpponent = cfg.opponent;
    this.save.data.settings.flickDifficulty = cfg.difficulty;
    this.save.data.settings.flickFirstTo = cfg.firstTo;
    this.save.data.settings.flickTurnBased = cfg.turnBased !== false;
    this.save.data.settings.gameplayMode = "FLICK";
    this.save.save();
    this.clearMatch();
    this.clearWorld();
    this.scenes.mode = GameMode.FLICK;
    const fixture = this.atMenuVenue(this.pendingFixture ?? this.listedFixture());
    const home = this.db.getTeam(fixture.homeTeamId);
    const away = this.db.getTeam(fixture.awayTeamId);
    const kits = this.tabletopKits(fixture, simulation, choice);
    const saved = this.save.data.settings;
    this.audio.prepareStadiumAmbience();
    this.flickMatch = new FlickMatch(this.scene, innerWidth / innerHeight, this.ui, cfg, {
      simulation,
      stadium: this.db.getStadium(fixture.venueId),
      advertising: this.db.advertising,
      homePrimary: home.primaryColor,
      awayPrimary: away.primaryColor,
      homeKit: kits.home,
      awayKit: kits.away,
      env: resolveEnvironment(matchLighting(saved.timeOfDay,"MILD"), "MILD"),
      graphicsPreset: saved.graphicsPreset ?? "HIGH",
      teams:{
        home:new Team(home,this.db.getLineup(fixture.homeLineupId,home.id),"home",this.db.getSquad(home.id),[],kits.home),
        away:new Team(away,this.db.getLineup(fixture.awayLineupId,away.id),"away",this.db.getSquad(away.id),[],kits.away),
      },
    });
    this.flickSides={
      home:this.formationSideConfig(home.id,fixture.homeLineupId),
      away:this.formationSideConfig(away.id,fixture.awayLineupId),
    };
    this.flickMatch.setFormation("home",this.flickSides.home);
    this.flickMatch.setFormation("away",this.flickSides.away);
    this.flickMatch.onFormation=()=>{
      if (!this.flickMatch || this.appState!==AppState.MATCH) return;
      this.enterPausedState();
      this.flickMatch.paused=true;
      this.pause.reset();
      this.openPauseFormation("radar");
    };
    this.flickMatch.attachCanvas(this.canvas);
    this.touch.mountFullscreen(undefined, this.flickMatch.hud.root);
    this.appState = AppState.MATCH;
    void this.audio.startStadiumAmbience();
    this.audio.ui();
  }

  private snapshotCareerFixtures(): void {
    this.save.data.fixtures = this.db.fixtures.map((f) => ({ ...f }));
  }

  private restoreCareerFixtures(): void {
    this.db.resetFixturesBaseline();
    if (this.hasUserLeagueProgress() && this.save.data.fixtures.length) {
      this.db.applyCareerFixtures(this.save.data.fixtures as FixtureRecord[]);
    } else {
      this.catchUpLeague(false);
    }
  }

  /** User has finished at least one Play Next Fixture that wrote into the career calendar. */
  private hasUserLeagueProgress(): boolean {
    return this.save.data.playedListedFixture === true;
  }

  /** Drop stale LEAGUE selection when no career matches have been played yet. */
  private normalizeLeagueMode(): void {
    if (!this.save.data.settings.leagueProgression) return;
    if (this.hasUserLeagueProgress()) return;
    this.save.data.settings.leagueProgression = false;
    this.save.data.fixtures = [];
    this.save.save();
  }

  private enterCasualFixtures(): void {
    this.db.resetFixturesBaseline();
    this.catchUpLeague(false);
  }

  private persistListedFixture(): void {
    this.save.save();
  }

  private catchUpLeague(persist: boolean): void {
    const strength = cachedStrength((id) => this.db.teamStrength(id));
    simulateDatesBefore(this.db.fixtures, todayIso(), strength);
    if (persist) {
      this.save.data.fixtures = this.db.fixtures.map((f) => ({ ...f }));
      this.save.save();
    }
  }

  private leagueMatchId(fixture: FixtureRecord): string | null {
    const found = this.db.fixtures.find((f) => f.id === fixture.id);
    if (!found || found.played || !isEnglishLeagueCompetition(found.competition)) return null;
    return found.id;
  }

  private recordLeagueResult(home: number, away: number): void {
    const id = this.leagueFixtureId;
    if (!id || this.practice !== "none") return;
    if (this.match?.autoplay && !this.fixtureSim) return;
    const inLeague = this.save.data.settings.leagueProgression;
    const firstCareer = !this.save.data.playedListedFixture;
    // Casual REAL/ARCADE after career exists does not advance the season.
    if (!inLeague && !firstCareer) return;
    const strength = cachedStrength((teamId) => this.db.teamStrength(teamId));
    const recorded = applyUserMatchweek(this.db.fixtures, id, home, away, strength, this.watchSim);
    if (!recorded) return;
    this.leagueFixtureId = null;
    this.save.data.playedListedFixture = true;
    this.snapshotCareerFixtures();
    // First unlock from REAL/ARCADE: keep the natural calendar on screen; resume via LEAGUE.
    if (!inLeague) this.enterCasualFixtures();
    this.save.save();
  }

  private simulatePendingFixture(): void {
    this.beginPreMatch({ autoplay: true });
  }

  private setMenuHalfLength(seconds: number): void {
    const duration = clampMatchDuration(seconds);
    this.save.data.settings.matchDuration = duration;
    this.persistListedFixture();
    this.resetMenuIdleTimer();
  }

  private hideEditors(): void {
    this.settings.hide();
    this.simLab.hide();
    this.teams.hide();
    this.players.hide();
  }

  private buildMenuWorld(): void {
    this.clearWorld();
    const f = this.listedFixture();
    const previewAway = !this.save.data.settings.leagueProgression && f.awayTeamId === this.defaultClubId();
    const home = this.db.getTeam(previewAway ? f.awayTeamId : f.homeTeamId);
    const away = this.db.getTeam(previewAway ? f.homeTeamId : f.awayTeamId);
    const kits = resolveMatchKits(home, away);
    this.menuStadium = new Stadium(
      this.scene,
      this.db.getStadium(f.venueId),
      this.db.advertising,
      home.primaryColor,
      away.primaryColor,
      this.menuEnvironment(),
      { home: kits.home, away: kits.away },
      undefined, home,
    );
    this.menuStadium.setGraphicsQuality(this.save.data.settings.graphicsPreset);
    this.camera.establish();
  }

  private clearWorld(): void {
    if (this.menuStadium) {
      this.menuStadium.dispose();
      this.menuStadium = null;
    }
    if (this.preview) {
      this.scene.remove(this.preview);
      this.preview = null;
    }
    this.kitPreview.dispose();
  }

  private menuAction(id: string): void {
    const f = this.listedFixture();
    // Lock dials before any leave-menu action so a late spin cannot rewrite the club mid-launch.
    if (id === "sim" || id === "next" || id === "quick" || id === "spot" || id === "miteam") {
      this.menu.lockTeamSelect();
    }
    if (id === "sim") {
      this.practice = "none";
      this.leagueFixtureId = null;
      if (this.tryLaunchQueuedMiTeamFixture()) return;
      this.startSimulator();
      return;
    }
    if (id === "next") {
      this.practice = "none";
      const fixture = { ...this.listedFixture() };
      this.pendingFixture = fixture;
      this.leagueFixtureId = this.leagueMatchId(fixture);
      // Always open Formation first — Flickball / Foosball start after Confirm/Start.
      const side = this.userSideFor(fixture);
      this.openCharacterSelect(side === "away" ? fixture.awayTeamId : fixture.homeTeamId);
      return;
    }
    if (id === "miteam") {
      this.practice = "none";
      this.leagueFixtureId = null;
      this.openMiTeamBuilder();
      return;
    }
    if (id === "quick") {
      this.practice = "none";
      this.leagueFixtureId = null;
      if (this.launchTableOrFlick({ ...this.listedFixture() })) return;
      this.openQuickMatch();
      return;
    }
    if (id === "spot") {
      this.pendingFixture = { ...f, durationSeconds: this.save.data.settings.matchDuration };
      this.practice = "spot";
      this.leagueFixtureId = null;
      this.openCharacterSelect(this.defaultClubId());
      return;
    }
    if (id === "league-fixtures") {
      this.menu.openLeagueFixtures(leagueForTeam(this.db.getTeam(this.defaultClubId())));
      this.paintMainMenu();
      return;
    }
    if (id === "predictions") {
      this.menu.openPredictions();
      this.paintMainMenu();
      return;
    }
    if (id === "database") {
      this.menu.setPanel("database");
      this.paintMainMenu();
      return;
    }
    if (id === "teams") {
      this.menu.hide();
      this.appState = AppState.TEAM_EDITOR;
      this.teams.render(this.db);
    }
    if (id === "players") {
      this.menu.hide();
      this.appState = AppState.PLAYER_DATABASE;
      this.players.render(this.db);
    }
    if (id === "settings") {
      this.menu.openOptions();
      this.paintMainMenu();
      return;
    }
  }

  private openSimLab(): void {
    this.menu.hide();
    this.settings.hide();
    this.appState = AppState.SETTINGS;
    this.simLab.render(this.db, {
      includeClassic: this.save.data.settings.includeClassicInSimulations === true,
      matchDuration: this.save.data.settings.matchDuration,
    });
  }

  private async handleSimLabAction(act: string): Promise<void> {
    if (act === "back") {
      this.simLab.hide();
      this.openSettings();
      return;
    }
    if (act === "stop-after") {
      this.simLab.control.stopAfterCurrent = true;
      return;
    }
    if (act === "stop-now") {
      this.simLab.control.stopNow = true;
      return;
    }
    if (act === "export-json" && this.simLab.lastReport) {
      this.simLab.download(`sim-${this.simLab.lastReport.simulationRunId}.json`, exportReportJson(this.simLab.lastReport), "application/json");
      return;
    }
    if (act === "export-csv" && this.simLab.lastReport) {
      this.simLab.download(`sim-${this.simLab.lastReport.simulationRunId}.csv`, exportReportCsv(this.simLab.lastReport), "text/csv");
      return;
    }
    if (act === "start") {
      const opts = this.simLab.readOptions(this.save.data.settings.matchDuration);
      this.save.data.settings.includeClassicInSimulations = opts.includeClassicTeams;
      this.save.save();
      if (!this.simLab.confirmLargeRun(opts.matchCount)) return;
      await this.executeSimLabRun(opts);
      return;
    }
    if (act === "baseline") {
      const opts: SimulationLabOptions = {
        ...this.simLab.readOptions(this.save.data.settings.matchDuration),
        matchCount: 10,
        includeCurrentTeams: true,
        includeClassicTeams: false,
        homeTeamId: "AUTO",
        awayTeamId: "AUTO",
        recordTelemetry: false,
      };
      await this.executeSimLabRun(opts);
      return;
    }
    if (act === "stress") {
      this.simLab.setRunning(true);
      this.clearWorld();
      const host = { scene: this.scene, camera: this.camera, db: this.db, events: this.events };
      const merged = [];
      const total = Math.min(5, CLASSIC_STRESS_FIXTURES.length);
      const wall0 = performance.now();
      for (let i = 0; i < total; i++) {
        const piece = this.simLab.stressOptions(this.save.data.settings.matchDuration, i);
        this.simLab.setProgress({
          index: i + 1,
          total,
          fixtureLabel: piece.label,
          classicIncluded: false,
          telemetry: false,
          completed: merged.filter((m) => m.result !== "FAILED").length,
          errors: merged.filter((m) => m.result === "FAILED").length,
          elapsedWallMs: performance.now() - wall0,
        });
        const report = await runSimulationLab(host, piece, undefined, this.simLab.control);
        merged.push(...report.matches);
        if (this.simLab.control.stopNow || this.simLab.control.stopAfterCurrent) break;
      }
      this.simLab.setRunning(false);
      const done = merged.filter((m) => m.result !== "FAILED");
      const goals = done.reduce((s, m) => s + m.homeScore + m.awayScore, 0);
      this.simLab.setReport({
        simulationRunId: `stress_${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        gameVersion: "argyle-football",
        attributeModelVersion: "V1",
        teamDatabaseVersion: "classic-teams-2.0",
        classicTeamsIncluded: false,
        includeCurrentTeams: false,
        seed: "AUTO",
        simulationMode: "FIXED",
        telemetryEnabled: false,
        headlessStatus: "ACCELERATED_RENDERED",
        matchesRequested: merged.length,
        matchesCompleted: done.length,
        matchesFailed: merged.length - done.length,
        matches: merged,
        aggregates: {
          goalsPerMatch: done.length ? goals / done.length : 0,
          homeWinPct: done.length ? (100 * done.filter((m) => m.result === "HOME").length) / done.length : 0,
          drawPct: done.length ? (100 * done.filter((m) => m.result === "DRAW").length) / done.length : 0,
          awayWinPct: done.length ? (100 * done.filter((m) => m.result === "AWAY").length) / done.length : 0,
          meanPassCompletion: 0,
          meanShots: 0,
          meanTurnovers: 0,
          meanStuckRecoveries: 0,
          meanWallMsPerMatch: done.length ? done.reduce((s, m) => s + m.wallClockMs, 0) / done.length : 0,
          currentVsCurrent: 0,
          classicVsClassic: done.filter((m) => m.homeTeamClassic && m.awayTeamClassic).length,
          classicVsCurrent: 0,
        },
        teams: [],
      });
      this.clearWorld();
      return;
    }
  }

  private async executeSimLabRun(opts: SimulationLabOptions): Promise<void> {
    this.simLab.setRunning(true);
    this.clearWorld();
    try {
      const report = await runSimulationLab(
        { scene: this.scene, camera: this.camera, db: this.db, events: this.events },
        opts,
        (p) => this.simLab.setProgress(p),
        this.simLab.control,
      );
      this.simLab.setReport(report);
    } catch (err) {
      const el = this.simLab.root.querySelector("#lab-results");
      if (el) el.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      this.simLab.setRunning(false);
      this.clearWorld();
    }
  }

  private renderMatchOptions(): void {
    const m = this.match;
    const settings = this.save.data.settings;
    this.settings.render(m && !this.local ? { ...settings, simulationSide: m.userSide } : settings, this.db.advertising, {
      liveFixture: m && !this.local ? { home: m.home.record.name, away: m.away.record.name, simulation: m.startedInSimulation } : undefined,
    });
  }

  private openSettings(): void {
    this.menu.hide();
    this.pause.hide();
    if (this.match) {
      this.enterPausedState();
      this.match.enterPause();
    } else this.appState = AppState.SETTINGS;
    this.renderMatchOptions();
  }

  private attachHud(): void {
    this.hud?.dispose();
    this.hud = new MatchHUD(this.ui, true, this.mobile, () => this.pauseLiveMatch(true));
    this.hud.setBindings(this.save.data.settings.keyBindings);
  }

  private openQuickMatch(): void {
    const homeId = this.defaultClubId();
    const listed = this.listedFixture();
    let awayId =
      this.menuOppositionId && this.menuOppositionId !== homeId
        ? this.menuOppositionId
        : listed.homeTeamId === homeId
          ? listed.awayTeamId
          : listed.homeTeamId;
    if (!awayId || awayId === homeId || !this.db.teams.has(awayId)) {
      awayId =
        [...this.db.teams.keys()].find((id) => id !== homeId && this.db.getSquad(id).length >= 11) ?? homeId;
    }
    this.pendingFixture = this.atMenuVenue(this.db.friendlyVs(homeId, awayId));
    this.leagueFixtureId = null;
    this.openCharacterSelect(homeId, { quickMatch: true });
  }

  private onQuickOppositionChange(awayTeamId: string): void {
    if (!this.chars.quickMatch || !this.db.teams.has(awayTeamId)) return;
    const homeId = this.defaultClubId();
    if (awayTeamId === homeId) return;
    this.menuOppositionId = awayTeamId;
    this.pendingFixture = this.atMenuVenue(this.db.friendlyVs(homeId, awayTeamId));
    this.chars.replaceAwaySide(this.formationSideConfig(awayTeamId, this.pendingFixture.awayLineupId), awayTeamId);
    this.chars.render();
    this.refreshCharacterPreview();
  }

  private applyUrlParams(): void {
    const q = new URLSearchParams(location.search);
    if (q.get("debug") === "1") this.save.data.settings.debug = true;
    const mode = q.get("mode");
    if (mode === "ARCADE" || mode === "REAL" || mode === "LEAGUE" || mode === "TABLE" || mode === "FLICK") {
      this.setMenuPlayMode(mode);
    }
    const time = q.get("time") as LightingChoice | null;
    if (time === "RANDOM" || time === "DAY" || time === "EVENING" || time === "NIGHT") this.save.data.settings.timeOfDay = time;
    const weather = q.get("weather") as WeatherChoice | null;
    if (weather && weatherChoicesAt("DAY").includes(weather)) this.save.data.settings.weather = weather;
    this.save.data.settings.weather = clampWeatherForTime(this.save.data.settings.timeOfDay, this.save.data.settings.weather);
    if (q.get("autoplay") === "1") this.startAttract();
  }

  private persistSquadPlayerEdit(edit: SquadPlayerEdit): void {
    const player = this.db.players.get(edit.playerId);
    if (!player) return;
    player.name = edit.name;
    player.displayName = edit.displayName;
    player.primaryPosition = edit.primaryPosition;
    if (!player.appearance) player.appearance = {};
    player.appearance.portraitAsset = edit.portraitAsset;
    Object.assign(player.appearance, edit.look);
    if (edit.heightCm == null) delete player.heightCm;
    else player.heightCm = edit.heightCm;
    if (edit.weightKg == null) delete player.weightKg;
    else player.weightKg = edit.weightKg;
    Object.assign(
      player.appearance,
      applyPhysicalToAppearance(player.appearance, edit.heightCm, edit.weightKg),
    );
    for (const [key, value] of Object.entries(edit.stats)) {
      if (value == null) delete (player as unknown as Record<string, unknown>)[key];
      else (player as unknown as Record<string, number>)[key] = value;
    }
    player.overall = resolvePlayerRatings(player).overall;
    const teamId = edit.teamId || this.charTeamId;
    const changed = this.db.memberships.filter(m => m.playerId === edit.playerId && (!teamId || m.teamId === teamId));
    for (const m of changed) m.shirtNumber = edit.shirtNumber;
    const data = this.save.data;
    data.players = [...(data.players as PlayerRecord[]).filter(p => p.id !== player.id), player];
    data.memberships = [
      ...(data.memberships as TeamMembership[]).filter(m => !changed.some(c =>
        c.playerId === m.playerId && c.teamId === m.teamId)),
      ...changed,
    ];
    this.save.save();
    this.audio.ui();
  }

  private formationSideConfig(
    teamId: string,
    lineupId: string | undefined,
    pauseSubsRemaining?: number | null,
  ): FormationSideConfig {
    const team = this.db.getTeam(teamId);
    const base = this.db.getLineup(lineupId, teamId);
    const soccer = this.save.data.settings.gameplayMode==="ARCADE" && this.practice!=="spot";
    const roster = this.db.getSquad(teamId);
    const lineup = soccer ? {...base,...this.sevenFor(teamId)} : base;
    const tactics = soccer ? undefined : this.save.data.teamTactics[teamId];
    const playerClubLooks =
      teamId === MITEAM_TEAM_ID ? buildMiTeamPlayerClubLooks(this.db, this.save.data.miteam) : null;
    return {
      teamName: team.name,
      starters: this.db.getStartingSquad(lineup),
      teamColor: team.primaryColor,
      formation: lineup.formation,
      formationSelection: tactics?.selection ?? lineup.formation,
      roster,
      starterSlots: lineup.starters.map((s) => s.slot),
      secondaryColor: team.secondaryColor,
      team,
      playStyle: lineup.playStyle ?? null,
      slotOffsets: lineup.starters
        .filter((s) => s.offsetX || s.offsetZ)
        .map((s) => ({ slot: s.slot, dx: s.offsetX ?? 0, dz: s.offsetZ ?? 0 })),
      userTactics: tactics?.user ?? null,
      pauseSubsRemaining: pauseSubsRemaining ?? null,
      playerClubLooks,
    };
  }

  private openMiTeamBuilder(): void {
    this.menu.hide();
    this.chars.hide();
    this.practice = "none";
    this.leagueFixtureId = null;
    // MiTeam is separate from LEAGUE career — leave calendar mode while packing.
    if (this.save.data.settings.leagueProgression && this.hasUserLeagueProgress()) {
      this.snapshotCareerFixtures();
    }
    this.save.data.settings.leagueProgression = false;
    const current = this.defaultClubId();
    if (current !== MITEAM_TEAM_ID) this.clubBeforeMiTeam = current;
    ensureMiTeamSave(this.save);
    applyMiTeamToDb(this.db, this.save);
    this.save.data.settings.defaultTeamId = MITEAM_TEAM_ID;
    this.db.userTeamId = MITEAM_TEAM_ID;
    this.save.save();
    this.miteam.open(this.db, this.save);
    this.appState = AppState.CHARACTER_SELECT;
  }

  private restoreClubAfterMiTeam(): void {
    const restore =
      (this.clubBeforeMiTeam && this.db.teams.has(this.clubBeforeMiTeam) && this.clubBeforeMiTeam) ||
      DEFAULT_TEAM_ID;
    this.clubBeforeMiTeam = null;
    if (restore === MITEAM_TEAM_ID) return;
    this.save.data.settings.defaultTeamId = restore;
    this.db.userTeamId = restore;
    this.save.save();
  }

  private handleMiTeamAction(act: "back" | "start" | "deleted"): void {
    if (act === "back" || act === "deleted") {
      this.miteam.hide();
      if (act === "deleted") this.clearQueuedMiTeamFixture();
      this.restoreClubAfterMiTeam();
      this.goMenu();
      return;
    }
    const mt = this.save.data.miteam;
    if (!mt || !xiComplete(mt.roster)) return;
    applyMiTeamToDb(this.db, this.save);
    this.save.data.settings.defaultTeamId = MITEAM_TEAM_ID;
    this.db.userTeamId = MITEAM_TEAM_ID;
    this.save.save();
    const fixture = randomMiTeamFixture(this.db);
    this.pendingFixture = fixture;
    this.leagueFixtureId = null;
    this.miteam.hide();
    const side = this.userSideFor(fixture);
    this.openCharacterSelect(side === "away" ? fixture.awayTeamId : fixture.homeTeamId);
  }

  private queueMiTeamNextFixture(): void {
    const mt = this.save.data.miteam;
    if (!mt || !this.match) return;
    // Only queue while the User club is still selected (not during LEAGUE career).
    if (this.defaultClubId() !== MITEAM_TEAM_ID) return;
    if (this.save.data.settings.leagueProgression) return;
    const homeId = this.match.home.record.id;
    const awayId = this.match.away.record.id;
    if (homeId !== MITEAM_TEAM_ID && awayId !== MITEAM_TEAM_ID) return;
    const next = randomMiTeamFixture(this.db);
    mt.nextFixtureId = `${next.homeTeamId}|${next.awayTeamId}`;
    this.save.save();
  }

  private tryLaunchQueuedMiTeamFixture(): boolean {
    // Never steal Simulator / idle while LEAGUE career is active or another club is dialed.
    if (this.save.data.settings.leagueProgression) return false;
    if (this.defaultClubId() !== MITEAM_TEAM_ID) return false;
    const mt = this.save.data.miteam;
    if (!mt?.nextFixtureId) return false;
    const parts = mt.nextFixtureId.split("|");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    const [homeId, awayId] = parts;
    if (!this.db.teams.has(homeId) || !this.db.teams.has(awayId)) return false;
    mt.nextFixtureId = null;
    this.save.save();
    const fixture = this.db.friendlyVs(homeId, awayId);
    this.pendingFixture = fixture;
    this.leagueFixtureId = null;
    const side = this.userSideFor(fixture);
    this.openCharacterSelect(side === "away" ? fixture.awayTeamId : fixture.homeTeamId);
    return true;
  }

  private openCharacterSelect(teamId: string, options?: { quickMatch?: boolean }): void {
    this.menu.hide();
    this.miteam.hide();
    this.applyInfoOverlaysSetting();
    this.charTeamId = teamId;
    const team = this.db.getTeam(teamId);
    if (teamId === MITEAM_TEAM_ID || this.save.data.miteam) {
      this.chars.setMiTeamHost(this.save, this.db);
    } else {
      this.chars.clearMiTeamHost();
    }
    const f = this.pendingFixture;
    const lineupId = f && f.awayTeamId === teamId ? f.awayLineupId : f?.homeLineupId;
    const opponentId = f ? (f.homeTeamId === teamId ? f.awayTeamId : f.homeTeamId) : null;
    const opponent = opponentId ? this.db.getTeam(opponentId) : null;
    const userIsAwaySide = !!f && f.awayTeamId === teamId;
    const purpose = this.practice === "spot" ? "spot" : "match";
    const quickMatch = !!options?.quickMatch && purpose === "match";
    this.chars.setContext("select");
    if (f && purpose === "match") {
      const active: FormationSide = userIsAwaySide ? "away" : "home";
      const oppOpts = quickMatch
        ? oppositionRollOptions(buildMenuTeamOptions([...this.db.teams.values()]), teamId).map((o) => ({
            id: o.id,
            label: oppositionRollLabel(o),
          }))
        : [];
      this.chars.setDualFormationSides(
        {
          home: this.formationSideConfig(f.homeTeamId, f.homeLineupId),
          away: this.formationSideConfig(f.awayTeamId, f.awayLineupId),
        },
        active,
        {
          purpose,
          opponentHomeKit: opponent?.defaultKit ?? null,
          userIsAwaySide,
          kitChoice: this.save.data.settings.menuKitChoice === "away" ? "away" : "home",
          userMatchTeam: team,
          quickMatch,
          localCoop:this.save.data.settings.local.coop,
          localFirst:quickMatch && this.save.data.settings.local.players===2 &&
            ["REAL","ARCADE"].includes(this.save.data.settings.gameplayMode) ? this.save.data.settings.local.firstSide : undefined,
          oppositionOptions: oppOpts,
          oppositionTeamId: f.awayTeamId,
        },
      );
    } else {
      const lineup = this.db.getLineup(lineupId, teamId);
      const tactics = this.save.data.teamTactics[teamId];
      this.chars.setSquad(team.name, this.db.getStartingSquad(lineup), team.primaryColor, {
        formation: lineup.formation,
        formationSelection: tactics?.selection ?? lineup.formation,
        roster: this.db.getSquad(teamId),
        starterSlots: lineup.starters.map((s) => s.slot),
        secondaryColor: team.secondaryColor,
        purpose,
        team,
        opponentHomeKit: opponent?.defaultKit ?? null,
        userIsAwaySide,
        kitChoice: this.save.data.settings.menuKitChoice === "away" ? "away" : "home",
        playStyle: lineup.playStyle ?? null,
        slotOffsets: lineup.starters
          .filter((s) => s.offsetX || s.offsetZ)
          .map((s) => ({ slot: s.slot, dx: s.offsetX ?? 0, dz: s.offsetZ ?? 0 })),
        userTactics: tactics?.user ?? null,
        formationSide: userIsAwaySide ? "away" : "home",
        playerClubLooks:
          teamId === MITEAM_TEAM_ID ? buildMiTeamPlayerClubLooks(this.db, this.save.data.miteam) : null,
      });
    }
    // Flickball / Foosball: swap PLAYER SELECT for mode settings (still keep TEAM / KIT).
    const gplay = this.save.data.settings.gameplayMode;
    if (purpose === "match" && (gplay === "FLICK" || gplay === "TABLE")) {
      const s = this.save.data.settings;
      this.chars.setTabletopMode(gplay, {
        flick: {
          opponent: s.flickOpponent,
          difficulty: s.flickDifficulty,
          firstTo: s.flickFirstTo,
          turnBased: s.flickTurnBased !== false,
        },
        table: {
          layoutId: s.tableLayoutId,
          opponent: s.tableOpponent,
          difficulty: s.tableDifficulty,
          firstTo: s.tableFirstTo,
          customMen: s.tableCustomMen,
        },
      });
      // Pitch / TEAM SELECT first — FLICKBALL / FOOSBALL settings stay on their own tab.
      this.chars.setControlMode("TEAM");
    } else {
      this.chars.setTabletopMode(null);
    }
    this.chars.render();
    this.appState = AppState.CHARACTER_SELECT;
    this.refreshCharacterPreview();
  }

  private refreshCharacterPreview(): void {
    if (
      this.chars.controlMode === "TEAM" ||
      this.chars.controlMode === "SETUP" ||
      this.chars.controlMode === "MITEAM"
    ) {
      if (this.preview) {
        this.scene.remove(this.preview);
        this.preview = null;
      }
      this.kitPreview.dispose();
      return;
    }
    if (this.chars.controlMode === "KIT") {
      if (this.preview) {
        this.scene.remove(this.preview);
        this.preview = null;
      }
      return;
    }
    this.kitPreview.dispose();
    this.spawnPreview();
  }

  private refreshKitPanelPreview(models: ReturnType<CharacterSelect["kitModels"]>): void {
    const host = this.chars.root.querySelector<HTMLElement>(".kit-preview-host");
    if (!host) {
      this.kitPreview.dispose();
      return;
    }
    this.kitPreview.mount(host);
    this.kitPreview.showPlayers(models);
  }

  private writeLineupEdit(
    teamId: string,
    lineupId: string | undefined,
    edit: ReturnType<CharacterSelect["getEditedLineup"]>,
  ): void {
    if (!edit.starters.length) return;
    if (isSoccerFormation(edit.formation)) {
      const auto=this.autoSevens.get(teamId);
      if (!this.soccerLineups.has(teamId) && auto?.formation===edit.formation &&
          auto.starters.every((s,i)=>s.playerId===edit.starters[i]?.playerId &&
            !edit.starters[i]?.offsetX && !edit.starters[i]?.offsetZ)) return;
      this.soccerLineups.set(teamId,{formation:edit.formation,starters:edit.starters});
      return;
    }
    const lineup = this.db.getLineup(lineupId, teamId);
    this.persistTeamTactics(teamId, edit);
    applyTacticsToLineup(lineup,this.save.data.teamTactics[teamId]);
  }

  private persistTeamTactics(
    teamId: string,
    edit: ReturnType<CharacterSelect["getEditedLineup"]>,
  ): void {
    if (!teamId) return;
    const prev = this.save.data.teamTactics[teamId];
    const formation = normalizeFormationName(edit.formation);
    const playStyle = edit.playStyle === "auto" ? null : edit.playStyle;
    const starters = edit.starters.map((s) => ({ ...s }));
    const selection =
      edit.selection === USER_FORMATION ? USER_FORMATION : normalizeFormationName(edit.selection || formation);
    const user =
      edit.userTactics ??
      (selection === USER_FORMATION ? { formation, playStyle, starters } : prev?.user);
    this.save.data.teamTactics[teamId] = {
      selection,
      formation,
      playStyle,
      starters,
      ...(user ? { user } : {}),
    };
    this.save.save();
  }

  private applyCharacterLineupEdits(): void {
    const f = this.pendingFixture;
    const edits = this.chars.getEditedLineups();
    if (f && (edits.home || edits.away)) {
      if (edits.home) this.writeLineupEdit(f.homeTeamId, f.homeLineupId, edits.home);
      if (edits.away) this.writeLineupEdit(f.awayTeamId, f.awayLineupId, edits.away);
      return;
    }
    const edit = this.chars.getEditedLineup();
    const teamId = this.charTeamId;
    const lineupId = f && f.awayTeamId === teamId ? f.awayLineupId : f?.homeLineupId;
    this.writeLineupEdit(teamId, lineupId, edit);
  }

  private spawnPreview(): void {
    if (this.preview) this.scene.remove(this.preview);
    const sp = this.chars.current();
    const fixture=this.pendingFixture;
    const side = this.chars.localFirst ? this.chars.formationSide : fixture ? this.userSideFor(fixture) : "home";
    const team = this.db.getTeam(this.chars.localFirst && fixture
      ? (side==="home" ? fixture.homeTeamId : fixture.awayTeamId) : this.charTeamId);
    const p = new Player({
      id: sp.player.id,
      name: sp.player.name,
      displayName: sp.player.displayName,
      shirtNumber: sp.shirtNumber,
      position: sp.player.primaryPosition,
      slot: sp.player.primaryPosition,
      side,
      attrs: sp.attrs,
      overall: sp.overall,
      appearance: sp.player.appearance,
    });
    const previewKit = p.isGK ? team.goalkeeperKit : this.chars.selectedMatchKit() ?? team.defaultKit;
    const vis = createPlayerVisual(p, previewKit, p.isGK);
    vis.group.position.set(0, 0, 8);
    this.preview = vis.group;
    this.scene.add(vis.group);
    this.camera.camera.position.set(2.4, 1.8, 12.5);
    this.camera.camera.lookAt(0, 1.2, 8);
  }

  private beginPreMatch(options: { autoplay?: boolean } = {}): void {
    const autoplay = !!options.autoplay;
    const settings=this.save.data.settings;
    if (!autoplay && this.chars.quickMatch && this.chars.localFirst && !this.local) {
      this.local=new LocalPlayers({...settings.local},settings.keyBindings);
      this.pauseSide=settings.local.firstSide;
      this.localKits={homeChoice:this.chars.localKits.home,awayChoice:this.chars.localKits.away};
    }
    // Arm stadium audio inside this click/gesture so kick-off isn't blocked by autoplay policy.
    this.audio.prepareStadiumAmbience();
    this.applyCharacterLineupEdits();
    this.preferredPlayerId = this.chars.current().player.id;
    // Spot practice always starts as the selected taker, not full team control.
    this.teamControl =
      autoplay || this.practice === "spot" || this.chars.purpose === "spot"
        ? false
        : !!this.local || this.chars.controlMode === "TEAM" ||
          this.chars.controlMode === "KIT" ||
          this.chars.controlMode === "MITEAM";
    this.fixtureSim = autoplay;
    this.watchSim = autoplay;
    this.chars.hide();
    this.ui.querySelectorAll(".attract-banner").forEach((el) => el.remove());
    this.input.lastInputAt = performance.now();
    this.clearWorld();

    // After Formation, Flickball / Foosball use their own engines (not Match + pre-match card).
    const mode = this.save.data.settings.gameplayMode;
    if (mode === "ARCADE" && this.practice !== "spot") {
      this.beginSoccer(this.atMenuVenue(this.pendingFixture ?? this.listedFixture()),autoplay);
      return;
    }
    if (!autoplay && this.practice !== "spot" && (mode === "TABLE" || mode === "FLICK")) {
      this.persistTabletopSettingsFromFormation();
      this.pendingFixture = this.pendingFixture ?? this.listedFixture();
      if (mode === "TABLE") this.beginTableMatch(this.tableConfigFromSave(),false,this.chars.kitChoice);
      else this.beginFlickMatch(this.flickConfigFromSave(),false,this.chars.kitChoice);
      return;
    }

    this.appState = AppState.PRE_MATCH;
    this.preMatchT = 0;
    const fixture = this.pendingFixture ?? this.listedFixture();
    const saved = this.save.data.settings;
    const userSide = autoplay ? saved.simulationSide ?? "home" : this.local?.options.firstSide ?? this.userSideFor(fixture);
    const userKitChoice = this.practice === "spot" ? "auto" : this.chars.kitChoice;
    this.match = new Match(
      this.scene,
      this.camera,
      this.db,
      {
        fixture: {
          ...fixture,
          durationSeconds: clampMatchDuration(saved.matchDuration),
          time: fixture.time || DEFAULT_KICK_OFF_TIME,
        },
        preferredPlayerId: this.preferredPlayerId,
        userSide,
        autoplay,
        invertShotY: saved.invertShotY,
        gameplayMode:
          saved.gameplayMode === "TABLE" || saved.gameplayMode === "FLICK" || saved.gameplayMode === "MITEAM"
            ? "REAL"
            : saved.gameplayMode,
        timeOfDay: matchLighting(saved.timeOfDay,saved.weather),
        matchLevel: saved.matchLevel,
        weather: saved.weather,
        graphicsPreset: saved.graphicsPreset,
        teamControl: this.teamControl,
        ringEnergy: saved.ringEnergy,
        ringPower: saved.ringPower,
        selectionColor: saved.selectionColor,
        selectionColorP2: saved.selectionColorP2,
        homeRingColor: saved.homeRingColor,
        awayRingColor: saved.awayRingColor,
        homeHudRing: saved.homeHudRing,
        awayHudRing: saved.awayHudRing,
        homeAllRings: saved.homeAllRings,
        awayAllRings: saved.awayAllRings,
        homeShowPortraits: saved.homeShowPortraits,
        awayShowPortraits: saved.awayShowPortraits,
        homePortraitOpacity: saved.homePortraitOpacity,
        awayPortraitOpacity: saved.awayPortraitOpacity,
        homePortraitScale: saved.homePortraitScale,
        awayPortraitScale: saved.awayPortraitScale,
        homePortraitUpright: saved.homePortraitUpright,
        awayPortraitUpright: saved.awayPortraitUpright,
        homeHidePlayers: saved.homeHidePlayers,
        awayHidePlayers: saved.awayHidePlayers,
        groundCounters: saved.groundCounters,
        ballGoldRing: saved.ballGoldRing,
        showPassTargetHighlight: saved.showPassTargetHighlight,
        homeKitChoice: this.localKits?.homeChoice ?? (userSide === "home" ? userKitChoice : "auto"),
        awayKitChoice: this.localKits?.awayChoice ?? (userSide === "away" ? userKitChoice : "auto"),
        miteam: this.save.data.miteam,
      },
      this.events,
    );
    if (this.local) this.match.enableLocal(this.local.options,{
      manualSwap:!!saved.manualSwap,userOwnRuns:!!saved.userOwnRuns,autoSubs:saved.autoSubs!==false,
      switchMode:saved.switchMode ?? "nearest",
    });
    this.match.camera.mode = "BROADCAST";
    this.match.camera.setViewMode(this.save.data.settings.viewMode ?? "WIDE");
    this.match.camera.trackMode = this.save.data.settings.trackMode ?? "DYNAMIC";
    this.match.camera.setCameraZoom(this.save.data.settings.cameraZoom);
    this.match.ball.setVisualScale(this.save.data.settings.ballScale ?? 1);
    this.attachHud();
    this.exposeMatch();
    if (autoplay) {
      this.simBannerPlayT = 0;
    }
    if (this.practice === "spot") {
      this.matchCard.hide();
      this.launchMatch();
      return;
    }
    this.match.showOpeningCrests();
    this.matchCard.show(this.match, "kickoff");
    // Whistle fires once on KICKOFF when play actually starts (not here — avoids a double blast).
  }

  private launchMatch(): void {
    if (!this.match) return;
    this.touch.mountFullscreen();
    this.matchCard.compact(this.match);
    this.appState = AppState.MATCH;
    this.simBannerPlayT = 0;
    this.syncSimulatorBanner(0);
    this.hud?.show();
    this.hud?.render(this.match, this.match.autoplay, this.save.data.settings);
    void this.audio.startStadiumAmbience();
    if (this.practice === "spot") {
      const spot = defaultSpotKick(this.match.userSide);
      this.match.setupSpotKick(spot.x, spot.z);
      return;
    }
    this.match.startPlay();
    this.syncPresentationSettings();
    this.presentation.kickoff(this.match);
    if (this.presentation.active) this.hideLiveOverlays();
  }

  private syncPresentationSettings() {
    if (!this.match) return;
    this.match.replaysEnabled = !!this.save.data.settings.replaysEnabled;
    this.match.broadcastEnabled = !!this.save.data.settings.broadcastEnabled;
  }

  private hideLiveOverlays() {
    this.input.keyboard.consumePresentationKeys();
    this.hud?.hide();
    this.matchCard.hide();
    this.touch.sync(false,false);
    const banner = this.ui.querySelector<HTMLElement>(".attract-banner");
    if (banner) banner.hidden = true;
  }

  private ensureSimulatorBanner(): HTMLElement {
    let banner = this.ui.querySelector(".attract-banner") as HTMLElement | null;
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "attract-banner";
      banner.hidden = true;
      this.ui.appendChild(banner);
    }
    renderMatchShortcuts(banner, this.input.keyboard.bindings, this.onscreenControls);
    return banner;
  }

  private restartSimulatorBanner(): void {
    const banner = this.ui.querySelector(".attract-banner") as HTMLElement | null;
    if (!banner || banner.hidden) return;
    banner.style.animation = "none";
    void banner.offsetWidth;
    banner.style.animation = "";
  }

  /** Show shortcuts only during unattended play, after the opening delay. */
  private syncSimulatorBanner(dt: number): void {
    const autoplay = !!this.match?.autoplay;
    const playing = this.appState === AppState.MATCH || this.appState === AppState.ATTRACT;
    if (this.mobile || !playing || !autoplay || !this.save.data.settings.notificationsEnabled || !this.save.data.settings.showMatchShortcuts) {
      const existing = this.ui.querySelector(".attract-banner") as HTMLElement | null;
      if (existing) existing.hidden = true;
      return;
    }
    this.simBannerPlayT += dt;
    const banner = this.ensureSimulatorBanner();
    const state = this.match!.state;
    const ceremonial =
      state === FootballState.HALF_TIME ||
      state === FootballState.FULL_TIME ||
      state === FootballState.GOAL_CELEBRATION;
    const cardUp = !this.matchCard.root.hidden && !this.matchCard.root.classList.contains("compact");
    const show =
      this.simBannerPlayT >= SIM_BANNER_DELAY_SECONDS && !ceremonial && !cardUp && !isRestartState(state);
    if (show) {
      if (banner.hidden) {
        banner.hidden = false;
        this.restartSimulatorBanner();
      }
    } else {
      banner.hidden = true;
    }
  }

  private syncMatchCard(): void {
    if (!this.match || this.appState === AppState.PRE_MATCH) return;
    const state = this.match.state;
    if (state === FootballState.GOAL_CELEBRATION) {
      this.matchCard.show(this.match, "goal");
      return;
    }
    if (state === FootballState.HALF_TIME) {
      this.matchCard.show(this.match, "half");
      return;
    }
    if (state === FootballState.FULL_TIME) {
      this.matchCard.show(this.match, "full");
      return;
    }
    this.matchCard.compact(this.match);
  }

  private clearMatch(): void {
    this.presentation.reset();
    this.matchCard.hide();
    this.unitLines.dispose(this.scene);
    this.match?.dispose();
    this.match = null;
    this.soccer?.dispose();
    this.soccer = null;
    this.tableMatch?.dispose();
    this.tableMatch = null;
    this.flickMatch?.dispose();
    this.flickMatch = null;
    this.flickSides = undefined;
    this.hud?.dispose();
    this.hud = null;
    this.clearWorld();
  }

  private unitLineSettings(): UnitLineSettings {
    const s = this.save.data.settings;
    return {
      home: {
        showDef: s.homeShowDefLine,
        showMid: s.homeShowMidLine,
        showAtt: s.homeShowAttLine,
        defColor: s.homeDefLineColor,
        midColor: s.homeMidLineColor,
        attColor: s.homeAttLineColor,
      },
      away: {
        showDef: s.awayShowDefLine,
        showMid: s.awayShowMidLine,
        showAtt: s.awayShowAttLine,
        defColor: s.awayDefLineColor,
        midColor: s.awayMidLineColor,
        attColor: s.awayAttLineColor,
      },
    };
  }

  private toggleMatchPortraits(side: "home" | "away"): void {
    const s = this.save.data.settings;
    if (side === "home") {
      s.homeShowPortraits = !s.homeShowPortraits;
      if (this.match) this.match.homeShowPortraits = s.homeShowPortraits;
    } else {
      s.awayShowPortraits = !s.awayShowPortraits;
      if (this.match) this.match.awayShowPortraits = s.awayShowPortraits;
    }
    this.save.save();
  }

  private toggleMatchPlayers(side: "home" | "away"): void {
    const s = this.save.data.settings;
    if (side === "home") {
      s.homeHidePlayers = !s.homeHidePlayers;
      if (this.match) this.match.homeHidePlayers = s.homeHidePlayers;
    } else {
      s.awayHidePlayers = !s.awayHidePlayers;
      if (this.match) this.match.awayHidePlayers = s.awayHidePlayers;
    }
    this.save.save();
  }

  private quitMatch(): void {
    this.pause.hide();
    this.goMenu();
  }

  private dismissOverlay(): boolean {
    if (this.pauseFormationOpen) {
      this.closePauseFormation(false);
      return true;
    }
    if (this.appState === AppState.MAIN_MENU && this.menu.panel !== "menu") {
      this.settings.hide();
      this.menu.setPanel("menu", true);
      this.paintMainMenu();
      return true;
    }
    if (this.settings.isOpen) {
      this.settings.hide();
      if (this.match) {
        this.enterPausedState();
        this.match.enterPause();
        this.renderPause();
      } else {
        this.goMenu();
      }
      return true;
    }
    if (this.simLab.isOpen) {
      this.simLab.hide();
      this.goMenu();
      return true;
    }
    if (
      this.appState === AppState.CHARACTER_SELECT ||
      this.appState === AppState.TEAM_EDITOR ||
      this.appState === AppState.PLAYER_DATABASE ||
      this.appState === AppState.FIXTURE_EDITOR ||
      this.appState === AppState.LEAGUE ||
      this.appState === AppState.SETTINGS
    ) {
      this.goMenu();
      return true;
    }
    return false;
  }

  // Shared by Escape, touch, controllers and direct formation access in every mode.
  private enterPausedState(): void {
    this.appState = AppState.PAUSED;
    this.audio.pauseStadiumAmbience();
  }

  private pauseLiveMatch(fromRadar = false): void {
    if (this.appState !== AppState.MATCH || !this.match) return;
    this.enterPausedState();
    this.match.enterPause();
    this.pause.reset();
    this.renderPause();
    if (fromRadar) this.openPauseFormation("radar");
  }

  private renderPause(): void {
    if (this.presentation?.active) {
      this.input.keyboard.consumePresentationKeys();
      this.presentation.reset();
    }
    this.syncSimulatorBanner(0);
    this.touch.setTapContext(null);
    this.touch.sync(false, false);
    this.pause.notificationsEnabled = this.save.data.settings.notificationsEnabled;
    this.pause.onscreenControls = this.onscreenControls;
    this.pause.audioEnabled = this.save.data.settings.audioEnabled !== false;
    this.matchCard.hide();
    this.hud?.hide();
    if (this.soccer) this.soccer.hud.hidden=true;
    this.tableMatch?.hud.hide();
    this.flickMatch?.hud.hide();
    if (this.match && !this.local) this.match.autoSubs = this.save.data.settings.autoSubs !== false;
    if (this.match && !this.local) this.match.manualSwap = !!this.save.data.settings.manualSwap;
    if (this.match && !this.local) this.match.userOwnRuns = !!this.save.data.settings.userOwnRuns;
    this.syncPresentationSettings();
    this.pause.menuTitle = this.save.data.settings.menuTitle;
    this.pause.render(this.match, this.flickMatch?.config, this.tableMatch?.config, this.soccer?.engine);
  }

  private handlePauseAction(action: string, _btn?: HTMLElement): void {
    if (action === "resume") this.resumeMatch();
    else if (action === "quit") this.quitMatch();
    else if (action === "audio") this.togglePauseAudio();
    else if (this.soccer && action === "soccerRestart") this.soccer.onRematch?.();
    else if (this.soccer && action === "soccerWalls") {
      const engine=this.soccer.engine;
      engine.walls=!engine.walls;
      this.save.data.settings.soccerWalls=engine.walls;
      this.save.save();
      this.renderPause();
    }
    else if (this.tableMatch && action === "resetRods") {
      const cfg=this.tableMatch.config;
      cfg.resetRods=!cfg.resetRods;
      this.save.data.settings.tableResetRods=cfg.resetRods;
      this.save.save();
      this.renderPause();
    }
    else if (this.tableMatch && action === "autoRod") {
      const config = this.tableMatch.config;
      config.autoRod = !config.autoRod;
      this.save.data.settings.tableAutoRod = config.autoRod;
      this.save.save();
      this.renderPause();
    }
    else if (this.flickMatch && (action === "walls" || action === "disallowWallGoals" || action === "guide")) {
      const cfg = this.flickMatch.config;
      cfg[action] = !cfg[action];
      const settings = this.save.data.settings;
      settings.flickWalls = cfg.walls;
      settings.flickDisallowWallGoals = cfg.disallowWallGoals;
      settings.flickGuide = cfg.guide;
      if (action==="walls") settings.flickWallsChosen=true;
      this.save.save();
      this.renderPause();
    }
    else if (this.match && action === "groundCounters") {
      const enabled = !(this.match.homeShowPortraits && this.match.awayShowPortraits);
      const counters = {homeShowPortraits:enabled, awayShowPortraits:enabled, groundCounters:enabled};
      Object.assign(this.match,counters);
      Object.assign(this.save.data.settings,counters);
      this.save.save();
      this.renderPause();
    }
    else if (this.match && (action === "autoSubs" || action === "manualSwap" || action === "userOwnRuns" || action === "replaysEnabled" || action === "broadcastEnabled" || action === "showPassTargetHighlight" ||
      action === "homeHudRing" || action === "awayHudRing" || action === "ballGoldRing")) {
      const enabled = !this.match[action];
      this.match[action] = enabled;
      this.save.data.settings[action] = enabled;
      this.save.save();
      this.renderPause();
    } else if (action === "onscreen" || action === "notifications") {
      const settings = this.save.data.settings;
      if (action === "onscreen") settings.onscreenControls = !this.onscreenControls;
      else settings.notificationsEnabled = !settings.notificationsEnabled;
      this.save.save();
      this.renderPause();
    } else if (action === "settings") this.openSettings();
    else if (action === "formation") {
      this.openPauseFormation();
    } else if (action === "back") {
      this.pause.back();
      this.renderPause();
    }
  }

  private pauseFormationSideConfig(side: "home" | "away"): FormationSideConfig {
    const match = this.match!;
    const team = side === "home" ? match.home : match.away;
    const tactics = this.save.data.teamTactics[team.record.id];
    const available = team.availableRoster();
    const byId = new Map(available.map((s) => [s.player.id, s]));
    const planned = match.plannedStarters(side);
    const starters = planned.map(row=>byId.get(row.playerId)!);
    return {
      teamName: team.record.name,
      starters,
      teamColor: team.record.primaryColor,
      formation: team.lineup.formation,
      formationSelection: tactics?.selection ?? team.lineup.formation,
      // Exclude already-subbed-off players so they cannot be dragged back on.
      roster: available,
      starterSlots: planned.map(row=>row.slot),
      secondaryColor: team.record.secondaryColor,
      team: { ...team.record, defaultKit: team.kit },
      playStyle: team.lineup.playStyle ?? null,
      slotOffsets: team.lineup.starters
        .filter((row) => row.offsetX || row.offsetZ)
        .map((row) => ({ slot: row.slot, dx: row.offsetX ?? 0, dz: row.offsetZ ?? 0 })),
      userTactics: tactics?.user ?? null,
      pauseSubsRemaining: match.subsRemaining(side) + match.pendingCount(side),
      liveStarterIds: team.players.map(p=>p.id),
    };
  }

  private applyInfoOverlaysSetting(): void {
    const on = this.save.data.settings.formationOverlays === true;
    setInfoOverlaysEnabled(on);
    this.chars.showOverlays = on;
  }

  private openPauseFormation(origin: "pause" | "radar" = "pause"): void {
    if (this.soccer && this.pendingFixture) {
      const f=this.pendingFixture, side=this.pauseSide ?? this.soccer.engine.user;
      this.pauseFormationOpen=origin;
      this.pause.hide();
      this.chars.setTabletopMode(null);
      this.chars.setContext("pause");
      this.chars.setDualFormationSides({
        home:this.formationSideConfig(f.homeTeamId,f.homeLineupId),
        away:this.formationSideConfig(f.awayTeamId,f.awayLineupId),
      },side,{purpose:"match",userMatchTeam:this.db.getTeam(side==="home"?f.homeTeamId:f.awayTeamId),userIsAwaySide:side==="away"});
      this.chars.setControlMode("TEAM");
      this.chars.render();
      return;
    }
    if (this.flickMatch && this.flickSides) {
      this.pauseFormationOpen=origin;
      this.pause.hide();
      this.flickMatch.hud.hide();
      this.applyInfoOverlaysSetting();
      this.chars.setTabletopMode(null);
      this.chars.setContext("pause");
      const side=this.flickMatch.config.humanSide;
      this.chars.setDualFormationSides(this.flickSides,side,{purpose:"match",
        userMatchTeam:this.flickMatch.hud[side].record,userIsAwaySide:side==="away"});
      this.chars.setControlMode("TEAM");
      this.chars.render();
      return;
    }
    if (this.tableMatch) {
      this.pauseFormationOpen=origin;
      this.pause.hide();
      this.tableMatch.hud.hide();
      this.tableMatch.openFormation(apply=>this.closePauseFormation(apply));
      return;
    }
    if (!this.match) return;
    const team = this.pauseSide ? this.match[this.pauseSide] : this.match.userTeam();
    this.applyInfoOverlaysSetting();
    this.charTeamId = team.record.id;
    const active: FormationSide = team.side;
    this.chars.setContext("pause", { subsRemaining: this.match.subsRemaining(team.side) });
    this.chars.setDualFormationSides(
      {
        home: this.pauseFormationSideConfig("home"),
        away: this.pauseFormationSideConfig("away"),
      },
      active,
      {
        purpose: "match",
        userMatchTeam: team.record,
        userIsAwaySide: team.side === "away",
      },
    );
    this.chars.setControlMode("TEAM");
    this.pause.hide();
    this.hud?.hide();
    this.chars.render();
    this.pauseFormationOpen = origin;
  }

  private closePauseFormation(apply: boolean): void {
    if (!this.pauseFormationOpen) return;
    this.tableMatch?.closeFormation(apply);
    if (apply && this.soccer && this.pendingFixture) {
      const edits=this.chars.getEditedLineups(true);
      for (const side of ["home","away"] as const) {
        const edit=edits[side];
        if (!edit) continue;
        const id=side==="home"?this.pendingFixture.homeTeamId:this.pendingFixture.awayTeamId;
        this.writeLineupEdit(id,undefined,edit);
        this.soccer.changeLineup(side,edit);
      }
    }
    if (apply && this.flickMatch && this.flickSides) {
      const edits=this.chars.getEditedLineups(true);
      for (const side of ["home","away"] as const) {
        const edit=edits[side];
        if (!edit) continue;
        const config=this.flickSides[side];
        const squad=config.roster ?? config.starters;
        config.formation=edit.formation;
        config.formationSelection=edit.selection;
        config.starters=edit.starters.map((slot,i)=>squad.find(p=>p.player.id===slot.playerId) ?? config.starters[i]);
        config.starterSlots=edit.starters.map(s=>s.slot);
        config.slotOffsets=edit.starters.map(s=>({slot:s.slot,dx:s.offsetX ?? 0,dz:s.offsetZ ?? 0}));
        config.userTactics=edit.userTactics;
        this.flickMatch.setFormation(side,config);
      }
    }
    if (apply && this.match) {
      const edits = this.chars.getEditedLineups(true);
      for (const side of ["home","away"] as const) {
        const edit = edits[side];
        if (!edit) continue;
        const result = this.match.applyTacticalEdit(edit,side);
        if (result.rejection) {
          const note = this.chars.root.querySelector(".pause-form-note");
          if (note) note.textContent = result.rejection;
          return;
        }
        const team = this.match[side];
        this.writeLineupEdit(team.record.id,team.lineup.id,edit);
      }
    }
    if (this.pauseFormationOpen === "radar") {
      this.resumeMatch();
      return;
    }
    if (!this.tableMatch) {
      this.chars.setContext("select");
      this.chars.hide();
    }
    this.pauseFormationOpen = false;
    this.renderPause();
  }

  private togglePauseAudio(): void {
    const next = !(this.save.data.settings.audioEnabled !== false);
    this.save.data.settings.audioEnabled = next;
    this.save.save();
    this.audio.setEnabled(next);
    this.renderPause();
  }

  private resumeMatch(): void {
    if (this.pauseFormationOpen) {
      if (!this.tableMatch) {
        this.chars.setContext("select");
        this.chars.hide();
      }
      this.pauseFormationOpen = false;
    }
    this.pause.reset();
    this.pause.hide();
    this.settings.hide();
    this.hud?.show();
    this.appState = AppState.MATCH;
    if (this.match) this.match.leavePause();
    if (this.soccer) this.soccer.hud.hidden=false;
    this.syncPresentationSettings();
    if (this.tableMatch) {
      this.tableMatch.paused = false;
      this.tableMatch.hud.show();
    }
    if (this.flickMatch) {
      this.flickMatch.paused = false;
      this.flickMatch.hud.show();
    }
    void this.audio.resumeStadiumAmbience();
  }

  private update = (dt: number): void => {
    const stadium = this.match?.stadium ?? this.tableMatch?.stadium ?? this.flickMatch?.stadium ?? this.soccer?.stadium;
    if (stadium) stadium.openBirdView = !!this.save.data.settings.openBirdView;
    const live = this.appState === AppState.MATCH ? this.match : null;
    if (this.local && this.soccer?.engine.phase!=="full" && (this.appState===AppState.MATCH || this.appState===AppState.PRE_MATCH)
        && this.localGate(dt,live?.state===FootballState.FULL_TIME && !this.presentation.active)) return;
    if (live && this.presentation.active) {
      const pair=this.local?.poll(dt);
      const input = pair?.p1 ?? this.input.update(dt);
      input.pause ||= !!pair?.p2.pause;
      input.skip ||= !!pair && (pair.p1.pass || pair.p2.skip || pair.p2.pass);
      this.presentation.tick(dt, input.skip || input.pause);
      if (!this.presentation.active) {
        this.input.keyboard.consumePresentationKeys();
        this.local?.consumePresentationKeys();
        this.input.lastInputAt = performance.now();
        this.hud?.show();
        this.syncMatchCard();
        if (input.pause) this.pauseLiveMatch();
      }
      return;
    }
    if (live && !this.local) live.autoSubs = this.save.data.settings.autoSubs !== false;
    if (live && !this.local) live.manualSwap = !!this.save.data.settings.manualSwap;
    if (live && !this.local) live.userOwnRuns = !!this.save.data.settings.userOwnRuns;
    if (live && !this.local) live.switchMode = this.save.data.settings.switchMode ?? "nearest";
    this.touch.setTapContext(live?.state === FootballState.GOAL_CELEBRATION ? "goal" :
      live?.canSkipCollection ? "collection" : null);
    const soccer = this.appState === AppState.MATCH ? this.soccer?.engine : null;
    const touchControls=this.local ? this.local.options.devices==="touch" : this.onscreenControls;
    if (soccer) this.touch.sync(soccer.phase!=="full",!soccer.attacking,!soccer.control.automatic,
      !touchControls,touchControls || this.touchDevice,null,soccer.duel?"duel":"play");
    else this.touch.sync(!!live && live.state !== FootballState.FULL_TIME &&
      live.state !== FootballState.HALF_TIME &&
      (live.state !== FootballState.GOAL_CELEBRATION || live.userCelebration),
      !!live && (live.state === FootballState.KICK_OFF ? live.kickoffSide :
        live.restartSide ?? live.ball.lastTouchSide) !== (live.firstSide ?? live.userSide),
      !!live && !live.autoplay, !touchControls, touchControls || this.touchDevice,
      live?.state === FootballState.PLAYING && !live.autoplay && live.possessing === live.controlled && !live.coop?.p2Leads &&
        !live.controlled.isGK && !live.controlled.sliding && !live.controlled.slideRecoverTimer ? live.controlled : null);
    const pair=this.local?.poll(dt,this.touch,!!live?.canSkipCollection);
    const intent = pair?.p1 ?? this.input.update(dt, this.touch, !!this.match?.canSkipCollection &&
      (this.appState === AppState.MATCH || this.appState === AppState.ATTRACT));
    if (pair && this.local) {
      if (pair.p1.pause || pair.p2.pause) this.pauseSide=pair.p2.pause && !this.local.options.coop ? opposite(this.local.options.firstSide) : this.local.options.firstSide;
      intent.pause ||= pair.p2.pause;
      if (!live && !soccer) {
        intent.moveZ ||= pair.p2.moveZ;
        intent.pass ||= pair.p2.pass;
        intent.skip ||= pair.p2.skip;
      }
    }
    this.menuNav = Math.max(0, this.menuNav - dt);
    if (this.escapeClosedOverlay) {
      this.escapeClosedOverlay = false;
      intent.pause = false;
    }
    if (intent.pause && this.dismissOverlay()) return;

    if (this.appState === AppState.MAIN_MENU) {
      this.camera.preMatch(performance.now() / 1000);
      this.menuStadium?.update(dt, this.camera.camera.position);
      const listed = this.listedFixture();
      this.menu.setKickOffCountdown(kickOffRemainingSeconds(listed.date, listed.time || DEFAULT_KICK_OFF_TIME));
      if (this.menu.panel !== "menu") {
        // Sub-panels (league / options / etc.) pause the simulator idle clock.
        this.resetMenuIdleTimer();
        this.menu.updateScores(null);
      } else {
        this.handleMenuNav(intent.moveZ, () => {
          this.resetMenuIdleTimer();
          this.menu.move(intent.moveZ < 0 ? -1 : 1);
        });
        if (intent.pass || intent.skip) this.menuAction(this.menu.currentId());
        if (this.appState !== AppState.MAIN_MENU || this.menu.panel !== "menu") return;
        const left = Math.max(0, (this.menuSimAt - performance.now()) / 1000);
        this.menu.updateScores(left);
        this.menu.attract = left < 8;
        if (left <= 0) this.menuAction("sim");
      }
    }

    if (this.appState === AppState.CHARACTER_SELECT) {
      if (this.kitPreview.editing) {
        this.input.lastInputAt = performance.now();
        this.kitPreview.tick(dt);
        return;
      }
      this.input.lastInputAt = performance.now();
      if (this.miteam.root.classList.contains("open")) {
        if (intent.pause) this.goMenu();
      } else {
        this.handleMenuNav(intent.moveX + intent.moveZ, () => {
          this.chars.move(intent.moveX + intent.moveZ > 0 ? 1 : -1);
          this.chars.render();
          this.refreshCharacterPreview();
        });
        if (intent.pass || intent.skip) this.beginPreMatch();
        if (intent.pause) this.goMenu();
        if (this.chars.controlMode === "KIT") this.kitPreview.tick(dt);
        else if (this.preview) this.preview.rotation.y += dt * 0.6;
      }
    }

    if (this.appState === AppState.PRE_MATCH && this.match) {
      this.preMatchT += dt;
      this.camera.preMatch(this.preMatchT);
      this.match.stadium.update(dt, this.camera.camera.position);
      this.unitLines.update(this.scene, this.match, this.unitLineSettings());
      if (this.practice === "spot") {
        this.launchMatch();
        return;
      }
      if (this.preMatchT > PRE_MATCH_CARD_SECONDS || intent.skip || intent.anyGameplay) this.launchMatch();
    }

    if (soccer && this.soccer) {
      if (pair && soccer.phase==="full" && (intent.pass || pair.p2.pass)) {
        this.soccer.onRematch?.();
        return;
      }
      if (intent.pause) {
        this.enterPausedState();
        this.pause.reset();
        this.renderPause();
      } else {
        this.soccer.update(dt,intent,pair?.p2);
        if (soccer.phase==="full" && soccer.control.enabled && (this.attractHold+=dt)>AUTOPLAY_NEXT_MATCH_HOLD)
          this.returnToMenuAfterSimulator();
      }
      return;
    }

    const tabletop = this.flickMatch ?? this.tableMatch;
    if (this.appState === AppState.MATCH && tabletop) {
      const { pauseRequested } = tabletop.update(dt);
      if (pauseRequested || intent.pause) {
        this.enterPausedState();
        tabletop.paused = true;
        this.pause.reset();
        this.renderPause();
      } else {
        this.tickSimulatorExit(dt);
      }
      return;
    }

    if (this.appState === AppState.MATCH && this.match) {
      if (intent.pause) {
        this.pauseLiveMatch();
        return;
      }
      if (this.match.startedInSimulation) {
        this.match.updateWatchControl(dt, intent);
      } else if (this.match.autoplay && takesOverSimulation(intent)) {
        this.match.autoplay = false;
        if (this.match.state === FootballState.AUTOPLAY) this.match.state = FootballState.PLAYING;
        void this.audio.retryStadiumIfNeeded();
      } else if (!this.local && !this.match.userCelebration && !this.match.autoplay &&
          !(this.match.state === FootballState.KICK_OFF && this.match.kickoffSide === this.match.userSide) &&
          this.input.idleSeconds() > AUTOPLAY_IDLE_SECONDS) {
        this.match.autoplay = true;
      }
      if (intent.anyGameplay) void this.audio.retryStadiumIfNeeded();
      const previous = this.match.state;
      if (pair && this.local?.options.coop) this.match.updateCoop(dt,pair.p1,pair.p2);
      else if (pair) this.match.updateVersus(dt,pair.home,pair.away);
      else this.match.update(dt, intent);
      this.presentation.afterUpdate(this.match, previous, dt);
      if (this.presentation.active) {
        this.hideLiveOverlays();
        return;
      }
      this.updateCrowdAudio(this.match,dt);
      this.match.showPassDebug = this.save.data.settings.debug;
      decisionTelemetry.configure({
        enabled: !!(this.save.data.settings.debug && this.save.data.settings.aiAnalysisTelemetry),
        matchId: "live-match",
      });
      if (intent.cycleView || intent.cycleTrack) {
        this.save.data.settings.viewMode = this.match.camera.viewMode;
        this.save.data.settings.trackMode = this.match.camera.trackMode;
        this.save.save();
      }
      if (intent.zoomIn || intent.zoomOut || intent.zoomDelta) {
        this.save.data.settings.cameraZoom = this.match.camera.getCameraZoom();
      }
      if (intent.toggleHomePortraits) this.toggleMatchPortraits("home");
      if (intent.toggleAwayPortraits) this.toggleMatchPortraits("away");
      if (intent.toggleHomePlayers) this.toggleMatchPlayers("home");
      if (intent.toggleAwayPlayers) this.toggleMatchPlayers("away");
      this.hud?.render(this.match, this.match.autoplay, this.save.data.settings);
      this.syncMatchCard();
      this.syncSimulatorBanner(dt);
      this.debug.enabled = this.save.data.settings.debug;
      this.debug.render(this.match, this.renderer.info.render, this.renderBudget.ratio);
      this.formDebug.update(this.scene, this.match, this.save.data.settings.formationDebug);
      this.unitLines.update(this.scene, this.match, this.unitLineSettings());
      this.tickSimulatorExit(dt);
    }

    if (this.appState === AppState.PAUSED) {
      if (this.pauseFormationOpen) {
        if (intent.pause) this.closePauseFormation(false);
      } else {
        this.handleMenuNav(intent.moveZ, () => {
          this.pause.move(intent.moveZ < 0 ? -1 : 1);
          this.renderPause();
        });
        if (intent.pass || intent.skip) {
          const item = this.pause.current();
          this.handlePauseAction(item.action);
        }
        if (intent.pause) {
          if (this.pause.back()) this.renderPause();
          else this.resumeMatch();
        }
      }
    }

    if (this.appState === AppState.ATTRACT && this.match) {
      if (takesOverSimulation(intent) || intent.pause || intent.skip) {
        this.goMenu();
        return;
      }
      this.match.autoplay = true;
      this.match.update(dt, intent);
      this.updateCrowdAudio(this.match,dt);
      this.hud?.render(this.match, true, this.save.data.settings);
      this.syncMatchCard();
      this.syncSimulatorBanner(dt);
      this.debug.enabled = this.save.data.settings.debug;
      this.debug.render(this.match, this.renderer.info.render, this.renderBudget.ratio);
      this.formDebug.update(this.scene, this.match, this.save.data.settings.formationDebug);
      this.unitLines.update(this.scene, this.match, this.unitLineSettings());
      this.tickSimulatorExit(dt);
    }
  };

  private startAttract(): void {
    this.startSimulator();
  }

  private startSimulator(): void {
    this.practice = "none";
    this.leagueFixtureId = null;
    const mode = this.save.data.settings.gameplayMode;
    if (mode === "ARCADE") {
      this.audio.prepareStadiumAmbience();
      this.beginSoccer(this.atMenuVenue(this.db.randomSimulatorFixture(clampMatchDuration(this.save.data.settings.matchDuration))),true);
      return;
    }
    if (mode === "TABLE" || mode === "FLICK") {
      // Simulator takeover uses the same selected club and venue as Play Next.
      this.pendingFixture=this.listedFixture();
      this.audio.prepareStadiumAmbience();
      this.attractHold = 0;
      this.simBannerPlayT = 0;
      this.launchTableOrFlick(this.pendingFixture ?? undefined, true);
      return;
    }
    // Arm bed in this call stack when Simulator was clicked; idle auto-start falls back to muted.
    this.audio.prepareStadiumAmbience();
    this.menu.hide();
    this.clearWorld();
    this.attractHold = 0;
    this.simBannerPlayT = 0;
    this.preMatchT = 0;
    this.appState = AppState.PRE_MATCH;
    this.spawnAutoplayMatch();
    if (this.match) {
      this.match.showOpeningCrests();
      this.matchCard.show(this.match, "kickoff");
    }
  }

  /** After FT, return to the main menu so the 60s idle countdown can start another sim. */
  private tickSimulatorExit(dt: number): void {
    const m = this.match;
    const tabletop = this.flickMatch ?? this.tableMatch;
    const finishedSimulation = tabletop
      ? tabletop.phase === "over" && tabletop.control.enabled
      : m?.state === FootballState.FULL_TIME && (this.fixtureSim || m.startedInSimulation || m.autoplay);
    if (!finishedSimulation) {
      this.attractHold = 0;
      return;
    }
    this.attractHold += dt;
    if (this.attractHold >= AUTOPLAY_NEXT_MATCH_HOLD) this.returnToMenuAfterSimulator();
  }

  private returnToMenuAfterSimulator(): void {
    this.attractHold = 0;
    this.simBannerPlayT = 0;
    this.goMenu();
  }

  private updateCrowdAudio(match:Match, dt:number): void {
    if (match.state!==FootballState.PLAYING && match.state!==FootballState.AUTOPLAY) return;
    const carrier=match.possessing;
    this.audio.updateCrowd(dt, !!carrier && !carrier.isGK && carrier.distTo(carrier.oppGoalX(),0)<24);
  }

  private spawnAutoplayMatch(): void {
    const saved = this.save.data.settings;
    const fixture = this.atMenuVenue(this.db.randomSimulatorFixture(clampMatchDuration(saved.matchDuration)));
    fixture.time = DEFAULT_KICK_OFF_TIME;
    this.match = new Match(
      this.scene,
      this.camera,
      this.db,
      {
        fixture,
        userSide: saved.simulationSide ?? "home",
        autoplay: true,
        gameplayMode:
          saved.gameplayMode === "TABLE" || saved.gameplayMode === "FLICK" || saved.gameplayMode === "MITEAM"
            ? "REAL"
            : saved.gameplayMode,
        timeOfDay: matchLighting(saved.timeOfDay,saved.weather),
        matchLevel: saved.matchLevel,
        weather: saved.weather ?? fixture.weather,
        graphicsPreset: saved.graphicsPreset,
        ringEnergy: saved.ringEnergy,
        ringPower: saved.ringPower,
        selectionColor: saved.selectionColor,
        selectionColorP2: saved.selectionColorP2,
        homeRingColor: saved.homeRingColor,
        awayRingColor: saved.awayRingColor,
        homeHudRing: saved.homeHudRing,
        awayHudRing: saved.awayHudRing,
        homeAllRings: saved.homeAllRings,
        awayAllRings: saved.awayAllRings,
        homeShowPortraits: saved.homeShowPortraits,
        awayShowPortraits: saved.awayShowPortraits,
        homePortraitOpacity: saved.homePortraitOpacity,
        awayPortraitOpacity: saved.awayPortraitOpacity,
        homePortraitScale: saved.homePortraitScale,
        awayPortraitScale: saved.awayPortraitScale,
        homePortraitUpright: saved.homePortraitUpright,
        awayPortraitUpright: saved.awayPortraitUpright,
        homeHidePlayers: saved.homeHidePlayers,
        awayHidePlayers: saved.awayHidePlayers,
        groundCounters: saved.groundCounters,
        ballGoldRing: saved.ballGoldRing,
        showPassTargetHighlight: saved.showPassTargetHighlight,
      },
      this.events,
    );
    this.match.camera.setViewMode(this.save.data.settings.viewMode ?? "WIDE");
    this.match.camera.trackMode = this.save.data.settings.trackMode ?? "DYNAMIC";
    this.match.camera.setCameraZoom(this.save.data.settings.cameraZoom);
    this.match.ball.setVisualScale(this.save.data.settings.ballScale ?? 1);
    this.attachHud();
    this.exposeMatch();
  }

  private exposeMatch(): void {
    (window as unknown as { argyleMatch: Match | null }).argyleMatch = this.match;
  }

  private onPitchPointer = (e: PointerEvent): void => {
    if (this.appState !== AppState.MATCH || this.practice !== "spot" || !this.match) return;
    if ((e.target as HTMLElement).closest("button, .spot-hud")) return;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera.camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return;
    if (Math.abs(hit.x) > HALF_LENGTH + 2 || Math.abs(hit.z) > HALF_WIDTH + 2) return;
    this.match.setupSpotKick(hit.x, hit.z);
  };

  private handleMenuNav(axis: number, fn: () => void): void {
    if (Math.abs(axis) > 0.5 && this.menuNav <= 0) {
      fn();
      this.menuNav = 0.22;
      this.audio.ui();
    }
  }

  private ai = (dt: number): void => {
    void dt;
  };

  private render = (alpha: number, now: number): void => {
    this.debug.frames.sample(now);
    const playing=(this.appState===AppState.MATCH || this.appState===AppState.ATTRACT) &&
      !!(this.match || this.soccer) && !document.hidden;
    const ratio=this.renderBudget.sample(now,playing);
    if(ratio!==undefined) this.renderer.setPixelRatio(ratio);
    if (this.match && (this.appState === AppState.MATCH || this.appState === AppState.ATTRACT || this.appState === AppState.PRE_MATCH)) {
      if (this.appState !== AppState.PRE_MATCH) this.match.poseFrame(alpha);
    }
    const exposure = this.soccer?.env.exposure ?? this.match?.env.exposure ?? this.flickMatch?.env.exposure ?? this.tableMatch?.env.exposure ?? this.menuEnvironment().exposure;
    if (exposure !== this.lastExposure) {
      this.lastExposure = exposure;
      this.renderer.toneMappingExposure = exposure;
    }
    if (this.match) {
      const wide = this.camera.viewMode === "WIDE" && !this.presentation.active &&
        (this.match.state === FootballState.PLAYING || this.match.state === FootballState.AUTOPLAY);
      this.match.ball.updateWideContrast(this.camera.camera, innerHeight, wide);
    }
    if (this.match && this.appState === AppState.MATCH && this.presentation.active) {
      const match = this.match;
      this.presentation.draw(match, camera => {
        match.stadium.syncRoofVisibility(camera.position);
        this.renderer.render(this.scene,camera);
      });
      return;
    }
    const cam = this.soccer ? this.soccer.camera : this.flickMatch
      ? this.flickMatch.camera.camera
      : this.tableMatch
        ? this.tableMatch.camera.camera
        : this.camera.camera;
    // Visibility must follow the interpolated camera, including replays and the menu.
    const stadium = this.match?.stadium ?? this.menuStadium;
    const overhead = !!this.match && this.appState !== AppState.PRE_MATCH && this.camera.overhead;
    stadium?.syncRoofVisibility(cam.position, overhead, overhead && stadium.openBirdView);
    this.renderer.render(this.scene, cam);
  };

  private resize = (): void => {
    const ratio=renderRatio(this.save.data.settings.graphicsPreset,innerWidth,innerHeight,devicePixelRatio);
    this.renderer.setPixelRatio(this.renderBudget.reset(ratio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.setAspect(innerWidth / innerHeight);
    this.soccer?.setAspect(innerWidth / innerHeight);
    this.tableMatch?.setAspect(innerWidth / innerHeight);
    this.flickMatch?.setAspect(innerWidth / innerHeight);
  };
}
