import { groupedTeamOptionsHtml } from "../ui/MatchSetup";
import { expect, it } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { buildMenuTeamOptions, oppositionRollOptions } from "../ui/menuTeamSelect";

it("offers Milan 96/97 against Classic Verona 26/27 at San Siro without adding league dates", async () => {
  const db = await GameDatabase.load(new SaveManager());
  const home = "classic_milan_1996_97", away = "hellas_verona_current";
  const menu = buildMenuTeamOptions([...db.teams.values()]);
  expect(menu.find(o => o.id === home)).toMatchObject({ group: "CLASSIC", label: "AC Milan", eraLabel: "96/97" });
  expect(oppositionRollOptions(menu, home).find(o => o.id === away)).toMatchObject({ group: "CLASSIC", eraLabel:"26/27" });
  const setup=groupedTeamOptionsHtml([db.getTeam(away)],away);
  expect(setup).toContain("CLASSIC TEAMS");
  expect(setup).not.toContain("Other Clubs");
  expect(db.friendlyVs(home, away)).toMatchObject({ homeTeamId: home, awayTeamId: away, venueId: "san_siro" });
  expect(db.friendlyVs(away, home).venueId).toBe("marcantonio_bentegodi");
  expect(db.fixtures.some(f => [f.homeTeamId, f.awayTeamId].includes(away))).toBe(false);
  for (const id of [home, away]) {
    const squad = db.getSquad(id);
    const xi = db.getLineup(undefined, id).starters;
    expect(xi).toHaveLength(11);
    expect(new Set(squad.map(p => p.membership.shirtNumber)).size).toBe(squad.length);
    const starters = xi.map(s => squad.find(p => p.player.id === s.playerId)!);
    expect(starters.filter(p => p.membership.captain)).toHaveLength(1);
    expect(starters.map(p => p.membership.shirtNumber)).toEqual(id === home
      ? [1, 2, 11, 5, 3, 4, 8, 23, 18, 20, 9] : [34, 4, 28, 27, 3, 24, 44, 79, 21, 35, 25]);
    if (id === home) expect(starters[10].player.name).toBe("George Weah");
  }
});
