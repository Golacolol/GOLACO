import { describe, expect, it } from "vitest";
import { applyOverride, PROFILE_ATTR_SPOKES } from "../football/players/PlayerStats";
import type { TeamMembership } from "./schema";
import { cycleAttractOpponent, GameDatabase, isClassicMenuTeam } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { clampMatchDuration, DEFAULT_MATCH_DURATION, MAX_MATCH_DURATION } from "../football/constants";

describe("membership model", () => {
  it("allows the same player id on multiple teams with different shirt numbers", () => {
    const a: TeamMembership = { playerId: "player_000007", teamId: "plymouth_argyle_current", shirtNumber: 8, squadRole: "FIRST_TEAM" };
    const b: TeamMembership = { playerId: "player_000007", teamId: "argyle_historic_sample", shirtNumber: 4, squadRole: "LEGEND", ratingOverride: { passing: 84 } };
    expect(a.playerId).toBe(b.playerId);
    expect(a.shirtNumber).not.toBe(b.shirtNumber);
    const overridden = applyOverride(
      { pace: 72, passing: 81, longPassing: 77, vision: 80, control: 78, dribbling: 74, shooting: 67, finishing: 65, shotPower: 72, longShots: 68, defending: 70, strength: 69, stamina: 82, composure: 77 },
      b.ratingOverride,
    );
    expect(overridden.passing).toBe(84);
    expect(overridden.pace).toBe(72);
  });
});

describe("attract fixture rotation", () => {
  it("cycles away from the home side and prefers the listed opponent first", () => {
    const ids = ["plymouth_argyle_current", "barnsley_current", "liverpool_current", "leeds_united_current"];
    expect(cycleAttractOpponent(ids, "plymouth_argyle_current", 0, "barnsley_current")).toBe("barnsley_current");
    expect(cycleAttractOpponent(ids, "plymouth_argyle_current", 1, "barnsley_current")).toBe("liverpool_current");
    expect(cycleAttractOpponent(ids, "plymouth_argyle_current", 2, "barnsley_current")).toBe("leeds_united_current");
    expect(cycleAttractOpponent(ids, "plymouth_argyle_current", 3, "barnsley_current")).toBe("barnsley_current");
  });
});

describe("classic next fixture", () => {
  it("pairs a Classic club with another Classic side instead of the league template away", async () => {
    const db = await GameDatabase.load(new SaveManager());
    const classicHome = [...db.teams.values()].find((t) => isClassicMenuTeam(t));
    expect(classicHome).toBeTruthy();
    const fixture = db.nextFixture(classicHome!.id, true);
    const awayId = fixture.homeTeamId === classicHome!.id ? fixture.awayTeamId : fixture.homeTeamId;
    expect(awayId).not.toBe("barnsley_current");
    expect(isClassicMenuTeam(db.getTeam(awayId))).toBe(true);
    expect(awayId).not.toBe(classicHome!.id);
    // Stable across repaints so the opposition dial does not flicker.
    expect(db.nextFixture(classicHome!.id, true).awayTeamId).toBe(fixture.awayTeamId);
  });
});

describe("match duration limits", () => {
  it("defaults to two 5-minute halves and allows two full 45-minute halves", () => {
    expect(DEFAULT_MATCH_DURATION).toBe(600);
    expect(MAX_MATCH_DURATION).toBe(5400);
    expect(clampMatchDuration(6000)).toBe(5400);
    expect(clampMatchDuration(45 * 60)).toBe(2700);
    expect(clampMatchDuration(10)).toBe(120);
  });
});

it("keeps a career score when a fixture moves without copying it to the return leg", async () => {
  const db = await GameDatabase.load(new SaveManager());
  const match = db.fixtures.find(f => f.official && !f.played)!;
  const reverse = db.fixtures.find(f => f.homeTeamId === match.awayTeamId && f.awayTeamId === match.homeTeamId)!;
  db.applyCareerFixtures([{ ...match, id: "old_date", date: "2026-10-01", played: true, homeScore: 4, awayScore: 1, simulated: false }]);
  expect(db.fixtures.find(f => f.id === match.id)).toMatchObject({date: match.date, played: true, homeScore: 4, awayScore: 1});
  expect(db.fixtures.find(f => f.id === reverse.id)).toEqual(reverse);
});

it("resolves club overrides before automatic ratings without changing another club's player",()=>{
  const db = new GameDatabase();
  const player = {id:"one",name:"One",displayName:"One",primaryPosition:"CM" as const,secondaryPositions:[],
    pace:66,passing:70,longPassing:74,vision:75,control:60,dribbling:66,shooting:60,
    finishing:61,shotPower:68,longShots:64,defending:58,strength:64,stamina:70,composure:66};
  db.players.set(player.id,player);
  const club: TeamMembership = {playerId:"one",teamId:"a",shirtNumber:8,squadRole:"FIRST_TEAM"};
  const adjusted = db.resolveSquadPlayer({...club,teamId:"b",ratingOverride:{pace:90,passing:88,overall:82}});
  expect(adjusted.attrs).toMatchObject({pace:90,acceleration:83,crossing:77,overall:82});
  expect(db.resolveSquadPlayer(club).attrs).toMatchObject({pace:66,acceleration:65,crossing:71});
  expect(db.resolveSquadPlayer({...club,ratingOverride:{pace:90,acceleration:74}}).attrs.acceleration).toBe(74);
  expect(player).not.toHaveProperty("acceleration");
});

