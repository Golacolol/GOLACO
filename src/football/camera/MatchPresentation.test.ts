import * as THREE from "three";
import { it, expect } from "vitest";
import { GoalReplay } from "./MatchPresentation";

it("wraps the replay buffer, interpolates local poses and always restores the live pose", () => {
  const clip = new GoalReplay();
  const root = new THREE.Group(), arm = new THREE.Group();
  root.add(arm);
  for (let i=0;i<=160;i++) {
    root.position.x = i;
    arm.rotation.z = i/100;
    clip.record([root],.05);
  }
  expect(clip.seconds).toBe(6);
  clip.draw(.025, () => {
    expect(root.position.x).toBeCloseTo(40.5);
    expect(arm.rotation.z).toBeCloseTo(.405);
  });
  expect(() => clip.draw(0,()=>{throw Error("render");})).toThrow("render");
  expect(root.position.x).toBe(160);
  expect(arm.rotation.z).toBeCloseTo(1.6);
  clip.record([new THREE.Group()],.05);
  expect(clip.seconds).toBe(0);
});
