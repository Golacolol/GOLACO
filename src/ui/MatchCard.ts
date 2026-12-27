import { shortEraName } from "../data/classicTeams/era";
import type { Match } from "../football/Match";
import { DEFAULT_KICK_OFF_TIME, MATCH_CARD_FADE_LEAD } from "../football/constants";
import { goalMinuteLabel } from "../football/GoalEvent";
import { escapeHtml } from "./playerCardShared";
import { teamBadgeHtml, useTeamEmblems } from "./Portrait";

export type MatchCardPhase = "live" | "kickoff" | "goal" | "half" | "full";

export function matchCardLabel(phase: MatchCardPhase): string {
  if (phase === "live") return "MATCH SCORE";
  if (phase === "kickoff") return "KICK-OFF";
  if (phase === "goal") return "GOAL";
  if (phase === "half") return "HALF TIME";
  return "FULL TIME";
}

export function matchCardShowsScorers(phase: MatchCardPhase): boolean {
  return phase !== "kickoff";
}

export function shouldFadeMatchCard(secondsLeft: number, lead = MATCH_CARD_FADE_LEAD): boolean {
  return secondsLeft <= lead;
}

type ScoreData = Pick<Match,"home"|"away"|"homeScore"|"awayScore"|"goals"|"stadium"|"kickOffTime"> & {
  clock: Pick<Match["clock"],"duration"|"display">;
  figures?: Match["figures"];
  untimed?: boolean;
  resultLabel?: string;
};

export class MatchCard {
  readonly root: HTMLElement;
  private shownKey = "";
  private clock?: HTMLElement;
  private liveMatch?: ScoreData;
  private collapseTimer?: number;
  private refreshPage?: () => void;

