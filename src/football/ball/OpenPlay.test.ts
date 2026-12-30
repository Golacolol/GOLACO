import { MeshStandardMaterial, PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import { Ball } from "./Ball";
import { finishAim } from "./ShotModel";
import { openAftertouch, stepAftertouch } from "./Aftertouch";

const input = { aimX: 1, aimY: -1, moveZ: -.8, shootHold: .8, independentAim: false, jockey: false };

it("separates placement, power and independent aim", () => {
  const normal = finishAim(input, false);
  expect(normal.x).toBeLessThan(0);
  expect(finishAim({ ...input, jockey: true }, false).y).toBeLessThan(normal.y);
  const stick = { ...input, independentAim: true };
  expect(finishAim(stick, false).x).toBeGreaterThan(0);
  expect(finishAim(stick, false).y).toBeGreaterThan(finishAim(stick, true).y);
});

it("keeps held placement straight but accepts an intentional change", () => {
  const ball = new Ball();
  ball.vx = 24;
  const shot = openAftertouch({ kind: "shot", dirX: 1, dirZ: 0, technique: 90 });
  shot.releaseStick = { x: 1, z: -1 };
  const held = stepAftertouch(ball, shot, 1, -1, 1 / 60);
  expect(held.curved).toBe(false);
  expect(stepAftertouch(ball, held.state!, 0, 1, 1 / 60).curved).toBe(true);
});

it("ignores defending inputs on an AI shot", () => {
  const ball = new Ball();
  ball.vx = 24;
  const shot = openAftertouch({ kind: "shot", dirX: 1, dirZ: 0, technique: 90, aiSide: 1 });
  stepAftertouch(ball, shot, 0, -1, 1 / 60);
  expect(ball.vz).toBeGreaterThan(0);
});

it("rolls the same distance at different update rates", () => {
  function roll(hz: number) {
    const ball = new Ball();
    for (let i = 0; i < hz; i++) {
      ball.prevX = ball.x;
      ball.x += 4 / hz;
      ball.syncMesh(1 / hz);
    }
    return ball.mesh.quaternion;
  }
  expect(roll(30).angleTo(roll(120))).toBeLessThan(.00001);
});

it.each([false,true])("restores close-up ball colour and preserves the chosen size and ring (contrast %s)",high=>{
  const ball=new Ball(), camera=new PerspectiveCamera(38,16/9,.1,420);
  ball.setVisualScale(1.4);
  ball.setGoldRing(high);
  ball.setContrast(high);
  ball.syncMesh();
  const mat=ball.mesh.material as MeshStandardMaterial;
  const base=mat.emissive.clone(), intensity=mat.emissiveIntensity;
  ball.updateWideContrast(camera,720,false);
  expect(ball.mesh.children).toHaveLength(0);
  camera.position.set(0,40,70);
  ball.updateWideContrast(camera,720,true);
  const edge=ball.mesh.children[0];
  expect(edge.visible).toBe(true);
  expect(edge.scale.x).toBeGreaterThan(1);
  expect(mat.emissive.r*mat.emissiveIntensity).toBeGreaterThan(base.r*intensity);
  expect(ball.visualScale).toBe(1.4);
  const distant=ball.mesh.scale.x;
  expect(distant).toBeGreaterThan(1.4);
  ball.updateWideContrast(camera,720,true);
  expect(ball.mesh.scale.x).toBe(distant);
  expect(ball.goldRing.visible).toBe(high);
  ball.updateWideContrast(camera,720,false);
  expect(edge.visible).toBe(false);
  expect(ball.mesh.scale.x).toBe(1.4);
  expect(mat.emissive).toEqual(base);
  expect(mat.emissiveIntensity).toBe(intensity);
  camera.position.set(0,3,8);
  ball.updateWideContrast(camera,720,true);
  expect(edge.visible).toBe(false);
});
