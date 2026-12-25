import results from "../../public/data/officialResultsOverlay.json";
import { clamp } from "../core/math";
import { resolvePlayerRatings } from "../football/players/PlayerStats";
import type { LineupRecord, PlayerAttributes, PlayerRecord, TeamMembership, TeamRecord } from "./schema";

const skills: (keyof PlayerAttributes)[] = [
  "pace", "acceleration", "agility", "balance", "passing", "longPassing", "vision", "crossing",
  "control", "dribbling", "shooting", "finishing", "shotPower", "longShots", "heading", "penalties",
  "setPieces", "defending", "defensiveAwareness", "tackling", "jumping", "strength", "stamina",
  "composure", "concentration", "attackingAwareness", "reactions", "gkDiving", "gkHandling",
  "gkPositioning", "gkReflexes", "gkKicking",
];

// The hand-authored and generated squads use different scales. Compare their
// original XIs once at load, before custom lineups, saved edits or transfers.
// Never use the opponent or the live match score to change player ability.
export function calibrateLeagueOne(players: PlayerRecord[], teams: TeamRecord[],
    lineups: LineupRecord[], memberships: TeamMembership[]) {
  const records = new Map(players.map(p => [p.id, p]));
  const ratings = new Map<string, number>();
  for (const team of teams) {
    if (team.league !== "LEAGUE_ONE" || team.teamType !== "CURRENT_TEAM") continue;
    const xi = lineups.find(l => l.teamId === team.id)?.starters;
    if (xi?.length !== 11 || !xi.every(s => records.has(s.playerId))) continue;
    ratings.set(team.id, xi.reduce((sum, s) => sum + resolvePlayerRatings(records.get(s.playerId)!).overall, 0) / 11);
  }
  if (ratings.size < 2) return;
  const sorted = [...ratings.values()].sort((a,b) => a-b);
  const centre = (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
  const offsets = new Map<string, number>();
  for (const [id, rating] of ratings) {
    let games = 0, difference = 0;
    for (const m of results.matches) {
      if (m.competition !== "League One" || !m.played || m.date > results.asOf ||
          m.homeScore == null || m.awayScore == null || (id !== m.homeTeamId && id !== m.awayTeamId)) continue;
      difference += (m.homeScore - m.awayScore) * (id === m.homeTeamId ? 1 : -1);
      games++;
    }
    // Ten neutral games temper early results. Even a dominant season can
    // shift a club only two points away from the common league baseline.
    const form = clamp(3 * difference / (games + 10), -2, 2);
    offsets.set(id, clamp(Math.round(centre + form - rating), -6, 6));
  }
  const adjusted = new Set<string>();
  for (const m of memberships) {
    const offset = offsets.get(m.teamId);
    const p = records.get(m.playerId);
    if (m.to || !p || !offset || adjusted.has(p.id)) continue;
    adjusted.add(p.id);
    // Preserve relative strengths, specialist roles and missing values.
    // Physical measurements and personality traits stay as authored.
    for (const key of skills) {
      const value = p[key];
      if (typeof value === "number") p[key] = clamp(value + offset, 1, 100);
    }
    p.overall = resolvePlayerRatings(p).overall;
  }
}

// Older saves often contain complete player copies after a cosmetic edit.
export function restoreUneditedSkills(old: PlayerRecord, current: PlayerRecord, saved: PlayerRecord, merged: PlayerRecord) {
  for (const key of skills) {
    if (old[key] !== current[key] && saved[key] === old[key]) merged[key] = current[key]!;
  }
}
