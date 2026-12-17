import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import type { PlayerAttributes } from "../../data/schema";
import { Ball } from "../ball/Ball";
import { updateTeamAI } from "./TeamAI";

const attrs: PlayerAttributes = {
  pace: 70,
  passing: 70,
  longPassing: 70,
  vision: 70,
  control: 70,
  dribbling: 70,
  shooting: 50,
  finishing: 50,
  shotPower: 60,
  longShots: 50,
  defending: 60,
  strength: 70,
  stamina: 80,
  composure: 70,
};

function make(id: string, x: number, z: number, slot: string, side: "home" | "away" = "home"): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 8,
    position: slot === "GK" ? "GK" : slot.includes("ST") ? "ST" : "CM",
    slot,
    side,
    attrs,
    overall: 70,
  });
  p.x = x;
  p.z = z;
  p.anchorX = slot === "GK" ? x : -10;
  p.anchorZ = 0;
  return p;
}

describe("team shape when the keeper has the ball", () => {
  it("sends outfield players back toward their default positions", () => {
    const gk = make("gk", -50, 0, "GK");
    gk.hasBall = true;
    const st = make("st", 36, 4, "LST");
    const ball = new Ball();
    ball.x = gk.x;
    ball.z = gk.z;
    ball.ownerId = gk.id;
    const before = st.x;
    updateTeamAI([gk, st], "home", ball, "home", 0.2, new Set(), { keeperHold: true });
    expect(st.desiredX).toBe(st.anchorX);
    expect(st.x).toBeLessThan(before);
  });

  it("keeps opposition attackers clear of the keeper instead of hunting him", () => {
    const gk = make("gk", -50, 0, "GK", "home");
    gk.hasBall = true;
    const st = make("st", -40, 2, "RST", "away");
    st.anchorX = 20;
    st.anchorZ = 4;
    const ball = new Ball();
    ball.x = gk.x;
    ball.z = gk.z;
    ball.ownerId = gk.id;
    updateTeamAI([gk, st], "away", ball, "home", 0.16, new Set(), { keeperHold: true });
    expect(st.desiredX).toBeGreaterThan(gk.x + 14);
    expect(Math.hypot(st.desiredX - ball.x, st.desiredZ - ball.z)).toBeGreaterThan(15);
  });
});

describe("team width after kick-off", () => {
  it("does not collapse both CMs onto the ball after the opening pass", () => {
    const carrier = make("cm", 2, 0, "RCM");
    carrier.hasBall = true;
    carrier.anchorX = 0;
    carrier.anchorZ = 6;
    const lcm = make("lcm", -2, -12, "LCM");
    lcm.anchorX = 0;
    lcm.anchorZ = -12;
    const rcm = make("rcm", -1, 12, "RCM");
    rcm.anchorX = 0;
    rcm.anchorZ = 12;
    const ball = new Ball();
    ball.x = carrier.x;
    ball.z = carrier.z;
    ball.ownerId = carrier.id;
    updateTeamAI([carrier, lcm, rcm], "home", ball, "home", 0.2, new Set());
    expect(Math.abs(lcm.desiredZ)).toBeGreaterThan(7);
    expect(Math.abs(rcm.desiredZ)).toBeGreaterThan(7);
    expect(Math.abs(lcm.desiredZ - rcm.desiredZ)).toBeGreaterThan(12);
  });

  it("stores kick-off desires on formation anchors", () => {
    const st = make("st", 8, 4, "LST");
    st.anchorX = 12;
    st.anchorZ = 6;
    const ball = new Ball();
    updateTeamAI([st], "home", ball, null, 0.16, new Set(), { kickOff: true });
    expect(st.desiredX).toBe(st.anchorX);
    expect(st.desiredZ).toBe(st.anchorZ);
  });
});

describe("support after the winger cuts inside", () => {
  it.each([-1, 1])("keeps distinct onside runs from flank %i", side => {
    const winger = make("wing", 42, side * 11, side > 0 ? "RW" : "LW");
    const striker = make("striker", 38, 0, "ST");
    const far = make("far", 36, -side * 15, side > 0 ? "LW" : "RW");
    const late = make("late", 33, 0, "CAM");
    const keeper = make("keeper", 50, 0, "GK", "away");
    const defender = make("back", 44, 0, "CB", "away");
    far.anchorZ = -side * 21;
    winger.hasBall = true;
    const ball = new Ball();
    ball.x = winger.x;
    ball.z = winger.z;
    ball.ownerId = winger.id;
    updateTeamAI([winger, striker, far, late, keeper, defender], "home", ball, "home", 1/60, new Set());
    expect(striker.desiredZ * side).toBeGreaterThan(2);
    expect(far.desiredZ * side).toBeLessThan(-3);
    expect(Math.abs(far.desiredZ)).toBeLessThan(8);
    expect(striker.desiredX).toBeLessThan(defender.x);
    expect(far.desiredX).toBeLessThan(defender.x);
    expect(late.desiredX).toBeLessThan(winger.x - 2);
    expect(Math.abs(late.desiredZ)).toBeLessThan(2);
  });
});
