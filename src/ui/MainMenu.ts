import { shortEraName } from "../data/classicTeams/era";
import { matchOptionLabel } from "./MatchOptionLabel";
import { MenuDialDrag } from "./MenuDialDrag";
import { fitGameTitle, setGameTitle } from "./GameTitle";
import type { StadiumRecord, TeamRecord, FixtureRecord, EnglishLeague } from "../data/schema";
import { clampWeatherForTime, weatherChoicesAt, LIGHTING_CHOICES, type LightingChoice, type WeatherChoice } from "../football/environment/Environment";
import { MATCH_LEVELS, type MatchLevel, type GameplayMode } from "../football/gameplay/GameplayTuning";
import type { GameDatabase } from "../core/Database";
import { DEFAULT_KICK_OFF_TIME, HALF_LENGTH_CHOICES, formatKickCountdown, kickOffRemainingSeconds, type KickCountdownPhase } from "../football/constants";
import { todayIso } from "../data/leagueSchedule";
import { leagueForTeam } from "../football/league/Standings";
import {
  PREDICTION_SCORE_MAX,
  autoSelectPredictionFixtures,
  clampPredictionViewWeek,
  clampScore,
  ensurePredictionWeek,
  predictionFixtureIdSet,
  predictionWeekStart,
  setAdminPredictionFixtures,
  shiftPredictionWeek,
  updatePredictionPick,
  type PredictionsState,
} from "../football/predictions/Predictions";
import { OPTIONS_SECTIONS, type OptionsSection } from "./Settings";
import { leaguePanelHtml } from "./LeagueTable";
import { fixturePanelHtml, resolveFixtureDate, stepFixtureDate } from "./FixtureList";
import { predictionsPanelHtml, type PredictionsViewMode } from "./PredictionsPanel";
import {
  buildMenuTeamOptions,
  erasForClub,
  findTeamOption,
  MENU_TEAM_GROUP_LABEL,
  MENU_TEAM_GROUPS,
  oppositionRollIndex,
  oppositionRollLabel,
  oppositionRollOptions,
  uniqueClubsInGroup,
  type MenuTeamGroup,
  type MenuTeamOption,
} from "./menuTeamSelect";
import { teamBadgeHtml } from "./Portrait";

export type MenuPanel = "menu" | "league" | "fixtures" | "database" | "predictions" | "options";

export type MenuPlayMode = GameplayMode | "LEAGUE";

export interface MainMenuView {
  menuTitle?: string;
  timeOfDay: LightingChoice;
  weather?: WeatherChoice;
  gameplayMode: GameplayMode;
  playMode: MenuPlayMode;
  /** Only show LEAGUE once the user has career matches saved. */
  showLeague: boolean;
  kickOffTime: string;
  matchDuration: number;
  level?: MatchLevel | "EXPERT";
  /** User club kit on the Team Select dial — HOME or AWAY (default HOME). */
  kitChoice: "home" | "away";
}

