import { expect, it } from "vitest";
import * as THREE from "three";
import venues from "../../../public/data/stadiums.json";
import type { StadiumRecord } from "../../data/schema";
import { resolveEnvironment } from "../environment/Environment";
import { applyLighting } from "./Lighting";

it.each(["white_hart_lane","san_siro"])("reduces overlapping night beams at %s without dimming evening",id=>{
  const stadium=venues.find(v=>v.id===id) as StadiumRecord;
  function beams(time:"EVENING"|"NIGHT") {
    const rig=applyLighting(new THREE.Scene(),stadium,resolveEnvironment(time,"MILD"));
    return rig.children.filter((l):l is THREE.SpotLight=>l instanceof THREE.SpotLight);
  }
  const night=beams("NIGHT"), evening=beams("EVENING");
  expect(night.length).toBe(17);
  expect(night[0].intensity).toBeLessThan(4);
  expect(night[12].intensity).toBeLessThan(night[0].intensity*1.1);
  expect(evening[0].intensity).toBeCloseTo((1.7+.52*2.4)*1.18);
});
