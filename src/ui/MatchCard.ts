import type { Match } from "../football/Match";
import { DEFAULT_KICK_OFF_TIME, MATCH_CARD_FADE_LEAD } from "../football/constants";
import { goalMinuteLabel } from "../football/GoalEvent";
import { escapeHtml } from "./playerCardShared";
import { teamBadgeHtml } from "./Portrait";

export type MatchCardPhase = "kickoff" | "goal" | "half" | "full";

export function matchCardLabel(phase: MatchCardPhase): string {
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

export class MatchCard {
  readonly root: HTMLElement;
  private shownKey = "";
  private clock?: HTMLElement;

  constructor(parent: HTMLElement, private readonly mobile = false) {
    this.root = document.createElement("div");
    this.root.className = "match-card";
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  show(match: Match, phase: MatchCardPhase): void {
    const key = `${match.home.record.id}|${match.away.record.id}|${phase}|${match.homeScore}|${match.awayScore}|${match.goals.length}`;
    if (!this.root.hidden && this.shownKey === key && !this.root.classList.contains("compact")) return;
    const previousHeight = this.root.hidden ? 0 : this.root.offsetHeight;
    this.root.classList.remove("compact");
    this.shownKey = key;
    this.root.classList.remove("fade-out");
    this.root.hidden = false;
    const homeGoals = match.goals.filter((g) => g.scoringTeam === "home");
    const awayGoals = match.goals.filter((g) => g.scoringTeam === "away");
    const duration = match.clock.duration;
    this.root.dataset.phase = phase;
    this.root.setAttribute("role","status");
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
    const label = goal ? `GOAL · ${escapeHtml((goal.scoringTeam === "home" ? home : away).name)}` : matchCardLabel(phase);
    this.root.innerHTML = `
      <time class="match-card-clock"></time>
      <div class="match-card-phase">${label}</div>
      <div class="match-card-teams">
        <div class="match-card-club">
          <div class="match-card-club-text">
            <strong>${escapeHtml(home.abbreviation)}</strong>
            <span>${escapeHtml(home.name)}</span>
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
            <span>${escapeHtml(away.name)}</span>
          </div>
        </div>
      </div>
      ${scorers}
      ${goal ? (this.mobile || match.autoplay ? "" : '<div class="match-card-meta">Enter / Space to continue</div>') :
        `<div class="match-card-meta">${escapeHtml(match.stadium.record.name)}${phase === "kickoff" ? " · " + escapeHtml(match.kickOffTime || DEFAULT_KICK_OFF_TIME) : ""}</div>`}
    `;
    this.clock = this.root.querySelector<HTMLElement>(".match-card-clock")!;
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
  compact(match: Match): void {
    if (this.root.hidden || !this.clock || this.root.dataset.score !== match.homeScore + "-" + match.awayScore) {
      this.show(match, "kickoff");
    }
    if (!this.root.classList.contains("compact")) {
      const previousHeight = this.root.offsetHeight;
      this.root.classList.add("compact");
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
    this.root.hidden = true;
    this.root.classList.remove("fade-out", "compact");
    this.shownKey = "";
  }

  dispose(): void {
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
      const minute = goalMinuteLabel(g.gameTime, duration, g.period);
      return `<time${g === latest ? ' class="latest"' : ""}>${minute}${g.ownGoal ? " (OG)" : ""}</time>`;
    });
    const row = `<span${current ? ' class="latest-scorer"' : ""}>${escapeHtml(entries[0].scorerName)} ${times.join(", ")}</span>`;
    // Keep the latest scorer visible even if the list needs scrolling.
    if (current) lines.unshift(row);
    else lines.push(row);
  }
  return lines.join("");
}
