import { layouts, normalizeLocal, sharedHelp, type Layout } from "../football/controls/LocalPlayers";
import { VIEW_ORDER } from "../football/camera/MatchCamera";
import { cleanMenuTitle, MENU_TITLE_LIMIT } from "./GameTitle";
import { matchOptionLabel } from "./MatchOptionLabel";
import { isTableLayout, TABLE_FORMATS } from "../football/table/TableLayouts";
import { bindTimeWeatherSelects, weatherOptionsHtml } from "./MatchSetup";
import { LIGHTING_CHOICES, clampWeatherForTime, type WeatherChoice } from "../football/environment/Environment";
import { DEFAULT_SETTINGS, DEFAULT_MARKER_SCALE, type SavedSettings } from "../core/SaveManager";
import type { AdvertisingBoardRecord } from "../data/schema";
import { clampMatchDuration, DEFAULT_CAMERA_ZOOM } from "../football/constants";
import { applyClubNameAppearance, applyTitleFont, DEFAULT_CLUB_NAME_FONT, DEFAULT_CLUB_NAME_GLOW, DEFAULT_CLUB_NAME_GLOW_DIFFUSION, DEFAULT_CLUB_NAME_INVERT_COLORS, TITLE_FONTS, clampClubNameGlowDiffusion } from "./TitleFonts";
import {
  BIND_LABELS,
  codeLabel,
  DEFAULT_KEY_BINDINGS,
  mergeKeyBindings,
  type BindAction,
  type KeyBindings,
} from "../football/controls/KeyBindings";

const CONTROL_GROUPS: Record<string, BindAction[]> = {
  Attack: ["pass", "shoot", "through", "cross", "chip", "special", "quickBack", "quickForward"],
  Move: ["up", "down", "left", "right", "sprint", "boost"],
  Defend: ["tackle", "switch", "jockey", "secondaryPress", "keeperCharge"],
  View: ["view", "track", "homePortraits", "awayPortraits", "homePlayers", "awayPlayers", "pause"],
};

function pageButtons(label: string, names: string[]) {
  return `<nav class="option-pages" aria-label="${label}">
    ${names.map(name=>`<button type="button" data-page="${name}">${name}</button>`).join("")}
  </nav>`;
}

type OptionsSection = "match" | "gameplay" | "player" | "controls" | "audio" | "display" | "notifications" | "advanced";

export type { OptionsSection };

/** Short tab labels + menu-item titles/hints for the Options hub. */
export const OPTIONS_SECTIONS: { id: OptionsSection; label: string; title: string; hint: string }[] = [
  { id: "match", label: "Match", title: "Match Settings", hint: "Length, weather and time of day" },
  { id: "gameplay", label: "Gameplay", title: "Gameplay", hint: "Game mode and aiming" },
  { id: "player", label: "Player", title: "Player Settings", hint: "Team, runs and player switching" },
  { id: "controls", label: "Controls", title: "Controls", hint: "Touch layout and keyboard bindings" },
  { id: "audio", label: "Audio", title: "Audio", hint: "Volume, crowd and match sounds" },
  { id: "display", label: "Display", title: "Display", hint: "Camera, markers, rings, style and boards" },
  { id: "notifications", label: "Notifications", title: "Notifications", hint: "Match alerts and feedback" },
  { id: "advanced", label: "Advanced", title: "Advanced", hint: "Simulation Lab and diagnostics" },
];

const noticeOptions = [
  { key: "showRestartNotifications", id: "restart-notifications", label: "Set pieces and offsides", desktop: false },
  { key: "showSubNotifications", id: "sub-notifications", label: "Substitutions", desktop: false },
  { key: "showTacticalNotifications", id: "tactical-notifications", label: "Formation and line-up changes", desktop: false },
  { key: "showShotFeedback", id: "shot-feedback", label: "Shot feedback panel", desktop: true },
  { key: "showMatchShortcuts", id: "match-shortcuts", label: "Keyboard shortcuts", desktop: true },
] as const;

export class SettingsMenu {
  private static nextGroup=0;
  private readonly group="options-"+SettingsMenu.nextGroup++;
  readonly root: HTMLElement;
  bindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  private listening: BindAction | null = null;
  private keyListener?: (event: KeyboardEvent) => void;
  private ads: AdvertisingBoardRecord[] = [];
  /** Player-facing Options section (tabs). */
  section: OptionsSection = "match";
  private liveFixture?: { home: string; away: string; simulation: boolean };
  private pending: Partial<SavedSettings> = {};
  private base: SavedSettings | null = null;
  /** Where the active Options UI is painted (overlay card or menu embed host). */
  private contentRoot: HTMLElement;
  private embedded = false;
  onClubNameFontChange?: (font:string)=>void;
  /** Fired when the active Options tab changes (embed or overlay). */
  onSectionChange: ((section: OptionsSection) => void) | null = null;

  get isListening(): boolean {
    return this.listening !== null;
  }

  get isOpen(): boolean {
    return this.embedded || !this.root.hidden;
  }

  get isEmbedded(): boolean {
    return this.embedded;
  }

  constructor(parent: HTMLElement, private readonly mobile = false) {
    this.root = document.createElement("div");
    this.root.className = "editor-screen";
    parent.appendChild(this.root);
    this.contentRoot = this.root;
    this.hide();
    this.root.addEventListener("click", (e) => this.handleOptionsClick(e));
  }

