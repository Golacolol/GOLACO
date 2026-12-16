/** @vitest-environment jsdom */
import { it, expect, vi } from "vitest";
import { InputIntent, takesOverSimulation } from "./InputIntent";
import { GamepadControls } from "./GamepadControls";
import { KeyboardControls } from "./KeyboardControls";

it.each(["KeyJ","KeyK","KeyX"])("suggests once without exiting playback on %s", code => {
  const keyboard = new KeyboardControls();
  try {
    window.dispatchEvent(new KeyboardEvent("keydown",{code}));
    const input = new InputIntent();
    keyboard.poll(input,1/60);
    expect(input.quickPass || input.shootPressed).toBe(code==="KeyJ"?-1:code==="KeyK"?1:true);
    expect(takesOverSimulation(input)).toBe(false);
    input.resetEdges();
    keyboard.poll(input,1/60);
    expect(input.quickPass || input.shootPressed).toBe(false);
    expect(takesOverSimulation(input)).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keyup",{code}));
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyW"}));
    keyboard.poll(input,1/60);
    expect(takesOverSimulation(input)).toBe(true);
  } finally { keyboard.dispose(); }
});

it.each([4,5,1])("keeps held pad button %i in simulation", index => {
  const pad = new GamepadControls();
  vi.stubGlobal("navigator",{getGamepads:()=>[{axes:[0,0,0,0],buttons:{[index]:{pressed:true}}}]});
  try {
    for (let i=0; i<8; i++) {
      const intent = new InputIntent();
      pad.poll(intent,1/60);
      expect(takesOverSimulation(intent)).toBe(false);
      expect(!!(intent.quickPass || intent.shootPressed)).toBe(i===0);
    }
  } finally { vi.unstubAllGlobals(); }
});
