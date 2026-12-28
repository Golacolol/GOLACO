import { getFormation, isFormationName } from "../football/teams/Formation";
import { describe, expect, it } from "vitest";
import teamsJson from "../../public/data/teams.json";
import lineupsJson from "../../public/data/lineups.json";
import membershipsJson from "../../public/data/teamMemberships.json";
import playersJson from "../../public/data/players.json";
import { DEFAULT_ARGYLE_FORMATION, DEFAULT_ARGYLE_XI } from "./defaultArgyleXi";
import type { LineupRecord, PlayerRecord, TeamMembership, TeamRecord } from "./schema";

const teams = teamsJson as TeamRecord[];
const lineups = lineupsJson as LineupRecord[];
const memberships = membershipsJson as TeamMembership[];
const players = playersJson as PlayerRecord[];

describe("English league database", () => {
  it("lists every 2026/27 Premier League, Championship, League One, La Liga and Serie A club", () => {
    const count = (league: string) => teams.filter((t) => t.league === league && t.teamType === "CURRENT_TEAM").length;
    expect(count("PREMIER_LEAGUE")).toBe(20);
    expect(count("CHAMPIONSHIP")).toBe(24);
    expect(count("LEAGUE_ONE")).toBe(24);
    expect(count("LA_LIGA")).toBe(20);
    expect(count("SERIE_A")).toBe(20);
  });

  it("gives each league club a named squad with unique shirt numbers and an XI", () => {
    const leagueTeams = teams.filter((t) => t.league && t.teamType === "CURRENT_TEAM");
    for (const team of leagueTeams) {

      const squad = memberships.filter((m) => m.teamId === team.id && (m.to == null));
      expect(squad.length, team.id).toBeGreaterThanOrEqual(16);
      const numbers = squad.map((m) => m.shirtNumber);
      expect(new Set(numbers).size, team.id).toBe(numbers.length);
      const lineup = lineups.find((l) => l.teamId === team.id);
      expect(lineup, team.id).toBeTruthy();
      expect(lineup!.starters).toHaveLength(11);
      for (const slot of lineup!.starters) {
        expect(squad.some((m) => m.playerId === slot.playerId), `${team.id} ${slot.playerId}`).toBe(true);
        expect(players.some((p) => p.id === slot.playerId), slot.playerId).toBe(true);
      }
    }
  });

  it("keeps deep squads across all five leagues and maps every starter to a real slot", () => {
    const leagueTeams = teams.filter(t => t.teamType === "CURRENT_TEAM" && t.league);
    expect(leagueTeams).toHaveLength(108);
    for (const team of leagueTeams) {
      const squad = memberships.filter(m => m.teamId === team.id && !m.to);
      expect(squad.length, team.id).toBeGreaterThanOrEqual(22);
      const lineup = lineups.find(l => l.teamId === team.id)!;
      expect(isFormationName(lineup.formation), team.id).toBe(true);
      expect(lineup.formation, team.id).toBe(team.defaultFormation);
      expect(new Set(lineup.starters.map(x => x.playerId)).size).toBe(11);
      expect(lineup.starters.map(x => x.slot), team.id).toEqual(getFormation(lineup.formation).map(s => s.id));
      const roster = squad.map(m => players.find(p => p.id === m.playerId)!);
      expect(roster.filter(p => p.primaryPosition === "GK").length, team.id).toBeGreaterThanOrEqual(2);
      for (const p of roster) expect(p.name).not.toMatch(/\[\[|\{\{|Unknown/);
      if (team.league === "LA_LIGA" || team.league === "SERIE_A") {
        expect(roster.length, team.id).toBeGreaterThanOrEqual(25);
        expect(roster[11].primaryPosition).toBe("GK");
        expect(roster.slice(0, 11).map(p => p.id)).toEqual(lineup.starters.map(s => s.playerId));
        expect(squad.filter(m => m.captain)).toHaveLength(1);
        expect(new Set(roster.map(p => p.name)).size).toBe(roster.length);
      }
      if (team.id === "liverpool_current") {
        expect(lineup.formation).toBe("4-2-3-1");
        expect(lineup.starters.find(x => x.slot === "LCB")?.playerId).toContain("van_dijk");
      }
    }
  });

  it("starts the 19 December Argyle XI in the Mansfield 3-4-1-2", () => {
    const lineup = lineups.find((l) => l.id === "argyle_current_xi")!;
    expect(lineup.formation).toBe(DEFAULT_ARGYLE_FORMATION);
    for (const starter of DEFAULT_ARGYLE_XI) {
      const slot = lineup.starters.find((s) => s.playerId === starter.id);
      expect(slot?.slot).toBe(starter.slot);
      const rec = players.find((p) => p.id === starter.id);
      expect(rec?.displayName).toBe(starter.name);
      const mem = memberships.find((m) => m.playerId === starter.id && m.teamId === "plymouth_argyle_current");
      expect(mem?.shirtNumber).toBe(starter.shirtNumber);
    }
  });
});