  constructor(parent: HTMLElement, _mobile = false) {
    this.root = document.createElement("div");
    this.root.className = "match-card";
    this.root.hidden = true;
    this.root.addEventListener("click", () => this.toggleScore());
    this.root.addEventListener("keydown", e => {
      if (!this.liveMatch || e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      e.stopPropagation();
      this.toggleScore();
    });
    parent.appendChild(this.root);
  }

  private cancelExpansion() {
    window.clearTimeout(this.collapseTimer);
    this.collapseTimer = undefined;
    this.liveMatch = undefined;
  }

  private toggleScore() {
    const match = this.liveMatch;
    if (!match) return;
    if (this.collapseTimer !== undefined) {
      this.cancelExpansion();
      this.compact(match);
      return;
    }
    this.show(match, "live");
    this.liveMatch = match;
    this.delayCollapse(match);
  }

  private delayCollapse(match: ScoreData) {
    window.clearTimeout(this.collapseTimer);
    this.collapseTimer = window.setTimeout(() => {
      this.collapseTimer = undefined;
      this.compact(match);
    }, 5000);
  }

  show(match: ScoreData, phase: MatchCardPhase): void {
    this.cancelExpansion();
    const key = `${useTeamEmblems}|${match.home.record.id}|${match.away.record.id}|${phase}|${match.homeScore}|${match.awayScore}|${match.goals.length}`;
    if (!this.root.hidden && this.shownKey === key && !this.root.classList.contains("compact")) return;
    const previousHeight = this.root.hidden ? 0 : this.root.offsetHeight;
    this.root.classList.remove("compact");
    this.shownKey = key;
    this.root.classList.remove("fade-out");
    this.root.hidden = false;
    const homeGoals = match.goals.filter((g) => g.scoringTeam === "home");
    const awayGoals = match.goals.filter((g) => g.scoringTeam === "away");
    const duration = match.untimed ? 0 : match.clock.duration;
    this.root.dataset.phase = phase;
    if (phase === "live") {
      this.root.tabIndex = 0;
      this.root.setAttribute("role", "button");
      this.root.setAttribute("aria-expanded", "true");
      this.root.setAttribute("aria-label", `${match.home.record.name} ${match.homeScore} – ${match.awayScore} ${match.away.record.name}. Hide scorers`);
    } else {
      this.root.setAttribute("role", "status");
      this.root.removeAttribute("tabindex");
      this.root.removeAttribute("aria-label");
      this.root.removeAttribute("aria-expanded");
    }
    this.root.style.setProperty("--home-strip",match.home.kit.shirt);
    this.root.style.setProperty("--away-strip",match.away.kit.shirt);
    const goal = phase === "goal" ? match.goals.at(-1) : undefined;
    const scorers = matchCardShowsScorers(phase) && match.goals.length
      ? `<div class="match-card-scorers">
            <div>${scorerLines(homeGoals, duration, goal)}</div>
            <div>${scorerLines(awayGoals, duration, goal)}</div>
          </div>`
      : "";
    const home = match.home.record;
    const away = match.away.record;
    const label = goal ? `GOAL · ${escapeHtml((goal.scoringTeam === "home" ? home : away).name)}` : phase==="full" && match.resultLabel ? escapeHtml(match.resultLabel) : matchCardLabel(phase);
    const pages = match.figures && (phase === "live" || phase === "half" || phase === "full");
    this.refreshPage = undefined;
    this.root.innerHTML = `
      <time class="match-card-clock"></time>
      <div class="match-card-phase">${label}</div>
      <div class="match-card-teams">
        <div class="match-card-club">
          <div class="match-card-club-text">
            <strong>${escapeHtml(home.abbreviation)}</strong>
            <span>${escapeHtml(shortEraName(home.name))}</span>
          </div>
          ${teamBadgeHtml(home, { className: "match-card-crest", size: 52 })}
        </div>
        <div class="match-card-score">
          <span class="match-card-num">${match.homeScore}</span>
          <span class="match-card-sep">–</span>
          <span class="match-card-num">${match.awayScore}</span>
        </div>
        <div class="match-card-club away">
          ${teamBadgeHtml(away, { className: "match-card-crest", size: 52 })}
          <div class="match-card-club-text">
            <strong>${escapeHtml(away.abbreviation)}</strong>
            <span>${escapeHtml(shortEraName(away.name))}</span>
          </div>
        </div>
      </div>
      ${pages ? `<div class="match-page">${scorers}</div>
        <div class="match-card-meta match-switch" role="group" aria-label="Match details">
          <button type="button">Match stats</button>
          <span>${escapeHtml(match.stadium.record.name)}</span>
          <button type="button">Territory</button>
        </div>` : scorers}
      ${goal || pages ? "" :
        `<div class="match-card-meta">${escapeHtml(match.stadium.record.name)}${phase === "kickoff" && !match.untimed ? " · " + escapeHtml(match.kickOffTime || DEFAULT_KICK_OFF_TIME) : ""}</div>`}
    `;
    if (pages) {
      if (phase === "live") {
        this.root.setAttribute("role", "group");
        this.root.removeAttribute("aria-expanded");
        this.root.setAttribute("aria-label", "Match details. Select the score to close");
      }
      const page = this.root.querySelector<HTMLElement>(".match-page")!;
      let active = -1;
      const buttons = this.root.querySelectorAll<HTMLButtonElement>(".match-switch button");
      const reports = Array.from(buttons, b => b.textContent);
      buttons.forEach((button, index) => {
        button.addEventListener("pointerdown", e => e.stopPropagation());
        button.addEventListener("keydown", e => e.stopPropagation());
        button.addEventListener("click", e => {
          e.stopPropagation();
          active = active === index ? -1 : index;
          buttons.forEach((b, i) => { b.textContent = active === i ? "Scorers" : reports[i]; });
          if (phase === "live") this.delayCollapse(match);
          if (active === -1) {
            this.refreshPage = undefined;
            page.innerHTML = scorers;
            return;
          }
          let previous = "";
          this.refreshPage = () => {
            const html = index === 0 ? matchStats(match.figures!) : territory(match.figures!);
            if (html !== previous) page.innerHTML = previous = html;
          };
          this.refreshPage();
        });
      });
    }
    this.clock = this.root.querySelector<HTMLElement>(".match-card-clock")!;
    if (phase === "live") this.clock.textContent = match.clock.display();
    this.root.dataset.score = match.homeScore + "-" + match.awayScore;
    if (previousHeight) this.fold(previousHeight);
  }

  /** Measure the final layout once per phase change, without stretching text. */
  private fold(previousHeight: number): void {
    if (!previousHeight || !this.root.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = this.root.cloneNode(true) as HTMLElement;
    target.style.cssText += ";visibility:hidden;transition:none;animation:none;";
    this.root.after(target);
    const height = target.offsetHeight;
    target.remove();
    this.root.animate([
      { height: previousHeight + "px", overflow: "hidden" },
      { height: height + "px", overflow: "hidden" },
    ], { duration: 400, easing: "cubic-bezier(.22,.8,.24,1)" });
  }

  /** Keep the same score and club nodes mounted while the panel changes size. */
  compact(match: ScoreData): void {
    if (this.root.hidden || !this.clock || this.root.dataset.score !== match.homeScore + "-" + match.awayScore) {
      this.show(match, "kickoff");
    }
    this.liveMatch = match;
    if (this.collapseTimer === undefined && !this.root.classList.contains("compact")) {
      const previousHeight = this.root.offsetHeight;
      this.root.classList.add("compact");
      this.root.dataset.phase = "compact";
      this.root.tabIndex = 0;
      this.root.setAttribute("role","button");
      this.root.setAttribute("aria-expanded", "false");
      this.root.setAttribute("aria-label", `${match.home.record.name} ${match.homeScore} – ${match.awayScore} ${match.away.record.name}. Show scorers`);
      this.fold(previousHeight);
    }
    const value = match.clock.display();
    if (this.clock && this.clock.textContent !== value) {
      this.clock.textContent = value;
      if (this.collapseTimer !== undefined) this.refreshPage?.();
    }
  }

  fadeOut(): void {
    if (this.root.hidden || this.root.classList.contains("fade-out")) return;
    this.root.classList.add("fade-out");
  }

  hide(): void {
    this.cancelExpansion();
    this.root.hidden = true;
    this.root.classList.remove("fade-out", "compact");
    this.shownKey = "";
  }

  dispose(): void {
    this.cancelExpansion();
    this.root.remove();
  }
}

function scorerLines(goals: Match["goals"], duration: number, latest?: Match["goals"][number]): string {
  // Group within each side by player identity, even when two players share a name.
  const groups = new Map<string, Match["goals"]>();
  for (const goal of goals) {
    const entries = groups.get(goal.scorerId) ?? [];
    entries.push(goal);
    groups.set(goal.scorerId, entries);
  }
  const lines: string[] = [];
  for (const entries of groups.values()) {
    const current = latest && entries.includes(latest);
    const times = entries.map(g => {
      const minute = duration ? goalMinuteLabel(g.gameTime, duration, g.period) : g.homeScore+"–"+g.awayScore;
      return `<time${g === latest ? ' class="latest"' : ""}>${minute}${g.ownGoal ? " (OG)" : ""}</time>`;
    });
    const row = `<span${current ? ' class="latest-scorer"' : ""}>${escapeHtml(entries[0].scorerName)} ${times.join(", ")}</span>`;
    // Keep the latest scorer visible even if the list needs scrolling.
    if (current) lines.unshift(row);
    else lines.push(row);
  }
  return lines.join("");
}

function matchStats({home, away}: Match["figures"]) {
  const total = home.seconds + away.seconds;
  const share = total ? Math.round(100 * home.seconds / total) : 0;
  const rows: [string, number, number][] = [
    ["Possession", share, total ? 100 - share : 0],
    ["Passes", home.passes, away.passes],
    ["Shots", home.shots, away.shots],
    ["On target", home.onTarget, away.onTarget],
    ["Offsides", home.offsides, away.offsides],
    ["Interceptions", home.interceptions, away.interceptions],
    ["Tackles", home.tackles, away.tackles],
    ["Saves", home.saves, away.saves],
  ];
  return `<div class="match-stats">${rows.map(([label,h,a],i) => {
    const unit = i === 0 ? "%" : "";
    const scale = 100 / (h + a || 1);
    return `<div><b>${h}${unit}</b><i style="--share:${h*scale}%"></i>
      <span>${label}</span><i style="--share:${a*scale}%"></i><b>${a}${unit}</b></div>`;
  }).join("")}</div>`;
}

function territory({home, away}: Match["figures"]) {
  const zones = (values: number[], labels: string[]) => {
    const total = values.reduce((sum, v) => sum + v, 0);
    let sum = 0;
    return `<div class="match-zones">${values.map((v,i) => {
      const share = total ? v / total : 0;
      const before = Math.round(sum);
      sum += share * 100;
      return `<span style="--zone:${15 + 75*share}%">${labels[i]}<b>${Math.round(sum)-before}%</b></span>`;
    }).join("")}</div>`;
  };
  return `<div class="match-territory">
    <strong>Share of each team’s possession by third</strong>
    ${[home,away].map(t => zones(t.thirds, ["Defence","Middle","Attack"])).join("")}
    <strong>By channel</strong>
    ${[home,away].map(t => zones(t.channels, ["Left","Centre","Right"])).join("")}
  </div>`;
}
