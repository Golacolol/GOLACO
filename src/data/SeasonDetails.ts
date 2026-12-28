import { reviewedTone } from "./RosterLooks";
import type { AppearanceData, PlayerRecord, TeamKit, TeamRecord } from "./schema";
import measurements from "./playerMeasurements.json";
import memberships from "../../public/data/teamMemberships.json";
import kits from "./seasonKits.json";
import { contrastNumber } from "../football/teams/KitClash";

const season: Record<string, { home: TeamKit; away: TeamKit }> = kits;
const activeIds = new Set(memberships.filter(m => season[m.teamId]).map(m => m.playerId));
// Art preset only. An unresolved player has no recorded complexion.
export const DEFAULT_RENDER_TONE = .94;
const facts: Record<string, (string | number | null)[]> = measurements.players;

// Hand-matched to https://www.pafc.co.uk/players/734 and the project's
// public/assets/players portraits for Hazard, Mumba, Tolaj and Paterson.
// These are rendering choices only and have no influence on football attributes.
export const portraits: Record<string, AppearanceData> = {
  player_arg_ross: { skinTone: .81, hairStyle: "short", hairColor: "#67412c" },
  player_arg_mackenzie: { skinTone: .95, hairStyle: "swept", hairColor: "#39231c", beard: "stubble" },
  player_arg_mitchell: { skinTone: .94, hairStyle: "long", hairColor: "#48291d" },
  player_arg_boateng: { skinTone: .12, hairStyle: "long", hairColor: "#151313", beard: "full" },
  player_arg_watts: { skinTone: .42, hairStyle: "coils", hairColor: "#191514", beard: "stubble" },
  player_arg_evans: { skinTone: .91, hairStyle: "fade", hairColor: "#b7804b" },
  player_arg_amaechi: { skinTone: .28, hairStyle: "fade", hairColor: "#181313", beard: "full" },
  player_arg_curtis: { skinTone: .9, hairStyle: "short", hairColor: "#724328" },
  player_arg_oseni: { skinTone: .15, hairStyle: "short", hairColor: "#181415" },
  player_arg_people: { skinTone: .16, hairStyle: "fade", hairColor: "#191313" },
  player_arg_sorinola: { skinTone: .38, hairStyle: "curl", hairColor: "#211917", beard: "stubble" },
  player_arg_pleguezuelo: { skinTone: .79, hairStyle: "fade", hairColor: "#201815", beard: "full" },
  player_arg_edwards: { skinTone: .94, hairStyle: "swept", hairColor: "#493328", beard: "stubble" },
  player_arg_white: { skinTone: 1, hairStyle: "swept", hairColor: "#dba866", beard: "stubble" },
  player_arg_ibrahim: { skinTone: .43, hairStyle: "waves", hairColor: "#181514" },
  player_arg_hazard: { skinTone: 1, hairStyle: "short", hairColor: "#9c704b", beard: "full" },
  player_arg_mumba: { skinTone: .17, hairStyle: "coils", hairColor: "#161311" },
  player_arg_tolaj: { skinTone: .88, hairStyle: "long", hairColor: "#4c3529" },
  player_arg_paterson: { skinTone: .92, hairStyle: "swept", hairColor: "#735239", beard: "stubble" },
};

export function seasonPlayer(record: PlayerRecord): PlayerRecord {
  const p = { ...record, appearance: { ...record.appearance } };
  const measurement = facts[p.id];
  if (p.name.startsWith("[[") || (p.name === "{{sortname" && measurement)) {
    p.name = p.name === "{{sortname" ? String(measurement[0]) : p.name.slice(2);
    p.displayName = p.name.includes(" ") ? p.name[0] + ". " + p.name.slice(p.name.indexOf(" ") + 1) : p.name;
  }
  // Never give a regenerated roster slot the previous occupant's measurements.
  if (measurement && measurement[0] === p.name) {
    const [, height, weight] = measurement;
    if (typeof height === "number") p.heightCm = height;
    if (typeof weight === "number") p.weightKg = weight;
  }
  if (activeIds.has(p.id) && !Number.isFinite(p.appearance.skinTone)) p.appearance.skinTone = DEFAULT_RENDER_TONE;
  if (!p.appearance.customLook && measurement?.[0] === p.name) Object.assign(p.appearance, portraits[p.id]);
  const tone = reviewedTone(p);
  if (!p.appearance.customLook && tone != null) p.appearance.skinTone = tone;
  return p;
}

export function seasonTeam(t: TeamRecord): TeamRecord {
  const pair = season[t.id];
  if (!pair) return t;
  const strip = ({ shirt, shorts, socks, trim, pattern }: TeamKit): TeamKit =>
    ({ shirt, shorts, socks, trim, pattern, numberColor: contrastNumber(shirt) });
  return { ...t, defaultKit: strip(pair.home), awayKit: strip(pair.away) };
}

// Older saves can contain a complete copy of the generated database. Upgrade
// unchanged fields from that snapshot and retain custom edits independently.
export function mergeSavedPlayer(old: PlayerRecord, current: PlayerRecord, saved: PlayerRecord): PlayerRecord {
  const result = { ...current, ...saved, appearance: { ...current.appearance, ...saved.appearance } };
  if (saved.appearance?.customLook && !saved.appearance.beard) delete result.appearance.beard;
  if (saved.name && saved.name !== old.name && saved.name !== current.name) return result;
  if (saved.name === old.name) result.name = current.name;
  if (saved.displayName === old.displayName) result.displayName = current.displayName;
  if (saved.heightCm === old.heightCm) result.heightCm = current.heightCm;
  if (saved.weightKg === old.weightKg) result.weightKg = current.weightKg;
  if (saved.appearance?.customLook) return result;
  // Earlier releases saved the same preset across all unresolved active squads.
  if (activeIds.has(old.id) && saved.appearance?.skinTone === DEFAULT_RENDER_TONE &&
      !portraits[old.id] && current.appearance?.skinTone != null) {
    result.appearance.skinTone = current.appearance.skinTone;
  }
  for (const field of ["skinTone","hairStyle","hairColor","beard"] as const) {
    if (saved.appearance?.[field] === old.appearance?.[field]) {
      Object.assign(result.appearance, { [field]: current.appearance?.[field] });
    }
  }
  return result;
}

export function mergeSavedTeam(old: TeamRecord, current: TeamRecord, saved: TeamRecord): TeamRecord {
  const team = { ...current, ...saved };
  if (!season[team.id]) return team;
  if (JSON.stringify(saved.defaultKit) === JSON.stringify(old.defaultKit)) team.defaultKit = current.defaultKit;
  if (JSON.stringify(saved.awayKit) === JSON.stringify(old.awayKit)) team.awayKit = current.awayKit;
  return team;
}
