import { expect, it } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { preferredTaker } from "./setPieceTakers";

it("assigns both duties to registered outfield players across the entire catalogue", async () => {
  const db = await GameDatabase.load(new SaveManager());
  for (const team of db.teams.values()) {
    const players = db.getSquad(team.id).filter(p => p.player.primaryPosition !== "GK");
    for (const duty of ["penalty", "freeKick"] as const) {
      const seen = new Set<string>();
      let next: string | undefined;
      while ((next = preferredTaker(team.id, duty, undefined, id => !seen.has(id)))) {
        expect(players.some(p => p.player.id === next), team.id + " " + duty + " " + next).toBe(true);
        seen.add(next);
      }
      expect(seen.size, team.id + " " + duty).toBeGreaterThan(0);
    }
  }
});

it("uses the user's choice first and the next available specialist after a substitution", () => {
  const club = "arsenal_current";
  expect(preferredTaker(club, "penalty", "custom")).toBe("custom");
  expect(preferredTaker(club, "penalty")).toContain("saka");
  expect(preferredTaker(club, "freeKick")).toContain("rice");
  expect(preferredTaker(club, "penalty", "custom", id => id.includes("gy"))).toContain("gy");
  expect(preferredTaker(club, "penalty", undefined, () => false)).toBeUndefined();
});