  private handleOptionsClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const tab = target.closest("[data-options-tab]") as HTMLElement | null;
    if (tab && this.contentRoot.contains(tab)) {
      e.preventDefault();
      e.stopPropagation();
      const next = tab.getAttribute("data-options-tab") as OptionsSection | null;
      if (next && OPTIONS_SECTIONS.some((s) => s.id === next)) {
        this.stopListening();
        this.captureAdsFromDom();
        this.section = next;
        this.onSectionChange?.(next);
        this.paint(this.snapshotSettings());
        this.contentRoot.querySelector<HTMLButtonElement>(`[data-options-tab="${next}"]`)?.focus({preventScroll:true});
      }
      return;
    }
    const btn = target.closest("[data-bind]") as HTMLElement | null;
    if (!btn || !this.contentRoot.contains(btn)) return;
    e.preventDefault();
    e.stopPropagation();
    this.startListen(btn.getAttribute("data-bind") as BindAction);
  }

  render(
    settings: SavedSettings,
    ads: AdvertisingBoardRecord[] = [],
    opts?: { embedHost?: HTMLElement; section?: OptionsSection; liveFixture?: SettingsMenu["liveFixture"] },
  ): void {
    this.bindings = mergeKeyBindings(settings.keyBindings);
    this.stopListening();
    this.liveFixture = opts?.liveFixture;
    this.pending = {};
    this.controlPage="Attack";
    this.displayPage="View";
    this.displayTeam="home";
    this.base = { ...settings, keyBindings: { ...mergeKeyBindings(settings.keyBindings) } };
    if (ads.length) this.ads = ads.map((a) => ({ ...a }));
    if (opts?.section && OPTIONS_SECTIONS.some((s) => s.id === opts.section)) {
      this.section = opts.section;
    }
    if (opts?.embedHost) {
      this.embedded = true;
      this.root.hidden = true;
      this.root.innerHTML = "";
      this.contentRoot = opts.embedHost;
      this.contentRoot.onclick = (e) => this.handleOptionsClick(e);
    } else {
      this.embedded = false;
      this.contentRoot = this.root;
      this.root.hidden = false;
    }
    this.paint(settings);
  }

  private navigation(): string {
    return `
        <nav class="options-tabs" aria-label="Options sections">
          ${OPTIONS_SECTIONS.map(
            (s) =>
              `<button type="button" class="options-tab ${this.section === s.id ? "on" : ""}" aria-pressed="${this.section === s.id}" data-options-tab="${s.id}">${s.label}</button>`,
          ).join("")}
        </nav>
      ${this.section==="display" ? `<nav class="display-pages" aria-label="Display settings">
        ${["View","Markers","Rings","Style","Boards"].map(name=>
          `<button type="button" data-display-page="${name}" aria-pressed="${this.displayPage===name}">${name}</button>`).join("")}
      </nav>` : ""}`;
  }

  private controlPage="Attack";
  private displayPage="View";
  private displayTeam="home";

  private paint(settings: SavedSettings): void {
    if (this.embedded) {
      this.contentRoot.innerHTML = `
        ${this.navigation()}
        <div class="options-body options-body-embed">
          ${this.sectionHtml(settings)}
        </div>
        <div class="row-btns settings-footer-actions options-embed-actions">
          <button type="button" class="settings-reset" data-act="reset">Reset all</button>
          <button type="button" data-act="save">Save</button>
        </div>
      `;
      this.bindPaintHandlers(settings);
      return;
    }
    this.contentRoot.innerHTML = `
      <div class="editor-card settings-card options-card">
        <div class="settings-header">
          <div>
            <p class="settings-eyebrow">GOLAÇO SOCCER</p>
            <h2>Options</h2>
          </div>
          <button type="button" class="settings-save" data-act="save">Save</button>
        </div>

        ${this.navigation()}

        <div class="options-body">
          ${this.sectionHtml(settings)}
        </div>

        <div class="row-btns settings-footer-actions">
          <button type="button" class="settings-reset" data-act="reset">Reset all options</button>
          <button data-act="back">Back</button>
        </div>
      </div>
    `;
    this.bindPaintHandlers(settings);
  }

  private sectionHtml(settings: SavedSettings): string {
    switch (this.section) {
      case "match":
        return `
        <section class="settings-section">
          <h3>Match Settings</h3>
          <label>Match length (seconds)
            <input id="dur" type="number" min="120" max="5400" step="30" value="${settings.matchDuration}" />
          </label>
          <label>Time of day
            <select id="tod">
              ${LIGHTING_CHOICES.map((t) => `<option value="${t}" ${settings.timeOfDay === t ? "selected" : ""}>${matchOptionLabel(t)}</option>`).join("")}
            </select>
          </label>
          <label>Weather
            <select id="weather">
              ${weatherOptionsHtml(settings.timeOfDay,settings.weather)}
            </select>
          </label>
        </section>`;
      case "gameplay":
        return `
        <section class="settings-section compact-options">
          <label>Default mode
            <select id="gplay">
              <option value="REAL" ${settings.gameplayMode === "REAL" ? "selected" : ""}>FOOTBALL</option>
              <option value="ARCADE" ${settings.gameplayMode === "ARCADE" ? "selected" : ""}>SOCCER</option>
              <option value="TABLE" ${settings.gameplayMode === "TABLE" ? "selected" : ""}>FOOSBALL</option>
              <option value="FLICK" ${settings.gameplayMode === "FLICK" ? "selected" : ""}>FLICKBALL</option>
            </select>
          </label>
          ${pageButtons("Gameplay options", ["Aiming", "Foosball", "Flickball"])}
          <div data-pane="Aiming">
            <label class="check"><input id="invertY" type="checkbox" ${settings.invertShotY ? "checked" : ""}/> Invert vertical aim</label>
            <label class="check"><input id="pass-target" type="checkbox" ${settings.showPassTargetHighlight ? "checked" : ""}/> Highlight pass target</label>
          </div>
          <div data-pane="Foosball">
            <label>Layout
              <select id="table-layout">
                ${Object.entries(TABLE_FORMATS).map(([id,label]) =>
                `<option value="${id}" ${settings.tableLayoutId === id ? "selected" : ""}>${label}</option>`).join("")}
              </select>
            </label>
            <label>Opponent
              <select id="table-opp">
                <option value="AI" ${settings.tableOpponent === "AI" ? "selected" : ""}>Computer (AI)</option>
                <option value="HUMAN" ${settings.tableOpponent === "HUMAN" ? "selected" : ""}>Hotseat 2P</option>
              </select>
            </label>
            <label>AI difficulty
              <select id="table-diff">
                ${(["EASY", "NORMAL", "HARD", "EXPERT"] as const)
                  .map((d) => `<option value="${d}" ${settings.tableDifficulty === d ? "selected" : ""}>${matchOptionLabel(d)}</option>`)
                  .join("")}
              </select>
            </label>
            <label>First to
              <input id="table-first" type="number" min="1" max="21" value="${settings.tableFirstTo}"/>
            </label>
          </div>
          <div data-pane="Flickball">
            <label>Opponent
              <select id="flick-opp">
                <option value="AI" ${settings.flickOpponent === "AI" ? "selected" : ""}>Computer (AI)</option>
                <option value="HUMAN" ${settings.flickOpponent === "HUMAN" ? "selected" : ""}>Hotseat 2P</option>
              </select>
            </label>
            <label>AI difficulty
              <select id="flick-diff">
                ${(["EASY", "NORMAL", "HARD", "EXPERT"] as const)
                  .map((d) => `<option value="${d}" ${settings.flickDifficulty === d ? "selected" : ""}>${matchOptionLabel(d)}</option>`)
                  .join("")}
              </select>
            </label>
            <label>First to
              <input id="flick-first" type="number" min="1" max="21" value="${settings.flickFirstTo}"/>
            </label>
            <label class="check"><input id="flick-turns" type="checkbox" ${settings.flickTurnBased !== false ? "checked" : ""}/> Take turns</label>
          </div>
        </section>`;
      case "player":
        return `
        <section class="settings-section compact-options player-options">
          <div class="player-heading"><h3>Quick Match</h3>
            ${this.embedded ? '<a class="online-entry" href="?online=1">Online multiplayer ↗</a>' : ""}
          </div>
          <fieldset class="side-picker" id="local-count" aria-label="Quick Match players">
            <div>${[["1","Solo"],["2","Versus"],["coop","Co-op"]].map(([value,label])=>`
              <label><input type="radio" name="${this.group}-local-count" value="${value}" ${value===(settings.local.coop?"coop":String(settings.local.players))?"checked":""}>
              <span><b>${label}</b></span></label>`).join("")}</div>
          </fieldset>
          ${pageButtons("Local player options", ["Setup","Player 1","Player 2"])}
          <div class="local-options" data-pane="Setup">
            <label>Controllers<select id="local-devices">${Object.entries(layouts).map(([key,label])=>`<option value="${key}" ${settings.local.devices===key?"selected":""}>${label}</option>`).join("")}</select></label>
            ${sidePicker(this.group,"local-side","Player 1 team",settings.local.firstSide)}
            <details class="local-keys"><summary>Shared keyboard guide</summary>
              <p class="hint">${sharedHelp}</p>
            </details>
          </div>
          <div data-pane="Player 2">
            <div class="player-switches">
              <label class="check"><input type="checkbox" id="local-runs" ${settings.local.secondRuns?"checked":""}> User Own Runs</label>
              <label class="check versus-only"><input type="checkbox" id="local-subs" ${settings.local.secondSubs?"checked":""}> Auto Subs</label>
              <label class="check"><input type="checkbox" id="local-manual" ${settings.local.secondManual?"checked":""}> Manual Swap</label>
            </div>
            <label>Switching<select id="local-switch">${["nearest","position","role"].map(k=>`<option value="${k}" ${settings.local.secondSwitch===k?"selected":""}>${k[0].toUpperCase()+k.slice(1)}</option>`).join("")}</select></label>
          </div>
          <div data-pane="Player 1">
            ${sidePicker(this.group,"player-side",this.liveFixture ? "Team for this match" : "Simulation team",settings.simulationSide ?? "home",this.liveFixture)}
            <div class="player-switches">
              <label class="check"><input id="user-own-runs" type="checkbox" ${settings.userOwnRuns ? "checked" : ""}/> User Own Runs</label>
              <label class="check"><input id="auto-subs" type="checkbox" ${settings.autoSubs !== false ? "checked" : ""}/> Auto Subs</label>
              <label class="check"><input id="manual-swap" type="checkbox" ${settings.manualSwap ? "checked" : ""}/> Manual Swap</label>
            </div>
            <label>Switching (X / Y)
              <select id="switch-mode">
                <option value="nearest">Nearest to ball</option>
                <option value="position" ${settings.switchMode === "position" ? "selected" : ""}>By position</option>
                <option value="role" ${settings.switchMode === "role" ? "selected" : ""}>Defence / attack</option>
              </select>
            </label>
          </div>
        </section>`;
      case "controls":
        return `
        <section class="settings-section compact-options controls-options">
          <label class="check"><input id="mirror-touch-controls" type="checkbox" ${settings.mirrorTouchControls ? "checked" : ""}/> Mirror touch controls</label>
          ${pageButtons("Keyboard controls", Object.keys(CONTROL_GROUPS))}
          <p class="hint">Select a control, then press a key.</p>
          ${Object.entries(CONTROL_GROUPS).map(([name, actions])=>`
          <div class="bind-grid" data-pane="${name}">
            ${actions.map((act) => {
              const listening = this.listening === act;
              return `<button type="button" class="bind-row ${listening ? "listening" : ""}" data-bind="${act}">
                <span>${BIND_LABELS[act]}</span>
                <strong>${listening ? "Press a key…" : codeLabel(this.bindings[act])}</strong>
              </button>`;
            }).join("")}
          </div>`).join("")}
        </section>`;
      case "audio":
        return `
        <section class="settings-section">
          <h3>Audio</h3>
          <label class="check"><input id="audio-on" type="checkbox" ${settings.audioEnabled !== false ? "checked" : ""}/> Enable audio</label>
          <label class="check"><input id="goal-reaction-audio" type="checkbox" ${settings.goalReactionAudio !== false ? "checked" : ""}/> Goal reaction audio</label>
          <label class="check"><input id="extra-match-sounds" type="checkbox" ${settings.extraMatchSounds ? "checked" : ""}/> Extra match sounds</label>
          <label class="settings-range">Master volume
            <input id="vol" type="range" min="0" max="100" step="1" value="${Math.round((settings.masterVolume ?? 0.7) * 100)}" />
            <span class="settings-range-value" data-vol>${Math.round((settings.masterVolume ?? 0.7) * 100)}%</span>
          </label>
        </section>`;
      case "notifications":
        return `
        <section class="settings-section">
          <h3>Notifications</h3>
          <label class="check"><input id="notifications-enabled" type="checkbox" ${settings.notificationsEnabled ? "checked" : ""}/> Enable match notifications</label>
          ${noticeOptions.filter(option => !this.mobile || !option.desktop).map(({key, id, label}) =>
            `<label class="check"><input id="${id}" type="checkbox" ${settings[key] ? "checked" : ""}/> ${label}</label>`
          ).join("")}
        </section>`;
      case "display":
        const overrides = settings.playerImagesByTeam ?? {};
        const defaultTeams = !settings.usePlayerImages && Object.keys(overrides).length === 1 &&
          Object.keys(DEFAULT_SETTINGS.playerImagesByTeam).every(id => overrides[id]);
        const customTeams = !defaultTeams && Object.keys(overrides).length > 0;
        return `
        <section class="settings-section" data-display-panel="Style">
          <h3>Main menu</h3>
          <label>Menu title
            <input id="menu-title" type="text" maxlength="${MENU_TITLE_LIMIT}" placeholder="GOLAÇO SOCCER" autocomplete="off" spellcheck="false" />
          </label>
          <p class="hint">Clear to restore the original title.</p>
          <label>Title font
            <select id="title-font">
              ${TITLE_FONTS.map((f) => `<option value="${f.id}" ${settings.titleFont === f.id ? "selected" : ""} style="font-family:${f.family.replace(/"/g,"&quot;")}">${f.label}</option>`).join("")}
            </select>
          </label>
          <h3>Stadium &amp; team names</h3>
          <label>Font
            <select id="club-name-font">
              ${TITLE_FONTS.map((f) => `<option value="${f.id}" ${settings.clubNameFont === f.id ? "selected" : ""} style="font-family:${f.family.replace(/"/g,"&quot;")}">${f.label}</option>`).join("")}
            </select>
          </label>
          <label class="check"><input id="club-name-glow" type="checkbox" ${settings.clubNameGlow !== false ? "checked" : ""}/> Text glow</label>
          <label class="settings-range">Glow diffusion
            <input id="club-name-glow-diffusion" type="range" min="0" max="100" step="1" value="${clampClubNameGlowDiffusion(settings.clubNameGlowDiffusion)}" />
            <span class="settings-range-value" data-club-glow-diff>${clampClubNameGlowDiffusion(settings.clubNameGlowDiffusion)}</span>
          </label>
          <label class="check"><input id="club-name-invert" type="checkbox" ${settings.clubNameInvertColors ? "checked" : ""}/> Invert colours</label>
        </section>
        <section class="settings-section" data-display-panel="View">
          <h3>Camera &amp; graphics</h3>
          <label>Graphics
            <select id="gfx">
              ${["LOW", "MEDIUM", "HIGH", "VERY_HIGH"].map((g) => `<option value="${g}" ${settings.graphicsPreset === g ? "selected" : ""}>${g.replace("_"," ")}</option>`).join("")}
            </select>
          </label>
          <label>Camera view
            <select id="view">
              ${VIEW_ORDER
                .map(
                  (g) =>
                    `<option value="${g}" ${settings.viewMode === g ? "selected" : ""}>${
                      g === "BIRD" ? "BIRD'S EYE" : g === "BIRD_FAR" ? "BIRD'S EYE FAR" : g
                    }</option>`,
                )
                .join("")}
            </select>
          </label>
          <label class="check"><input type="checkbox" id="open-bird-view" ${settings.openBirdView ? "checked" : ""}/> Open stands in bird’s-eye view</label>
          <label>Track
            <select id="track">
              <option value="BALL" ${settings.trackMode === "BALL" ? "selected" : ""}>Ball</option>
              <option value="PLAYER" ${settings.trackMode === "PLAYER" ? "selected" : ""}>Player</option>
              <option value="DYNAMIC" ${settings.trackMode === "DYNAMIC" ? "selected" : ""}>Dynamic</option>
            </select>
          </label>
          <label class="settings-range">Zoom
            <input id="camera-zoom" type="range" min="70" max="185" step="5" value="${Math.round(clampZoomPercent(settings.cameraZoom))}" />
            <span class="settings-range-value" data-camera-zoom>${Math.round(clampZoomPercent(settings.cameraZoom))}%</span>
          </label>
          <h3>Pitch &amp; ball</h3>
          <label class="check"><input id="ball-ring" type="checkbox" ${settings.ballGoldRing ? "checked" : ""}/> Gold ring around the ball</label>
          <label class="check"><input id="formation-overlays" type="checkbox" ${settings.formationOverlays ? "checked" : ""}/> Info overlays</label>
          <label class="settings-range">Football size
            <input id="ball-scale" type="range" min="100" max="225" step="5" value="${Math.round(clampBallScalePercent(settings.ballScale))}" />
            <span class="settings-range-value" data-ball-scale>${Math.round(clampBallScalePercent(settings.ballScale))}%</span>
          </label>
          <div class="row-btns settings-inline-actions">
            <button type="button" data-act="reset-ball-scale">Reset ball size</button>
          </div>
        </section>
        <section class="settings-section" data-display-panel="Markers">
          ${teamSwitch("Markers")}
          ${teamVisualSection("Home", "home", settings)}
          ${teamVisualSection("Away", "away", settings)}
          <h3>Images · both teams</h3>
          <label>Player markers &amp; detail bars
            <select id="player-images">
              ${customTeams ? '<option value="custom" selected>Custom team choices</option>' : ""}
              <option value="fans" ${defaultTeams ? "selected" : ""}>Plymouth Argyle Fans XI only</option>
              <option value="photo" ${!customTeams && settings.usePlayerImages ? "selected" : ""}>All teams with photos</option>
              <option value="name" ${!customTeams && !defaultTeams && !settings.usePlayerImages ? "selected" : ""}>Name and number only</option>
            </select>
          </label>
          <p class="hint">A preset replaces individual team choices.</p>
          <label class="check"><input type="checkbox" id="team-emblems" ${settings.useTeamEmblems ? "checked" : ""}/> Team emblems</label>
        </section>
        <section class="settings-section" data-display-panel="Rings">
          ${teamSwitch("Rings")}
          ${teamRings("Home","home",settings)}
          ${teamRings("Away","away",settings)}
          <h3>Selected player · both teams</h3>
          ${selectionPicker("selectionColor","P1",settings.selectionColor,"#41e6ff")}
          ${selectionPicker("selectionColorP2","P2",settings.selectionColorP2,"#ffb648")}
          <label class="check"><input id="ring-energy" type="checkbox" ${settings.ringEnergy !== false ? "checked" : ""}/> Energy inside player ring</label>
          <label class="check"><input id="ring-power" type="checkbox" ${settings.ringPower !== false ? "checked" : ""}/> Pass and shot power inside player ring</label>
        </section>
        <section class="settings-section" data-display-panel="Boards">
          <h3>Advertising boards</h3>
          <p class="hint">Custom boards appear at every ground.</p>
          <label class="check"><input type="checkbox" data-ad-digital ${this.ads[0]?.digital !== false ? "checked" : ""} /> Rotate digital boards</label>
          <div class="ad-edit">
            ${this.ads
              .map(
                (a, i) => `<label class="ad-row">Board ${i + 1}
                  <span>
                    <input aria-label="Board ${i+1} text" data-ad-label="${i}" maxlength="18" value="${escapeAttr(a.label)}" />
                    <input aria-label="Board ${i+1} colour" data-ad-color="${i}" type="color" value="${toHex(a.color)}" />
                  </span>
                </label>`,
              )
              .join("")}
          </div>
        </section>`;
      case "advanced":
        return `
        <section class="settings-section settings-section-lab">
          <h3>Match Simulation Lab</h3>
          <label class="check"><input id="classicSim" type="checkbox" ${settings.includeClassicInSimulations ? "checked" : ""}/> Include Classic Teams in random simulations</label>
          <label class="check"><input id="aiTel" type="checkbox" ${settings.aiAnalysisTelemetry ? "checked" : ""}/> AI analysis telemetry</label>
          <button type="button" class="settings-lab-btn" data-act="sim-lab">Open Match Simulation Lab</button>
        </section>
        <section class="settings-section">
          <h3>Diagnostics</h3>
          <label class="check"><input id="dbg" type="checkbox" ${settings.debug ? "checked" : ""}/> Debug overlay</label>
          <label class="check"><input id="form" type="checkbox" ${settings.formationDebug ? "checked" : ""}/> Formation debug</label>
        </section>`;
      default:
        return "";
    }
  }

  private bindPaintHandlers(_settings: SavedSettings): void {
    const root = this.contentRoot;
    // Keep all controls mounted so switching display pages preserves edits.
    const showDisplay = () => {
      root.querySelectorAll<HTMLElement>("[data-display-panel]").forEach(el=>{
        el.hidden=el.dataset.displayPanel!==this.displayPage;
      });
      root.querySelectorAll<HTMLElement>("[data-team-panel]").forEach(el=>{
        el.hidden=el.dataset.teamPanel!==this.displayTeam;
      });
      root.querySelectorAll<HTMLButtonElement>("[data-display-page],[data-display-team]").forEach(btn=>{
        btn.setAttribute("aria-pressed", String(btn.dataset.displayPage===this.displayPage ||
          btn.dataset.displayTeam===this.displayTeam));
      });
    };
    if (this.section==="display") {
      showDisplay();
      root.querySelectorAll<HTMLButtonElement>("[data-display-page],[data-display-team]").forEach(btn=>{
        btn.onclick=e=>{
          e.stopPropagation();
          if (btn.dataset.displayPage) {
            this.displayPage=btn.dataset.displayPage;
            root.querySelector(".options-body")!.scrollTop=0;
          } else if (btn.dataset.displayTeam) this.displayTeam=btn.dataset.displayTeam;
          showDisplay();
        };
      });
    }
    const pages=root.querySelector<HTMLElement>(".option-pages");
    if (pages) {
      const buttons=pages.querySelectorAll<HTMLButtonElement>("[data-page]");
      const panels=root.querySelectorAll<HTMLElement>("[data-pane]");
      const show=(page:string)=>{
        if (this.section==="controls") {
          this.controlPage=page;
          if (this.listening) {
            this.stopListening();
            this.refreshBindings();
          }
        }
        buttons.forEach(btn=>btn.setAttribute("aria-pressed",String(btn.dataset.page===page)));
        panels.forEach(panel=>{panel.hidden=panel.dataset.pane!==page;});
        root.querySelector(".options-body")!.scrollTop=0;
      };
      buttons.forEach(btn=>btn.onclick=()=>show(btn.dataset.page!));
      const gameplay=root.querySelector<HTMLSelectElement>("#gplay");
      const mode=root.querySelector("#local-count");
      if (gameplay) {
        const update=()=>show(gameplay.value==="TABLE" ? "Foosball" : gameplay.value==="FLICK" ? "Flickball" : "Aiming");
        gameplay.addEventListener("change",update);
        update();
      } else if (mode) {
        const update=()=>{
          const value=mode.querySelector<HTMLInputElement>(":checked")!.value;
          pages.hidden=value==="1";
          root.querySelector("#local-side legend")!.textContent=value==="coop" ? "Shared team" : "Player 1 team";
          show(pages.hidden ? "Player 1" : "Setup");
        };
        mode.addEventListener("change",update);
        update();
      } else show(this.controlPage);
    }
    const time = root.querySelector<HTMLSelectElement>("#tod");
    const weather = root.querySelector<HTMLSelectElement>("#weather");
    if (time && weather) bindTimeWeatherSelects(time,weather);
    root.querySelectorAll<HTMLElement>(".selection-colour").forEach(row=>{
      const picker=row.querySelector<HTMLInputElement>('input[type="color"]')!;
      const toggle=row.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      picker.addEventListener("input",()=>{ toggle.checked=true; });
    });
    const title = root.querySelector<HTMLInputElement>("#menu-title");
    if (title) {
      title.value = cleanMenuTitle(_settings.menuTitle);
      title.addEventListener("keydown", e => {
        if (e.key !== "Escape") e.stopPropagation();
      });
    }
    root.querySelector("#title-font")?.addEventListener("change", (e) => {
      applyTitleFont((e.target as HTMLSelectElement).value);
    });
    const syncClubNameAppearance = () => {
      applyClubNameAppearance({
        clubNameFont: (root.querySelector("#club-name-font") as HTMLSelectElement)?.value ?? DEFAULT_CLUB_NAME_FONT,
        clubNameGlow: (root.querySelector("#club-name-glow") as HTMLInputElement)?.checked ?? DEFAULT_CLUB_NAME_GLOW,
        clubNameGlowDiffusion: Number((root.querySelector("#club-name-glow-diffusion") as HTMLInputElement)?.value ?? DEFAULT_CLUB_NAME_GLOW_DIFFUSION),
        clubNameInvertColors: (root.querySelector("#club-name-invert") as HTMLInputElement)?.checked ?? DEFAULT_CLUB_NAME_INVERT_COLORS,
      });
    };
    root.querySelector<HTMLSelectElement>("#club-name-font")?.addEventListener("change", event=>{
      const font=(event.currentTarget as HTMLSelectElement).value;
      syncClubNameAppearance();
      this.onClubNameFontChange?.(font);
    });
    root.querySelector("#club-name-glow")?.addEventListener("change", syncClubNameAppearance);
    root.querySelector("#club-name-invert")?.addEventListener("change", syncClubNameAppearance);
    const glowDiff = root.querySelector<HTMLInputElement>("#club-name-glow-diffusion");
    glowDiff?.addEventListener("input", () => {
      const label = root.querySelector("[data-club-glow-diff]");
      if (label) label.textContent = glowDiff.value;
      syncClubNameAppearance();
    });
    root.querySelectorAll<HTMLInputElement>("input[type='range'][id$='-portrait-opacity'], input[type='range'][id$='-portrait-scale']").forEach((input) => {
      const label = input.parentElement?.querySelector(".settings-range-value");
      const sync = () => {
        if (!label) return;
        label.textContent = `${input.value}%`;
      };
      input.addEventListener("input", sync);
      sync();
    });
    for (const side of ["home","away"]) {
      const color = root.querySelector<HTMLInputElement>('#'+side+'-ring-color');
      const custom = root.querySelector<HTMLInputElement>('#'+side+'-ring-custom');
      if (color && custom) {
        color.disabled = !custom.checked;
        custom.addEventListener("change",()=>{color.disabled = !custom.checked;});
      }
    }
    const zoomInput = root.querySelector<HTMLInputElement>("#camera-zoom");
    zoomInput?.addEventListener("input", () => {
      const label = root.querySelector("[data-camera-zoom]");
      if (label) label.textContent = `${zoomInput.value}%`;
    });
    const ballScaleInput = root.querySelector<HTMLInputElement>("#ball-scale");
    ballScaleInput?.addEventListener("input", () => {
      const label = root.querySelector("[data-ball-scale]");
      if (label) label.textContent = `${ballScaleInput.value}%`;
    });
    const volInput = root.querySelector<HTMLInputElement>("#vol");
    volInput?.addEventListener("input", () => {
      const label = root.querySelector("[data-vol]");
      if (label) label.textContent = `${volInput.value}%`;
    });
    root.querySelector("[data-act='reset-ball-scale']")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!ballScaleInput) return;
      ballScaleInput.value = "100";
      const label = root.querySelector("[data-ball-scale]");
      if (label) label.textContent = "100%";
    });
  }

  private stopListening(): void {
    if (this.keyListener) window.removeEventListener("keydown", this.keyListener, true);
    this.keyListener = undefined;
    this.listening = null;
  }

  private refreshBindings(): void {
    this.contentRoot.querySelectorAll<HTMLButtonElement>("[data-bind]").forEach(button => {
      const action = button.dataset.bind as BindAction;
      const active = action === this.listening;
      button.classList.toggle("listening", active);
      button.querySelector("strong")!.textContent = active ? "Press a key…" : codeLabel(this.bindings[action]);
    });
  }

  private startListen(act: BindAction): void {
    this.stopListening();
    this.listening = act;
    // Update the rows in place to preserve scroll and keyboard focus.
    this.refreshBindings();
    this.keyListener = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "KeyF") {
        const label = this.contentRoot.querySelector(`[data-bind="${act}"] strong`);
        if (label) label.textContent = "F is fullscreen. Try another key";
        return;
      }
      if (e.code !== "Escape" || act === "pause") {
        const used = (Object.keys(this.bindings) as BindAction[]).find(k => k !== act && this.bindings[k] === e.code);
        if (used) this.bindings[used] = this.bindings[act];
        this.bindings[act] = e.code;
      }
      this.stopListening();
      this.refreshBindings();
    };
    window.addEventListener("keydown", this.keyListener, true);
  }

  private snapshotSettings(): SavedSettings {
    const patch = this.readVisible();
    Object.assign(this.pending, patch);
    const next = {
      ...(this.base ?? patch),
      ...patch,
      keyBindings: { ...this.bindings },
    } as SavedSettings;
    this.base = next;
    return next;
  }

  readAds(): AdvertisingBoardRecord[] {
    this.captureAdsFromDom();
    return this.ads.map((a) => ({ ...a }));
  }

  private captureAdsFromDom(): void {
    const digital = this.contentRoot.querySelector<HTMLInputElement>("[data-ad-digital]");
    if (digital) for (const ad of this.ads) ad.digital = digital.checked;
    this.contentRoot.querySelectorAll<HTMLInputElement>("[data-ad-label]").forEach((input) => {
      const i = Number(input.getAttribute("data-ad-label"));
      if (!this.ads[i]) return;
      this.ads[i] = {
        ...this.ads[i],
        label: input.value.trim() || this.ads[i].label,
      };
    });
    this.contentRoot.querySelectorAll<HTMLInputElement>("[data-ad-color]").forEach((input) => {
      const i = Number(input.getAttribute("data-ad-color"));
      if (!this.ads[i]) return;
      this.ads[i] = { ...this.ads[i], color: toHex(input.value) };
    });
  }

  /** Only fields present on the active Options tab — avoids wiping other sections. */
  private readVisible(): Partial<SavedSettings> {
    const root = this.contentRoot;
    const out: Partial<SavedSettings> = { keyBindings: { ...this.bindings } };
    const dur = root.querySelector("#dur") as HTMLInputElement | null;
    if (dur) out.matchDuration = clampMatchDuration(Number(dur.value));
    const tod = root.querySelector("#tod") as HTMLSelectElement | null;
    if (tod && (tod.value === "RANDOM" || tod.value === "DAY" || tod.value === "EVENING" || tod.value === "NIGHT")) {
      out.timeOfDay = tod.value;
    }
    const weather = root.querySelector("#weather") as HTMLSelectElement | null;
    if (weather && out.timeOfDay) {
      out.weather = clampWeatherForTime(out.timeOfDay,weather.value as WeatherChoice);
    }
    const gplay = root.querySelector("#gplay") as HTMLSelectElement | null;
    if (
      gplay &&
      (gplay.value === "REAL" || gplay.value === "ARCADE" || gplay.value === "TABLE" || gplay.value === "FLICK")
    ) {
      out.gameplayMode = gplay.value;
    }
    const tableLayout = root.querySelector("#table-layout") as HTMLSelectElement | null;
    if (
      tableLayout &&
      isTableLayout(tableLayout.value)
    ) {
      out.tableLayoutId = tableLayout.value;
    }
    const tableOpp = root.querySelector("#table-opp") as HTMLSelectElement | null;
    if (tableOpp && (tableOpp.value === "AI" || tableOpp.value === "HUMAN")) out.tableOpponent = tableOpp.value;
    const tableDiff = root.querySelector("#table-diff") as HTMLSelectElement | null;
    if (
      tableDiff &&
      (tableDiff.value === "EASY" ||
        tableDiff.value === "NORMAL" ||
        tableDiff.value === "HARD" ||
        tableDiff.value === "EXPERT")
    ) {
      out.tableDifficulty = tableDiff.value;
    }
    const tableFirst = root.querySelector("#table-first") as HTMLInputElement | null;
    if (tableFirst) out.tableFirstTo = Math.max(1, Math.min(21, Number(tableFirst.value) || 5));
    const flickOpp = root.querySelector("#flick-opp") as HTMLSelectElement | null;
    if (flickOpp && (flickOpp.value === "AI" || flickOpp.value === "HUMAN")) out.flickOpponent = flickOpp.value;
    const flickDiff = root.querySelector("#flick-diff") as HTMLSelectElement | null;
    if (
      flickDiff &&
      (flickDiff.value === "EASY" ||
        flickDiff.value === "NORMAL" ||
        flickDiff.value === "HARD" ||
        flickDiff.value === "EXPERT")
    ) {
      out.flickDifficulty = flickDiff.value;
    }
    const flickFirst = root.querySelector("#flick-first") as HTMLInputElement | null;
    if (flickFirst) out.flickFirstTo = Math.max(1, Math.min(21, Number(flickFirst.value) || 5));
    const flickTurns = root.querySelector("#flick-turns") as HTMLInputElement | null;
    if (flickTurns) out.flickTurnBased = flickTurns.checked;
    const invertY = root.querySelector("#invertY") as HTMLInputElement | null;
    if (invertY) out.invertShotY = invertY.checked;
    const passTarget = root.querySelector("#pass-target") as HTMLInputElement | null;
    if (passTarget) out.showPassTargetHighlight = passTarget.checked;
    const audioOn = root.querySelector("#audio-on") as HTMLInputElement | null;
    if (audioOn) out.audioEnabled = audioOn.checked;
    const goal = root.querySelector<HTMLInputElement>("#goal-reaction-audio");
    if (goal) out.goalReactionAudio = goal.checked;
    const extras = root.querySelector<HTMLInputElement>("#extra-match-sounds");
    if (extras) out.extraMatchSounds = extras.checked;
    const vol = root.querySelector("#vol") as HTMLInputElement | null;
    if (vol) out.masterVolume = Math.min(1, Math.max(0, Number(vol.value) / 100));
    const gfx = root.querySelector("#gfx") as HTMLSelectElement | null;
    const images = root.querySelector<HTMLSelectElement>("#player-images");
    const mirror = root.querySelector<HTMLInputElement>("#mirror-touch-controls");
    if (mirror) out.mirrorTouchControls = mirror.checked;
    const count = root.querySelector<HTMLInputElement>("#local-count :checked");
    if (count) out.local = normalizeLocal({
      players:count.value==="1" ? 1 : 2, coop:count.value==="coop",
      devices:root.querySelector<HTMLSelectElement>("#local-devices")!.value as Layout,
      firstSide:root.querySelector<HTMLInputElement>("#local-side :checked")!.value==="away"?"away":"home",
      secondManual:root.querySelector<HTMLInputElement>("#local-manual")!.checked,
      secondRuns:root.querySelector<HTMLInputElement>("#local-runs")!.checked,
      secondSubs:root.querySelector<HTMLInputElement>("#local-subs")!.checked,
      secondSwitch:root.querySelector<HTMLSelectElement>("#local-switch")!.value as SavedSettings["switchMode"],
    });
    const side = root.querySelector<HTMLInputElement>("#player-side :checked")?.value;
    if (side === "home" || side === "away") out.simulationSide = side;
    const runs = root.querySelector<HTMLInputElement>("#user-own-runs");
    if (runs) out.userOwnRuns = runs.checked;
    const swap = root.querySelector<HTMLInputElement>("#manual-swap");
    const subs = root.querySelector<HTMLInputElement>("#auto-subs");
    if (subs) out.autoSubs = subs.checked;
    if (swap) out.manualSwap = swap.checked;
    const mode = root.querySelector<HTMLSelectElement>("#switch-mode")?.value;
    if (mode === "nearest" || mode === "position" || mode === "role") out.switchMode = mode;
    const master = root.querySelector<HTMLInputElement>("#notifications-enabled");
    if (master) {
      out.notificationsEnabled = master.checked;
      for (const { key, id } of noticeOptions) {
        const input = root.querySelector<HTMLInputElement>(`#${id}`);
        if (input) out[key] = input.checked;
      }
    }
    if (images && images.value !== "custom") {
      out.usePlayerImages = images.value === "photo";
      out.playerImagesByTeam = images.value === "fans" ? { ...DEFAULT_SETTINGS.playerImagesByTeam } : {};
    }
    const emblems = root.querySelector<HTMLInputElement>("#team-emblems");
    if (emblems) out.useTeamEmblems = emblems.checked;
    if (gfx) out.graphicsPreset = gfx.value as SavedSettings["graphicsPreset"];
    const view = root.querySelector("#view") as HTMLSelectElement | null;
    if (view) out.viewMode = view.value as SavedSettings["viewMode"];
    const openStands = root.querySelector<HTMLInputElement>("#open-bird-view");
    if (openStands) out.openBirdView = openStands.checked;
    const track = root.querySelector("#track") as HTMLSelectElement | null;
    if (track) out.trackMode = track.value as SavedSettings["trackMode"];
    if (root.querySelector("#camera-zoom")) out.cameraZoom = readCameraZoom(root);
    if (root.querySelector("#ball-scale")) out.ballScale = readBallScale(root);
    const title = root.querySelector<HTMLInputElement>("#menu-title");
    if (title) out.menuTitle = cleanMenuTitle(title.value);
    const titleFont = root.querySelector("#title-font") as HTMLSelectElement | null;
    if (titleFont) out.titleFont = titleFont.value;
    const clubNameFont = root.querySelector("#club-name-font") as HTMLSelectElement | null;
    if (clubNameFont) out.clubNameFont = clubNameFont.value;
    const clubNameGlow = root.querySelector("#club-name-glow") as HTMLInputElement | null;
    if (clubNameGlow) out.clubNameGlow = clubNameGlow.checked;
    if (root.querySelector("#club-name-glow-diffusion")) {
      out.clubNameGlowDiffusion = clampClubNameGlowDiffusion(
        Number((root.querySelector("#club-name-glow-diffusion") as HTMLInputElement).value),
      );
    }
    const clubNameInvert = root.querySelector("#club-name-invert") as HTMLInputElement | null;
    if (clubNameInvert) out.clubNameInvertColors = clubNameInvert.checked;
    const ballRing = root.querySelector("#ball-ring") as HTMLInputElement | null;
    if (ballRing) out.ballGoldRing = ballRing.checked;
    const formationOverlays = root.querySelector("#formation-overlays") as HTMLInputElement | null;
    if (formationOverlays) out.formationOverlays = formationOverlays.checked;
    const dbg = root.querySelector("#dbg") as HTMLInputElement | null;
    if (dbg) out.debug = dbg.checked;
    const aiTel = root.querySelector("#aiTel") as HTMLInputElement | null;
    if (aiTel) out.aiAnalysisTelemetry = aiTel.checked;
    const classicSim = root.querySelector("#classicSim") as HTMLInputElement | null;
    if (classicSim) out.includeClassicInSimulations = classicSim.checked;
    const form = root.querySelector("#form") as HTMLInputElement | null;
    if (form) out.formationDebug = form.checked;
    for(const key of ["selectionColor","selectionColorP2"] as const) {
      const enabled=root.querySelector<HTMLInputElement>("#"+key+"-enabled");
      if(enabled) out[key]=enabled.checked ? readColor(root,key,"#ffffff") : "";
    }
    if (root.querySelector("#home-ring")) {
      out.ringEnergy = root.querySelector<HTMLInputElement>("#ring-energy")!.checked;
      out.ringPower = root.querySelector<HTMLInputElement>("#ring-power")!.checked;
      for (const side of ["home","away"] as const) {
        out[side==="home" ? "homeAllRings" : "awayAllRings"] = root.querySelector<HTMLInputElement>('#'+side+'-all-rings')!.checked;
        const custom = root.querySelector<HTMLInputElement>('#'+side+'-ring-custom')!.checked;
        out[side==="home" ? "homeRingColor" : "awayRingColor"] =
          custom ? root.querySelector<HTMLInputElement>('#'+side+'-ring-color')!.value : "";
      }
      out.homeHudRing = (root.querySelector("#home-ring") as HTMLInputElement).checked;
      out.awayHudRing = (root.querySelector("#away-ring") as HTMLInputElement).checked;
      out.homeShowPortraits = (root.querySelector("#home-portraits") as HTMLInputElement).checked;
      out.awayShowPortraits = (root.querySelector("#away-portraits") as HTMLInputElement).checked;
      out.homePortraitOpacity = readOpacity(root, "home-portrait-opacity");
      out.awayPortraitOpacity = readOpacity(root, "away-portrait-opacity");
      out.homePortraitScale = readScale(root, "home-portrait-scale");
      out.awayPortraitScale = readScale(root, "away-portrait-scale");
      out.homePortraitUpright = (root.querySelector("#home-portrait-upright") as HTMLInputElement).checked;
      out.awayPortraitUpright = (root.querySelector("#away-portrait-upright") as HTMLInputElement).checked;
      out.homeHidePlayers = (root.querySelector("#home-hide") as HTMLInputElement).checked;
      out.awayHidePlayers = (root.querySelector("#away-hide") as HTMLInputElement).checked;
      out.homeShowDefLine = (root.querySelector("#home-line-def") as HTMLInputElement).checked;
      out.homeShowMidLine = (root.querySelector("#home-line-mid") as HTMLInputElement).checked;
      out.homeShowAttLine = (root.querySelector("#home-line-att") as HTMLInputElement).checked;
      out.awayShowDefLine = (root.querySelector("#away-line-def") as HTMLInputElement).checked;
      out.awayShowMidLine = (root.querySelector("#away-line-mid") as HTMLInputElement).checked;
      out.awayShowAttLine = (root.querySelector("#away-line-att") as HTMLInputElement).checked;
      out.homeDefLineColor = readColor(root, "home-line-def-color", "#3db7ff");
      out.homeMidLineColor = readColor(root, "home-line-mid-color", "#ffd24a");
      out.homeAttLineColor = readColor(root, "home-line-att-color", "#ff5a6a");
      out.awayDefLineColor = readColor(root, "away-line-def-color", "#7ad0ff");
      out.awayMidLineColor = readColor(root, "away-line-mid-color", "#ffc14d");
      out.awayAttLineColor = readColor(root, "away-line-att-color", "#ff8a9a");
    }
    return out;
  }

  read(): Partial<SavedSettings> {
    return { ...this.pending, ...this.readVisible() };
  }

  hide(): void {
    this.stopListening();
    this.embedded = false;
    if (this.contentRoot !== this.root) {
      this.contentRoot.onclick = null;
      this.contentRoot.innerHTML = "";
    }
    this.contentRoot = this.root;
    this.root.hidden = true;
    this.root.innerHTML = "";
  }
}

