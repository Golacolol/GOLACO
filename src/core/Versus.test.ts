/** @vitest-environment jsdom */
import {expect,it,vi} from "vitest";
import {Game} from "./Game";
import {LocalPlayers,localDefaults} from "../football/controls/LocalPlayers";
import {DEFAULT_KEY_BINDINGS} from "../football/controls/KeyBindings";

it("waits for both sides, freezes on controller loss and requires fresh readiness",()=>{
  const ui=document.createElement("div");
  const pad={index:2,connected:true,axes:[],buttons:[]};
  const pads=[pad];
  vi.stubGlobal("navigator",{getGamepads:()=>pads});
  const local=new LocalPlayers({...localDefaults,players:2,firstSide:"away"},DEFAULT_KEY_BINDINGS);
  const game:Game=Object.assign(Object.create(Game.prototype),{ui,local,ready:[false,false]});
  const gate=()=>game["localGate"](1/60,false);
  try {
    expect(gate()).toBe(true);
    expect(ui.textContent).toContain("P1 · AWAY");
    ui.querySelector("button")!.click();
    expect(gate()).toBe(true);
    ui.querySelectorAll("button")[1].click();
    expect(gate()).toBe(false);
    expect(ui.childElementCount).toBe(0);
    pads.pop();
    expect(gate()).toBe(true);
    expect(ui.textContent).toContain("Connect 1 gamepad");
    pads.push(pad);
    expect(gate()).toBe(true);
    expect(ui.textContent).not.toContain("✓");
    expect(game["localGate"](1/60,true)).toBe(true);
    expect(ui.textContent).toContain("Rematch");
  } finally {game["endLocal"]();vi.unstubAllGlobals();}
  expect(ui.childElementCount).toBe(0);
});

it("co-op shows both players on the chosen side and waits for both confirmations",()=>{
  const ui=document.createElement("div");
  const local=new LocalPlayers({...localDefaults,players:2,coop:true,devices:"shared",firstSide:"away"},DEFAULT_KEY_BINDINGS);
  const game:Game=Object.assign(Object.create(Game.prototype),{ui,local,ready:[false,false]});
  const gate=()=>game["localGate"](1/60,false);
  try {
    expect(gate()).toBe(true);
    expect(ui.textContent).toContain("LOCAL CO-OP");
    expect(ui.textContent).toContain("P1 · AWAY");
    expect(ui.textContent).toContain("P2 · AWAY");
    ui.querySelector("button")!.click();
    expect(gate()).toBe(true);
    ui.querySelectorAll("button")[1].click();
    expect(gate()).toBe(false);
  } finally {game["endLocal"]();}
});
