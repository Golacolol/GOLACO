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