export class MainMenu {
  readonly root: HTMLElement;
  private readonly rolls: MenuDialDrag;
  selected = 0;
  attract = false;
  countdown = 60;
  timeOfDay: LightingChoice = "RANDOM";
  gameplayMode: GameplayMode = "REAL";
  kickOffTime = DEFAULT_KICK_OFF_TIME;
  matchDuration = 600;
  private level: MatchLevel | "EXPERT" = "NORMAL";
  onLevel: ((level: MatchLevel | "EXPERT") => void) | null = null;
  /** Team Select kit dial — HOME or AWAY only. */
  kitChoice: "home" | "away" = "home";
  panel: MenuPanel = "menu";
  /** Remembers League vs Fixtures when reopening the combined menu entry. */
  leagueFixturesTab: "league" | "fixtures" = "league";
  /** null = Options hub (section buttons); set = detail with tabs. */
  optionsSection: OptionsSection | null = null;
  league: EnglishLeague = "LEAGUE_ONE";
  fixtureLeague: EnglishLeague = "LEAGUE_ONE";
  fixtureDate = todayIso();
  fadePanel = false;
  predictionsMode: PredictionsViewMode = "predict";
  /** Saturday ISO for the Predictions panel week browser. */
  predictionsViewWeek = predictionWeekStart();
  private predAdminDraft = new Set<string>();
  private predSpinAcc = new Map<string, number>();
  private weather: WeatherChoice = "FORECAST";
  onVenue: ((id:string|null)=>void) | null = null;
  onEnvironment: ((time:LightingChoice, weather:WeatherChoice)=>void) | null = null;
  private teamSpinWheel = createSpinWheel();
  private leagueSpinWheel = createSpinWheel();
  private eraSpinWheel = createSpinWheel();
  private kitSpinWheel = createSpinWheel();
  private oppositionPool: MenuTeamOption[] = [];
  private teamOptions: MenuTeamOption[] = [];
  private oppositionOptions: MenuTeamOption[] = [];
  private oppositionIndex = 0;
  private teamGroup: MenuTeamGroup = "LEAGUE_ONE";
  private previewClub?: (id:string)=>void;
  private pendingTeamId: string | null = null;
  private clubCommitTimer: ReturnType<typeof setTimeout> | null = null;
  private oppositionCommitTimer: ReturnType<typeof setTimeout> | null = null;
  /** When true, league/team/era dials ignore input (match launching / left menu). */
  private teamSelectLocked = false;
  private fitObserver: ResizeObserver | null = null;
  onHalf: ((seconds: number) => void) | null = null;
  onKitChange: ((choice: "home" | "away") => void) | null = null;
  onClubChange: ((teamId: string) => void) | null = null;
  onOppositionChange: ((teamId: string) => void) | null = null;
  onPredictionsChange: ((state: PredictionsState) => void) | null = null;
  onPredictionsRefresh: (() => void) | null = null;
  readonly items = [
    { id: "sim", label: "Simulator", hint: "Uses selected gameplay · random side when football" },
    { id: "next", label: "Play Next Fixture", hint: "Listed match in the selected gameplay mode" },
    { id: "league-fixtures", label: "League Fixtures", hint: "Tables and week-to-week matches" },
    { id: "miteam", label: "MiTeam", hint: "Build a User XI from silver and gold packs" },
    { id: "quick", label: "Quick Match", hint: "Pick opposition and kick off, or Foosball / Flickball from Options" },
    { id: "spot", label: "Spot-kick Practice", hint: "Place a free kick or penalty on the pitch" },
    { id: "predictions", label: "Predictions", hint: "Ten gold fixtures · score rollers · weekly points" },
    { id: "database", label: "Database", hint: "Teams and player ratings" },
    { id: "settings", label: "Options", hint: "Match settings, controls, display, advanced" },
  ] as const;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "menu-screen";
    this.rolls = new MenuDialDrag(this.root);
    parent.appendChild(this.root);
    window.visualViewport?.addEventListener("resize", this.fitViewport);
    window.addEventListener("resize", this.fitViewport);
    document.addEventListener("fullscreenchange", this.refitFullscreen);
    document.addEventListener("webkitfullscreenchange", this.refitFullscreen);
    this.hide();
  }

  render(
    fixture: FixtureRecord,
    home: TeamRecord,
    away: TeamRecord,
    view: MainMenuView,
    club: { team: TeamRecord; homeGround: StadiumRecord; matchGround: StadiumRecord; venueOverride?: string | null; teams: TeamRecord[] },
    db: GameDatabase,
    predictions?: PredictionsState,
  ): void {
    this.rolls.resetBindings();
    this.root.hidden = false;
    this.fitViewport();
    this.timeOfDay = view.timeOfDay;
    this.weather = clampWeatherForTime(this.timeOfDay,view.weather ?? "FORECAST");
    this.gameplayMode = view.gameplayMode;
    this.kickOffTime = DEFAULT_KICK_OFF_TIME;
    this.matchDuration = view.matchDuration;
    this.level = view.level ?? "NORMAL";
    this.kitChoice = view.kitChoice === "away" ? "away" : "home";
    const secs = Math.max(0, Math.ceil(this.countdown));
    const mode = (id: MenuPlayMode, label: string) =>
      `<button type="button" class="tod-opt ${view.playMode === id ? "on" : ""}" data-mode="${id}">${label}</button>`;
    const simHint = `${club.team.abbreviation} vs a random side · autoplay`;
    const embed = this.panel !== "menu";
    const predState = predictions ?? { weeks: [], totalPoints: 0 };
    this.predictionsViewWeek = clampPredictionViewWeek(this.predictionsViewWeek, predState);
    this.teamOptions = buildMenuTeamOptions(club.teams);
    const selected = findTeamOption(this.teamOptions, this.pendingTeamId ?? club.team.id) ?? this.teamOptions[0];
    if (selected) this.teamGroup = selected.group;
    const clubs = uniqueClubsInGroup(this.teamOptions, this.teamGroup);
    const teamIdx = Math.max(0, clubs.findIndex((t) => t.clubKey === selected?.clubKey));
    const eras = selected ? erasForClub(this.teamOptions, selected.clubKey) : [];
    const eraIdx = Math.max(0, eras.findIndex((t) => t.id === selected?.id));
    const leagueIdx = Math.max(0, MENU_TEAM_GROUPS.indexOf(this.teamGroup));
    const leagueDialLabel = MENU_TEAM_GROUP_LABEL[this.teamGroup];
    const showEra = this.teamGroup === "CLASSIC";
    this.oppositionPool = oppositionRollOptions(this.teamOptions, club.team.id);
    const listedOppositionId =
      fixture.homeTeamId === club.team.id ? fixture.awayTeamId : fixture.homeTeamId;
    const listedGroup = this.oppositionPool.find(t => t.id === listedOppositionId)?.group ?? this.oppositionPool[0]?.group;
    this.oppositionOptions = this.oppositionPool.filter(t => t.group === listedGroup);
    this.oppositionIndex = oppositionRollIndex(this.oppositionOptions, listedOppositionId);
    this.root.innerHTML = `
      <div class="menu-shell ${embed ? "panel-open" : ""}">
        <div class="menu-hero">
          <div class="menu-hero-stack">
            <h1><span class="title-line"></span></h1>
            <div class="club-wrap">
              ${clubHeader(club.team,club.homeGround.name)}
            </div>
            <div class="menu-fixture team-select-fixture">
              <span class="tod-row team-dials${showEra ? " has-era" : ""} has-kit">
                <span class="team-dial-field">
                  <span class="team-dial-label">League</span>
                  ${leagueSpinHtml(leagueIdx, leagueDialLabel)}
                </span>
                <span class="team-dial-field">
                  <span class="team-dial-label">Club</span>
                  ${teamSpinHtml(clubs, teamIdx)}
                </span>
                ${
                  showEra
                    ? `<span class="team-dial-field" data-era-field>
                  <span class="team-dial-label">Team</span>
                  ${eraSpinHtml(eras, eraIdx)}
                </span>`
                    : ""
                }
                <span class="team-dial-field team-dial-kit">
                  <span class="team-dial-label">Kit</span>
                  ${kitSpinHtml(this.kitChoice)}
                </span>
              </span>
            </div>
            <div class="menu-fixture menu-fixture-labeled gameplay-fixture">
              <span class="meta fixture-section-label">Gameplay</span>
              <span class="tod-row">
                ${mode("REAL", "FOOTBALL")}
                <span class="vs">·</span>
                ${mode("ARCADE", "SOCCER")}
                <span class="vs">·</span>
                ${mode("TABLE", "FOOSBALL")}
                <span class="vs">·</span>
                ${mode("FLICK", "FLICKBALL")}
                ${
                  view.showLeague === true
                    ? `<span class="vs">·</span>
                ${mode("LEAGUE", "LEAGUE")}`
                    : ""
                }
              </span>
            </div>
            <div class="menu-fixture menu-fixture-labeled lighting-fixture">
              <div class="lighting-length-group">
                <span class="lighting-length-label">Length</span>
                <span class="lighting-half-slot">
                  ${halfSpinHtml(this.matchDuration)}
                </span>
              </div>
              <div class="lighting-main">
                <span class="meta fixture-section-label">Lighting</span>
                <span class="time-spin" data-lighting-spin tabindex="0" role="button"></span>
              </div>
              <div class="lighting-stadium">
                <span class="meta fixture-section-label">Stadium</span>
                <span class="time-spin" data-stadium-spin tabindex="0" role="button"></span>
              </div>
              <div class="lighting-weather">
                <span class="meta fixture-section-label">Weather</span>
                <span class="time-spin" data-weather-spin tabindex="0" role="button"></span>
              </div>
              <div class="lighting-level">
                <span class="meta fixture-section-label">Level</span>
                <span class="time-spin" data-level-spin tabindex="0" role="button"></span>
              </div>
            </div>
            <div class="menu-fixture fixture-match">
              <div class="fixture-match-main">
                <div class="fixture-detail-row">
                  <span class="meta">${fixture.competition} · ${view.kickOffTime || DEFAULT_KICK_OFF_TIME}</span>
                </div>
                <div class="fixture-teams-row">
                  <button type="button" class="fixture-copy" data-id="next" aria-label="Play next fixture ${home.abbreviation} vs ${away.abbreviation}">
                    <div class="fixture-teams">
                      ${teamBadgeHtml(home, { className: "fixture-crest", size: 22 })}
                      <strong>${home.abbreviation}</strong>
                      <span class="vs">vs</span>
                      ${teamBadgeHtml(away, { className: "fixture-crest", size: 22 })}
                      <strong>${away.abbreviation}</strong>
                      ${kickCountdownBlockHtml(fixture.date, view.kickOffTime || DEFAULT_KICK_OFF_TIME)}
                    </div>
                  </button>
                </div>
              </div>
              <div class="fixture-match-dials">
                <span class="team-dial-field opposition-dial-field">
                  <span class="time-spin opposition-spin" data-opposition-league tabindex="0" role="button" aria-label="Opposition league"></span>
                  ${oppositionSpinHtml(this.oppositionOptions, this.oppositionIndex)}
                </span>
              </div>
            </div>
          </div>
          <button type="button" class="sim-timer" data-id="sim">
            Simulator auto-starts in <strong data-sim-count>${secs}</strong>s
          </button>
        </div>
        <div class="menu-list ${embed ? `menu-embed panel-${this.panel}` : ""} ${this.fadePanel ? "panel-in" : ""}">
          ${this.panelHtml(db, club.team.id, simHint, predState)}
        </div>
      </div>
    `;
    setGameTitle(this.root.querySelector<HTMLElement>(".menu-hero h1")!,view.menuTitle);
    this.fadePanel = false;
    this.bindPointer();
    const venues = new Map<string,StadiumRecord>();
    for (const id of ["central_park_pitch","home_park","san_siro","wembley","stadio_olimpico",
      "anfield","old_trafford","stadio_delle_alpi","old_wembley"]) {
      const venue = db.stadiums?.get(id);
      if (venue) venues.set(id,venue);
    }
    // Use the season's actual clubs, retaining the existing favourites and dial order.
    for (const league of ["PREMIER_LEAGUE","CHAMPIONSHIP","LEAGUE_ONE","LA_LIGA","SERIE_A"]) {
      for (const team of db.teams.values()) {
        if (team.league!==league) continue;
        const ground=db.stadiums?.get(team.defaultStadiumId);
        if (ground) venues.set(ground.id,ground);
      }
    }
    // Include classic and independent venues, even when their teams aren't loaded.
    for(const ground of db.stadiums?.values() ?? []) venues.set(ground.id,ground);
    venues.set(club.matchGround.id,club.matchGround);
    // Sampdoria and Genoa use different database keys for Marassi. Preserve
    // the active record so saved overrides and resetting to home still work.
    if(venues.has("luigi_ferraris") && venues.has("stadio_luigi_ferraris")){
      const active=club.venueOverride ?? club.matchGround.id;
      venues.delete(active==="stadio_luigi_ferraris" ? "luigi_ferraris" : "stadio_luigi_ferraris");
    }
    this.bindMatchDials([...venues.values()],club.matchGround.id,club.venueOverride);
    // Preview the same selection as the dial while the heavier stadium
    // change waits for the finger to lift and momentum to settle.
    this.previewClub=id=>{
      const team=db.teams.get(id);
      const wrap=this.root.querySelector<HTMLElement>(".club-wrap");
      if (!team || !wrap) return;
      wrap.innerHTML=clubHeader(team,db.stadiums.get(team.defaultStadiumId)?.name ?? "");
      scheduleFitMenuLabels(this.root);
    };
    if (this.pendingTeamId) this.previewClub(this.pendingTeamId);
    this.bindTeamSelectSpin();
    this.bindOppositionSpin();
    if (this.teamSelectLocked) {
      this.root.querySelector(".team-dials")?.classList.add("team-dials-locked");
      this.root.querySelector(".opposition-dial-field")?.classList.add("team-dials-locked");
    }
    if (this.panel === "predictions") this.bindPredictions(db, predState);
    this.observeFitTargets();
    scheduleFitMenuLabels(this.root);
  }

  private viewportFrame = 0;

  private fitViewport = () => {
    if (this.root.hidden) return;
    const viewport = window.visualViewport;
    if (viewport && viewport.scale !== 1) return;
    const height = Math.min(window.innerHeight, viewport?.height || window.innerHeight);
    this.root.style.setProperty("--visible-menu-height", Math.floor(height) + "px");
  };

  private refitFullscreen = () => {
    if (this.root.hidden) return;
    this.fitViewport();
    // WebKit can report the old viewport during fullscreenchange.
    cancelAnimationFrame(this.viewportFrame);
    this.viewportFrame = requestAnimationFrame(() => {
      this.viewportFrame = requestAnimationFrame(() => {
        if (this.root.hidden) return;
        this.fitViewport();
        this.root.scrollTop = 0;
        fitMenuLabels(this.root);
      });
    });
  };

  /** Re-fit title / club line whenever the hero column gains a real width (show, resize). */
  private observeFitTargets(): void {
    if (typeof ResizeObserver === "undefined") {
      scheduleFitMenuLabels(this.root);
      return;
    }
    if (!this.fitObserver) {
      this.fitObserver = new ResizeObserver(() => scheduleFitMenuLabels(this.root));
    }
    this.fitObserver.disconnect();
    this.fitObserver.observe(this.root);
    const stack = this.root.querySelector(".menu-hero-stack");
    if (stack) this.fitObserver.observe(stack);
  }

  setPanel(panel: MenuPanel, fade = true, clubLeague?: EnglishLeague): void {
    if (this.panel === "menu" && panel !== "menu") {
      const height = this.root.querySelector<HTMLElement>(".menu-list")?.offsetHeight;
      if (height) this.root.style.setProperty("--original-menu-height", height + "px");
    }
    if (panel === "league" || panel === "fixtures") this.leagueFixturesTab = panel;
    if (panel === "menu") {
      this.predictionsMode = "predict";
      this.optionsSection = null;
    }
    if (panel === "league" && this.panel === "menu") this.league = "LEAGUE_ONE";
    if (panel === "fixtures" && this.panel === "menu") {
      this.fixtureLeague = clubLeague ?? leagueForTeam(undefined);
      this.fixtureDate = todayIso();
    }
    if (panel !== "options") this.optionsSection = null;
    this.panel = panel;
    this.fadePanel = fade;
  }

  openOptions(): void {
    this.optionsSection = null;
    this.setPanel("options", true);
  }

  openOptionsSection(section: OptionsSection): void {
    this.optionsSection = section;
    this.setPanel("options", true);
  }

  /** Open the combined League Fixtures panel on the last-used tab (defaults to League). */
  openLeagueFixtures(clubLeague?: EnglishLeague): void {
    if (this.leagueFixturesTab === "fixtures") {
      this.setPanel("fixtures", true, clubLeague);
      return;
    }
    this.setPanel("league", true);
  }

  setLeagueFixturesTab(tab: "league" | "fixtures", clubLeague?: EnglishLeague): void {
    this.leagueFixturesTab = tab;
    if (tab === "fixtures") {
      if (this.panel === "league") {
        // Keep the division currently shown on the League table.
        this.fixtureLeague = this.league;
      } else if (this.panel !== "fixtures") {
        this.fixtureLeague = this.fixtureLeague || clubLeague || leagueForTeam(undefined);
      }
      this.panel = "fixtures";
    } else {
      if (this.panel === "fixtures") this.league = this.fixtureLeague;
      this.panel = "league";
    }
    this.fadePanel = false;
  }

  setLeagueTab(league: EnglishLeague): void {
    if (this.panel === "league") this.league = league;
    if (this.panel === "fixtures") this.fixtureLeague = league;
    this.fadePanel = false;
  }

  stepWeek(db: GameDatabase, dir: "prev" | "next"): void {
    this.fixtureDate = stepFixtureDate(db, this.fixtureLeague, this.fixtureDate, dir);
    this.fadePanel = false;
  }

  syncFixtureDate(db: GameDatabase): void {
    this.fixtureDate = resolveFixtureDate(db, this.fixtureLeague, this.fixtureDate);
  }

  setCountdown(seconds: number): void {
    this.countdown = seconds;
    const el = this.root.querySelector("[data-sim-count]");
    if (el) el.textContent = String(Math.max(0, Math.ceil(seconds)));
  }

  setKickOffCountdown(remainingSeconds: number): void {
    const cd = formatKickCountdown(remainingSeconds);
    const unit = kickCountdownUnit(cd.phase);
    const block = this.root.querySelector<HTMLElement>("[data-kick-block]");
    const el = this.root.querySelector<HTMLElement>("[data-kick-count]");
    if (block) block.hidden = remainingSeconds <= 0;
    if (!el) return;
    el.className = `kick-countdown phase-${cd.phase}`;
    el.setAttribute("aria-label", `Kick-off in ${cd.value} ${cd.phase}`);
    const strong = el.querySelector("strong");
    if (strong) strong.textContent = cd.value;
    const mark = el.querySelector("[data-kick-unit]");
    if (mark) mark.textContent = unit;
  }

  hide(): void {
    this.lockTeamSelect();
    this.root.hidden = true;
    this.panel = "menu";
    this.optionsSection = null;
    this.predictionsMode = "predict";
    this.fadePanel = false;
  }

  move(delta: number): void {
    if (this.panel !== "menu") return;
    this.selected = (this.selected + delta + this.items.length) % this.items.length;
    this.paintSelection();
    this.root.querySelector<HTMLElement>(".menu-item.active")?.scrollIntoView?.({ block: "nearest" });
  }

  currentId(): string {
    return this.items[this.selected].id;
  }

  private panelHtml(db: GameDatabase, highlightId: string, simHint: string, predictions: PredictionsState): string {
    if (this.panel === "league") return leaguePanelHtml(db, this.league, highlightId);
    if (this.panel === "fixtures") {
      this.syncFixtureDate(db);
      return fixturePanelHtml(db, this.fixtureLeague, this.fixtureDate, highlightId, predictionFixtureIdSet(predictions));
    }
    if (this.panel === "predictions") {
      return predictionsPanelHtml(
        db,
        predictions,
        this.predictionsMode,
        this.predictionsViewWeek,
        todayIso(),
        this.predAdminDraft,
      );
    }
    if (this.panel === "database") {
      return `
        <div class="panel-head">
          <button type="button" data-act="panel-back">Back</button>
          <h2>Database</h2>
        </div>
        <button type="button" class="menu-item" data-id="teams">
          <span class="menu-item-label">Teams</span>
          <span class="menu-item-hint">Line-ups and kits</span>
        </button>
        <button type="button" class="menu-item" data-id="players">
          <span class="menu-item-label">Player Database</span>
          <span class="menu-item-hint">Ratings and bios</span>
        </button>
      `;
    }
    if (this.panel === "options") {
      if (!this.optionsSection) {
        return `
          <div class="panel-head">
            <button type="button" data-act="panel-back">Back</button>
            <h2>Options</h2>
          </div>
          ${OPTIONS_SECTIONS.map(
            (s) => `
          <button type="button" class="menu-item" data-options-section="${s.id}">
            <span class="menu-item-label">${s.title}</span>
            <span class="menu-item-hint">${s.hint}</span>
          </button>`,
          ).join("")}
        `;
      }
      return `
        <div class="panel-head">
          <button type="button" data-act="options-back">Back</button>
          <h2>Options</h2>
        </div>
        <div class="options-embed" data-options-embed></div>
      `;
    }
    const sim = this.items[0];
    return this.items
      .map(
        (item, i) =>
          `<button type="button" class="menu-item ${i === this.selected ? "active" : ""} ${item.id === "sim" ? "featured" : ""}" data-id="${item.id}">
            <span class="menu-item-label">${item.label}</span>
            <span class="menu-item-hint">${item.id === sim.id ? simHint : item.hint}</span>
          </button>`,
      )
      .join("");
  }

  openPredictions(): void {
    this.predictionsMode = "predict";
    this.predictionsViewWeek = predictionWeekStart();
    this.setPanel("predictions", true);
  }

  private bindPredictions(_db: GameDatabase, state: PredictionsState): void {
    const weekStart = this.predictionsViewWeek;

    this.root.querySelectorAll<HTMLElement>("[data-pred-spin]").forEach((el) => {
      this.rolls.bind(el, `prediction-${el.dataset.predSpin}-${el.dataset.side}`, dir => {
        if (!el.classList.contains("disabled")) this.nudgePredictionScore(state, weekStart, el, dir);
      });
      el.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          if (el.classList.contains("disabled")) return;
          const key = `${el.getAttribute("data-pred-spin")}:${el.getAttribute("data-side")}`;
          const acc = (this.predSpinAcc.get(key) ?? 0) + e.deltaY;
          if (Math.abs(acc) < 72) {
            this.predSpinAcc.set(key, acc);
            return;
          }
          const dir = acc > 0 ? 1 : -1;
          this.predSpinAcc.set(key, 0);
          this.nudgePredictionScore(state, weekStart, el, dir);
        },
        { passive: false },
      );
      el.addEventListener("click", (e) => {
        e.preventDefault();
        if (el.classList.contains("disabled")) return;
        this.nudgePredictionScore(state, weekStart, el, 1);
      });
    });

    this.root.querySelectorAll<HTMLInputElement>("[data-pred-pick]").forEach((input) => {
      input.addEventListener("change", () => {
        this.syncAdminDraftFromDom();
        this.onPredictionsRefresh?.();
      });
    });
  }

  handlePredictionAction(act: string, db: GameDatabase, state: PredictionsState, fixtureId?: string | null): PredictionsState {
    const weekStart = this.predictionsViewWeek;
    if (act === "week-prev") {
      this.predictionsViewWeek = clampPredictionViewWeek(shiftPredictionWeek(weekStart, -1), state);
      this.predAdminDraft = new Set(state.weeks.find((w) => w.weekStart === this.predictionsViewWeek)?.fixtureIds ?? []);
      return ensurePredictionWeek(state, db.fixtures, todayIso(), this.predictionsViewWeek);
    }
    if (act === "week-next") {
      this.predictionsViewWeek = clampPredictionViewWeek(shiftPredictionWeek(weekStart, 1), state);
      this.predAdminDraft = new Set(state.weeks.find((w) => w.weekStart === this.predictionsViewWeek)?.fixtureIds ?? []);
      return ensurePredictionWeek(state, db.fixtures, todayIso(), this.predictionsViewWeek);
    }
    if (act === "admin") {
      this.predictionsMode = "admin";
      this.predAdminDraft = new Set(state.weeks.find((w) => w.weekStart === weekStart)?.fixtureIds ?? []);
      return state;
    }
    if (act === "admin-back") {
      this.predictionsMode = "predict";
      return state;
    }
    if (act === "admin-clear") {
      this.predAdminDraft.clear();
      this.onPredictionsRefresh?.();
      return state;
    }
    if (act === "admin-auto") {
      const ids = autoSelectPredictionFixtures(db.fixtures, weekStart);
      this.predAdminDraft = new Set(ids);
      this.onPredictionsRefresh?.();
      return state;
    }
    if (act === "admin-save") {
      const next = setAdminPredictionFixtures(state, weekStart, [...this.predAdminDraft]);
      this.predictionsMode = "predict";
      this.onPredictionsChange?.(next);
      return next;
    }
    if (act === "lock" && fixtureId) {
      const week = state.weeks.find((w) => w.weekStart === weekStart);
      const pick = week?.picks.find((p) => p.fixtureId === fixtureId);
      const next = updatePredictionPick(state, weekStart, fixtureId, { locked: !pick?.locked });
      this.onPredictionsChange?.(next);
      return next;
    }
    return state;
  }

  /** Called when admin checkboxes change — sync draft into a temporary view via re-paint. */
  syncAdminDraftFromDom(): void {
    this.predAdminDraft.clear();
    this.root.querySelectorAll<HTMLInputElement>("[data-pred-pick]:checked").forEach((input) => {
      const id = input.getAttribute("data-pred-pick");
      if (id) this.predAdminDraft.add(id);
    });
  }

  private nudgePredictionScore(
    state: PredictionsState,
    weekStart: string,
    el: HTMLElement,
    dir: number,
  ): void {
    const fixtureId = el.getAttribute("data-pred-spin");
    const side = el.getAttribute("data-side") as "home" | "away" | null;
    if (!fixtureId || (side !== "home" && side !== "away")) return;
    const week = state.weeks.find((w) => w.weekStart === weekStart);
    const pick = week?.picks.find((p) => p.fixtureId === fixtureId);
    if (!pick || pick.locked) return;
    const cur = side === "home" ? pick.home : pick.away;
    const nextVal = clampScore((cur + dir + (PREDICTION_SCORE_MAX + 1)) % (PREDICTION_SCORE_MAX + 1));
    const next = updatePredictionPick(state, weekStart, fixtureId, side === "home" ? { home: nextVal } : { away: nextVal });
    this.onPredictionsChange?.(next);
  }

  private bindPointer(): void {
    this.root.querySelectorAll<HTMLButtonElement>(".menu-item").forEach((btn, i) => {
      btn.addEventListener("pointerenter", () => {
        if (this.panel !== "menu") return;
        this.selected = i;
        this.paintSelection();
      });
    });
  }

  private bindMatchDials(venues:StadiumRecord[],defaultId:string,override?:string|null): void {
    const stadium = this.root.querySelector<HTMLElement>("[data-stadium-spin]");
    let venue = venues.find(v=>v.id===(override ?? defaultId)) ?? venues[0];
    const light = this.root.querySelector<HTMLElement>("[data-lighting-spin]");
    const weather = this.root.querySelector<HTMLElement>("[data-weather-spin]");
    const half = this.root.querySelector<HTMLElement>("[data-half-spin]");
    const level = this.root.querySelector<HTMLElement>("[data-level-spin]");
    if (!light || !weather || !half || !stadium || !level) return;
    const levels: (MatchLevel | "EXPERT")[] = [...MATCH_LEVELS];
    if (this.gameplayMode === "TABLE" || this.gameplayMode === "FLICK") levels.push("EXPERT");
    const times = LIGHTING_CHOICES;
    const paint = (el:HTMLElement, label:string, list:string[], value:string) => {
      const display = (item:string) => el === stadium ? item : matchOptionLabel(item);
      el.setAttribute("aria-label",label+" "+display(value));
      el.innerHTML = spinTriplet(display(cycleValue(list,value,-1)),display(value),display(cycleValue(list,value,1)));
    };
    const refresh = () => {
      paint(stadium,"Stadium",venues.map(v=>v.name),venue.name);
      fitStadiumDial(stadium);
      paint(level,"Level",levels,this.level);
      paint(light,"Lighting",times,this.timeOfDay);
      paint(weather,"Weather",weatherChoicesAt(this.timeOfDay),this.weather);
    };
    refresh();
    for (const el of [half,light,stadium,weather,level]) {
      const wheel = createSpinWheel();
      const step = (direction:number) => {
        if (el===half) return this.stepHalf(direction);
        if (el===level) {
          this.level=cycleValue(levels,this.level,direction);
          refresh();
          this.onLevel?.(this.level);
          return;
        }
        if (el===stadium) {
          venue=cycleValue(venues,venue,direction);
          refresh();
          this.onVenue?.(venue.id===defaultId ? null : venue.id);
          return;
        }
        if (el===light) {
          this.timeOfDay=cycleValue(times,this.timeOfDay,direction);
          this.weather=clampWeatherForTime(this.timeOfDay,this.weather);
        } else {
          this.weather=cycleValue(weatherChoicesAt(this.timeOfDay),this.weather,direction);
        }
        refresh();
        this.onEnvironment?.(this.timeOfDay,this.weather);
      };
      el.addEventListener("wheel", e=>{
        e.preventDefault();
        const dir=consumeSpinWheel(wheel,e.deltaY,{threshold:110,cooldownMs:140,eventCap:70});
        if (dir) step(dir);
      },{passive:false});
      const key = el === stadium ? "stadium" : el === light ? "light" : el === half ? "half" : el === level ? "level" : "weather";
      // Preview grounds while rolling and build only the final stadium.
      let pendingVenue = false;
      this.rolls.bind(el, key, dir => {
        if (el !== stadium) return step(dir);
        venue = cycleValue(venues, venue, dir);
        pendingVenue = true;
        refresh();
      }, () => {
        if (pendingVenue) this.onVenue?.(venue.id === defaultId ? null : venue.id);
        pendingVenue = false;
      });
      el.addEventListener("click",e=>{
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
      });
      el.addEventListener("keydown",e=>{
        if (!["ArrowUp","ArrowDown","Enter"," "].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        step(e.key==="ArrowUp" ? -1 : 1);
      });
    }
  }

  private bindTeamSelectSpin(): void {
    const teamSpin = this.root.querySelector<HTMLElement>("[data-team-spin]");
    if (teamSpin) {
      this.teamSpinWheel = createSpinWheel();
      teamSpin.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const dir = consumeSpinWheel(this.teamSpinWheel, e.deltaY, {
            threshold: 52,
            cooldownMs: 95,
            eventCap: 48,
          });
          if (dir) this.stepTeam(dir);
        },
        { passive: false },
      );
      this.rolls.bind(teamSpin, "team", dir => this.stepTeam(dir));
      teamSpin.addEventListener("click", (e) => {
        e.preventDefault();
        this.stepTeam(1);
      });
    }
    const leagueSpin = this.root.querySelector<HTMLElement>("[data-league-spin]");
    if (leagueSpin) {
      this.leagueSpinWheel = createSpinWheel();
      leagueSpin.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const dir = consumeSpinWheel(this.leagueSpinWheel, e.deltaY, {
            threshold: 58,
            cooldownMs: 110,
            eventCap: 48,
          });
          if (dir) this.stepLeague(dir);
        },
        { passive: false },
      );
      this.rolls.bind(leagueSpin, "league", dir => this.stepLeague(dir));
      leagueSpin.addEventListener("click", (e) => {
        e.preventDefault();
        this.stepLeague(1);
      });
    }
    this.bindEraSpin();
    this.bindKitSpin();
  }

  private bindKitSpin(): void {
    const kitSpin = this.root.querySelector<HTMLElement>("[data-kit-spin]");
    if (!kitSpin || kitSpin.dataset.bound === "1") return;
    kitSpin.dataset.bound = "1";
    this.kitSpinWheel = createSpinWheel();
    kitSpin.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const dir = consumeSpinWheel(this.kitSpinWheel, e.deltaY, {
          threshold: 52,
          cooldownMs: 95,
          eventCap: 48,
        });
        if (dir) this.stepKit(dir);
      },
      { passive: false },
    );
    this.rolls.bind(kitSpin, "kit", dir => this.stepKit(dir));
    kitSpin.addEventListener("click", (e) => {
      e.preventDefault();
      this.stepKit(1);
    });
  }

  private stepKit(dir: 1 | -1): void {
    if (this.teamSelectLocked) return;
    this.kitChoice = this.kitChoice === "home" ? "away" : "home";
    void dir;
    const el = this.root.querySelector<HTMLElement>("[data-kit-spin]");
    if (el) el.outerHTML = kitSpinHtml(this.kitChoice);
    this.bindKitSpin();
    this.onKitChange?.(this.kitChoice);
  }

  private bindEraSpin(): void {
    const eraSpin = this.root.querySelector<HTMLElement>("[data-era-spin]");
    if (!eraSpin || eraSpin.dataset.bound === "1") return;
    eraSpin.dataset.bound = "1";
    this.eraSpinWheel = createSpinWheel();
    eraSpin.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const dir = consumeSpinWheel(this.eraSpinWheel, e.deltaY, {
          threshold: 52,
          cooldownMs: 95,
          eventCap: 48,
        });
        if (dir) this.stepEra(dir);
      },
      { passive: false },
    );
    this.rolls.bind(eraSpin, "era", dir => this.stepEra(dir));
    eraSpin.addEventListener("click", (e) => {
      e.preventDefault();
      this.stepEra(1);
    });
  }

  /** Freeze dials and drop any pending club commit (call when leaving the menu / starting a match). */
  lockTeamSelect(): void {
    this.teamSelectLocked = true;
    this.rolls.cancel();
    if (this.clubCommitTimer) {
      clearTimeout(this.clubCommitTimer);
      this.clubCommitTimer = null;
    }
    if (this.oppositionCommitTimer) {
      clearTimeout(this.oppositionCommitTimer);
      this.oppositionCommitTimer = null;
    }
    this.pendingTeamId = null;
    this.root.querySelector(".team-dials")?.classList.add("team-dials-locked");
    this.root.querySelector(".opposition-dial-field")?.classList.add("team-dials-locked");
  }

  unlockTeamSelect(): void {
    this.teamSelectLocked = false;
    this.root.querySelector(".team-dials")?.classList.remove("team-dials-locked");
    this.root.querySelector(".opposition-dial-field")?.classList.remove("team-dials-locked");
  }

  private bindOppositionSpin(): void {
    const leagues = MENU_TEAM_GROUPS.filter(group => this.oppositionPool.some(t => t.group === group));
    const league = this.root.querySelector<HTMLElement>("[data-opposition-league]");
    const club = this.root.querySelector<HTMLElement>("[data-opposition-spin]");
    if (!league || !club || !leagues.length) return;
    let current = leagues.indexOf(this.oppositionOptions[0]!.group);
    const label = (offset: number) => MENU_TEAM_GROUP_LABEL[leagues[(current + offset + leagues.length) % leagues.length]!];
    const paint = () => {
      league.innerHTML = spinTriplet(label(-1), label(0), label(1));
      league.setAttribute("aria-label", "Opposition league " + label(0));
    };
    paint();
    const bind = (spin: HTMLElement, step: (delta: number) => void) => {
      const wheel = createSpinWheel();
      this.rolls.bind(spin, spin === league ? "oppositionLeague" : "opposition", step);
      spin.addEventListener("wheel", e => {
        e.preventDefault();
        const dir = consumeSpinWheel(wheel, e.deltaY, { threshold: 52, cooldownMs: 95, eventCap: 48 });
        if (dir) step(dir);
      }, { passive: false });
      spin.addEventListener("click", e => {
        e.preventDefault();
        step(e.shiftKey || (e.target as HTMLElement) === spin.firstElementChild ? -1 : 1);
      });
      spin.addEventListener("keydown", e => {
        if (!["ArrowUp","ArrowDown","Enter"," "].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        step(e.key === "ArrowUp" ? -1 : 1);
      });
    };
    bind(league, delta => {
      if (this.teamSelectLocked || leagues.length < 2) return;
      current = (current + delta + leagues.length) % leagues.length;
      this.oppositionOptions = this.oppositionPool.filter(t => t.group === leagues[current]);
      this.oppositionIndex = 0;
      paint();
      this.stepOpposition(0);
    });
    bind(club, delta => this.stepOpposition(delta));
  }

  private stepOpposition(delta: number): void {
    if (this.teamSelectLocked) return;
    const roll = this.oppositionOptions;
    if (!roll.length) return;
    const n = roll.length;
    const nextIdx = (this.oppositionIndex + delta + n * 8) % n;
    this.oppositionIndex = nextIdx;
    this.paintOppositionDial(nextIdx);
    this.scheduleOppositionCommit(roll[nextIdx]!.id);
  }

  private paintOppositionDial(index: number): void {
    const roll = this.oppositionOptions;
    if (!roll.length) return;
    const n = roll.length;
    const i = ((index % n) + n) % n;
    const cur = roll[i]!;
    const el = this.root.querySelector<HTMLElement>("[data-opposition-spin]");
    if (el) {
      const prev = roll[(i - 1 + n) % n]!;
      const next = roll[(i + 1) % n]!;
      el.setAttribute("data-opposition-index", String(i));
      el.setAttribute("aria-label", `Opposition select ${oppositionRollLabel(cur)}`);
      el.innerHTML = spinTriplet(
        oppositionRollLabel(prev),
        oppositionRollLabel(cur),
        oppositionRollLabel(next),
      );
    }
    scheduleFitMenuLabels(this.root);
  }

  private scheduleOppositionCommit(teamId: string): void {
    if (this.teamSelectLocked) return;
    if (this.oppositionCommitTimer) clearTimeout(this.oppositionCommitTimer);
    this.oppositionCommitTimer = setTimeout(() => {
      this.oppositionCommitTimer = null;
      if (this.teamSelectLocked) return;
      if (this.rolls.selecting) return this.scheduleOppositionCommit(teamId);
      this.onOppositionChange?.(teamId);
    }, 140);
  }

  private stepTeam(delta: number): void {
    if (this.teamSelectLocked) return;
    const clubs = uniqueClubsInGroup(this.teamOptions, this.teamGroup);
    if (!clubs.length) return;
    const el = this.root.querySelector<HTMLElement>("[data-team-spin]");
    const curIdx = Number(el?.getAttribute("data-team-index") ?? 0);
    const nextIdx = (curIdx + delta + clubs.length * 8) % clubs.length;
    const club = clubs[nextIdx]!;
    const eras = erasForClub(this.teamOptions, club.clubKey);
    const next = eras[0] ?? club;
    this.pendingTeamId = next.id;
    this.paintTeamDials(nextIdx, 0);
    this.scheduleClubCommit(next.id);
  }

  private stepEra(delta: number): void {
    if (this.teamSelectLocked) return;
    if (this.teamGroup !== "CLASSIC") return;
    const eraEl = this.root.querySelector<HTMLElement>("[data-era-spin]");
    const clubKey = eraEl?.getAttribute("data-club-key");
    if (!clubKey) return;
    const eras = erasForClub(this.teamOptions, clubKey);
    if (eras.length <= 1) return;
    const curIdx = Number(eraEl?.getAttribute("data-era-index") ?? 0);
    const nextIdx = (curIdx + delta + eras.length * 8) % eras.length;
    const next = eras[nextIdx]!;
    this.pendingTeamId = next.id;
    const clubs = uniqueClubsInGroup(this.teamOptions, this.teamGroup);
    const teamIdx = Math.max(0, clubs.findIndex((c) => c.clubKey === clubKey));
    this.paintTeamDials(teamIdx, nextIdx);
    this.scheduleClubCommit(next.id);
  }

  private stepLeague(delta: number): void {
    if (this.teamSelectLocked) return;
    const curIdx = MENU_TEAM_GROUPS.indexOf(this.teamGroup);
    const nextIdx = (curIdx + delta + MENU_TEAM_GROUPS.length * 8) % MENU_TEAM_GROUPS.length;
    const nextGroup = MENU_TEAM_GROUPS[nextIdx]!;
    const clubs = uniqueClubsInGroup(this.teamOptions, nextGroup);
    if (!clubs.length) return;
    this.teamGroup = nextGroup;
    const eras = erasForClub(this.teamOptions, clubs[0]!.clubKey);
    const next = eras[0] ?? clubs[0]!;
    this.pendingTeamId = next.id;
    this.paintTeamDials(0, 0);
    this.scheduleClubCommit(next.id);
  }

  private paintTeamDials(teamIdx: number, eraIdx = 0): void {
    const clubs = uniqueClubsInGroup(this.teamOptions, this.teamGroup);
    const teamEl = this.root.querySelector<HTMLElement>("[data-team-spin]");
    const leagueEl = this.root.querySelector<HTMLElement>("[data-league-spin]");
    const dials = this.root.querySelector<HTMLElement>(".team-dials");
    const showEra = this.teamGroup === "CLASSIC";
    if (dials) dials.classList.toggle("has-era", showEra);

    if (teamEl && clubs.length) {
      const n = clubs.length;
      const i = ((teamIdx % n) + n) % n;
      const prev = clubs[(i - 1 + n) % n]!;
      const cur = clubs[i]!;
      const next = clubs[(i + 1) % n]!;
      teamEl.setAttribute("data-team-index", String(i));
      teamEl.setAttribute("aria-label", `Club select ${cur.label}`);
      teamEl.innerHTML = spinTriplet(prev.label, cur.label, next.label);

      if (showEra) {
        const eras = erasForClub(this.teamOptions, cur.clubKey);
        this.ensureEraField(dials, eras, eraIdx);
      } else {
        dials?.querySelector("[data-era-field]")?.remove();
      }
    }
    if (leagueEl) {
      const leagueIdx = MENU_TEAM_GROUPS.indexOf(this.teamGroup);
      const n = MENU_TEAM_GROUPS.length;
      const i = ((leagueIdx % n) + n) % n;
      const prev = MENU_TEAM_GROUP_LABEL[MENU_TEAM_GROUPS[(i - 1 + n) % n]!];
      const center = MENU_TEAM_GROUP_LABEL[this.teamGroup];
      const next = MENU_TEAM_GROUP_LABEL[MENU_TEAM_GROUPS[(i + 1) % n]!];
      leagueEl.setAttribute("data-league-index", String(i));
      leagueEl.setAttribute("aria-label", `League select ${center}`);
      leagueEl.innerHTML = spinTriplet(prev, center, next);
    }
    scheduleFitMenuLabels(this.root);
  }

  private ensureEraField(
    dials: HTMLElement | null,
    eras: MenuTeamOption[],
    eraIdx: number,
  ): void {
    if (!dials) return;
    let field = dials.querySelector<HTMLElement>("[data-era-field]");
    if (!field) {
      field = document.createElement("span");
      field.className = "team-dial-field";
      field.setAttribute("data-era-field", "");
      field.innerHTML = `<span class="team-dial-label">Team</span>`;
      dials.appendChild(field);
    } else {
      const lab = field.querySelector(".team-dial-label");
      if (lab) lab.textContent = "Team";
    }
    let eraEl = field.querySelector<HTMLElement>("[data-era-spin]");
    if (!eraEl) {
      const wrap = document.createElement("span");
      field.appendChild(wrap);
      wrap.outerHTML = eraSpinHtml(eras, eraIdx);
      this.bindEraSpin();
      return;
    }
    paintEraSpin(eraEl, eras, eraIdx);
  }

  private scheduleClubCommit(teamId: string): void {
    if (this.teamSelectLocked) return;
    this.previewClub?.(teamId);
    if (this.clubCommitTimer) clearTimeout(this.clubCommitTimer);
    this.clubCommitTimer = setTimeout(() => {
      this.clubCommitTimer = null;
      if (this.teamSelectLocked) return;
      if (this.rolls.selecting) return this.scheduleClubCommit(teamId);
      this.pendingTeamId = null;
      this.onClubChange?.(teamId);
    }, 140);
  }

  private stepHalf(delta: number): void {
    const seconds = HALF_LENGTH_CHOICES.map((c) => c.seconds);
    this.matchDuration = cycleValue(seconds, this.matchDuration, delta);
    const el = this.root.querySelector("[data-half-spin]");
    if (el) el.innerHTML = halfSpinInner(this.matchDuration);
    this.onHalf?.(this.matchDuration);
  }

  private paintSelection(): void {
    this.root.querySelectorAll(".menu-item").forEach((btn, i) => {
      btn.classList.toggle("active", i === this.selected);
    });
  }

  dispose(): void {
    window.visualViewport?.removeEventListener("resize", this.fitViewport);
    window.removeEventListener("resize", this.fitViewport);
    document.removeEventListener("fullscreenchange", this.refitFullscreen);
    document.removeEventListener("webkitfullscreenchange", this.refitFullscreen);
    cancelAnimationFrame(this.viewportFrame);
    this.rolls.cancel();
    if (this.clubCommitTimer) clearTimeout(this.clubCommitTimer);
    if (this.oppositionCommitTimer) clearTimeout(this.oppositionCommitTimer);
    this.fitObserver?.disconnect();
    this.fitObserver = null;
    this.root.remove();
  }
}

