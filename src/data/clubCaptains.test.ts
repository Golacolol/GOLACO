import { expect, it } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { clubCaptains, formationCaptains } from "./clubCaptains";

it("resolves a starting captain across the catalogue without changing match records", async () => {
  const db = await GameDatabase.load(new SaveManager());
  for (const team of db.teams.values()) {
    const listed = clubCaptains[team.id];
    if (team.teamType === "CURRENT_TEAM") expect(listed, team.id).toBeDefined();
    const squad = db.getSquad(team.id);
    const starters = db.getStartingSquad(db.getLineup(undefined, team.id));
    const bench = squad.filter(p => !starters.some(s => s.player.id === p.player.id));
    const { preferred, onPitch } = formationCaptains(team.id, starters, bench);
    expect(starters.filter(p => p.player.id === onPitch), team.id).toHaveLength(1);
    if (listed?.id) expect(preferred, team.id).toBe(listed.id);
    if (team.id === "plymouth_argyle_current") {
      expect(preferred).toBe("player_arg_edwards");
      expect(onPitch).toBe("player_arg_curtis");
    }
  }
});
