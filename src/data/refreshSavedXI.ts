import type { TeamTacticsSave } from "../football/teams/TeamTactics";
import type { LineupRecord } from "./schema";
import { getFormation } from "../football/teams/Formation";

// Old saves could copy the entire automatic XI into team tactics. Match the
// original shape, slots and shirt-number suffixes before replacing a default.
const previousXI: Record<string, string> = {
  barnsley_current: "4-4-2 25 2 4 6 11 8 30 48 45 19 9",
  arsenal_current: "4-3-3 1 2 3 4 5 8 10 23 7 17 14",
  aston_villa_current: "4-2-3-1 1 2 5 14 29 7 6 53 44 18 19",
  bournemouth_current: "4-2-3-1 1 3 6 18 24 16 12 19 10 11 29",
  brentford_current: "4-3-3 1 2 3 4 20 6 8 10 7 11 9",
  brighton_current: "4-2-3-1 1 21 24 29 44 13 26 19 35 14 10",
  chelsea_current: "4-2-3-1 1 2 3 5 6 4 10 7 9 11 14",
  coventry_city_current: "3-4-2-1 1 2 3 4 12 5 6 15 28 29 7",
  crystal_palace_current: "3-4-2-1 1 3 25 6 17 18 20 5 19 22 44",
  everton_current: "4-2-3-1 1 2 4 6 16 8 34 19 22 10 30",
  fulham_current: "4-2-3-1 1 3 21 22 33 16 19 14 17 32 10",
  hull_city_current: "4-3-3 19 2 3 6 32 27 25 5 9 21 10",
  ipswich_town_current: "4-2-3-1 1 2 3 4 6 5 12 7 8 9 10",
  leeds_united_current: "4-2-3-1 1 2 3 5 6 4 7 8 9 10 11",
  liverpool_current: "4-3-3 1 4 5 6 33 7 8 10 9 29 18",
  manchester_city_current: "4-3-3 1 3 6 21 22 5 8 10 7 11 9",
  manchester_united_current: "4-2-3-1 1 2 3 4 5 7 8 9 10 11 16",
  newcastle_united_current: "4-3-3 21 2 4 12 37 67 28 23 9 20 11",
  nottingham_forest_current: "4-2-3-1 12 2 3 4 5 6 8 7 9 10 11",
  sunderland_current: "4-2-3-1 22 4 12 17 20 27 28 34 10 9 18",
  tottenham_hotspur_current: "4-3-3 1 3 4 5 6 7 8 10 9 17 11",
  birmingham_city_current: "4-2-3-1 1 2 3 4 5 7 8 9 10 11 12",
  blackburn_rovers_current: "4-2-3-1 1 2 4 6 17 10 25 21 31 8 9",
  bolton_wanderers_current: "4-2-3-1 31 14 18 22 25 8 21 10 11 16 7",
  bristol_city_current: "4-2-3-1 1 2 16 5 3 4 12 17 10 7 9",
  burnley_current: "4-2-3-1 1 2 3 6 14 5 8 7 9 10 11",
  cardiff_city_current: "4-2-3-1 1 3 4 5 38 8 11 16 27 45 9",
  charlton_athletic_current: "4-2-3-1 1 2 3 4 5 6 8 7 9 11 14",
  derby_county_current: "4-2-3-1 1 3 5 6 18 4 8 9 10 11 13",
  lincoln_city_current: "4-2-3-1 1 2 3 4 5 7 8 34 11 17 18",
  middlesbrough_current: "4-2-3-1 1 2 12 29 30 10 6 7 8 22 11",
  millwall_current: "4-4-2 15 2 3 4 12 14 49 24 25 10 13",
  norwich_city_current: "4-2-3-1 1 3 5 6 12 7 8 10 11 16 17",
  portsmouth_current: "4-2-3-1 1 6 22 24 38 7 37 10 25 9 17",
  preston_north_end_current: "4-2-3-1 1 3 6 14 24 7 27 10 37 9 38",
  queens_park_rangers_current: "4-2-3-1 1 2 6 19 27 20 18 17 24 16 15",
  sheffield_united_current: "4-2-3-1 1 3 5 15 25 42 8 45 22 11 7",
  stoke_city_current: "4-2-3-1 1 2 3 5 16 4 6 7 8 9 10",
  swansea_city_current: "4-2-3-1 22 5 14 23 26 6 4 49 8 30 33",
  watford_current: "4-2-3-1 1 4 6 23 33 5 21 17 7 39 9",
  west_bromwich_albion_current: "4-2-3-1 1 2 3 4 25 21 17 11 8 29 19",
  west_ham_united_current: "4-2-3-1 1 2 12 34 58 17 28 10 11 14 9",
  wolverhampton_wanderers_current: "4-2-3-1 1 2 6 21 34 5 28 36 38 9 27",
  wrexham_current: "4-2-3-1 22 2 3 5 26 8 17 19 20 37 10",
  southampton_current: "4-2-3-1 1 2 3 6 13 30 4 23 10 7 18",
  afc_wimbledon_current: "4-4-2 1 2 3 17 33 21 5 8 12 9 29",
  blackpool_current: "4-4-2 1 3 4 15 26 17 8 10 7 11 19",
  bradford_city_current: "4-2-3-1 1 2 5 15 16 23 10 9 8 11 17",
  bromley_current: "4-4-2 30 2 5 17 21 22 16 28 6 11 12",
  burton_albion_current: "4-2-3-1 34 3 6 16 26 4 14 18 17 41 29",
  cambridge_united_current: "4-2-3-1 1 3 15 22 23 4 17 7 14 8 11",
  doncaster_rovers_current: "4-2-3-1 1 6 12 25 27 4 22 10 9 21 11",
  huddersfield_town_current: "4-2-3-1 1 22 12 15 19 4 8 30 10 11 9",
  leicester_city_current: "4-2-3-1 29 2 5 15 32 36 37 11 14 7 17",
  leyton_orient_current: "4-2-3-1 13 2 5 6 34 8 14 9 22 27 25",
  luton_town_current: "4-2-3-1 1 2 22 31 33 45 10 21 9 11 30",
  mansfield_town_current: "4-4-2 1 3 4 20 23 25 22 24 10 18 7",
  mk_dons_current: "4-2-3-1 1 2 15 19 21 26 8 13 17 22 28",
  notts_county_current: "4-2-3-1 1 4 12 25 26 8 14 27 19 42 6",
  oxford_united_current: "4-2-3-1 1 15 2 3 26 32 4 20 11 57 9",
  peterborough_united_current: "4-2-3-1 1 2 12 14 26 8 45 19 11 27 20",
  reading_current: "4-2-3-1 1 2 5 15 16 10 4 19 32 7 28",
  sheffield_wednesday_current: "4-2-3-1 1 2 3 7 22 8 10 9 11 50 24",
  stevenage_current: "4-4-2 1 2 5 6 15 23 44 4 7 9 18",
  stockport_county_current: "4-2-3-1 1 5 6 24 25 4 10 19 15 23 20",
  wigan_athletic_current: "4-2-3-1 41 4 5 22 23 6 7 9 10 11 17",
  wycombe_wanderers_current: "4-2-3-1 23 2 3 27 45 44 4 8 12 5 15",
};

export function refreshedEnglishClub(id: string): boolean {
  return Object.hasOwn(previousXI, id);
}

export function refreshSavedXI(tactics: TeamTacticsSave, lineup: LineupRecord, available: Set<string>): void {
  const missing = (row: { playerId: string }) => !available.has(row.playerId);
  if (tactics.user?.starters.some(missing)) delete tactics.user;
  const slots = getFormation(tactics.formation);
  const signature = tactics.formation + " " + tactics.starters.map(s => s.playerId.split("_").pop()).join(" ");
  const copiedDefault = tactics.selection === tactics.formation && signature === previousXI[lineup.teamId] &&
    tactics.starters.every((s, i) => s.slot === slots[i]?.id && !s.offsetX && !s.offsetZ);
  if (copiedDefault || tactics.starters.some(missing)) {
    tactics.selection = tactics.formation = lineup.formation as TeamTacticsSave["formation"];
    tactics.starters = lineup.starters.map(row => ({ ...row }));
  }
}