/** Accumulator + cooldown so trackpad inertia does not blast through dial options. */
interface SpinWheelState {
  acc: number;
  coolUntil: number;
}

function createSpinWheel(): SpinWheelState {
  return { acc: 0, coolUntil: 0 };
}

function consumeSpinWheel(
  state: SpinWheelState,
  deltaY: number,
  opts: { threshold: number; cooldownMs: number; eventCap: number },
): -1 | 0 | 1 {
  const now = performance.now();
  if (now < state.coolUntil) {
    // Swallow momentum during cooldown so a flick is one deliberate step.
    state.acc *= 0.35;
    return 0;
  }
  const capped = Math.max(-opts.eventCap, Math.min(opts.eventCap, deltaY));
  state.acc += capped;
  if (Math.abs(state.acc) < opts.threshold) return 0;
  const dir: -1 | 1 = state.acc > 0 ? 1 : -1;
  state.acc -= dir * opts.threshold;
  state.acc *= 0.25;
  state.coolUntil = now + opts.cooldownMs;
  return dir;
}

function cycleValue<T>(list: T[], current: T, delta: number): T {
  const i = list.indexOf(current);
  const idx = i < 0 ? 0 : i;
  return list[(idx + delta + list.length * 8) % list.length];
}

function halfIndex(durationSeconds: number): number {
  const i = HALF_LENGTH_CHOICES.findIndex((c) => c.seconds === durationSeconds);
  return i < 0 ? 1 : i;
}

