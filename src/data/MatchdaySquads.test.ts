import { it, expect } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import players from "../../public/data/players.json";
import { matchdaySquad } from "./MatchdaySquads";

const home = "oxford_united_current", away = "plymouth_argyle_current";
it("uses projected Boxing Day XIs and recent substitutes without excluding club reserves elsewhere", async () => {
  const db = await GameDatabase.load(new SaveManager());
  const fixture = db.fixtures.find(f => f.homeTeamId === home && f.awayTeamId === away)!;
  expect(fixture.date).toBe("2026-12-26");
  for (const side of ["home","away"] as const) {
    const club = side === "home" ? home : away;
    const xi = db.getStartingSquad(db.getLineup(undefined, club));
    const roster = db.getSquad(club);
    const sheet = matchdaySquad(fixture, side, roster, xi);
    expect(xi.map(p => p.shirtNumber)).toEqual(side === "home"
      ? [1,15,2,3,26,32,4,20,11,57,9] : [1,6,22,3,11,19,7,42,10,9,27]);
    expect(new Set(sheet.map(p => p.player.id)).size).toBe(18);
    expect(sheet.filter(p => !xi.some(x => x.player.id === p.player.id)).map(p => p.shirtNumber).sort((a,b) => a-b))
      .toEqual(side === "home" ? [7,10,13,19,25,30,44] : [17,21,26,38,43,46,47]);
    expect(matchdaySquad({...fixture, date:"2027-04-10"}, side, roster, xi)).toBe(roster);
    const reserve = roster.find(p => !sheet.includes(p))!;
    expect(matchdaySquad(fixture, side, roster, [reserve,...xi.slice(1)])).toBe(roster);
  }
});

it("normalises current League One skills once, including old cosmetic saves, retaining direct edits", async () => {
  const source = players.find(p => p.id === "player_arg_evans")!;
  const save = new SaveManager();
  save.data.players = [{...source, passing:91, displayName:"Custom"}];
  const a = await GameDatabase.load(save);
  const b = await GameDatabase.load(new SaveManager());
  expect(a.getPlayer(source.id)).toMatchObject({passing:91, displayName:"Custom", shooting:b.getPlayer(source.id).shooting});
  expect(b.getPlayer(source.id).shooting).toBeLessThan(source.shooting);
  expect(b.getPlayer(source.id).finishing! - b.getPlayer(source.id).shooting).toBe(source.finishing - source.shooting);
  const average = (team: string) => b.getStartingSquad(b.getLineup(undefined, team))
    .reduce((sum,p) => sum + p.overall,0)/11;
  expect(Math.abs(average(home)-average(away))).toBeLessThan(4);
  const other = b.getSquad("liverpool_current")[0].player;
  expect(other.pace).toBe(players.find(p => p.id === other.id)!.pace);
});
