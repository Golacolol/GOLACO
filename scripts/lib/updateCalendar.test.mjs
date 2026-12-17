import { describe, expect, it } from "vitest";
import { updateCalendar } from "./updateCalendar.mjs";

const teams = ["a","b","c"].map(id => ({id, league:"LEAGUE_ONE", teamType:"CURRENT_TEAM"}));
const fixture = {
  competition:"League One", date:"2026-12-12", time:"15:00",
  homeTeamId:"a", awayTeamId:"b", played:false,
};
const result = {...fixture, played:true, homeScore:1, awayScore:0};
const reverse = {...fixture, homeTeamId:"b", awayTeamId:"a", date:"2027-02-12"};
const today = "2026-12-17";

describe("published fixture refresh", () => {
  it("keeps the return leg and rejects a double booking", () => {
    const previous = {matches:[fixture,reverse]};
    const updated = updateCalendar(previous,[result],teams,today);
    expect(updated.matches).toEqual([result,reverse]);
    expect(updateCalendar(updated,[{...reverse,homeTeamId:"c"}],teams,today)).toBe(updated);
  });
  it("never erases a result or accepts future scores or unknown teams", () => {
    const previous = {matches:[result]};
    expect(updateCalendar(previous,[
      {...fixture,date:"2027-01-01"}, {...result,date:"2027-01-01"},
      {...result,homeTeamId:"other"}, {...result,homeScore:-1},
    ],teams,today)).toBe(previous);
  });
});

import { parseFishyFixturesHtml } from "../refresh-league-results.mjs";
it("switches dates when the fixture page changes from two to five columns", () => {
  const row = "<tr class='cats'><td>15:00</td><td><a href='/head2head.php?team1=A&amp;team2=B'>A v B</a></td></tr>";
  const html = "<tr class='success'><th colspan='2'>Mon 21/12</th><th>1</th></tr>" + row +
    "<tr class='success'><th colspan='5'>Sat 26/12</th></tr>" + row;
  const parsed = parseFishyFixturesHtml(html, "League One", new Map([["a","a"],["b","b"]]));
  expect(parsed.map(m => m.date)).toEqual(["2026-12-21","2026-12-26"]);
});