function halfLabelAt(index: number, delta: number): string {
  const n = HALF_LENGTH_CHOICES.length;
  const choice = HALF_LENGTH_CHOICES[(index + delta + n * 8) % n];
  return `${choice.minutes === 22.5 ? "22½" : choice.minutes} min`;
}

function halfSpinInner(durationSeconds: number): string {
  const i = halfIndex(durationSeconds);
  return [
    `<span class="spin-ghost">${halfLabelAt(i, -1)}</span>`,
    `<strong>${halfLabelAt(i, 0)}</strong>`,
    `<span class="spin-ghost">${halfLabelAt(i, 1)}</span>`,
  ].join("");
}

function halfSpinHtml(durationSeconds: number): string {
  return `<span class="time-spin duration-spin" data-half-spin tabindex="0" role="button" aria-label="Half length">${halfSpinInner(durationSeconds)}</span>`;
}

function kitSpinInner(choice: "home" | "away"): string {
  const cur = choice === "home" ? "Home" : "Away";
  const other = choice === "home" ? "Away" : "Home";
  return [
    `<span class="spin-ghost">${other}</span>`,
    `<strong>${cur}</strong>`,
    `<span class="spin-ghost">${other}</span>`,
  ].join("");
}

function kitSpinHtml(choice: "home" | "away"): string {
  return `<span class="time-spin kit-spin" data-kit-spin data-kit="${choice}" tabindex="0" role="button" aria-label="Kit select ${choice}">${kitSpinInner(choice)}</span>`;
}