function readColor(root: HTMLElement, id: string, fallback: string): string {
  const value = (root.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? fallback;
  return toHex(value);
}

function toHex(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#007A3D";
}

function escapeAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function readOpacity(root: HTMLElement, id: string): number {
  const raw = Number((root.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? 85);
  if (!Number.isFinite(raw)) return 0.85;
  return Math.min(1, Math.max(0, raw / 100));
}

function clampZoomPercent(zoom: number): number {
  const z = Number.isFinite(zoom) ? zoom : DEFAULT_CAMERA_ZOOM;
  return Math.min(185, Math.max(70, Math.round(z * 100)));
}

function readCameraZoom(root: HTMLElement): number {
  const raw = Number((root.querySelector("#camera-zoom") as HTMLInputElement | null)?.value ?? DEFAULT_CAMERA_ZOOM * 100);
  if (!Number.isFinite(raw)) return DEFAULT_CAMERA_ZOOM;
  return Math.min(1.85, Math.max(0.7, raw / 100));
}

function clampBallScalePercent(scale: number): number {
  const z = Number.isFinite(scale) ? scale : 1;
  return Math.min(225, Math.max(100, Math.round(z * 100)));
}

function readBallScale(root: HTMLElement): number {
  const raw = Number((root.querySelector("#ball-scale") as HTMLInputElement | null)?.value ?? 100);
  if (!Number.isFinite(raw)) return 1;
  return Math.min(2.25, Math.max(1, raw / 100));
}

function readScale(root: HTMLElement, id: string): number {
  const raw = Number((root.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? DEFAULT_MARKER_SCALE*100);
  if (!Number.isFinite(raw)) return DEFAULT_MARKER_SCALE;
  return Math.min(5, Math.max(0.4, raw / 100));
}

function teamSwitch(group: string) {
  return `<nav class="team-switch" aria-label="${group} team">
            <button type="button" data-display-team="home">Home</button>
            <button type="button" data-display-team="away">Away</button>
          </nav>`;
}

function teamRings(label: string, side: "home" | "away", settings: SavedSettings): string {
  const color = settings[side==="home" ? "homeRingColor" : "awayRingColor"];
  const custom = /^#[a-f0-9]{6}$/i.test(color);
  const allRings = side === "home" ? settings.homeAllRings : settings.awayAllRings;
  const ring = side === "home" ? settings.homeHudRing : settings.awayHudRing;
  return `
        <div class="team-options" data-team-panel="${side}">
          <h3>${label} rings</h3>
          <label class="check"><input id="${side}-ring" type="checkbox" ${ring ? "checked" : ""}/> Team ring on HUD player</label>
          <label class="check"><input id="${side}-all-rings" type="checkbox" ${allRings ? "checked" : ""}/> Outer ring on every ${side} player</label>
          <label class="check"><input id="${side}-ring-custom" type="checkbox" ${custom ? "checked" : ""}/> Custom outer ring colour</label>
          <label>Outer ring colour <input type="color" id="${side}-ring-color" value="${custom ? color : "#ffffff"}"/></label>
        </div>`;
}

function teamVisualSection(label: string, side: "home" | "away", settings: SavedSettings): string {
  const portraits = side === "home" ? settings.homeShowPortraits : settings.awayShowPortraits;
  const opacity = Math.round((side === "home" ? settings.homePortraitOpacity : settings.awayPortraitOpacity) * 100);
  const scale = Math.round((side === "home" ? settings.homePortraitScale : settings.awayPortraitScale) * 100);
  const upright = side === "home" ? settings.homePortraitUpright : settings.awayPortraitUpright;
  const hide = side === "home" ? settings.homeHidePlayers : settings.awayHidePlayers;
  return `
        <div class="team-options" data-team-panel="${side}" aria-label="${label} markers">
          <label class="check"><input id="${side}-portraits" type="checkbox" ${portraits ? "checked" : ""}/> Show markers under players</label>
          <label class="check"><input id="${side}-portrait-upright" type="checkbox" ${upright ? "checked" : ""}/> Upright markers</label>
          <label class="settings-range">Marker opacity
            <input id="${side}-portrait-opacity" type="range" min="0" max="100" step="1" value="${opacity}" />
            <span class="settings-range-value">${opacity}%</span>
          </label>
          <label class="settings-range">Marker size
            <input id="${side}-portrait-scale" type="range" min="40" max="500" step="5" value="${scale}" />
            <span class="settings-range-value">${scale}%</span>
          </label>
          <label class="check"><input id="${side}-hide" type="checkbox" ${hide ? "checked" : ""}/> Hide 3D players (markers only)</label>
          <h3>Formation lines</h3>
          ${unitLineRow(side, "def", "Defence", settings)}
          ${unitLineRow(side, "mid", "Midfield", settings)}
          ${unitLineRow(side, "att", "Attack", settings)}
        </div>`;
}

function unitLineRow(
  side: "home" | "away",
  kind: "def" | "mid" | "att",
  label: string,
  settings: SavedSettings,
): string {
  const show =
    kind === "def"
      ? side === "home"
        ? settings.homeShowDefLine
        : settings.awayShowDefLine
      : kind === "mid"
        ? side === "home"
          ? settings.homeShowMidLine
          : settings.awayShowMidLine
        : side === "home"
          ? settings.homeShowAttLine
          : settings.awayShowAttLine;
  const color =
    kind === "def"
      ? side === "home"
        ? settings.homeDefLineColor
        : settings.awayDefLineColor
      : kind === "mid"
        ? side === "home"
          ? settings.homeMidLineColor
          : settings.awayMidLineColor
        : side === "home"
          ? settings.homeAttLineColor
          : settings.awayAttLineColor;
  return `<label class="unit-line-row check">
            <input id="${side}-line-${kind}" type="checkbox" ${show ? "checked" : ""}/> ${label} line
            <input id="${side}-line-${kind}-color" type="color" value="${toHex(color)}" aria-label="${side} ${label} line colour" title="${label} line colour" />
          </label>`;
}

function sidePicker(group:string,id:string,title:string,selected:string,fixture?:{home:string;away:string}) {
  return `<fieldset class="side-picker" id="${id}"><legend>${title}</legend>
    <div>${(["home","away"] as const).map(side=>`
      <label><input type="radio" name="${group}-${id}" value="${side}" ${side===selected?"checked":""}>
        <span><b>${side==="home"?"Home":"Away"}</b>${fixture?`<small>${escapeAttr(fixture[side])}</small>`:""}</span>
      </label>`).join("")}</div></fieldset>`;
}

function selectionPicker(id:string,player:string,value:string,fallback:string) {
  return `<div class="selection-colour">
    <label class="check"><input type="checkbox" id="${id}-enabled" ${value?"checked":""}>${player} custom colour</label>
    <input type="color" aria-label="${player} selection ring colour" id="${id}" value="${toHex(value || fallback)}">
  </div>`;
}
