import { LEAGUE_COMPETITION } from "../data/leagueSchedule";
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
  homeName?: string;
  awayName?: string;
  homeId?: string;
  awayId?: string;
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
      homeName:h?.team?.displayName,awayName:a?.team?.displayName,
      homeCode:h?.team?.abbreviation, awayCode:a?.team?.abbreviation, score:h!.score + " – " + a!.score});
  }
  return scores;
}

function latest(scores: Score[]) {
  return scores.sort((a,b) => Number(b.live) - Number(a.live) || b.date - a.date);
}

function clubKey(name:string) {
  const key=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
    .replace(/\b(afc|fc|cf|ac|as|ssc|rcd|ud|ss|bc|acf|us|ca|rc)\b/g,"").replace(/[^a-z0-9]/g,"");
  // Some feeds only provide the short club name, with a different three-letter code.
  const short:Record<string,string>={
    plymouth:"plymouthargyle",argyle:"plymouthargyle",mkdons:"miltonkeynesdons",
    mancity:"manchestercity",manutd:"manchesterunited",manunited:"manchesterunited",
    spurs:"tottenhamhotspur",tottenham:"tottenhamhotspur",wolves:"wolverhamptonwanderers",
    qpr:"queensparkrangers",inter:"internazionalemilano",intermilan:"internazionalemilano",
    atleticomadrid:"atleticodemadrid",bilbao:"athleticclub",athleticbilbao:"athleticclub",
  };
  return short[key] ?? key;
}

function involves(s:Score, team:TeamRecord) {
  if (s.homeId || s.awayId) return s.homeId===team.id || s.awayId===team.id;
  if (!team.league || s.league!==LEAGUE_COMPETITION[team.league]) return false;
  const key=clubKey(team.name);
  return [s.home,s.away,s.homeName,s.awayName].some(name=>name && clubKey(name)===key)
    || !!team.abbreviation && [s.homeCode,s.awayCode].includes(team.abbreviation);
}

// Keep the recent round for each competition, even when another league has
// filled the feed. Only the five visible queue entries are rendered.
export function orderedScores(feed:Score[], offline:Score[], team?:TeamRecord) {
  const league=team?.league && LEAGUE_COMPETITION[team.league];
  const covered=new Set(feed.map(s=>s.league));
  const fallback=offline.filter(s=>!covered.has(s.league));
  const newest=new Map<string,number>();
  for (const s of fallback) newest.set(s.league,Math.max(newest.get(s.league) ?? 0,s.date));
  const rows=latest([...feed,...fallback.filter(s=>newest.get(s.league)!-s.date<7*86400000)]);
  if (!team || !league) return rows;
  const club:Score[]=[], division:Score[]=[], others:Score[]=[];
  for (const s of rows) {
    if (involves(s,team)) club.push(s);
    else if (s.league===league) division.push(s);
    else others.push(s);
  }
  if (!club.length) {
    const last=offline.find(s=>involves(s,team));
    if (last) club.push(last);
  }
  return [...club,...division,...others];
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
      homeId:row.homeTeamId,awayId:row.awayTeamId,
      homeCode:teams.get(row.homeTeamId)?.abbreviation, awayCode:teams.get(row.awayTeamId)?.abbreviation,
      score:row.homeScore + " – " + row.awayScore});
  }
  return latest(scores);
}

export const scoreStrip = `<div class="sim-timer score-tracker" role="group" aria-label="Football scores">
  <button type="button" data-id="sim" class="sim-clock" title="Start next simulation" aria-label="Start next simulation"><b>SIM</b><time role="timer">1:00</time></button>
  <button type="button" class="score-nav" aria-label="Previous score">‹</button>
  <button type="button" data-id="sim" class="score-window" title="Start next simulation" aria-label="Start next simulation"><span class="score-track"></span></button>
  <button type="button" class="score-nav" aria-label="Next score">›</button>
</div>`;

export class ScoreTracker {
  private strip?: HTMLElement;
  private scores: Score[] = [];
  private offline?: Score[];
  private feed: Score[]=[];
  private team?: TeamRecord;
  private index = 0;
  private lastFrame = 0;
  private offset = 0;
  private hoverCapable = false;
  private seconds?: number;
  private track!: HTMLElement;
  private reduced = false;
  private refreshAt = 0;
  private controller?: AbortController;

