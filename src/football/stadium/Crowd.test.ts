import { describe, expect, it } from "vitest";
import { deluxeCornerCrowdGrid, deluxeCornerSpecs, standCrowdGrid, standCrowdInset } from "./Crowd";

describe("crowd fill", () => {
  it("covers the full width of each Home Park stand", () => {
    const north = standCrowdGrid("north");
    const south = standCrowdGrid("south");
    const end = standCrowdGrid("east");
    expect(north.cols * north.colPitch).toBeGreaterThan(90);
    expect(north.rows).toBe(18);
    expect(south.cols * south.colPitch).toBeGreaterThan(84);
    expect(south.rows).toBe(14);
    expect(end.cols * end.colPitch).toBeGreaterThan(58);
    expect(end.rows).toBe(16);
    expect(standCrowdInset("four")).toBe(8.6);
  });

  it("fits the smaller Central Park single stand without changing Home Park", () => {
    const north = standCrowdGrid("north", "one");
    expect(north.cols * north.colPitch).toBeLessThanOrEqual(72);
    expect(north.cols * north.colPitch).toBeGreaterThan(60);
    expect(north.rows).toBe(8);
    expect(standCrowdInset("one")).toBe(6.5);
    expect(standCrowdGrid("north", "four").rows).toBe(18);
    expect(standCrowdInset("four")).toBe(8.6);
  });

  it("sizes Premiership deluxe bowls larger than Home Park", () => {
    const north = standCrowdGrid("north", "deluxe");
    const end = standCrowdGrid("east", "deluxe");
    const near = standCrowdGrid("south", "deluxe");
    expect(north.rows).toBe(26);
    expect(north.cols * north.colPitch).toBeGreaterThan(90);
    expect(end.rows).toBe(22);
    expect(near.rows).toBe(12);
    expect(standCrowdInset("deluxe")).toBe(10.2);
    expect(standCrowdGrid("north", "four").rows).toBe(18);
  });

  it("defines four wrap-around corner arcs for deluxe bowls", () => {
    const corners = deluxeCornerSpecs();
    expect(corners).toHaveLength(4);
    expect(corners.map((c) => c.id).sort()).toEqual(["ne", "nw", "se", "sw"]);
    for (const c of corners) {
      expect(Math.abs(c.a1 - c.a0)).toBeGreaterThan(Math.PI / 2);
      expect(deluxeCornerCrowdGrid(c).cols).toBeGreaterThan(10);
      expect(deluxeCornerCrowdGrid(c).rows).toBe(c.rows);
    }
  });
});

import { sampleSeats } from "./CrowdFaces";
import { Crowd } from "./Crowd";

it("assigns a shuffled portrait pool without repeating seats", () => {
  expect(sampleSeats([1,2,3],2,()=>.8)).toEqual([3,1]);
  expect(new Set(sampleSeats([1,2,3],800)).size).toBe(3);
  expect(sampleSeats([],5)).toEqual([]);
});

it("keeps a visiting allocation and faces each supporter towards the pitch", () => {
  const crowd = new Crowd([
    {id:"barn",stand:"east",density:1,support:"HOME"},
    {id:"away",stand:"south",density:1,support:"AWAY"},
  ],1,0x008040,0xc00030,"four",true);
  try {
    expect(crowd.sections.some(s=>s.support==="AWAY" && s.fans.length>0)).toBe(true);
    for (const section of crowd.sections) {
      const fan = section.fans[0];
      expect(fan.x*Math.sin(fan.facing!) + fan.z*Math.cos(fan.facing!)).toBeLessThan(0);
      expect(section.mesh.geometry.attributes.part).toBeDefined();
    }
    crowd.setReaction("AWAY","cheer",.8);
    crowd.update(.2);
    expect(crowd.sections.find(s=>s.support==="AWAY")!.mesh.userData.cheer.value).toBe(.8);
    crowd.update(7);
    expect(crowd.sections.every(s=>s.mood==="idle")).toBe(true);
  } finally { crowd.dispose(); }
});

it("adds seats on wider rows without exceeding the allocated corner mesh",()=>{
  const crowd = new Crowd([{id:"east",stand:"east",density:1,support:"HOME"}],1,0x007a3d,0x000088,"deluxe");
  try {
    for (const [i,corner] of deluxeCornerSpecs().entries()) {
      const {fans,mesh} = crowd.sections[i+1];
      const onRow = (row:number) => fans.filter(f=>Math.abs(f.y - (2.05 + row * corner.rowRise)) < .01);
      expect(onRow(corner.rows-1).length).toBeGreaterThan(onRow(0).length);
      expect(mesh.count).toBe(fans.length);
      expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
    }
  } finally { crowd.dispose(); }
});
