/** @vitest-environment jsdom */
import { beforeAll, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Team } from "../teams/Team";
import type { TeamRecord, LineupRecord } from "../../data/schema";
import { PauseMenu } from "../../ui/PauseMenu";
import { resolveEnvironment } from "../environment/Environment";
import { flickPowerFromPull } from "./FlickFigure";
import { FlickMatch } from "./FlickMatch";
import { FLICK_PITCH } from "./FlickPitch";
import type { FlickWorldContext } from "./FlickSetup";

vi.mock("../stadium/Stadium",()=>({Stadium:class {
  record={id:"test",name:"Test Stadium"};
  scoreboard={draw:vi.fn()};
  applyEnvironment() {}
  openBirdView=false;
  update=vi.fn();
  dispose() {}
}}));

beforeAll(()=>{
  const ctx=new Proxy({},{get:()=>()=>undefined});
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as ReturnType<HTMLCanvasElement["getContext"]>);
});

function game(ai=false, turnBased=false, simulation=false) {
  const club=(side:"home"|"away",abbreviation:string)=>new Team({
    id:side,name:abbreviation,abbreviation,primaryColor:"#008866",secondaryColor:"#ffffff",defaultKit:{shirt:"#008866"},
  } as TeamRecord,{formation:"4-4-2",starters:[]} as unknown as LineupRecord,side,[]);
  const match=new FlickMatch(new THREE.Scene(),1.8,document.createElement("div"),
    {opponent:ai?"AI":"HUMAN",turnBased},{
    simulation,homePrimary:"#008866",awayPrimary:"#008866",homeKit:{shirt:"#008866"},awayKit:{shirt:"#ee0000"},
    env:resolveEnvironment("NIGHT","SNOWY"),teams:{home:club("home","PLY"),away:club("away","FAL")}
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
    expect(bar.geometry.type).toBe("CapsuleGeometry");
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
    expect(m.config.awayColor).toBe(0xee0000);
    expect(m.stadium.update).toHaveBeenCalledWith(expect.any(Number),expect.anything(),true,false);
    m.stadium.openBirdView=true;
    m.update(.01);
    expect(m.stadium.update).toHaveBeenLastCalledWith(.01,expect.anything(),true,true);
    expect(m.env.weather).toBe("MILD");
    expect(m.env.timeOfDay).toBe("NIGHT");
    expect(m.hud.root.querySelector(".match-card.compact .match-card-club strong")?.textContent).toBe("PLY");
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
    expect(menu.root.querySelector('[data-pause="formation"]')).toBeTruthy();
    expect(menu.root.querySelector('[data-pause="walls"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(menu.root.querySelectorAll(".pause-toggle")).toHaveLength(3);
    expect(menu.root.querySelector('[data-pause="disallowWallGoals"]')?.getAttribute("aria-pressed")).toBe("false");
    expect(menu.root.querySelector('[data-pause="hints"]')).toBeNull();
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

it("orbits the pitch until a valid flick and retains zoom and view",()=>{
  const m=game();
  try {
    m.attachCanvas(document.createElement("canvas"));
    m.camera.adjustZoom(.25);
    for (const view of ["BIRD","BIRD_TILT","SIDE"] as const) {
      m.camera.view=view;
      m.camera.rotation=0;
      m.update(.01);
      const before=m.camera.camera.quaternion.clone();
      window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyQ"}));
      m.update(.01);
      const first=m.camera.camera.quaternion.angleTo(before);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(.1);
      for(let i=0;i<36;i++) m.update(1/60);
      expect(m.camera.camera.quaternion.angleTo(before)).toBeCloseTo(Math.PI/12,2);
      m.hud.root.querySelector<HTMLButtonElement>('[data-tool="right"]')!.click();
      m.update(.01);
      expect(m.camera.camera.quaternion.angleTo(before)).toBeGreaterThan(.1);
      for(let i=0;i<36;i++) m.update(1/60);
      expect(m.camera.camera.quaternion.angleTo(before)).toBeCloseTo(0);
    }
    const f=m.figures.find(f=>!f.isGK)!;
    m.camera.rotate(3);
    m["applyFlick"](f,.1,0);
    expect(m.camera.rotation).not.toBe(0);
    m["applyFlick"](f,3,0);
    expect(m.camera.rotation).toBe(0);
    expect(m.camera.zoom).toBe(1.25);
    expect(m.camera.view).toBe("SIDE");
  } finally {m.dispose();}
});

it("opens Formation from the radar and restores edited slots after a goal",()=>{
  const m=game();
  try {
    const callback=vi.fn();
    m.onFormation=callback;
    m.hud.root.querySelector<HTMLButtonElement>(".radar")!.click();
    expect(callback).toHaveBeenCalledOnce();
    expect(m.hud.root.querySelector("[data-help]")).toBeNull();
    const starters=Array.from({length:11},(_,i)=>({
      shirtNumber:i+1,overall:82,attrs:{stamina:80},player:{id:"p"+i,name:"Test "+i,displayName:"Player "+i,primaryPosition:i?"CM":"GK"}
    } as import("../../core/Database").SquadPlayer));
    m.setFormation("home",{teamName:"Plymouth",starters,formation:"4-3-3"});
    m.update(.01);
    expect(m.hud.root.querySelector('.hud-home-card .name')?.textContent).toMatch(/PLAYER/);
    const wing=m.figures.find(f=>f.side==="home" && f.slot==="RW")!;
    const start=wing.x;
    wing.x=5;
    m["onGoalDone"]();
    expect(wing.x).toBe(start);
    expect(m.config.walls).toBe(true);
  } finally {m.dispose();}
});

it("extends the gold strike guide into a capped red power range",()=>{
  const m=game();
  try {
    const bar=m.visual.group.getObjectByName("strikeBar") as THREE.Mesh<THREE.CapsuleGeometry,THREE.MeshBasicMaterial>;
    for (const [pull,power,colour] of [[8,112,0xffe08a],[9,126,0xff2639],[15,136,0xff2639]]) {
      m.visual.sync(m.figures,m.ball,null,{fromX:0,fromZ:0,toX:pull,toZ:0});
      expect(bar.material.color.getHex()).toBe(colour);
      expect(flickPowerFromPull(pull,0)).toBe(power);
    }
  } finally { m.dispose(); }
});

it("hands play straight back after an AI attack without requiring a keeper move",()=>{
  const m=game(true,true);
  try {
    m.turnSide="away";
    m.ball.x=-40;
    m.phase="settle";
    m["afterSettle"]();
    expect(m.turnSide).toBe("home");
    expect(m.phase).toBe("aim");
    expect(m.figures.some(f=>m.canSelectFigure(f))).toBe(true);
  } finally { m.dispose(); }
});

it("requires keeper selection and lets the AI shoot during a drag",()=>{
  const m=game(true,true);
  try {
    m.attachCanvas(document.createElement("canvas"));
    m["advanceTurn"]();
    const gk=m.figures.find(f=>f.isGK && f.side==="home")!;
    expect(m.canDragGk(m.figures.find(f=>f.isGK && f.side==="away")!)).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"ArrowRight"}));
    m.update(1/60);
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"ArrowRight"}));
    expect(gk.z).toBe(0);
    const aim=m.input.getAim();
    const x=gk.x;
    Object.assign(aim,{press:{x,z:0},active:true,dragX:x,dragZ:2.5});
    for(let i=0;i<120 && m.phase==="aim";i++) m.update(1/60);
    expect(m.phase).toBe("moving");
    expect(aim.active).toBe(true);
    expect(gk.x).toBeLessThan(x);
    expect(gk.z).toBeCloseTo(2.5);
  } finally { m.dispose(); }
});

