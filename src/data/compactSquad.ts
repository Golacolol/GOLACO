import { getFormation, type FormationName } from "../football/teams/Formation";
import { expandCompactPlayer, type ClassicRole } from "./classicTeams/rosterFactory";
import type { ClassicPlayerInput } from "./classicTeams/types";
import type { AppearanceData, PositionCode } from "./schema";

type SquadRow = [number, string, PositionCode, number, number, number, number, AppearanceData["hairStyle"]?, ("L"|"R")?, string?];
const roles: Record<PositionCode, ClassicRole> = {
  GK:"GK", CB:"CB", LB:"FB", RB:"FB", LWB:"FB", RWB:"FB", RM:"WM", LM:"WM",
  DM:"DM", CM:"CM", AM:"AM", LW:"W", RW:"W", ST:"ST",
};

// Starting rows follow the game's formation slots. Reserve rows follow the XI.
export function compactSquad(prefix: string, formation: FormationName, captain: number, rows: SquadRow[]) {
  const slots = getFormation(formation);
  const players = rows.map(([no, n, p, o, h, w, skinTone, hairStyle = "short", f, d]): ClassicPlayerInput => {
    const k = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + no;
    return {
      ...expandCompactPlayer(prefix, { k, n, p, o, h, w, f, d, r: roles[p] }),
      appearance: { skinTone, hairStyle },
    };
  });
  const members = players.map(({id}, i) => ({ id, shirtNumber: rows[i]![0] }));
  return {
    players,
    xi: slots.map(({id}, i) => ({ ...members[i]!, slot: id, captain: members[i]!.shirtNumber === captain })),
    bench: members.slice(slots.length),
  };
}
