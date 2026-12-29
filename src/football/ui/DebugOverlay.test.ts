import { expect, it } from "vitest";
import { FrameStats } from "./DebugOverlay";

it.each([30,60,120])("measures %i rendered frames per second independently of the simulation", rate=>{
  const frames = new FrameStats();
  for(let i=0;i<=rate;i++) frames.sample(i*1000/rate);
  expect(frames.label).toContain(`FPS ${rate} ·`);
});

it("reports a slow frame and resets after a background pause",()=>{
  const frames = new FrameStats();
  for(let i=0;i<=400;i+=20) frames.sample(i);
  frames.sample(500);
  expect(frames.label).toBe("FPS 42 · worst 100.0 ms");
  frames.sample(5000);
  expect(frames.label).toBe("FPS …");
});