it.each(["home","away"] as const)("lets the %s keeper swipe across to save a live shot",side=>{
  const m=game(false,true);
  try {
    const gk=m.figures.find(f=>f.isGK && f.side===side)!;
    const sign=side==="home"?1:-1;
    m.turnSide=side==="home"?"away":"home";
    m.phase="moving";
    Object.assign(m.ball,{x:gk.x+sign*6,z:2.5,vx:-sign*24,vz:0});
    Object.assign(m.input.getAim(),{press:{x:gk.x,z:0},dragX:gk.x,dragZ:2.5,active:false});
    for(let i=0;i<20;i++) m.update(1/60);
    expect(m.ball.vx*sign).toBeGreaterThan(0);
    expect(m["lastTouchSide"]).toBe(side);
    expect(m.turnSide).not.toBe(side);
  } finally { m.dispose(); }
});

it.each(["BIRD","BIRD_TILT"] as const)("pans a zoomed %s pitch and resumes tracking on a flick",view=>{
  const m=game();
  try {
    const canvas=document.createElement("canvas");
    canvas.getBoundingClientRect=()=>new DOMRect(0,0,900,500);
    m.attachCanvas(canvas);
    m.camera.view=view;
    m.camera.adjustZoom(.9);
    m.update(.01);
    const camera=m.camera.camera;
    const x=camera.position.x;
    const send=(type:string,clientX:number)=>canvas.dispatchEvent(Object.assign(
      new MouseEvent(type,{clientX,clientY:250,button:0}),{pointerId:1}));
    send("pointerdown",450);
    send("pointermove",530);
    m.update(.01);
    expect(camera.position.x).toBeLessThan(x-1);
    const moved=camera.position.x;
    send("pointerup",530);
    m.update(.01);
    expect(camera.position.x).toBeCloseTo(moved);
    expect(m.phase).toBe("aim");
    m["applyFlick"](m.figures.find(f=>!f.isGK)!,3,0);
    m.update(.01);
    expect(camera.position.x).toBeCloseTo(x);
    expect(m.camera.zoom).toBeCloseTo(1.9);
  } finally { m.dispose(); }
});

it.each([true,false])("simulates both Flickball sides with turns set to %s",turns=>{
  const m=game(false,turns,true);
  try {
    expect(m.config.opponent).toBe("AI");
    expect(m.control.automatic).toBe(true);
    for(const side of ["home","away"]) {
      for(let i=0;i<60 && m.phase==="aim";i++) m.update(1/60);
      expect(m.phase).toBe("moving");
      expect(m.figures.find(f=>f.id===m["flickedFigureId"])?.side).toBe(side);
      m["afterSettle"]();
    }
  } finally { m.dispose(); }
});

