import { describe, expect, it } from "vitest";
import { AWAY_DUGOUT_X, HOME_DUGOUT_X, technicalArea } from "./Dugouts";
import { HALF_WIDTH } from "../constants";

describe("manager dugouts", () => {
  it("gives each manager a technical area beside their dugout", () => {
    const home = technicalArea("home");
    const away = technicalArea("away");
    expect(HOME_DUGOUT_X).toBeLessThan(0);
    expect(AWAY_DUGOUT_X).toBeGreaterThan(0);
    expect(home.maxX).toBeLessThan(away.minX);
    expect(home.minZ).toBeGreaterThan(HALF_WIDTH);
    expect(away.maxZ - away.minZ).toBeGreaterThan(2);
    expect(home.maxX - home.minX).toBeGreaterThan(10);
  });
});

import { benchSeat, warmupRoute } from "./Dugouts";

it.each(["home","away"] as const)("keeps %s runners outside the technical area with continuous turns", side => {
  let fastest = 0, closest = Infinity;
  for (let i=0;i<900;i++) {
    const t = i/60;
    const a = warmupRoute(side,t), b = warmupRoute(side,t+7.5);
    const next = warmupRoute(side,t+.001);
    if (Math.abs((next.x-a.x)*1000-a.vx)>.01 || Math.abs((next.z-a.z)*1000-a.vz)>.01)
      throw new Error("Stride differs from motion at "+t);
    fastest = Math.max(fastest,Math.hypot(a.vx,a.vz));
    closest = Math.min(closest,Math.hypot(a.x-b.x,a.z-b.z));
    expect(Math.abs(a.x)).toBeGreaterThan(21);
    expect(a.z).toBeGreaterThan(HALF_WIDTH+3);
    expect(a.z).toBeLessThan(HALF_WIDTH+6.4);
  }
  expect(fastest).toBeGreaterThan(3);
  expect(fastest).toBeLessThan(4);
  expect(closest).toBeGreaterThan(2);
  expect(benchSeat(side,5).z).toBeGreaterThan(technicalArea(side).maxZ);
});
