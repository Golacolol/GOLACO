import { describe, expect, it } from "vitest";
import { HALF_LENGTH, PENALTY_SPOT } from "../constants";
import { practicePosition, resolveSpotKick } from "./SpotKick";

describe("spot-kick placement", () => {
  it("turns a penalty-area click into a penalty on the spot", () => {
    const placed = resolveSpotKick(HALF_LENGTH - 8, 2, "home");
    expect(placed.kind).toBe("PENALTY");
    expect(placed.ballX).toBeCloseTo(HALF_LENGTH - PENALTY_SPOT);
    expect(placed.ballZ).toBe(0);
  });

  it("keeps a click outside the box as a free kick", () => {
    const placed = resolveSpotKick(22, 8, "home");
    expect(placed.kind).toBe("FREE_KICK");
    expect(placed.ballX).toBeCloseTo(22);
    expect(placed.ballZ).toBeCloseTo(8);
  });
});

it.each(["home","away"] as const)("mirrors the 23 m drills and penalty for %s",side=>{
  const dir=side==="home"?1:-1;
  for(const choice of ["left","right","penalty"] as const){
    const {x,z}=practicePosition(choice,side);
    const spot=resolveSpotKick(x,z,side);
    expect(spot.goalDir).toBe(dir);
    expect(Math.hypot(HALF_LENGTH*dir-spot.ballX,spot.ballZ)).toBeCloseTo(choice==="penalty"?11:23);
    expect(Math.sign(spot.ballZ)*dir || 0).toBe(choice==="left"?-1:choice==="right"?1:0);
  }
});
