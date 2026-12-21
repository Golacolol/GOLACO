/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { MenuDialDrag } from "./MenuDialDrag";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  const root = document.createElement("div");
  const dial = document.createElement("div");
  root.append(dial);
  const rolls = new MenuDialDrag(root);
  const step = vi.fn();
  rolls.bind(dial, "team", step);
  const click = vi.fn();
  dial.addEventListener("click", click);
  let tick: FrameRequestCallback | undefined;
  vi.spyOn(performance, "now").mockReturnValue(100);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { tick = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { tick = undefined; });
  function pointer(type: string, clientY: number, time: number) {
    const e = Object.assign(new MouseEvent(type, { bubbles: true, clientY }), {
      pointerType: "touch", pointerId: 1, isPrimary: true,
    });
    Object.defineProperty(e, "timeStamp", { value: time });
    dial.dispatchEvent(e);
  }
  pointer("pointerdown", 160, 10);
  pointer("pointermove", 64, 58);
  return { rolls, step, dial, click, pointer, frame: (ms: number) => tick?.(100 + ms) };
}

it("coasts only on release, decelerates and snaps to a bounded selection", () => {
  const { rolls, step, dial, pointer, frame } = setup();
  expect(step).toHaveBeenCalledTimes(4);
  expect(rolls.rolling).toBe(false);
  pointer("pointerup", 64, 60);
  frame(112);
  const early = step.mock.calls.length - 4;
  frame(224);
  const middle = step.mock.calls.length - 4 - early;
  frame(336);
  expect(early).toBeGreaterThan(middle);
  expect(middle).toBeGreaterThan(step.mock.calls.length - 4 - early - middle);
  expect(step).toHaveBeenCalledTimes(18);
  expect(rolls.rolling).toBe(false);
  expect(dial.style.getPropertyValue("--roll-offset")).toBe("");
});

it("brakes on contact without a bonus click and lets the next drag reverse", () => {
  const { rolls, step, pointer, frame, dial, click } = setup();
  pointer("pointerup", 64, 60);
  frame(60);
  pointer("pointerdown", 64, 120);
  const count = step.mock.calls.length;
  frame(400);
  expect(rolls.rolling).toBe(false);
  expect(step).toHaveBeenCalledTimes(count);
  pointer("pointerup", 64, 130);
  dial.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  expect(click).not.toHaveBeenCalled();
  pointer("pointerdown", 64, 150);
  pointer("pointermove", 88, 190);
  expect(step).toHaveBeenLastCalledWith(-1);
});

it.each(["pointerup", "pointercancel"])("does not coast after holding still or cancelling (%s)", type => {
  const { rolls, pointer } = setup();
  pointer(type, 64, type === "pointerup" ? 300 : 61);
  expect(rolls.rolling).toBe(false);
});
