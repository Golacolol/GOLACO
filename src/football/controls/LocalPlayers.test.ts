/** @vitest-environment jsdom */
import {it,expect,vi} from "vitest";
import {LocalPlayers,localDefaults,normalizeLocal} from "./LocalPlayers";
import {DEFAULT_KEY_BINDINGS} from "./KeyBindings";

it("keeps legacy saves solo and ignores unsupported devices",()=>{
  expect(normalizeLocal()).toEqual(localDefaults);
  expect(normalizeLocal({devices:"invalid" as never}).devices).toBe("mixed");
});

it("separates shared actions, movement and modifiers with P1 away",()=>{
  const local=new LocalPlayers({...localDefaults,players:2,devices:"shared",firstSide:"away"},DEFAULT_KEY_BINDINGS);
  const key=(code:string,type="keydown")=>window.dispatchEvent(new KeyboardEvent(type,{code}));
  try {
    ["KeyW","ArrowDown","ShiftRight","Enter"].forEach(k=>key(k));
    const pair=local.poll(1/60);
    expect(pair.home).toBe(pair.p2);
    expect(pair.home).toMatchObject({moveZ:1,sprint:true,passHeld:true});
    expect(pair.away).toMatchObject({moveZ:-1,sprint:false,passHeld:false,skip:false});
    key("Enter","keyup");
    key("Space");
    const next=local.poll(1/60);
    expect(next.p2.pass).toBe(true);
    expect(next.p1.through).toBe(false);
    expect(next.p1.passHeld).toBe(true);
  } finally {local.dispose();}
});

it("retains P2 on a surviving controller through a sparse reconnect",()=>{
  const pad=(index:number,x:number)=>({index,axes:[x,0],buttons:[],connected:true});
  let pads=[pad(1,-1),pad(3,1)];
  vi.stubGlobal("navigator",{getGamepads:()=>[null,...pads]});
  const local=new LocalPlayers({...localDefaults,players:2,devices:"pads"},DEFAULT_KEY_BINDINGS);
  try {
    expect(local.missing).toBe(0);
    expect(local.poll(1/60).p1.moveX).toBe(-1);
    pads.shift();
    expect(local.missing).toBe(1);
    pads.push(pad(4,-.5));
    expect(local.missing).toBe(0);
    const pair=local.poll(1/60);
    expect(pair.p1.moveX).toBe(-.5);
    expect(pair.p2.moveX).toBe(1);
  } finally {local.dispose();vi.unstubAllGlobals();}
});
