/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { InputManager } from "./InputManager";

describe("live match input", () => {
  let manager: InputManager;
  afterEach(() => {
    manager.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["Space","Enter"])("consumes %s when skipping a presentation", code => {
    manager = new InputManager();
    window.dispatchEvent(new KeyboardEvent("keydown",{code}));
    expect(manager.update(1/60).skip).toBe(true);
    manager.keyboard.consumePresentationKeys();
    window.dispatchEvent(new KeyboardEvent("keydown",{code,repeat:true}));
    expect(manager.update(1/60)).toMatchObject({pass:false,passHeld:false,skip:false});
    window.dispatchEvent(new KeyboardEvent("keyup",{code}));
    expect(manager.update(1/60).pass).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown",{code}));
    expect(manager.update(1/60).skip).toBe(true);
  });

  it("retains Special on release and clears it before the next shot",()=>{
    manager=new InputManager();
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyL"}));
    expect(manager.update(.2)).toMatchObject({shootHeld:true,creativeShot:true});
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyL"}));
    expect(manager.update(.01)).toMatchObject({shoot:true,creativeShot:true});
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyX"}));
    expect(manager.update(.01)).toMatchObject({shootHeld:true,creativeShot:false});
  });

  it("consumes Space through release when skipping a collection", () => {
    manager = new InputManager();
    window.dispatchEvent(new KeyboardEvent("keydown", {code:"Space"}));
    expect(manager.update(1/60,undefined,true)).toMatchObject({skipCollection:true,passHeld:false,anyGameplay:false});
    expect(manager.update(1/60)).toMatchObject({skipCollection:false,passHeld:false});
    window.dispatchEvent(new KeyboardEvent("keyup", {code:"Space"}));
    expect(manager.update(1/60).pass).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", {code:"Space"}));
    expect(manager.update(1/60).passHeld).toBe(true);
  });

  it("fires a short tap once and avoids a second pass after a through ball", () => {
    manager = new InputManager();
    const key = (code: string, down: boolean) =>
      window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
    key("Space", true);
    expect(manager.update(1 / 60).passHeld).toBe(true);
    key("Space", false);
    expect(manager.update(1 / 60).pass).toBe(true);
    expect(manager.update(1 / 60).pass).toBe(false);
    key("ShiftLeft", true);
    key("Space", true);
    expect(manager.update(1 / 60).through).toBe(true);
    key("Space", false);
    key("ShiftLeft", false);
    expect(manager.update(1 / 60).pass).toBe(false);
  });

  it.each([0, 1])("preserves analogue travel and pad charge for button %i", index => {
    const buttons = [{ pressed: false }, { pressed: false }];
    vi.stubGlobal("navigator", { getGamepads: () => [{ axes: [0.45, 0, 0, 0], buttons }] });
    manager = new InputManager();
    buttons[index].pressed = true;
    for (let i = 0; i < 30; ++i) manager.update(1 / 60);
    buttons[index].pressed = false;
    const input = manager.update(1 / 60);
    expect(input.moveX).toBeCloseTo(0.45);
    expect(index ? input.shoot : input.pass).toBe(true);
    expect(index ? input.shootHold : input.passHold).toBeCloseTo(0.5);
    expect(manager.update(1 / 60).shootHold).toBe(0);
  });
});

it("takes control for a chip and charges the keeper only while the assigned key is held", async () => {
  const { takesOverSimulation } = await import("./InputIntent");
  const input = new InputManager();
  try {
    const key = (code:string, down:boolean) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup",{code}));
    key("KeyN",true);
    expect(takesOverSimulation(input.update(1/60))).toBe(true);
    expect(input.intent.chip).toBe(true);
    key("KeyN",false);
    for (const code of ["KeyY","KeyM"]) {
      if (code==="KeyM") input.keyboard.setBindings({keeperCharge:code});
      key(code,true);
      expect(takesOverSimulation(input.update(1/60))).toBe(true);
      expect(input.update(1/60).keeperCharge).toBe(true);
      key(code,false);
      expect(input.update(1/60).keeperCharge).toBe(false);
    }
  } finally { input.dispose(); }
});