it("preserves authored ratings across every active squad and resolves valid player profiles", async () => {
  const db = await GameDatabase.load(new SaveManager());
  const failures: string[] = [];
  for (const m of db.memberships) {
    if (m.to) continue;
    const {attrs, player} = db.resolveSquadPlayer(m);
    for (const {key} of PROFILE_ATTR_SPOKES) {
      const source = m.ratingOverride?.[key] ?? player[key];
      if (key.startsWith("gk") && player.primaryPosition !== "GK" && source == null) continue;
      const value = attrs[key];
      if (value == null || !Number.isFinite(value) || value < 1 || value > 100 ||
          (source != null && value !== source)) failures.push(m.playerId + "/" + key);
    }
  }
  expect(failures).toEqual([]);
});

it("loads the Mansfield XI, captain and seven named subs over the old Plymouth defaults", async () => {
  const teamId = "plymouth_argyle_current";
  const save = new SaveManager();
  save.data.memberships = [
    {teamId,playerId:"player_arg_boateng",shirtNumber:19,squadRole:"BENCH"},
    {teamId,playerId:"player_arg_tolaj",shirtNumber:16,squadRole:"BENCH"},
  ];
  save.data.teamTactics[teamId] = {
    formation:"4-4-2-W", selection:"4-4-2-W",
    starters:["cooper","sorinola","pleguezuelo","mitchell","edwards","watts","white","ibrahim","curtis","people","evans"]
      .map((key,i)=>({playerId:"player_arg_"+key,slot:["GK","LB","LCB","RCB","RB","LM","LCM","RCM","RM","LST","RST"][i]})),
  };
  const db = await GameDatabase.load(save);
  const lineup = db.getLineup(undefined,teamId);
  const squad = db.getSquad(teamId);
  expect(lineup.formation).toBe("3-4-1-2");
  expect(db.getStartingSquad(lineup).map(p=>p.shirtNumber)).toEqual([1,6,22,3,11,19,7,42,10,9,27]);
  expect(squad.filter(p=>p.membership.captain).map(p=>p.shirtNumber)).toEqual([11]);
  expect(squad.slice(11,18).map(p=>p.shirtNumber)).toEqual([21,17,26,38,43,46,47]);
  expect(new Set(squad.map(p=>p.shirtNumber)).size).toBe(33);
  expect(squad[0].player.appearance?.fullName).toBe("Murphy Cooper");
});

it("refreshes the old Liverpool XI, preserves custom tactics and reloads team specialists", async () => {
  const save = new SaveManager(true);
  const id = "liverpool_current";
  const original = await GameDatabase.load(save);
  const squad = original.getSquad(id);
  const player = (number: number) => squad.find(s => s.shirtNumber === number)!.player.id;
  const slots = ["GK","RB","RCB","LCB","LB","RCM","CM","LCM","RW","ST","LW"];
  const starters = [1,4,5,6,33,7,8,10,9,29,18].map((n, i) => ({ playerId: player(n), slot: slots[i] }));
  save.data.teamTactics[id] = { selection: "4-3-3", formation: "4-3-3", starters };
  save.data.setPiecesByTeam = { [id]: { penalty: player(9), freeKick: player(8) } };
  const fresh = await GameDatabase.load(save);
  expect(fresh.getLineup(undefined, id).formation).toBe("4-2-3-1");
  expect(fresh.setPiecesByTeam[id]).toEqual({ penalty: player(9), freeKick: player(8) });
  save.data.teamTactics[id] = { selection: "USER", formation: "4-3-3", starters };
  const custom = await GameDatabase.load(save);
  expect(custom.getLineup(undefined, id).starters).toEqual(starters);
});

it("keeps a Serie A specialist through a renumbering without restoring a departed teammate", async () => {
  const save = new SaveManager(true);
  const teamId = "cagliari_current";
  const playerId = "player_cagliari_alessandro_deiola_10";
  save.data.memberships = [
    { teamId, playerId, shirtNumber: 10, squadRole: "BENCH" },
    { teamId, playerId: "player_cagliari_simone_scuffet_1", shirtNumber: 1, squadRole: "FIRST_TEAM" },
  ];
  save.data.setPiecesByTeam = { [teamId]: { freeKick: playerId } };
  const db = await GameDatabase.load(save);
  const squad = db.getSquad(teamId);
  const taker = squad.find(p => p.player.id === db.setPiecesByTeam[teamId].freeKick)!;
  expect(taker.shirtNumber).toBe(14);
  expect(taker.player.primaryPosition).toBe("CM");
  expect(taker.player.secondaryPositions).toContain("CB");
  expect(taker.membership.captain).toBe(true);
  expect(squad.filter(p => p.shirtNumber === 1).map(p => p.player.name)).toEqual(["Elia Caprile"]);
});
