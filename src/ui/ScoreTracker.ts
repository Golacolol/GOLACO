import type { TeamRecord } from "../data/schema";
import overlay from "../../public/data/officialResultsOverlay.json";

const leagues = { "eng.1":"Premier League", "eng.2":"Championship", "eng.3":"League One", "esp.1":"La Liga", "ita.1":"Serie A" };
const dateLabel = new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", timeZone:"Europe/London" });

interface Score {
  league: string;
  date: number;
  live: boolean;
  clock: string;
  home: string;
  away: string;
  homeCode?: string;
  awayCode?: string;
  score: string;
}

interface Side {
  homeAway?: string;
  score?: string | number;
  team?: { abbreviation?: string; shortDisplayName?: string; displayName?: string };
}
interface FeedEvent {
  date?: string;
  status?: { type?: { completed?: boolean; state?: string; name?: string }; displayClock?: string };
  competitions?: { competitors?: Side[] }[];
}

export function readScores(events: FeedEvent[], league: string): Score[] {
  const scores: Score[] = [];
  for (const event of events) {
    const type = event?.status?.type;
    const live = type?.state === "in";
    if ((!live && !type?.completed) || /cancel|postpon|abandon|suspend/i.test(type?.name ?? "")) continue;
    const sides = event.competitions?.[0]?.competitors;
    const h = sides?.find(s => s.homeAway === "home");
    const a = sides?.find(s => s.homeAway === "away");
    const home = h?.team?.shortDisplayName || h?.team?.displayName;
    const away = a?.team?.shortDisplayName || a?.team?.displayName;
    const date = Date.parse(event.date ?? "");
    if (!home || !away || !Number.isFinite(date) || !/^\d+$/.test(String(h?.score)) || !/^\d+$/.test(String(a?.score))) continue;
    scores.push({league, date, live, clock:event.status?.displayClock ?? "", home, away,
      homeCode:h?.team?.abbreviation, awayCode:a?.team?.abbreviation, score:h!.score + " – " + a!.score});
  }
  return scores;
}

function latest(scores: Score[]) {
  return scores.sort((a,b) => Number(b.live) - Number(a.live) || b.date - a.date).slice(0,60);
}

// Only shipped, played results are eligible offline. Career saves can contain simulated fixtures.
export function bundledScores(teams: Map<string,TeamRecord>) {
  const scores: Score[] = [];
  for (const row of overlay.matches) {
    const home = teams.get(row.homeTeamId)?.name;
    const away = teams.get(row.awayTeamId)?.name;
    if (!row.played || row.homeScore == null || row.awayScore == null || !home || !away) continue;
    scores.push({league:row.competition, date:Date.parse(row.date + "T" + (row.time || "12:00") + "Z"),
      live:false, clock:"", home, away,
      homeCode:teams.get(row.homeTeamId)?.abbreviation, awayCode:teams.get(row.awayTeamId)?.abbreviation,
      score:row.homeScore + " – " + row.awayScore});
  }
  return latest(scores);
}

export const scoreStrip = `<div class="sim-timer score-tracker" role="group" aria-label="Football scores">
  <button type="button" aria-label="Previous score">‹</button>
  <div class="score-line"><small></small><span></span><strong></strong><span></span></div>
  <button type="button" aria-label="Next score">›</button>
</div>`;

export class ScoreTracker {
  private strip?: HTMLElement;
  private scores: Score[] = [];
  private offline?: Score[];
  private index = 0;
  private rotateAt = 0;
  private refreshAt = 0;
  private controller?: AbortController;

  mount(strip: HTMLElement, teams: Map<string,TeamRecord>) {
    this.strip = strip;
    this.offline ??= bundledScores(teams);
    if (!this.scores.length) this.scores = this.offline;
    strip.querySelectorAll("button").forEach((btn,i) => btn.onclick = () => this.advance(i ? 1 : -1));
    this.paint();
  }

  tick(now: number) {
    if (!this.strip || document.hidden) return;
    if (now >= this.refreshAt && !this.controller) {
      this.refreshAt = now + 60_000;
      // Never display a previous session's live clock while reconnecting.
      if (this.scores.some(s => s.live)) {
        this.scores = this.scores.filter(s => !s.live);
        if (!this.scores.length) this.scores = this.offline ?? [];
        this.index = 0;
        this.paint();
      }
      if (typeof window.fetch === "function") void this.refresh();
    }
    if (now >= this.rotateAt && this.scores.length > 1 && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) this.advance(1);
  }

  private async refresh() {
    const controller = this.controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    const day = (ago: number) => new Date(Date.now() - ago*86400000).toISOString().slice(0,10).replaceAll("-","");
    const results = await Promise.all(Object.entries(leagues).map(async ([slug, league]) => {
      try {
        const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${day(6)}-${day(0)}&limit=100`;
        const res = await window.fetch(url, {signal:controller.signal, cache:"no-store"});
        if (res.ok) return readScores((await res.json()).events, league);
      } catch { /* Network and malformed feed errors leave dated results available. */ }
      return [];
    }));
    window.clearTimeout(timeout);
    this.controller = undefined;
    const fresh = results.flat();
    if (fresh.length && this.strip) {
      this.scores = latest(fresh);
      this.index = 0;
      this.paint();
    }
  }

  private advance(delta: number) {
    if (!this.scores.length) return;
    this.index = (this.index + delta + this.scores.length) % this.scores.length;
    this.paint();
  }

  private paint() {
    const strip = this.strip!;
    const s = this.scores[this.index];
    const status = !s ? "Scores unavailable" : s.live ? "LIVE " + s.clock : dateLabel.format(s.date) + " · FT";
    const line = strip.querySelector<HTMLElement>(".score-line")!;
    line.classList.toggle("live", !!s?.live);
    line.classList.toggle("empty", !s);
    line.title = s ? [s.league, status, s.home, s.score, s.away].join(" ") : status;
    line.setAttribute("aria-label",line.title);
    line.querySelector("small")!.textContent = status;
    line.querySelector("strong")!.textContent = s?.score ?? "";
    line.querySelectorAll("span").forEach((team,i) => {
      team.dataset.name = (i ? s?.away : s?.home) ?? "";
      team.dataset.code = (i ? s?.awayCode : s?.homeCode) || team.dataset.name;
    });
    this.rotateAt = performance.now() + 5000;
  }

  dispose() {
    this.controller?.abort();
    this.strip = undefined;
  }
}
