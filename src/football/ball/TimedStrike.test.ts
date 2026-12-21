import { expect, it } from "vitest";
import { GOAL_HEIGHT, GOAL_WIDTH } from "../constants";
import { shotPercent } from "../controls/ShotCharge";
import { creativeFinish, timedStrike, firstTimeContact } from "./TimedStrike";

const setup = {
  charge:.5, strength:82, technique:78, energy:.94, alignment:.91,
  pressure:.17, keeperZ:-1, aimZ:2.7, aimHeight:1.32,
};

it("gives taps, low drives and firm finishes distinct pace and height", () => {
  const shots = [.02,.2,.35,.5].map(charge => timedStrike({...setup,charge},.5));
  expect(shots[0].height).toBeLessThan(.15);
  expect(shots[1].height).toBeLessThan(.45);
  for (let i=1;i<shots.length;i++) {
    expect(shots[i].speed).toBeGreaterThan(shots[i-1].speed);
    expect(shots[i].height).toBeGreaterThan(shots[i-1].height);
    expect(shots[i].z).toBe(setup.aimZ);
  }
  expect(shots[3].speed).toBeGreaterThan(timedStrike({...setup,strength:42}).speed);
  expect(shots[3].speed).toBeGreaterThan(timedStrike({...setup,energy:.4,alignment:.3,pressure:.9}).speed);
});

it("includes exactly 50% and never displays 50% for a late strike", () => {
  expect(shotPercent(.5)).toBe(50);
  expect(shotPercent(.50001)).toBe(51);
  expect(timedStrike(setup,0).kind).toBe("clean");
  const late = {...setup,charge:.50001};
  expect(timedStrike(late,0).z).toBeGreaterThan(GOAL_WIDTH/2);
  expect(timedStrike(late,.35).height).toBeGreaterThan(GOAL_HEIGHT);
  expect(Math.abs(timedStrike(late,.99).z - late.keeperZ)).toBeLessThan(.5);
});

it("increases the share of misses with excess power or poor balance", () => {
  const misses = (charge:number, pressure:number) => Array.from({length:100},(_,i)=>
    timedStrike({...setup,charge,pressure},i/100)).filter(s=>s.kind==="wide"||s.kind==="high").length;
  expect(misses(1,.2)).toBeGreaterThan(misses(.51,.2)+30);
  expect(misses(.6,1)).toBeGreaterThan(misses(.6,0));
});

it("chips up to quarter power, then picks the open or directed corner", () => {
  expect(creativeFinish(.25, 13, 0, 1, 0).lift).toBeGreaterThan(8);
  const corner = creativeFinish(.5, 13, 0, 1, 0);
  expect(corner.lift).toBeNull();
  expect(corner.z).toBeLessThan(-2.9);
  expect(creativeFinish(.45, 13, 1, 1, 0).z).toBeGreaterThan(2.7);
});

it("uses the reachable foot and distinguishes a cutback from a bouncing stretch", () => {
  const clean = firstTimeContact(.3,"R",.11,0,13,85);
  const stretch = firstTimeContact(-.9,"R",.7,-3,13,85);
  expect(clean.right).toBe(true);
  expect(stretch.right).toBe(false);
  expect(clean.redirect).toBeGreaterThan(stretch.redirect);
  expect(stretch.volley).toBeGreaterThan(.8);
  expect(stretch.control).toBeLessThan(clean.control);
  expect(firstTimeContact(-.9,"L",.7,-3,13,85).control).toBeGreaterThan(stretch.control);
});
