import * as THREE from "three";
import { homeScreenMount } from "./HomePark";
import { describe, expect, it } from "vitest";
import type { StadiumRecord } from "../../data/schema";
import stadiumsData from "../../../public/data/stadiums.json";
import { profiles } from "./StandProfiles";
import { CLASSIC_TEAM_DEFINITIONS } from "../../data/classicTeams";
import { createGoals } from "./Goals";
import { parkPathCentreX } from "./Stadium";

it("covers every selectable ground and every Classic team with an explicit stand layout",()=>{
  const ids=new Set(stadiumsData.map(s=>s.id));
  for(const team of CLASSIC_TEAM_DEFINITIONS) expect(ids.has(team.stadiumId),team.teamId).toBe(true);
  for(const stadium of stadiumsData){
    const bowl=profiles[stadium.id];
    expect(bowl,stadium.id).toBeDefined();
    for(const side of ["north","south","west","east"] as const){
      const stand=bowl![side];
      const absent=stadium.standConfiguration==="one" && side!=="north" || stadium.id==="kassam_stadium" && side==="west";
      if(!absent) expect(stand.rows,stadium.id).toBeGreaterThan(0);
    }
  }
});

describe("Central Park venue data", () => {
  const stadiums = stadiumsData as StadiumRecord[];
  const central = stadiums.find((s) => s.id === "central_park_pitch");

  it("uses a full FIFA-sized pitch so markings and grass line up", () => {
    expect(central).toBeTruthy();
    expect(central!.environment).toBe("park");
    expect(central!.pitchLength).toBe(105);
    expect(central!.pitchWidth).toBe(68);
  });
});

describe("park pitch layout", () => {
  it("keeps the footpath clear of the playing surface and grass apron", () => {
    for (const length of [100, 105]) {
      const halfL = length / 2;
      const pathHalf = 4;
      const apron = 5; // park grassPad / 2
      expect(parkPathCentreX(length) - pathHalf).toBeGreaterThan(halfL + apron - 0.01);
    }
  });

  it("places goals on the venue goal lines, not a fixed FIFA constant", () => {
    const g = createGoals(50);
    const xs = new Set<number>();
    g.traverse((obj) => {
      if (obj.name === "goal-post") xs.add(obj.position.x);
    });
    expect([...xs].sort((a, b) => a - b)).toEqual([-50, 50]);
  });
});

it("suspends Home Park's display below the corner roof facing the pitch", () => {
  const cfg = (stadiumsData as StadiumRecord[]).find(s => s.id === "home_park")!.scoreboard;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(cfg.width, cfg.height));
  screen.position.set(...cfg.position);
  screen.rotation.set(...cfg.rotation);
  homeScreenMount(screen, new THREE.MeshBasicMaterial());
  expect(screen.position.x).toBeGreaterThan(52.5);
  expect(screen.position.z).toBeLessThan(-34);
  expect(screen.getWorldDirection(new THREE.Vector3()).dot(screen.position.clone().normalize())).toBeLessThan(-.9);
  expect(screen.position.y + cfg.height / 2 + .5).toBeLessThan(14.6);
  const supports = screen.children.slice(1);
  expect(supports).toHaveLength(2);
  for (const support of supports) {
    const top = new THREE.Box3().setFromObject(support).max.y;
    expect(top).toBeGreaterThan(15.4);
    expect(top).toBeLessThan(16.5);
  }
});
