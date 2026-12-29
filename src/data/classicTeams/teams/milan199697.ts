import { compactSquad } from "../../compactSquad";
import type { ClassicTeamDefinition } from "../types";

// Milan 4–1 Verona, 8 September 1996. The XI precedes Eranio replacing Simone.
// https://www.magliarossonera.it/statistiche/dynamicInfoMatch.php?match=3143
// https://datencenter.dfb.de/en/competitions/champions-league/seasons/1996-97/teams/ac-milan
const id = "classic_milan_1996_97";
const formation = "4-2-3-1";
const squad = compactSquad(id, formation, 3, [
  [1, "Sebastiano Rossi", "GK", 85, 197, 88, .88],
  [2, "Christian Panucci", "RB", 84, 184, 76, .82],
  [11, "Alessandro Costacurta", "CB", 88, 183, 76, .86, "swept"],
  [5, "Filippo Galli", "CB", 80, 181, 74, .82, "curl"],
  [3, "Paolo Maldini", "LB", 93, 186, 85, .84, "curtains", "R"],
  [4, "Demetrio Albertini", "CM", 88, 180, 74, .85],
  [8, "Marcel Desailly", "DM", 89, 187, 84, .13, "buzz"],
  [23, "Marco Simone", "ST", 84, 170, 68, .81, "swept"],
  [18, "Roberto Baggio", "AM", 89, 174, 73, .83, "bun"],
  [20, "Zvonimir Boban", "AM", 87, 184, 78, .91, "side part"],
  [9, "George Weah", "ST", 93, 184, 82, .12, "buzz"],
  [25, "Angelo Pagotto", "GK", 74, 188, 81, .88],
  [6, "Franco Baresi", "CB", 86, 176, 70, .84, "curl"],
  [13, "Francesco Coco", "LB", 74, 181, 76, .83],
  [14, "Michael Reiziger", "RB", 81, 178, 72, .26, "buzz"],
  [24, "Stefano Eranio", "RM", 81, 178, 75, .83],
  [15, "Massimo Ambrosini", "DM", 74, 182, 79, .93],
  [22, "Edgar Davids", "CM", 84, 169, 68, .17, "locs", "L"],
  [16, "Tomas Locatelli", "AM", 74, 175, 72, .89, "swept", "L"],
  [10, "Dejan Savićević", "AM", 87, 181, 78, .87, "waves", "L"],
  [19, "Christophe Dugarry", "ST", 80, 188, 78, .83, "long"],
  [26, "Luca Saudati", "ST", 66, 187, 80, .82],
]);
const byNumber = (n: number) => squad.players.find(p => p.id.endsWith("_" + n))!;
Object.assign(byNumber(9), {
  pace: 96, acceleration: 95, control: 94, dribbling: 95, strength: 91, stamina: 90,
  finishing: 94, shotPower: 93, penalties: 82, setPieces: 73,
});
Object.assign(byNumber(18), { penalties: 96, setPieces: 93, secondaryPositions: ["ST"] });
Object.assign(byNumber(4), { setPieces: 94, longPassing: 94, secondaryPositions: ["DM"] });
byNumber(8).secondaryPositions = ["CB"];
byNumber(23).secondaryPositions = ["RW", "RM"];
byNumber(20).secondaryPositions = ["LM", "CM"];

export const CLASSIC_MILAN_1996_97: ClassicTeamDefinition = {
  teamId: id, lineupId: id + "_xi", playerPrefix: id, displayName: "AC Milan — 1996/97",
  abbreviation: "MIL", eraLabel: "AC Milan — 1996/97", season: "1996/97", manager: "Óscar Tabárez",
  formation, dataVersion: "4.0", ratingsNote: "Original simulation ratings for the opening of 1996/97.",
  stadiumId: "san_siro", primaryColor: "#cd1627", secondaryColor: "#101010",
  kitShirt: "#cd1627", kitShorts: "#ffffff", kitSocks: "#ffffff",
  awayKitShirt: "#ffffff", awayKitShorts: "#ffffff", awayKitSocks: "#ffffff",
  awayKitNumberColor: "#c21424", ...squad,
};
