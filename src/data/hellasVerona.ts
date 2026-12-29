import { compactSquad } from "./compactSquad";
import { buildClassicPlayer } from "./classicTeams/types";
import type { LineupRecord, TeamMembership, TeamRecord } from "./schema";

// Friendly squad outside the five scheduled leagues. Numbers and positions from
// https://www.hellasverona.it/squadre/prima-squadra/ (December 2026).
// Starting XI vs Cremonese, 18 December. Ratings and builds are gameplay estimates.
export function hellasVerona() {
  const id = "hellas_verona_current";
  const formation = "4-2-3-1";
  const team: TeamRecord = {
    id, name: "Hellas Verona", abbreviation: "VER", teamType: "HISTORIC_TEAM", historicSeason: "2026/27", city: "Verona",
    primaryColor: "#102957", secondaryColor: "#ffdb23",
    defaultKit: { shirt: "#102957", shorts: "#102957", socks: "#102957", trim: "#ffdb23", numberColor: "#ffdb23" },
    awayKit: { shirt: "#ffdb23", shorts: "#102957", socks: "#ffdb23", trim: "#102957", numberColor: "#102957" },
    goalkeeperKit: { shirt: "#22bd84", shorts: "#103e38", socks: "#22bd84", numberColor: "#111111" },
    defaultStadiumId: "marcantonio_bentegodi", defaultFormation: formation,
  };
  const squad = compactSquad("player_verona", formation, 27, [
    [34, "Simone Perilli", "GK", 70, 195, 88, .85],
    [4, "Gabriele Zappa", "RB", 73, 183, 76, .85],
    [28, "Tobias Slotsager", "CB", 70, 190, 82, .97],
    [27, "Paweł Dawidowicz", "CB", 73, 189, 80, .92, "buzz"],
    [3, "Martin Frese", "LB", 71, 179, 75, .95],
    [24, "Antoine Bernède", "DM", 73, 177, 74, .32],
    [44, "Edoardo Iannoni", "CM", 70, 185, 76, .86],
    [79, "Kacper Sezonienko", "RW", 69, 190, 82, .9],
    [21, "Abdou Harroui", "AM", 74, 182, 76, .65],
    [35, "Salvatore Cerbone", "LW", 67, 180, 73, .82, "curl", "R"],
    [25, "Daniel Mosquera", "ST", 73, 181, 80, .23],
    [1, "Nicola Leali", "GK", 74, 188, 80, .85],
    [22, "Giacomo Toniolo", "GK", 64, 192, 83, .9],
    [5, "Andrias Edmundsson", "CB", 70, 193, 85, .94],
    [6, "Domagoj Bradarić", "LB", 72, 178, 71, .89],
    [33, "Noé Tagne", "CB", 63, 185, 78, .23],
    [37, "Nicolò Calabrese", "CB", 65, 188, 79, .84],
    [48, "Seid Korać", "CB", 68, 191, 85, .85],
    [70, "Fallou Cham", "CB", 63, 188, 79, .16],
    [71, "Davide De Battisti", "RB", 63, 179, 72, .84, "short", "R", "De Battisti"],
    [8, "Suat Serdar", "CM", 74, 184, 75, .78],
    [10, "Tomáš Suslov", "AM", 75, 173, 70, .89, "fade", "L"],
    [17, "Andréa Le Borgne", "CM", 67, 182, 73, .85, "short", "R", "Le Borgne"],
    [18, "Leorat Bega", "CM", 64, 180, 72, .87],
    [20, "Grigoris Kastanos", "AM", 72, 179, 71, .75, "short", "L"],
    [23, "Nunzio Lella", "CM", 70, 188, 78, .81],
    [9, "Amin Sarr", "ST", 72, 188, 83, .19],
    [11, "Mattia Compagnon", "RW", 69, 171, 68, .85, "short", "L"],
    [14, "Dailon Livramento", "ST", 70, 185, 80, .36],
    [19, "Samuele Mulattieri", "ST", 72, 183, 77, .83],
    [38, "Mel Akalé", "LW", 65, 177, 70, .2],
    [81, "Caleb Ekuban", "ST", 71, 182, 80, .18],
  ]);
  const lineup: LineupRecord = {
    id: id + "_xi", teamId: id, formation,
    starters: squad.xi.map(({id: playerId, slot}) => ({playerId, slot})),
  };
  const memberships: TeamMembership[] = [...squad.xi, ...squad.bench].map((row, i) => ({
    playerId: row.id, shirtNumber: row.shirtNumber, captain: squad.xi[i]?.captain,
    teamId: id, squadRole: i < 11 ? "FIRST_TEAM" : "BENCH", from: "2026-07-01", to: null,
  }));
  return {team, lineup, memberships, players: squad.players.map(buildClassicPlayer)};
}
