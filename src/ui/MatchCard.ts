import { shortEraName } from "../data/classicTeams/era";
import type { Match } from "../football/Match";
import { DEFAULT_KICK_OFF_TIME, MATCH_CARD_FADE_LEAD } from "../football/constants";
import { goalMinuteLabel } from "../football/GoalEvent";
import { escapeHtml, scoreEraHtml } from "./playerCardShared";
import { teamBadgeHtml } from "./Portrait";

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
  untimed?: boolean;
  resultLabel?: string;
};

export class MatchCard {
  readonly root: HTMLElement;
  private shownKey = "";
  private clock?: HTMLElement;
  private liveMatch?: ScoreData;
  private collapseTimer?: number;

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
    this.collapseTimer = window.setTimeout(() => {
      this.collapseTimer = undefined;
      this.compact(match);
    }, 5000);
  }

  show(match: ScoreData, phase: MatchCardPhase): void {
    this.cancelExpansion();
    const key = `${match.home.record.id}|${match.away.record.id}|${phase}|${match.homeScore}|${match.awayScore}|${match.goals.length}`;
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
    this.root.innerHTML = `
      <time class="match-card-clock"></time>
      <div class="match-card-phase">${label}</div>
      <div class="match-card-teams">
        <div class="match-card-club">
          <div class="match-card-club-text">
            <strong>${escapeHtml(home.abbreviation)}${scoreEraHtml(home)}</strong>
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
            <strong>${escapeHtml(away.abbreviation)}${scoreEraHtml(away)}</strong>
            <span>${escapeHtml(shortEraName(away.name))}</span>
          </div>
        </div>
      </div>
      ${scorers}
      ${goal ? "" :
        `<div class="match-card-meta">${escapeHtml(match.stadium.record.name)}${phase === "kickoff" && !match.untimed ? " · " + escapeHtml(match.kickOffTime || DEFAULT_KICK_OFF_TIME) : ""}</div>`}
    `;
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
    if (this.clock && this.clock.textContent !== value) this.clock.textContent = value;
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
