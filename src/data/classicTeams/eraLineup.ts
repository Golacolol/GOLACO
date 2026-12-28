import { getFormation } from "../../football/teams/Formation";
import { eraSquads } from "./eraSquads";
import { expandCompactPlayer, type ClassicRole, type CompactPlayer } from "./rosterFactory";
import type { ClassicTeamDefinition } from "./types";
import type { PositionCode } from "../schema";

const roles: Record<PositionCode, ClassicRole> = {
  GK: "GK", RB: "FB", LB: "FB", RWB: "FB", LWB: "FB", CB: "CB",
  DM: "DM", CM: "CM", AM: "AM", RM: "WM", LM: "WM", RW: "W", LW: "W", ST: "ST",
};

export function eraLineup(teamId: string) {
  const { formation, captain, squad: entries } = eraSquads[teamId];
  const slots = getFormation(formation);
  const squad = entries.map(([k, n, , p], i): CompactPlayer => {
    const r = roles[p];
    const starter = r === "GK" ? 88 : r === "CB" || r === "FB" ? 84 : r === "ST" ? 89 : 86;
    const o = teamId.includes("plymouth_argyle") ? (i < 11 ? 68 : 61) : i < 11 ? starter : 76;
    return { k, n, p, r, o };
  });
  return {
    formation, squad,
    xi: entries.slice(0, 11).map(([k, , no], i) => ({ k, no, slot: slots[i].id, c: k === captain })),
    bench: entries.slice(11).map(([k, , no]) => ({ k, no })),
  };
}

// Preserve the individually authored ratings, appearance keys and kit names.
export function refreshEra(team: ClassicTeamDefinition): ClassicTeamDefinition {
  const { formation, squad, xi, bench } = eraLineup(team.teamId);
  const id = (key: string) => team.playerPrefix + "_" + key;
  const existing = new Map(team.players.map(p => [p.id, p]));
  return {
    ...team, formation,
    players: squad.map(p => {
      const original = existing.get(id(p.k));
      return original && (original.primaryPosition === "GK") === (p.p === "GK")
        ? original : expandCompactPlayer(team.playerPrefix, p);
    }),
    xi: xi.map(row => ({ id: id(row.k), shirtNumber: row.no, slot: row.slot, captain: row.c })),
    bench: bench.map(row => ({ id: id(row.k), shirtNumber: row.no })),
  };
}
