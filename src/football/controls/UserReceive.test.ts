import { expect, it } from "vitest";
import { firstTimeAccuracy, UserReceive } from "./UserReceive";
import { InputIntent } from "./InputIntent";
import type { Player } from "../players/Player";

it("reduces first-time accuracy for early decisions and turns, leaving settled kicks alone", () => {
  expect(firstTimeAccuracy(undefined, 0)).toBe(1);
  expect(firstTimeAccuracy(.15, 1)).toBe(1);
  expect(firstTimeAccuracy(1, 1)).toBeLessThan(1);
  expect(firstTimeAccuracy(.15, 0)).toBeLessThan(firstTimeAccuracy(.15, .5));
  expect(firstTimeAccuracy(1, 0)).toBeLessThan(firstTimeAccuracy(.15, 0));
});

it("keeps a first-time press through release, preserving both timing and power", () => {
  const run = new UserReceive({} as Player, false);
  const input = new InputIntent();
  run.sample(Object.assign(input, { shootHeld: true, shootPressed: true }), .2);
  run.sample(Object.assign(input, { shootHeld: false, shootPressed: false, shoot: true, shootHold: .4 }), .6);
  run.sample(new InputIntent(), .9);
  expect(run.contact(1)).toMatchObject({ shoot: true, shootHeld: false, shootHold: .4, firstTimeAge: .8 });
});

it("keeps assisted collection active while the user aims", () => {
  const run = new UserReceive({} as Player, false);
  run.sample(Object.assign(new InputIntent(), {moveX: 1}), .03);
  expect(run.manual).toBe(false);
  run.sample(Object.assign(new InputIntent(), {moveZ: 1}), .05);
  run.sample(new InputIntent(), .1);
  expect(run.manual).toBe(false);
});

it("meets a held through ball instruction and uses the charge at contact", () => {
  const run = new UserReceive({} as Player, true);
  expect(run.manual).toBe(true);
  run.sample(Object.assign(new InputIntent(), {passHeld:true, throughHeld:true, passHold:.6}), .6);
  expect(run.manual).toBe(false);
  expect(run.contact(.6)).toMatchObject({through:true, passHold:.6, passHeld:false, throughHeld:false});
});
