/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { PauseMenu } from "../../ui/PauseMenu";
import { resolveEnvironment } from "../environment/Environment";
import { FlickMatch } from "./FlickMatch";
import { FLICK_PITCH } from "./FlickPitch";
import type { FlickWorldContext } from "./FlickSetup";

vi.mock("../stadium/Stadium",()=>({Stadium:class {
  applyEnvironment() {}
  update() {}
  dispose() {}
}}));

function game(ai=false) {
  const match=new FlickMatch(new THREE.Scene(),1.8,document.createElement("div"),
    {opponent:ai?"AI":"HUMAN",turnBased:false},{
    homePrimary:"#008866",awayPrimary:"#ee0000",homeKit:{shirt:"#008866"},awayKit:{shirt:"#ee0000"},
    env:resolveEnvironment("NIGHT","SNOWY"),homeAbbr:"PLY",awayAbbr:"FAL"
  } as FlickWorldContext);
  match.update(.6);
  return match;
}

it.each(["throwIn","corner"] as const)("waits for the awarded side to pick and flick a %s",kind=>{
  const m=game();
  try {
    const aim=m.input.getAim();
    const [first,second]=m.figures.filter(f=>!f.isGK && f.side==="home");
    const original=first.x;
    m["applyRestart"]({kind,awardTo:"home",x:kind==="corner"?FLICK_PITCH.length/2-.8:0,z:33.2});
    const tap=(f:{x:number;z:number})=>{
      aim.press={x:f.x,z:f.z};
      m.update(.02);
    };
    tap(m.figures.find(f=>f.side==="away")!);
    tap(m.figures.find(f=>f.isGK && f.side==="home")!);
    expect(m["taker"]).toBeNull();
    tap(first);
    expect(first.z).toBeGreaterThan(m.ball.z);
    tap(second);
    expect(first.x).toBe(original);
    expect(m["taker"]?.figure).toBe(second);
    m.update(2);
    expect(m.phase).toBe("restart");
    Object.assign(aim,{press:{x:second.x,z:second.z},active:true,dragX:second.x+1,dragZ:second.z+2});
    m.update(.02);
    const bar=m.visual.group.getObjectByName("strikeBar") as THREE.Mesh;
    expect(bar.isMesh && bar.visible).toBe(true);
    aim.active=false;
    m.update(.02);
    expect(m.phase).toBe("moving");
    expect(m.ball.vz).toBeLessThan(-10);
    expect(m["lastTouchSide"]).toBe("home");
    m.update(.02);
    expect(m.ball.z).toBeLessThan(33.2);
  } finally {m.dispose();}
});

it("lets the AI take its own corner in open play",()=>{
  const m=game(true);
  try {
    m["applyRestart"]({kind:"corner",awardTo:"away",x:-51.7,z:-33.2});
    m.update(1);
    expect(m.phase).toBe("moving");
    expect(m.ball.vz).toBeGreaterThan(0);
    expect(m.ball.vx).toBeGreaterThan(0);
  } finally {m.dispose();}
});

it("keeps lighting dry, uses the compact score, zooms and offers Flickball shortcuts",()=>{
  const m=game();
  try {
    expect(m.env.weather).toBe("MILD");
    expect(m.env.timeOfDay).toBe("NIGHT");
    expect(m.hud.root.querySelector(".match-card.compact .match-card-club")?.textContent).toBe("PLY");
    m.attachCanvas(document.createElement("canvas"));
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"Equal"}));
    m.update(.02);
    expect(m.camera.zoom).toBeGreaterThan(1);
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"NumpadSubtract"}));
    m.update(.02);
    expect(m.camera.zoom).toBeCloseTo(1);
    m.hud.root.querySelector<HTMLButtonElement>('[data-tool="pause"]')!.click();
    expect(m.update(.02).pauseRequested).toBe(true);
    const menu=new PauseMenu(document.createElement("div"));
    menu.render(null,m.config);
    expect(menu.root.querySelector('[data-pause="formation"]')).toBeNull();
    expect(menu.root.querySelector('[data-pause="walls"]')?.getAttribute("aria-pressed")).toBe("false");
    expect(menu.root.querySelectorAll(".pause-toggle")).toHaveLength(3);
    menu.hide();
  } finally {m.dispose();}
});

it("reads quick flicks between frames from the initial finger position",()=>{
  const m=game();
  try {
    const f=m.figures.find(f=>!f.isGK)!;
    Object.assign(m.input.getAim(),{press:{x:f.x,z:f.z+.45},dragX:f.x-3,dragZ:f.z+.45,active:false});
    m.update(.02);
    expect(m.phase).toBe("moving");
    expect(f.vx).toBeGreaterThan(0);
    expect(f.vz).toBeCloseTo(0);
  } finally {m.dispose();}
});