function spinTriplet(prev: string, current: string, next: string): string {
  return [
    `<span class="spin-ghost">${escapeHtml(prev)}</span>`,
    `<strong>${escapeHtml(current)}</strong>`,
    `<span class="spin-ghost">${escapeHtml(next)}</span>`,
  ].join("");
}

function teamSpinHtml(teams: MenuTeamOption[], index: number): string {
  if (!teams.length) {
    return `<span class="time-spin team-spin" data-team-spin data-team-index="0" tabindex="0" role="button" aria-label="Club select">—</span>`;
  }
  const n = teams.length;
  const i = ((index % n) + n) % n;
  const prev = teams[(i - 1 + n) % n]!;
  const cur = teams[i]!;
  const next = teams[(i + 1) % n]!;
  return `<span class="time-spin team-spin" data-team-spin data-team-index="${i}" tabindex="0" role="button" aria-label="Club select ${cur.label}">${spinTriplet(prev.label, cur.label, next.label)}</span>`;
}

function eraSpinHtml(eras: MenuTeamOption[], index: number): string {
  if (!eras.length) {
    return `<span class="time-spin era-spin" data-era-spin data-era-index="0" data-club-key="" tabindex="0" role="button" aria-label="Team select">—</span>`;
  }
  const n = eras.length;
  const i = ((index % n) + n) % n;
  const cur = eras[i]!;
  const locked = n <= 1;
  const prev = locked ? cur : eras[(i - 1 + n) % n]!;
  const next = locked ? cur : eras[(i + 1) % n]!;
  return `<span class="time-spin era-spin${locked ? " era-locked" : ""}" data-era-spin data-era-index="${i}" data-club-key="${escapeHtml(cur.clubKey)}" tabindex="0" role="button" aria-label="Team select ${cur.eraLabel}">${spinTriplet(prev.eraLabel, cur.eraLabel, next.eraLabel)}</span>`;
}

