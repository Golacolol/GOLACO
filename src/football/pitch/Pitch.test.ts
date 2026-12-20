import * as THREE from "three";
/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { CENTRE_CIRCLE_RADIUS, HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_SPOT } from "../constants";
import { resolveEnvironment } from "../environment/Environment";
import { applyPitchWeather, createPitch, penaltyArcSweep } from "./Pitch";

describe("penalty arcs", () => {
  it("meets the 16-yard line on both ends of each D", () => {
    const inner = CENTRE_CIRCLE_RADIUS - 0.06;
    for (const dir of [1, -1] as const) {
      const { thetaStart, thetaLength } = penaltyArcSweep(dir);
      const spotX = dir * (HALF_LENGTH - PENALTY_SPOT);
      const boxX = dir * (HALF_LENGTH - PENALTY_AREA_LENGTH);
      for (const theta of [thetaStart, thetaStart + thetaLength]) {
        const x = spotX + inner * Math.cos(theta);
        // Ends overlap the 16-yard line so the D reads as attached.
        expect(Math.abs(x - boxX)).toBeLessThan(0.45);
        if (dir > 0) expect(x).toBeGreaterThanOrEqual(boxX - 0.02);
        else expect(x).toBeLessThanOrEqual(boxX + 0.02);
        expect(Math.abs(inner * Math.sin(theta))).toBeGreaterThan(6);
      }
      expect(thetaLength).toBeGreaterThan(1.8);
      expect(thetaLength).toBeLessThan(2.3);
    }
  });
});

describe("createPitch markings", () => {
  it("keeps every painted corner vertex inside both boundaries", () => {
    for (const [length,width] of [[105,68],[100,64]]) {
      const pitch = createPitch(length,width);
      pitch.updateMatrixWorld(true);
      const arcs = pitch.children.filter(c=>c.name==="corner-arc") as THREE.Mesh[];
      expect(arcs).toHaveLength(4);
      for (const arc of arcs) {
        const attr = arc.geometry.getAttribute("position");
        for (let i=0;i<attr.count;i++) {
          const v = new THREE.Vector3().fromBufferAttribute(attr,i).applyMatrix4(arc.matrixWorld);
          expect(Math.abs(v.x)).toBeLessThanOrEqual(length/2+1e-5);
          expect(Math.abs(v.z)).toBeLessThanOrEqual(width/2+1e-5);
        }
      }
    }
  });

  function cornerPositions(length: number, width: number) {
    const pitch = createPitch(length, width, { park: true });
    return pitch.children
      .filter((c) => c.name === "corner-arc")
      .map((c) => ({ x: c.position.x, z: c.position.z }));
  }

  it("places four corner quarter-circles on the pitch corners", () => {
    const positions = cornerPositions(105, 68);
    expect(positions).toHaveLength(4);
    for (const [x, z] of [
      [52.5, 34],
      [52.5, -34],
      [-52.5, 34],
      [-52.5, -34],
    ] as const) {
      expect(positions.some((p) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.z - z) < 1e-6)).toBe(true);
    }
  });

  it("scales corner arcs to a shorter community pitch", () => {
    const positions = cornerPositions(100, 64);
    expect(positions.some((p) => Math.abs(p.x - 50) < 1e-6 && Math.abs(p.z - 32) < 1e-6)).toBe(true);
    expect(positions.some((p) => Math.abs(p.x + 50) < 1e-6 && Math.abs(p.z + 32) < 1e-6)).toBe(true);
  });
});

it("keeps wet turf matte under floodlights without accumulating tint",()=>{
  const pitch=new THREE.Group();
  const mat=new THREE.MeshStandardMaterial();
  const turf=new THREE.Mesh(new THREE.PlaneGeometry(),mat);
  turf.name="grass";
  pitch.add(turf);
  for(const condition of ["RAINY","DRIZZLE"] as const){
    const weather=resolveEnvironment("NIGHT",condition);
    applyPitchWeather(pitch,weather);
    expect(mat.roughness).toBeGreaterThanOrEqual(.8);
    expect(mat.metalness).toBe(0);
    const colour=mat.color.clone();
    applyPitchWeather(pitch,weather);
    expect(mat.color.equals(colour)).toBe(true);
  }
});

it("changes turf with the weather, retains worn goalmouths and restores the dry pattern", () => {
  const pitch = createPitch(105, 68);
  const grass = pitch.getObjectByName("grass") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const texture = grass.material.map as THREE.DataTexture;
  const sample = (weather: "MILD" | "RAINY" | "SNOWY") => {
    applyPitchWeather(pitch, resolveEnvironment("DAY", weather));
    const { data, width, height } = texture.image;
    let green = 0, blue = 0, mouth = 0;
    for (let y = 0; y < height; y += 15) {
      for (let x = 0; x < width; x += 15) {
        const i = (y * width + x) * 4;
        green += data[i+1];
        blue += data[i+2];
        if (x > 54 && x < 83 && Math.abs(y-height/2) < 30) mouth += data[i];
      }
    }
    return { green, blue, mouth };
  };
  const dry = sample("MILD");
  const wet = sample("RAINY");
  const snow = sample("SNOWY");
  expect(wet.green).toBeLessThan(dry.green);
  expect(wet.blue).toBeGreaterThan(dry.blue);
  expect(snow.blue).toBeGreaterThan(dry.blue * 1.5);
  expect(snow.mouth).toBeLessThan(12 * 155);
  expect(sample("MILD")).toEqual(dry);
  expect(grass.material.map).toBe(texture);
});
