import { HALF_LENGTH } from "../constants";
import type { MatchNotifications } from "../../core/SaveManager";
import { SHOT_LIMIT, shotPercent } from "../controls/ShotCharge";
import type { Match } from "../Match";
import { FootballState } from "../FootballState";
import { isRestartState, restartLabel } from "../Restarts";
import { fitPlayerCardTeamNames, kitMarkerHtml, portraitHtml, playerImagesFor } from "../../ui/Portrait";
import { contrastingKitText } from "../../ui/kitContrast";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";
import { hudFocusPlayers } from "./HudFocus";
import type { KeyBindings } from "../controls/KeyBindings";
import { HUD_CARD_RAISE_MS, hudSheetFading, hudSheetShowing } from "./HudCardRaise";
import { SUB_ANNOUNCE_SECONDS, SUB_ANNOUNCE_FADE_SECONDS, subAnnounceFading, type SubAnnouncement } from "../Substitution";
import { applyPlayerCardFlip, nextPlayerCardFlipY, playerCardFlipSideFromClientX, sportsCardHtml } from "../../ui/playerCardShared";

type PlayerDisplay = Pick<Match,"home"|"away"|"possessing"|"autoplay"|"userSide"|
  "allPlayers"|"shootCharge"|"passMeterFor"> & {
    ball: {x:number;z:number}; controlled: Player | null; untimed?: boolean;
  } & Partial<Pick<Match,"receiveShotPower"|"shotFading"|"secondControlled"|"firstSide"|"coop">>;

export class MatchHUD {
  readonly root: HTMLElement;
  private scoreEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private ftEl!: HTMLElement;
  private homeEl!: HTMLElement;
  private awayEl!: HTMLElement;
  private sheetSizer?: ResizeObserver;
  private homeSheet!: HTMLElement;
  private awaySheet!: HTMLElement;
  private subCards = new WeakMap<HTMLElement, { announcement: SubAnnouncement; images: boolean }>();
  private homeSubEl!: HTMLElement;
  private awaySubEl!: HTMLElement;
  private lastScore = "";
  private lastState?: FootballState;
  private shotEl!: HTMLElement;
  private spotEl!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private lastHomeId = "";
  private lastAwayId = "";
  private sheetMatch?: PlayerDisplay;
  private sheetFocus?: ReturnType<typeof hudFocusPlayers>;
  private lastDom = 0;
  private built = false;
  private homeSheetUntil = 0;
  private awaySheetUntil = 0;

  constructor(parent: HTMLElement, private readonly externalScore = false, private readonly mobile = false,
    private readonly openFormation?: () => void) {
    this.root = document.createElement("div");
    this.root.className = "hud";
    this.root.hidden = true;
    parent.appendChild(this.root);
    this.build();
    // Size both faces from the real HUD border box, including safe-area and radar constraints.
    if (typeof ResizeObserver !== "undefined") {
      this.sheetSizer = new ResizeObserver(entries => {
        for (const entry of entries) {
          const sheet = entry.target === this.homeEl ? this.homeSheet : this.awaySheet;
          const width = entry.borderBoxSize?.[0]?.inlineSize || entry.target.getBoundingClientRect().width;
          const base = parseFloat(getComputedStyle(sheet).getPropertyValue("--hud-sheet-width"));
          if (width && base) sheet.style.scale = String(width / base);
        }
      });
      this.sheetSizer.observe(this.homeEl);
      this.sheetSizer.observe(this.awayEl);
    }
  }

  setBindings(_bindings: KeyBindings): void {}

  hide(): void {
    this.sheetMatch = this.sheetFocus = undefined;
    this.homeSheetUntil = this.awaySheetUntil = 0;
    this.syncSheets(performance.now());
    this.root.hidden = true;
  }

  show(): void {
    if (this.root.hidden) this.lastDom = -Infinity;
    this.root.hidden = false;
  }