function paintEraSpin(eraEl: HTMLElement, eras: MenuTeamOption[], eraIdx: number): void {
  if (!eras.length) {
    eraEl.setAttribute("data-era-index", "0");
    eraEl.setAttribute("data-club-key", "");
    eraEl.classList.add("era-locked");
    eraEl.setAttribute("aria-label", "Team select");
    eraEl.innerHTML = "—";
    return;
  }
  const n = eras.length;
  const i = ((eraIdx % n) + n) % n;
  const cur = eras[i]!;
  const locked = n <= 1;
  const prev = locked ? cur : eras[(i - 1 + n) % n]!;
  const next = locked ? cur : eras[(i + 1) % n]!;
  eraEl.setAttribute("data-era-index", String(i));
  eraEl.setAttribute("data-club-key", cur.clubKey);
  eraEl.classList.toggle("era-locked", locked);
  eraEl.setAttribute("aria-label", `Team select ${cur.eraLabel}`);
  eraEl.innerHTML = spinTriplet(prev.eraLabel, cur.eraLabel, next.eraLabel);
}

function leagueSpinHtml(index: number, centerLabel: string): string {
  const n = MENU_TEAM_GROUPS.length;
  const i = ((index % n) + n) % n;
  const prev = MENU_TEAM_GROUP_LABEL[MENU_TEAM_GROUPS[(i - 1 + n) % n]!];
  const next = MENU_TEAM_GROUP_LABEL[MENU_TEAM_GROUPS[(i + 1) % n]!];
  return `<span class="time-spin league-spin" data-league-spin data-league-index="${i}" tabindex="0" role="button" aria-label="League select ${centerLabel}">${spinTriplet(prev, centerLabel, next)}</span>`;
}