it("allows a held aim, ignores pause time and resumes after ten idle seconds",()=>{
  const m=game(false,true,true);
  try {
    const f=m.figures.find(f=>!f.isGK && f.side==="home")!;
    const aim=m.input.getAim();
    Object.assign(aim,{press:{x:f.x,z:f.z},active:true,dragX:f.x,dragZ:f.z});
    m.update(.02);
    expect(m.control.automatic).toBe(false);
    m.update(11);
    expect(m.control.automatic).toBe(false);
    aim.active=false;
    m.update(.01);
    m.update(6);
    m.paused=true;
    m.update(20);
    m.paused=false;
    m.input.getAim().zoom=.12;
    m.update(3.99);
    expect(m.control.automatic).toBe(false);
    expect(m.phase).toBe("aim");
    m.update(.01);
    expect(m.control.automatic).toBe(true);
    m.update(.7);
    expect(m.phase).toBe("moving");
  } finally {m.dispose();}
});

it("resumes an abandoned throw-in and leaves manual matches human controlled",()=>{
  for(const simulation of [true,false]) {
    const m=game(true,true,simulation);
    try {
      m["applyRestart"]({kind:"throwIn",awardTo:"home",x:0,z:33});
      const f=m.figures.find(f=>!f.isGK && f.side==="home")!;
      m.input.getAim().press={x:f.x,z:f.z};
      m.update(.01);
      expect(m.control.automatic).toBe(false);
      m.update(10);
      expect(m.phase).toBe(simulation?"moving":"restart");
    } finally {m.dispose();}
  }
});

it("claims the next legal flick without interrupting the opposition",()=>{
  const m=game(true,true,true);
  try {
    m["advanceTurn"]();
    const f=m.figures.find(f=>!f.isGK && f.side==="home")!;
    m.input.getAim().press={x:f.x,z:f.z};
    m.update(.01);
    expect(m.control.automatic).toBe(false);
    expect(m.canSelectFigure(f)).toBe(false);
    m.update(.75);
    expect(m.phase).toBe("moving");
    expect(m.figures.find(p=>p.id===m["flickedFigureId"])?.side).toBe("away");
    m["afterSettle"]();
    expect(m.canSelectFigure(f)).toBe(true);
    expect(m["shouldRunAi"]()).toBe(false);
  } finally {m.dispose();}
});

it.each([-1,1])("rebounds a bank shot off a closed goal without stopping play, end %i",sign=>{
  const m=game(false,true);
  try {
    m.config.disallowWallGoals=true;
    Object.assign(m.ball,{x:0,z:FLICK_PITCH.width/2-.61,vz:15});
    m.update(1/60);
    expect(m.ball.wallBounce).toBe(true);
    expect(m.ball.vz).toBeLessThan(0);
    const half=FLICK_PITCH.length/2;
    Object.assign(m.ball,{x:sign*(half-.7),z:1.7,vx:sign*120,vz:0});
    m.update(1/60);
    expect(m.ball.vx*sign).toBeLessThan(0);
    expect(Math.abs(m.ball.x)).toBeLessThan(half-m.ball.radius);
    expect(m.phase).toBe("aim");
    expect(m.turnSide).toBe("home");
    expect(m.homeScore+m.awayScore).toBe(0);
  } finally {m.dispose();}
});

it("counts wall goals by default and restores both teams even on the winning goal",()=>{
  const m=game();
  try {
    m.config.firstTo=1;
    const starts=m.figures.map(f=>[f.x,f.z]);
    for(const f of m.figures) f.z+=2;
    Object.assign(m.ball,{x:FLICK_PITCH.length/2-.7,z:0,vx:110,wallBounce:true});
    m.update(1/60);
    expect(m.phase).toBe("goal");
    expect(m.homeScore).toBe(1);
    m.update(1.25);
    expect(m.phase).toBe("over");
    expect(m.figures.map(f=>[f.x,f.z])).toEqual(starts);
    expect(m.hud.root.querySelector(".match-card-phase")?.textContent).toContain("PLY");
  } finally {m.dispose();}
});

it("resets both formations without taking a turn or moving the ball",()=>{
  const m=game(false,true);
  try {
    const starts=m.figures.map(f=>[f.x,f.z]);
    m.homeScore=2;
    m.turnSide="away";
    m.ball.x=7;
    for(const f of m.figures) Object.assign(f,{x:4,z:12,vx:10});
    m.hud.root.querySelector<HTMLButtonElement>('[data-tool="right"] + [data-tool="reset"]')!.click();
    expect(m.figures.map(f=>[f.x,f.z])).toEqual(starts);
    expect(m.figures.every(f=>!f.vx && !f.vz)).toBe(true);
    expect(m.ball.x).toBe(7);
    expect(m.turnSide).toBe("away");
    expect(m.homeScore).toBe(2);
    expect(m.phase).toBe("aim");
  } finally {m.dispose();}
});