  private build(): void {
    this.root.innerHTML = `
      <div class="hud-score" hidden></div>
      <div role="status" class="hud-sub hud-sub-home" data-sub="home" hidden></div>
      <div role="status" class="hud-sub hud-sub-away" data-sub="away" hidden></div>
      <div class="hud-auto" role="status" hidden></div>
      <div class="hud-toast hud-auto" role="status" hidden></div>
      <div class="hud-ft" hidden>FULL TIME</div>
      <div class="hud-bottom">
        <div class="hud-slot hud-home-slot">
          <div class="hud-player-sheet" data-sheet="home" hidden></div>
          <div class="hud-card hud-home-card" data-kind="home" hidden></div>
        </div>
        <button type="button" class="radar" id="radar-wrap" aria-label="Open Formation" title="Formation"
          ${this.openFormation ? "" : "disabled"}><canvas id="radar-canvas" width="320" height="208"></canvas></button>
        <div class="hud-slot hud-opp-slot">
          <div class="hud-player-sheet" data-sheet="away" hidden></div>
          <div class="hud-card hud-opp-card" data-kind="away" hidden></div>
        </div>
      </div>
      <div class="hud-shot" hidden>SHOT TARGET</div>
      <div class="spot-hud" hidden>
        <div class="spot-summary">
          <span data-spot-kind>FREE KICK</span>
          <span data-spot-result role="status">Tap the pitch to place the ball</span>
        </div>
        <div class="spot-actions" role="group" aria-label="Practise a kick">
          <button type="button" data-act="spot-place" data-id="left" aria-label="Free kick from the left, 23 metres">Left</button>
          <button type="button" data-act="spot-place" data-id="right" aria-label="Free kick from the right, 23 metres">Right</button>
          <button type="button" data-act="spot-place" data-id="penalty">Penalty</button>
          <button type="button" data-act="spot-reset" title="Return to the default spot">Reset</button>
          <button type="button" data-act="spot-repeat" title="Repeat from this spot">Retry</button>
        </div>
      </div>
    `;
    this.scoreEl = this.root.querySelector(".hud-score")!;
    this.bannerEl = this.root.querySelector(".hud-auto")!;
    this.toastEl = this.root.querySelector(".hud-toast")!;
    this.ftEl = this.root.querySelector(".hud-ft")!;
    this.homeEl = this.root.querySelector(".hud-home-card")!;
    this.awayEl = this.root.querySelector(".hud-opp-card")!;
    this.homeSheet = this.root.querySelector('[data-sheet="home"]')!;
    this.awaySheet = this.root.querySelector('[data-sheet="away"]')!;
    this.homeSubEl = this.root.querySelector('[data-sub="home"]')!;
    this.awaySubEl = this.root.querySelector('[data-sub="away"]')!;
    this.shotEl = this.root.querySelector(".hud-shot")!;
    this.spotEl = this.root.querySelector(".spot-hud")!;
    this.radarCanvas = this.root.querySelector("#radar-canvas")!;
    this.root.querySelector("#radar-wrap")!.addEventListener("click", e => {
      e.stopPropagation();
      this.openFormation?.();
    });
    this.homeEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleSheet("home");
    });
    this.awayEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleSheet("away");
    });
    for (const side of ["home", "away"] as const) {
      const sheet = side === "home" ? this.homeSheet : this.awaySheet;
      const flip = (e: MouseEvent | KeyboardEvent) => {
        e.stopPropagation();
        if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        const card = sheet.querySelector<HTMLElement>(".player-card");
        if (!card || (e instanceof KeyboardEvent && e.repeat)) return;
        const edge = e instanceof MouseEvent ? playerCardFlipSideFromClientX(card, e.clientX) : "right";
        const angle = parseFloat(card.style.getPropertyValue("--card-flip-y")) || 0;
        applyPlayerCardFlip(card, nextPlayerCardFlipY(angle, edge));
        this.setSheetUntil(side, performance.now() + HUD_CARD_RAISE_MS);
      };
      sheet.addEventListener("click", flip);
      sheet.addEventListener("keydown", flip);
    }
    this.built = true;
  }

  private setSheetUntil(side: "home" | "away", until: number): void {
    if (side === "home") this.homeSheetUntil = until;
    else this.awaySheetUntil = until;
    this.syncSheets(performance.now());
  }

  private toggleSheet(side: "home" | "away"): void {
    const sheet = side === "home" ? this.homeSheet : this.awaySheet;
    if (!sheet.hidden && !sheet.classList.contains("fade-out")) {
      return this.setSheetUntil(side, performance.now());
    }
    const player = this.sheetFocus?.[side];
    const team = this.sheetMatch?.[player?.side ?? side];
    const sp = team?.roster.find(entry => entry.player.id === player?.id);
    if (!team || !sp) return;
    const record = team.record;
    sheet.innerHTML = sportsCardHtml(sp, {
      team: record, teamName: record.name, teamColor: record.primaryColor,
      teamSecondaryColor: record.secondaryColor,
    }, { flipped: false, profileView: "hex", surnameOnly: true });
    this.setSheetUntil(side, performance.now() + HUD_CARD_RAISE_MS);
    // Hidden sheets have no measurable header until setSheetUntil reveals them.
    fitPlayerCardTeamNames(sheet);
    document.fonts?.ready.then(() => {
      if (sheet.isConnected && !sheet.hidden) fitPlayerCardTeamNames(sheet);
    });
  }

  private syncSheets(now: number): void {
    this.applySheet(this.homeSheet, this.homeSheetUntil, now);
    this.applySheet(this.awaySheet, this.awaySheetUntil, now);
  }

  private applySheet(el: HTMLElement, until: number, now: number): void {
    const showing = hudSheetShowing(until, now);
    const fading = hudSheetFading(until, now);
    el.hidden = !showing;
    el.classList.toggle("fade-out", fading);
  }

  render(match: Match, autoplay: boolean, notifications: MatchNotifications): void {
    if (!this.built) this.build();
    const now = performance.now();
    if (now - this.lastDom > 70 || this.lastState !== match.state) {
      this.lastState = match.state;
      this.lastDom = now;
      this.updateDom(match, autoplay, notifications);
    }
    this.syncSheets(now);
    this.drawRadar(match);
  }

  private updateDom(match: Match, _autoplay: boolean, notifications: MatchNotifications): void {
    const ceremony = match.state === FootballState.GOAL_CELEBRATION ||
      match.state === FootballState.HALF_TIME || match.state === FootballState.FULL_TIME;
    this.scoreEl.hidden = ceremony || this.externalScore;
    const score = `
      <span class="home">${escapeHtml(match.home.record.abbreviation)}</span>
      <strong>${match.homeScore} – ${match.awayScore}</strong>
      <span class="away">${escapeHtml(match.away.record.abbreviation)}</span>
      <span class="clock">${match.clock.display()}</span>
    `;
    if (!this.externalScore && score !== this.lastScore) {
      this.scoreEl.innerHTML = score;
      this.lastScore = score;
      this.scoreEl.style.setProperty("--home-strip", match.home.kit.shirt);
      this.scoreEl.style.setProperty("--away-strip", match.away.kit.shirt);
    }
    const restart = isRestartState(match.state) && match.practice !== "spot";
    const mobileStrike = this.mobile && match.shootCharge > 0;
    const restartToast = /^(CORNER|FREE KICK|PENALTY|GOAL KICK|THROW-IN|OFFSIDE|BALL RETURNED)( ·|$)/.test(match.cameraToast);
    const enabled = notifications.notificationsEnabled;
    const showRestarts = enabled && notifications.showRestartNotifications;
    const showToast = restartToast ? showRestarts : enabled && notifications.showTacticalNotifications;
    this.toastEl.hidden = !showToast || ceremony || mobileStrike || match.cameraToastT <= 0;
    this.toastEl.textContent = this.mobile
      ? match.cameraToast.replace("SPACE TO SKIP", "TAP TO SKIP").replace(" · X TO SHOOT", "")
      : match.cameraToast;
    this.bannerEl.hidden = !showRestarts || mobileStrike || !restart || !this.toastEl.hidden;
    this.bannerEl.textContent = isRestartState(match.state) ? restartLabel(match.state) : "";
    const side = restart && match.restartSide;
    for (const el of [this.toastEl, this.bannerEl]) {
      if (el.hidden) continue;
      const club = side && (el === this.bannerEl || restartToast) ? match[side].record : null;
      if (club) {
        el.dataset.team = club.abbreviation;
        el.style.setProperty("--notice-kit", club.primaryColor);
        el.style.setProperty("--notice-text", contrastingKitText(club.primaryColor, club.secondaryColor));
      } else delete el.dataset.team;
    }
    this.ftEl.hidden = true;
    this.shotEl.hidden = !enabled || !notifications.showShotFeedback || ceremony || this.mobile || !match.shotTarget || !match.shootCharge;
    if (!this.shotEl.hidden) {
      const late = match.shotFading || match.shootCharge > SHOT_LIMIT;
      this.shotEl.classList.toggle("hot",late);
      const cue = match.shotFading ? "HOLD TO FEINT" : late ? "OVERHIT" :
        match.shootCharge >= .4 ? "RELEASE" : match.shootCharge < .26 ? "LOW" : "DRIVE";
      this.shotEl.textContent = `SHOT  ·  ${shotPercent(match.shootCharge)}%  ·  ${cue}`;
    }
    this.spotEl.hidden = match.practice !== "spot";
    if(!this.spotEl.hidden && match.spotKick){
      const spot=match.spotKick;
      const distance=Math.hypot(HALF_LENGTH*spot.goalDir-spot.ballX,spot.ballZ);
      const label=spot.kind==="PENALTY" ? "PENALTY" : "FREE KICK";
      const kind=this.spotEl.querySelector("[data-spot-kind]")!;
      const result=this.spotEl.querySelector("[data-spot-result]")!;
      const title=label+" · "+distance.toFixed(1)+" m";
      const feedback=match.practiceResult ? "Last · "+match.practiceResult : "Tap the pitch to place the ball";
      if(kind.textContent!==title) kind.textContent=title;
      if(result.textContent!==feedback) result.textContent=feedback;
    }

    this.updatePlayers(match);
    const subs = enabled && notifications.showSubNotifications ? match.subAnnouncements : [];
    this.syncSubBanner(this.homeSubEl, match.home.record.id, subs.find((a) => a.side === "home") ?? null);
    this.syncSubBanner(this.awaySubEl, match.away.record.id, subs.find((a) => a.side === "away") ?? null);
  }

  renderPlayers(match:PlayerDisplay,length:number,width:number,force=false,focus?:ReturnType<typeof hudFocusPlayers>): void {
    const now=performance.now();
    if(force || now-this.lastDom>70) {
      this.lastDom=now;
      this.updatePlayers(match,focus);
    }
    this.syncSheets(now);
    this.drawRadar(match,length,width);
  }

  private updatePlayers(match:PlayerDisplay, focus=hudFocusPlayers(match.possessing, match.allPlayers(), match.ball.x, match.ball.z, match.userSide)): void {
    // Keep the meter on the runner the user is actually driving, even off the ball.
    if (!match.autoplay && match.controlled && match.controlled.side === match.userSide) {
      focus[match.userSide] = match.controlled;
    }
    if (match.secondControlled) focus[match.secondControlled.side]=match.secondControlled;
    if (match.coop && match.controlled) {
      focus.home=match.coop.p2Leads ? match.coop.runner : match.controlled;
      focus.away=match.coop.p2Leads ? match.controlled : match.coop.runner;
      this.homeEl.dataset.seat="P1";
      this.awayEl.dataset.seat="P2";
    } else if (match.firstSide) {
      this.homeEl.dataset.seat=match.firstSide==="home"?"P1":"P2";
      this.awayEl.dataset.seat=match.firstSide==="away"?"P1":"P2";
    }
    this.fillCard(this.homeEl, focus.home, match, false);
    this.fillCard(this.awayEl, focus.away, match, true);
    // Only build the raised card on demand. Its identity stays fixed through possession changes.
    if (this.sheetMatch !== match) this.homeSheetUntil = this.awaySheetUntil = 0;
    this.sheetMatch = match;
    this.sheetFocus = focus;
  }

  private syncSubBanner(el: HTMLElement, teamId: string, ann: SubAnnouncement | null): void {
    if (!ann) {
      if (el.hidden) return;
      el.hidden = true;
      el.classList.remove("fade-out");
      el.replaceChildren();
      this.subCards.delete(el);
      return;
    }
    el.hidden = false;
    // Use the match clock so pausing and consecutive subs preserve the drawer position.
    const closing = subAnnounceFading(ann.age);
    const remaining = closing ? (SUB_ANNOUNCE_SECONDS - ann.age) / SUB_ANNOUNCE_FADE_SECONDS : ann.age / .65;
    const open = Math.max(0, Math.min(1, remaining));
    el.classList.toggle("fade-out", closing);
    if (open < 1) {
      const closed = 1 - open * open * (3 - 2 * open);
      el.style.setProperty("--sub-closed", String(closed));
    } else if (el.style.getPropertyValue("--sub-closed")) {
      el.style.removeProperty("--sub-closed");
    }
    const current = this.subCards.get(el);
    if (current?.announcement === ann && current.images === playerImagesFor(teamId)) return;
    this.subCards.set(el, { announcement: ann, images: playerImagesFor(teamId) });
    el.style.setProperty("--sub-strip", ann.teamColor);
    const row = (direction: "off" | "on", name: string, number: number, portraitAsset: string | null) => {
      const portrait = portraitHtml({ displayName: name, appearance: { portraitAsset } },
        number, ann.teamColor, { teamId, textColor: contrastingKitText(ann.teamColor) });
      return `<div class="hud-sub-row ${direction}">
        <div aria-hidden="true">${portrait}</div>
        <div class="hud-sub-meta">
          <span class="num">${number}</span>
          <span class="dir">${direction === "off" ? "↓ OFF" : "↑ ON"}</span>
          <span class="name">${escapeHtml(name)}</span>
        </div>
      </div>`;
    };
    el.innerHTML = `
      <div class="hud-sub-tag">SUBSTITUTION</div>
      ${row("off", ann.offName, ann.offNumber, ann.offPortrait)}
      ${row("on", ann.onName, ann.onNumber, ann.onPortrait)}
    `;
  }

  private fillCard(el: HTMLElement, player: Player | null, match: PlayerDisplay, opp: boolean): void {
    if (!player) {
      el.hidden = true;
      if (opp) this.lastAwayId = "";
      else this.lastHomeId = "";
      return;
    }
    el.hidden = false;
    el.classList.toggle("away", opp);
    const teamId = match[player.side].record.id;
    const key = playerImagesFor(teamId) ? player.id : `kit:${player.id}`;
    const cache = opp ? this.lastAwayId : this.lastHomeId;
    if (key !== cache) {
      if (opp) this.lastAwayId = key;
      else this.lastHomeId = key;
      const team = player.side === "home" ? match.home : match.away;
      const primaryColor = match.untimed ? team.kit.shirt : team.record.primaryColor;
      const secondaryColor = match.untimed ? team.kit.trim || team.record.secondaryColor : team.record.secondaryColor;
      el.style.setProperty("--hud-primary", primaryColor);
      el.style.setProperty("--hud-secondary", secondaryColor);
      el.innerHTML = `
        ${kitMarkerHtml(player, player.shirtNumber, {
          teamId,
          primaryColor, textColor: contrastingKitText(primaryColor, secondaryColor),
          className: "kit-marker-hud",
        })}
        <div>
          <div class="row">
            <span class="num">#${player.shirtNumber}</span>
            <span class="name">${escapeHtml(player.displayName.toUpperCase())}</span>
            <span class="pos">${player.position}</span>
            <span class="ovr">OVR ${player.overall}</span>
          </div>
          <div class="energy" role="img"><span></span><i></i></div>
          <div class="kick-power" role="meter" aria-label="Kick power" aria-valuemin="0" aria-valuemax="100"><span></span></div>
          <div class="stats"></div>
        </div>
      `;
    }
    const bar = el.querySelector<HTMLElement>(".energy")!;
    const stats = el.querySelector(".stats");
    const energy = player.energy;
    const reserve = Math.round(100*(energy.secondWind ? energy.effortRemaining : energy.sprintReserve ?? 1));
    const speed = Math.round(100*Math.min(1,(player.speed || 0)/topSpeedFromPace(player.attrs?.pace ?? 70,true,false)));
    bar.style.setProperty("--stamina", energy.percent+"%");
    bar.style.setProperty("--capacity", Math.round(100*(energy.capacity ?? 1))+"%");
    bar.style.setProperty("--reserve", reserve+"%");
    bar.style.setProperty("--pace", speed+"%");
    bar.dataset.effort = energy.secondWind ? "late" : energy.canSprint === false ? "rest" : player.boosting ? "burst" : "ready";
    bar.setAttribute("aria-label", `Stamina ${energy.percent}%, ${energy.secondWind ? "final effort" : "sprint"} ${reserve}%, speed ${speed}%`);
    el.classList.toggle("booked", player.yellowCards >= 1);
    if (stats) {
      stats.textContent = player.boosting ? `SPEED BURST · ENERGY ${player.energy.percent}%` : "";
    }
    const meter = el.querySelector<HTMLElement>(".kick-power")!;
    const shot = match.possessing === player ? match.shootCharge
      : match.controlled === player ? match.receiveShotPower ?? 0 : 0;
    const pass = shot > 0 ? 0 : match.passMeterFor(player);
    const percent = shot ? shotPercent(shot) : Math.round(100 * Math.min(1, pass));
    meter.dataset.kind = shot ? "shot" : pass ? "pass" : "idle";
    meter.classList.toggle("hot", shot > SHOT_LIMIT || (shot > 0 && !!match.shotFading));
    meter.setAttribute("aria-valuenow", String(percent));
    meter.setAttribute("aria-valuetext", percent ? `${shot ? "Shot" : "Pass"} ${percent}%` : "Ready");
    meter.style.setProperty("--power", `${percent}%`);
  }

  private drawRadar(match: PlayerDisplay, length=105, width=68): void {
    const canvas = this.radarCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 160, 104);
    ctx.fillStyle = "rgba(4,25,28,.83)";
    ctx.fillRect(0, 0, 160, 104);
    ctx.strokeStyle = "rgba(235,255,246,.45)";
    ctx.lineWidth = .7;
    const circle = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
    };
    ctx.strokeRect(9, 6, 142, 92);
    ctx.strokeRect(9, 6, 71, 92);
    circle(80, 52, 12.4);
    ctx.stroke();
    for (const sign of [-1, 1]) {
      const end = 80 - sign * 71;
      ctx.strokeRect(end, 25, sign * 22, 54);
      ctx.strokeRect(end, 39.5, sign * 7.5, 25);
      ctx.strokeRect(end, 47, -sign * 4, 10);
    }
    const mapX = (x: number) => 80 + x * 142 / length;
    const mapZ = (z: number) => 52 + z * 92 / width;
    for (const p of match.allPlayers()) {
      const x = mapX(p.x), y = mapZ(p.z);
      if (p === match.controlled || p===match.secondControlled || p===match.coop?.runner) {
        circle(x, y, 4.7);
        ctx.strokeStyle = match.coop ? (match.coop.seat(p)==="P1"?"#41e6ff":"#ffb648") : match.firstSide ? (p.side===match.firstSide?"#41e6ff":"#ffb648") : "#ffda74";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.fillStyle = match[p.side].kit.shirt;
      ctx.strokeStyle = p.isGK ? "#ffda74" : "#dff6ff";
      ctx.lineWidth = p.isGK ? 1.2 : .55;
      if (p.side === "home") circle(x, y, 2.5);
      else {
        ctx.beginPath();
        ctx.moveTo(x, y - 3.1);
        ctx.lineTo(x + 3.1, y);
        ctx.lineTo(x, y + 3.1);
        ctx.lineTo(x - 3.1, y);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
    circle(mapX(match.ball.x), mapZ(match.ball.z), 2.7);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.strokeStyle = "#07121e";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  dispose(): void {
    this.sheetSizer?.disconnect();
    this.root.remove();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
