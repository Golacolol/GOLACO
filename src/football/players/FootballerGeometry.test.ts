/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createPlayerVisual, sampleSleeveColor, updatePlayerAnimation } from "./PlayerVisual";
import { Player } from "./Player";
import type { PlayerAttributes } from "../../data/schema";

beforeEach(() => {
  const ctx = new Proxy({
    measureText: () => ({ width: 65 }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => undefined) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
});
afterEach(() => { vi.restoreAllMocks(); });

function kitPlayer(keeper: boolean, shirt: string) {
  const p = new Player({ id: shirt, name: "Player", displayName: "Player", shirtNumber: 9,
    position: keeper ? "GK" : "ST", slot: keeper ? "GK" : "ST", side: "home",
    attrs: { stamina: 85 } as PlayerAttributes, overall: 72 });
  p.mesh = createPlayerVisual(p, { shirt, shorts: "#223344", socks: "#bbee22", trim: "#ffa012" }, keeper).group;
  return p;
}

describe("default footballer", () => {
  it("shares boot details and number stencils, with independent kit ink and padded gloves",()=>{
    const a = kitPlayer(false,"#124633").mesh!;
    const b = kitPlayer(true,"#ffe811").mesh!;
    const mesh = (g:THREE.Group,name:string)=>g.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    expect(mesh(a,"laces").geometry).toBe(mesh(b,"laces").geometry);
    expect(mesh(a,"shortsNumber").material.map).toBe(mesh(b,"shortsNumber").material.map);
    expect(mesh(a,"shortsNumber").material.color.getHexString()).toBe("ffffff");
    expect(a.getObjectByName("gloveStrap")).toBeUndefined();
    expect(mesh(b,"gloveStrap").material.color.getHexString()).toBe("ffa012");
    expect(mesh(b,"glove").geometry.attributes.position.count).toBeGreaterThan(300);
  });
  it("keeps the chin just above the collar and the neck tucked into the shirt", () => {
    const mesh = kitPlayer(false,"#143221").mesh!;
    mesh.updateMatrixWorld(true);
    const bounds = (name:string) => new THREE.Box3().setFromObject(mesh.getObjectByName(name)!);
    const neck = bounds("neck"), face = bounds("face"), collar = bounds("collar");
    expect(neck.min.y).toBeLessThan(collar.max.y);
    expect(neck.max.y).toBeGreaterThan(face.min.y);
    expect(face.min.y-collar.max.y).toBeGreaterThan(0);
    expect(face.min.y-collar.max.y).toBeLessThan(.035);
  });
  it("keeps shirt, trim, sleeve, shorts, socks and keeper gloves independent", () => {
    const player = kitPlayer(false, "#125839");
    const keeper = kitPlayer(true, "#ff7700");
    const colour = (p: Player, name: string) =>
      (p.mesh!.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.color.getHexString();
    expect(colour(player, "jersey")).toBe("ffffff");
    expect(colour(player, "sleeve")).toBe("125839");
    expect(colour(player, "shorts")).toBe("223344");
    expect(colour(player, "sock")).toBe("bbee22");
    expect(colour(player, "collar")).toBe("ffa012");
    expect(colour(keeper, "sleeve")).toBe("ff7700");
    expect(colour(keeper, "forearm")).toBe("ff7700");
    expect(colour(keeper, "glove")).toBe("f9f9ed");
    expect(colour(player, "forearm")).toBe(colour(player, "face"));
  });

  it("plants the boots at turf level and keeps the head and shirt aligned during a sprint", () => {
    const p = kitPlayer(false, "#223399");
    const bounds = new THREE.Box3().setFromObject(p.mesh!.getObjectByName("bodyRoot")!);
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(bounds.max.y).toBeCloseTo(p.height, 1);
    p.vz = 8;
    p.sprinting = true;
    const face = p.mesh!.getObjectByName("face")!;
    const hair = p.mesh!.getObjectByName("hair")!;
    for (let i = 0; i < 60; ++i) {
      updatePlayerAnimation(p, 1 / 60, i / 60);
      expect(hair.getWorldPosition(new THREE.Vector3()).distanceTo(face.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.01);
    }
  });

  it("keeps contrasting white sleeves on red shirt photographs", () => {
    const data = new Uint8ClampedArray(100 * 100 * 4);
    for (let i = 0; i < 10000; ++i)
      data.set(i % 100 < 19 || i % 100 > 80 ? [247,247,247,255] : [181,0,0,255], i * 4);
    expect(sampleSleeveColor(data, 100, 100, "#b50000")).toBe("#f7f7f7");
  });
});