function oppositionSpinHtml(teams: MenuTeamOption[], index: number): string {
  if (!teams.length) {
    return `<span class="time-spin opposition-spin" data-opposition-spin data-opposition-index="0" tabindex="0" role="button" aria-label="Opposition select">—</span>`;
  }
  const n = teams.length;
  const i = ((index % n) + n) % n;
  const prev = teams[(i - 1 + n) % n]!;
  const cur = teams[i]!;
  const next = teams[(i + 1) % n]!;
  return `<span class="time-spin opposition-spin" data-opposition-spin data-opposition-index="${i}" tabindex="0" role="button" aria-label="Opposition select ${oppositionRollLabel(cur)}">${spinTriplet(oppositionRollLabel(prev), oppositionRollLabel(cur), oppositionRollLabel(next))}</span>`;
}

function kickCountdownUnit(phase: KickCountdownPhase): string {
  if (phase === "days") return "D";
  if (phase === "hours") return "H";
  if (phase === "minutes") return "M";
  return "S";
}

function kickCountdownBlockHtml(date: string, time: string): string {
  const remaining = kickOffRemainingSeconds(date, time);
  const cd = formatKickCountdown(remaining);
  const unit = kickCountdownUnit(cd.phase);
  const hidden = remaining <= 0 ? " hidden" : "";
  return `<span class="fixture-kick-block"${hidden} data-kick-block><span class="vs">·</span><span class="kick-countdown phase-${cd.phase}" data-kick-count aria-label="Kick-off in ${cd.value} ${cd.phase}"><strong>${cd.value}</strong><span class="kick-unit" data-kick-unit>${unit}</span></span></span>`;
}

function clubHeader(team:TeamRecord,ground:string):string {
  return `<div class="club-meta" style="${clubBadgeStyle(team)}">
                ${teamBadgeHtml(team, { className: "club-crest", size: 52 })}
                <span class="club-line"><span class="club-ground">${escapeHtml(ground)}</span><span class="club-sep">·</span><span class="club-team">${escapeHtml(shortEraName(team.name))}</span></span>
              </div>`;
}

