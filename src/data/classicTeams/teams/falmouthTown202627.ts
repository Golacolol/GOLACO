import { buildFromCompact } from "../rosterFactory";

// December 2026 snapshot. The same XI started against Slimbridge and Westbury.
// https://www.falmouthtownafc.co.uk/match-report.php?report=slimbridge-0-falmouth-town-2
// https://www.falmouthtownafc.co.uk/match-report.php?report=falmouth-town-0-westbury-united-3
// Numbers 1–19 for the matchday 16 follow the 5 December team sheet.
// https://upthepyramid.co.uk/matches/2026-27/slimbridge-v-falmouth-town
// Additional players from https://www.falmouthtownafc.co.uk/teams.php
// Andy/Andrew Elcock is one player. Reserve keeper Toby Fletcher provides cover.
// Extra numbers, tactical slots, ratings and physical profiles are game estimates.
const id = "classic_falmouth_town_2026_27";
const amber = "#FFB51B";
const black = "#151515";

export const CLASSIC_FALMOUTH_TOWN_2026_27 = buildFromCompact({
  teamId: id,
  playerPrefix: id,
  displayName: "Falmouth Town AFC — 2026/27",
  season: "2026/27",
  abbreviation: "FAL",
  manager: "John Fabby",
  formation: "4-4-2",
  stadiumId: "bickland_park",
  primaryColor: amber,
  secondaryColor: black,
  kitShirt: amber,
  kitShorts: black,
  kitSocks: amber,
  awayKitShirt: "#FAFAFA",
  awayKitShorts: "#FAFAFA",
  awayKitSocks: "#FAFAFA",
  squad: [
    { k: "jones", n: "Morgan Jones", p: "GK", r: "GK", o: 61 },
    { k: "cook", n: "Max Cook", p: "RB", r: "FB", o: 58 },
    { k: "jewell", n: "Harrison Jewell", p: "CB", r: "CB", o: 61 },
    { k: "annear", n: "Tom Annear", p: "CB", r: "CB", o: 62, f: "L" },
    { k: "leivers", n: "Bradley Leivers", p: "LB", r: "FB", o: 60 },
    { k: "barner", n: "Luke Barner", p: "RM", r: "W", o: 62 },
    { k: "sims", n: "Jared Sims", p: "CM", r: "CM", o: 64 },
    { k: "matthews", n: "Jack Matthews", p: "DM", r: "DM", o: 64 },
    { k: "jack_symons", n: "Jack Symons", d: "J. Symons", p: "LM", r: "W", o: 62 },
    { k: "prynn", n: "Liam Prynn", p: "ST", r: "ST", o: 65 },
    { k: "massey", n: "Oscar Massey", p: "ST", r: "ST", o: 65 },
    { k: "davy", n: "Malachi Davy", p: "LB", r: "FB", o: 59 },
    { k: "webber", n: "Jack Webber", p: "CM", r: "CM", o: 61 },
    { k: "ned_symons", n: "Ned Symons", d: "N. Symons", p: "CB", r: "CB", o: 57 },
    { k: "sousa", n: "Paolo Sousa", p: "CM", r: "CM", o: 60 },
    { k: "evans", n: "Olly Evans", p: "RW", r: "W", o: 59 },
    { k: "elcock", n: "Andy Elcock", p: "AM", r: "AM", o: 62 },
    { k: "brabyn", n: "Luke Brabyn", p: "ST", r: "ST", o: 60 },
    { k: "walker", n: "Olly Walker", p: "LW", r: "W", o: 60 },
    { k: "ibbetson", n: "Aaron Ibbetson", p: "CB", r: "CB", o: 57 },
    { k: "start_walter", n: "Fred Start-Walter", p: "RB", r: "FB", o: 56 },
    { k: "band", n: "Olly Band", p: "ST", r: "ST", o: 56 },
    { k: "fletcher", n: "Toby Fletcher", p: "GK", r: "GK", o: 55 },
  ],
  xi: [
    { k: "jones", no: 1, slot: "GK" },
    { k: "cook", no: 2, slot: "RB" },
    { k: "jewell", no: 19, slot: "RCB" },
    { k: "annear", no: 5, slot: "LCB" },
    { k: "leivers", no: 6, slot: "LB" },
    { k: "barner", no: 7, slot: "RM" },
    { k: "sims", no: 4, slot: "RCM", c: true },
    { k: "matthews", no: 17, slot: "LCM" },
    { k: "jack_symons", no: 10, slot: "LM" },
    { k: "prynn", no: 9, slot: "RST" },
    { k: "massey", no: 11, slot: "LST" },
  ],
  bench: [
    { k: "davy", no: 3 }, { k: "webber", no: 8 }, { k: "ned_symons", no: 12 },
    { k: "sousa", no: 14 }, { k: "evans", no: 15 }, { k: "elcock", no: 16 },
    { k: "brabyn", no: 18 }, { k: "walker", no: 20 }, { k: "ibbetson", no: 21 },
    { k: "start_walter", no: 22 }, { k: "band", no: 23 }, { k: "fletcher", no: 13 },
  ],
});
