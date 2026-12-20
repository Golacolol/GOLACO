/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InputManager } from "./InputManager";
import { TouchControls } from "./TouchControls";
import { takesOverSimulation } from "./InputIntent";

describe("mobile match controls", () => {
  let manager: InputManager;
  let touch: TouchControls;
  let pad: HTMLElement;
  let actions: HTMLElement;
  const frame = (dt = 1/60) => manager.update(dt, touch);
  const key = (name: string) => touch.root.querySelector<HTMLElement>(`[data-action="${name}"]`)!;
  function pointer(el: HTMLElement, type: string, pointerId: number, clientX = 50, clientY = 50) {
    el.setPointerCapture = vi.fn();
    el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY }), { pointerId }));
  }
  beforeEach(() => {
    manager = new InputManager();
    touch = new TouchControls(document.body);
    touch.sync(true, false);
    pad = touch.root.querySelector(".touch-pad")!;
    actions = touch.root.querySelector(".touch-actions")!;
    vi.spyOn(pad.querySelector(".touch-ring")!, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,100,100));
  });
  afterEach(() => {
    touch.dispose();
    manager.dispose();
    vi.restoreAllMocks();
  });

  it("reveals actions on movement, normalises diagonals and returns watched games to idle", () => {
    pointer(pad, "pointerdown", 1);
    expect(actions.hidden).toBe(true);
    expect(takesOverSimulation(frame())).toBe(false);
    pointer(pad, "pointermove", 1, 68);
    expect(actions.hidden).toBe(false);
    const input = frame();
    expect(input.moveX).toBeGreaterThan(0);
    expect(input.moveX).toBeLessThan(1);
    expect(takesOverSimulation(input)).toBe(true);
    pointer(pad, "pointermove", 1, 100, 100);
    expect(frame().moveX).toBeCloseTo(Math.SQRT1_2);
    pointer(pad, "pointerup", 1);
    expect(frame(1).anyGameplay).toBe(false);
    expect(actions.hidden).toBe(false);
    frame(2);
    expect(actions.hidden).toBe(true);
  });

  it.each(["shoot","pass"] as const)("charges %s while steering, then releases only once", action => {
    pointer(pad,"pointerdown",1,100);
    pointer(key(action),"pointerdown",2);
    for (let i=0; i<30; i++) expect(frame()[action]).toBe(false);
    pointer(key(action),"pointerup",2);
    const input = frame();
    expect(input[action]).toBe(true);
    expect(input.moveX).toBe(1);
    expect(action === "shoot" ? input.shootHold : input.passHold).toBeCloseTo(.5);
    expect(frame()[action]).toBe(false);
  });

  it("preserves quick taps, cancels interrupted shots and clears on pause", () => {
    pointer(pad,"pointerdown",1,100);
    pointer(pad,"pointerup",1);
    pointer(key("back"),"pointerdown",2);
    pointer(key("back"),"pointerup",2);
    expect(frame().quickPass).toBe(-1);
    expect(frame().quickPass).toBe(0);
    pointer(key("shoot"),"pointerdown",3);
    expect(frame().shootHeld).toBe(true);
    pointer(key("shoot"),"pointercancel",3);
    expect(frame().shoot).toBe(false);
    expect(frame().shootHold).toBe(0);
    pointer(pad,"pointerdown",4,100);
    touch.sync(false, false);
    expect(frame().moveX).toBe(0);
    expect(actions.hidden).toBe(true);
  });

  it("does not turn a held defensive press into a pass after a turnover", () => {
    touch.sync(true, true);
    pointer(pad,"pointerdown",1,80);
    pointer(key("press"),"pointerdown",2);
    expect(frame().passHeld).toBe(true);
    touch.sync(true, false);
    pointer(key("press"),"pointerup",2);
    touch.sync(true, false);
    expect(frame().pass).toBe(false);
    expect(key("pass")).toBeTruthy();
  });

  it("sprints at the outer ring and eases off without losing direction", () => {
    pointer(pad,"pointerdown",1,84);
    expect(frame().sprint).toBe(false);
    pointer(pad,"pointermove",1,96);
    expect(frame().sprint).toBe(true);
    pointer(pad,"pointermove",1,89);
    expect(frame().sprint).toBe(true);
    pointer(pad,"pointermove",1,82);
    expect(frame().sprint).toBe(false);
    expect(frame().moveX).toBeGreaterThan(.8);
    pointer(pad,"pointercancel",1);
    expect(frame().moveX).toBe(0);
  });

  it("allows stationary play and keeps Pause reachable with the controls off", () => {
    touch.sync(true,false,true);
    frame(4);
    expect(actions.hidden).toBe(false);
    expect(["back","forward","shoot","pass"].map(k=>key(k).querySelector("b")?.textContent))
      .toEqual(["□","○","×","△"]);
    pointer(key("forward"),"pointerdown",2);
    expect(frame().quickPass).toBe(1);
    pointer(pad,"pointerdown",1,100);
    touch.sync(true,false,true,true);
    expect(frame().sprint).toBe(false);
    expect(frame().shouldersHeld).toBe(false);
    expect(actions.hidden && pad.hidden).toBe(true);
    expect(key("pause").closest("[hidden]")).toBeNull();
    pointer(key("pause"),"pointerdown",3);
    expect(frame().pause).toBe(true);
    touch.sync(true,false,true,false);
    expect(actions.hidden || pad.hidden).toBe(false);
  });

  it("charges the keeper while held and cancels actions across turnovers", () => {
    touch.sync(true,true,true);
    const triangle = key("keeper");
    pointer(triangle,"pointerdown",2);
    expect(frame().keeperCharge).toBe(true);
    expect(frame().passHeld).toBe(false);
    pointer(triangle,"pointerup",2);
    expect(frame().keeperCharge).toBe(false);
    pointer(triangle,"pointerdown",3);
    touch.sync(true,false,true);
    expect(frame().keeperCharge).toBe(false);
    pointer(triangle,"pointerup",3);
    expect(frame().pass).toBe(false);
    pointer(triangle,"pointerdown",4);
    expect(frame().passHeld).toBe(true);
    touch.sync(true,true,true);
    pointer(triangle,"pointerup",4);
    expect(frame().pass).toBe(false);
    expect(frame().keeperCharge).toBe(false);
  });
});
