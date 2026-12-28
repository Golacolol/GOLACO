import type { SquadPlayer } from "../core/Database";
import type { FixtureRecord } from "./schema";

/** Show one reserve keeper, all outfield options, then any additional keepers.
 * Named matchday order takes precedence over the club's depth order. */
export function orderedBench(reserves: SquadPlayer[]): SquadPlayer[] {
  const priority = (p: SquadPlayer) => p.membership?.matchdayBenchOrder ?? Number.MAX_SAFE_INTEGER;
  const keepers = reserves.filter(p => p.player.primaryPosition === "GK")
    .sort((a, b) => priority(a) - priority(b));
  const outfield = reserves.filter(p => p.player.primaryPosition !== "GK")
    .sort((a, b) => priority(a) - priority(b) || a.shirtNumber - b.shirtNumber);
  return [...keepers.slice(0, 1), ...outfield, ...keepers.slice(1)];
}

// Provisional Boxing Day squads based on the 19 Dec league team sheets at
// Wimbledon and Home Park. Keep reserves available in the club database.
// Match on stable player IDs so shirt edits cannot change eligibility.
const oxford = new Set([
  "jamie_cumming_1","brodie_spencer_15","sam_long_2","ciaron_brown_3","jack_currie_26",
  "louie_sibley_32","kai_andrews_4","luka_lynch_20","tyler_goodrham_11","mo_missanga_57","mark_harris_9",
  "simon_eastwood_13","peter_kioso_30","james_golding_25","harrison_bradney_44",
  "jeon_jin_woo_7","aidomo_emakhu_10","gatlin_odonkor_19",
].map(id => "player_oxford_" + id));
const argyle = new Set([
  "cooper","boateng","hartridge","mackenzie","curtis","bakinson","white","rendle","amaechi","evans","people",
  "storer","watts","finn","campbell","devlin","maund","sharpe",
].map(id => "player_arg_" + id));

export function matchdaySquad(fixture: FixtureRecord, side: "home" | "away", roster: SquadPlayer[], starters: SquadPlayer[]) {
  if (fixture.date !== "2026-12-26" || fixture.homeTeamId !== "oxford_united_current" ||
      fixture.awayTeamId !== "plymouth_argyle_current") return roster;
  const eligible = side === "home" ? oxford : argyle;
  // Honour custom teams rather than silently dropping user selections.
  if (starters.some(s => !eligible.has(s.player.id))) return roster;
  return roster.filter(s => eligible.has(s.player.id));
}