function clubBadgeStyle(team: TeamRecord): string {
  const primary = team.primaryColor || team.defaultKit?.shirt || "#333333";
  const secondary = team.secondaryColor || team.defaultKit?.trim || "#ffffff";
  return `--club-primary:${primary};--club-secondary:${secondary}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// A fast flick can cross several clubs per frame. Measure the final labels once.
const pendingMenuFits = new WeakSet<HTMLElement>();
function scheduleFitMenuLabels(root: HTMLElement): void {
  if (pendingMenuFits.has(root)) return;
  pendingMenuFits.add(root);
  requestAnimationFrame(() => {
    pendingMenuFits.delete(root);
    fitMenuLabels(root);
  });
  const fonts = document.fonts;
  if (fonts?.status === "loading") {
    void fonts.ready.then(() => {
      if (root.isConnected) fitMenuLabels(root);
    });
  }
}

function fitStadiumDial(dial:HTMLElement){
  const label=dial.querySelector("strong");
  if(!label || !dial.clientWidth) return;
  label.style.fontSize="";
  const size=parseFloat(getComputedStyle(label).fontSize);
  if(label.scrollWidth>dial.clientWidth) {
    label.style.fontSize=Math.max(8,size*(dial.clientWidth-2)/label.scrollWidth)+"px";
  }
}

/**
 * Fit title to the equal menu column, shrink stadium·team club line,
 * scale long Club dial names, and shrink next-match abbreviations to the panel.
 */
export function fitMenuLabels(root: HTMLElement): void {
  const stadium=root.querySelector<HTMLElement>("[data-stadium-spin]");
  if(stadium) fitStadiumDial(stadium);
  const stack = root.querySelector<HTMLElement>(".menu-hero-stack");
  const h1 = root.querySelector<HTMLElement>(".menu-hero-stack > h1");
  if (h1) fitGameTitle(h1, h1.clientWidth || stack?.clientWidth || root.clientWidth);

  const line = root.querySelector<HTMLElement>(".club-line");
  if (line) {
    const meta = line.closest<HTMLElement>(".club-meta");
    const crest = meta?.querySelector<HTMLElement>(".club-crest");
    const gap = meta ? parseFloat(getComputedStyle(meta).columnGap) || 12 : 12;
    const stackW = stack?.clientWidth || root.clientWidth || 0;
    // Crest may still be 0×0 before the image lays out — reserve the authored 52px slot.
    const crestW = crest ? (crest.offsetWidth || 52) : 0;
    const metaBudget =
      stackW > 0
        ? Math.max(24, stackW - crestW - gap)
        : meta
          ? Math.max(24, meta.clientWidth - crestW - gap)
          : line.clientWidth || 0;
    line.style.fontSize = "";
    line.style.letterSpacing = "";
    const basePx = parseFloat(getComputedStyle(line).fontSize) || 20;
    fitNowrapToWidth(line, metaBudget, { minPx: 10, basePx });
  }

  fitTeamDialLabels(root);
  fitFixtureMatchLabels(root);
  fitGameplayModeRow(root);
}

/** Intrinsic width of the Gameplay chip row (ignores the 100%-wide flex box). */
function measureGameplayRowWidth(row: HTMLElement): number {
  const prevWidth = row.style.width;
  const prevOverflow = row.style.overflow;
  row.style.width = "max-content";
  row.style.overflow = "visible";
  const w = Math.max(row.scrollWidth, row.getBoundingClientRect().width);
  row.style.width = prevWidth;
  row.style.overflow = prevOverflow;
  return w;
}

/**
 * Fit Gameplay chips (FOOTBALL · … · FLICKBALL) to the panel content width.
 * Always restarts from the CSS base size so a prior undersize can grow again
 * when the column has more room.
 */
export function fitGameplayModeRow(root: HTMLElement): void {
  const labeled =
    root.querySelector<HTMLElement>(".gameplay-fixture") ??
    [...root.querySelectorAll<HTMLElement>(".menu-fixture-labeled")].find(
      (el) => el.querySelector(".fixture-section-label")?.textContent?.trim() === "Gameplay",
    );
  const row = labeled?.querySelector<HTMLElement>(".tod-row");
  if (!labeled || !row) return;

  const style = getComputedStyle(labeled);
  const pad =
    (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const budget = Math.max(8, labeled.clientWidth - pad);
  if (budget < 8) return;

  const opts = [...row.querySelectorAll<HTMLElement>(".tod-opt")];
  row.style.fontSize = "";
  row.style.letterSpacing = "";
  opts.forEach((opt) => {
    opt.style.fontSize = "";
    opt.style.letterSpacing = "";
  });

  const basePx = parseFloat(getComputedStyle(opts[0] ?? row).fontSize) || 13;
  // The optional fifth (League) mode can otherwise be clipped in a phone column.
  const minPx = budget < 325 && opts.length >= 5 ? 9 : 11;
  let size = basePx;
  let tracking = 0.06;
  const apply = () => {
    const font = `${size}px`;
    const track = `${tracking}em`;
    row.style.fontSize = font;
    row.style.letterSpacing = track;
    for (const opt of opts) {
      opt.style.fontSize = font;
      opt.style.letterSpacing = track;
    }
  };
  apply();
  let guard = 0;
  while (measureGameplayRowWidth(row) > budget + 0.5 && size > minPx && guard < 48) {
    size -= 0.5;
    apply();
    guard += 1;
  }
  while (measureGameplayRowWidth(row) > budget + 0.5 && tracking > 0.02 && guard < 72) {
    tracking = Math.max(0.02, tracking - 0.01);
    apply();
    guard += 1;
  }
}

/** Soft-fit next-match detail line; keep 3-letter abbrs readable (never crush to a sliver). */
function fitFixtureMatchLabels(root: HTMLElement): void {
  const main = root.querySelector<HTMLElement>(".fixture-match-main");
  const teams = root.querySelector<HTMLElement>(".fixture-teams");
  if (!teams) return;
  const budget = main?.clientWidth || teams.clientWidth || 0;
  if (budget < 8) return;

  const strongs = [...teams.querySelectorAll<HTMLElement>(":scope > strong")];
  strongs.forEach((s) => {
    s.style.fontSize = "";
    s.style.letterSpacing = "";
  });

  // Abbrs stay at CSS size — 3 letters must remain visible beside the crests.
  const basePx = parseFloat(getComputedStyle(strongs[0] ?? teams).fontSize) || 14;
  for (const s of strongs) {
    s.style.fontSize = `${basePx}px`;
    s.style.letterSpacing = "0.04em";
  }

  const detail = root.querySelector<HTMLElement>(".fixture-detail-row .meta");
  if (detail) {
    detail.style.fontSize = "";
    detail.style.letterSpacing = "";
    const detailBase = parseFloat(getComputedStyle(detail).fontSize) || 12;
    fitNowrapToWidth(detail, budget, { minPx: 9, basePx: detailBase });
  }
}

/** Shrink team selection dial centres (and ghosts) so long names fit the dial column. */
function fitTeamDialLabels(root: HTMLElement): void {
  for (const sel of ["[data-team-spin]", "[data-league-spin]", "[data-era-spin]"]) {
    const spin = root.querySelector<HTMLElement>(sel);
    if (!spin) continue;
    const budget = spin.clientWidth || spin.parentElement?.clientWidth || 0;
    if (budget < 8) continue;
    const strong = spin.querySelector<HTMLElement>("strong");
    if (strong) {
      strong.style.fontSize = "";
      strong.style.letterSpacing = "";
      fitNowrapToWidth(strong, budget, {
        minPx: 9,
        basePx: parseFloat(getComputedStyle(strong).fontSize) || 15,
      });
    }
    const fitted = strong ? parseFloat(strong.style.fontSize) || 15 : 15;
    const ghostPx = Math.max(8, Math.min(10, fitted * 0.68));
    spin.querySelectorAll<HTMLElement>(".spin-ghost").forEach((g) => {
      g.style.fontSize = `${ghostPx}px`;
      g.style.overflow = "hidden";
      g.style.textOverflow = "clip";
      g.style.whiteSpace = "nowrap";
    });
  }
}

/**
 * scrollWidth under overflow:hidden equals the box, and flex children with
 * min-width:0 shrink — temporarily unlock both so we measure real text width.
 */
function measureNowrapWidth(el: HTMLElement): number {
  const prevOverflow = el.style.overflow;
  el.style.overflow = "visible";
  const kids = [...el.children].filter((n): n is HTMLElement => n instanceof HTMLElement);
  const saved = kids.map((k) => ({
    flex: k.style.flex,
    minWidth: k.style.minWidth,
    overflow: k.style.overflow,
  }));
  for (const k of kids) {
    k.style.flex = "0 0 auto";
    k.style.minWidth = "max-content";
    k.style.overflow = "visible";
  }
  const w = el.scrollWidth;
  el.style.overflow = prevOverflow;
  kids.forEach((k, i) => {
    k.style.flex = saved[i]!.flex;
    k.style.minWidth = saved[i]!.minWidth;
    k.style.overflow = saved[i]!.overflow;
  });
  return w;
}

function fitNowrapToWidth(
  el: HTMLElement,
  maxW: number,
  opts: { minPx: number; basePx: number; measureEl?: HTMLElement },
): void {
  if (maxW < 8) return;
  const measure = opts.measureEl ?? el;
  el.style.textOverflow = "clip";
  el.style.whiteSpace = "nowrap";
  measure.style.whiteSpace = "nowrap";
  el.style.fontSize = "";
  let size = opts.basePx;
  let tracking = 0.08;
  const trackingMatch = /^([\d.]+)(em|px)?$/.exec(getComputedStyle(el).letterSpacing.trim());
  if (trackingMatch?.[2] === "em") tracking = Number(trackingMatch[1]);
  else tracking = 0.06;
  el.style.fontSize = `${size}px`;
  el.style.letterSpacing = `${tracking}em`;
  let guard = 0;
  while (measureNowrapWidth(measure) > maxW + 0.5 && size > opts.minPx && guard < 64) {
    size -= 0.5;
    el.style.fontSize = `${size}px`;
    guard += 1;
  }
  while (measureNowrapWidth(measure) > maxW + 0.5 && tracking > 0 && guard < 96) {
    tracking = Math.max(0, tracking - 0.01);
    el.style.letterSpacing = `${tracking}em`;
    guard += 1;
  }
  el.style.overflow = "hidden";
  measure.style.overflow = "hidden";
  measure.style.textOverflow = "clip";
}