  mount(strip: HTMLElement, teams: Map<string,TeamRecord>, team?:TeamRecord) {
    this.strip = strip;
    this.seconds = undefined;
    this.track = strip.querySelector<HTMLElement>(".score-track")!;
    this.hoverCapable = !!window.matchMedia?.("(hover:hover)").matches;
    this.reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.offline ??= bundledScores(teams);
    if (this.team?.id!==team?.id) this.index=0;
    this.team=team;
    this.scores=orderedScores(this.feed,this.offline,team);
    // Native button activation must not also select the highlighted menu row.
    strip.onkeydown = event => {
      if (event.key==="Enter" || event.key===" ") event.stopPropagation();
    };
    strip.querySelectorAll<HTMLButtonElement>(".score-nav").forEach((btn,i) => btn.onclick = () => this.advance(i ? 1 : -1));
    this.paint();
  }

  selectTeam(team:TeamRecord) {
    if (this.team?.id===team.id) return;
    this.team=team;
    this.reorder();
  }

  private reorder() {
    this.scores=orderedScores(this.feed,this.offline ?? [],this.team);
    this.index=0;
    this.paint();
  }

  tick(now: number, remaining:number | null = null) {
    if (!this.strip || document.hidden) return;
    const sec = remaining===null ? -1 : Math.max(0,Math.ceil(remaining));
    if (sec!==this.seconds) {
      this.seconds=sec;
      const time=this.strip.querySelector("time")!;
      time.textContent=sec<0 ? "Ⅱ" : Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0");
      time.parentElement!.ariaLabel=sec<0 ? "Start next simulation" : "Start next simulation, automatic start in "+sec+" seconds";
      time.parentElement!.classList.toggle("urgent",sec>=0 && sec<=10);
    }
    if (now >= this.refreshAt && !this.controller) {
      this.refreshAt = now + 60_000;
      // Never display a previous session's live clock while reconnecting.
      if (this.feed.some(s => s.live)) {
        this.feed=this.feed.filter(s=>!s.live);
        this.reorder();
      }
      if (typeof window.fetch === "function") void this.refresh();
    }
    const elapsed=Math.min(100,Math.max(0,now-this.lastFrame));
    this.lastFrame=now;
    if (this.reduced || !this.scores.length || (this.hoverCapable && this.strip.matches(":hover"))) return;
    const first=this.track.firstElementChild as HTMLElement;
    const stride = first.offsetWidth;
    if (!stride) return;
    this.offset+=elapsed*.046;
    if (this.offset>=stride) {
      this.offset-=stride;
      this.index=(this.index+1)%this.scores.length;
      first.remove();
      this.track.append(this.line(this.index+this.track.childElementCount));
    }
    this.track.style.transform=`translate3d(${-this.offset}px,0,0)`;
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
      this.feed=fresh;
      this.reorder();
    }
  }

  private advance(delta: number) {
    if (!this.scores.length) return;
    this.index = (this.index + delta + this.scores.length) % this.scores.length;
    this.paint();
  }

  private line(index:number) {
    const s=this.scores[index%this.scores.length];
    const line=document.createElement("span");
    line.className="score-line";
    if (!s) {
      line.textContent="Scores unavailable";
      return line;
    }
    const status=s.live ? "LIVE "+s.clock : dateLabel.format(s.date)+" · FT";
    line.classList.toggle("live",s.live);
    line.classList.toggle("selected-club",!!this.team && involves(s,this.team));
    line.dataset.league=s.league;
    line.title=[s.league,status,s.home,s.score,s.away].join(" ");
    line.innerHTML="<small></small><span></span><strong></strong><span></span>";
    line.querySelector("small")!.textContent=this.reduced ? status : s.league+" · "+status;
    line.querySelector("strong")!.textContent=s.score;
    line.querySelectorAll("span").forEach((team,i)=>{
      team.textContent=team.dataset.name=i?s.away:s.home;
      team.dataset.code=(i?s.awayCode:s.homeCode) || team.textContent;
    });
    return line;
  }

  private paint() {
    this.offset=0;
    this.lastFrame=performance.now();
    this.track.style.transform="";
    // A short rolling queue keeps the DOM bounded regardless of fixture count.
    this.track.replaceChildren(...Array.from({length:this.scores.length && !this.reduced?5:1},(_,i)=>this.line(this.index+i)));
  }

  dispose() {
    this.controller?.abort();
    this.strip = undefined;
  }
}
