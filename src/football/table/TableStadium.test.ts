/** @vitest-environment jsdom */
import { beforeAll, expect, it, vi } from "vitest";
import * as THREE from "three";
import venues from "../../../public/data/stadiums.json";
import type { SquadPlayer } from "../../core/Database";
import { Team } from "../teams/Team";
import type { TeamRecord,LineupRecord,StadiumRecord } from "../../data/schema";
import { PauseMenu } from "../../ui/PauseMenu";
import { TableMatch } from "./TableMatch";
import { TABLE_VIEWS, TableCamera } from "./TableCamera";
import { layoutById, TABLE_FORMATS, type TableLayoutId } from "./TableLayouts";

function teams(players:SquadPlayer[]=[]){
  const club=(side:"home"|"away",name:string)=>new Team({
    id:side,name,abbreviation:name.slice(0,3).toUpperCase(),primaryColor:"#008855",secondaryColor:"#fff",
    defaultKit:{shirt:"#008855",shorts:"#fff",socks:"#fff"},
  } as TeamRecord,{formation:"4-4-2",starters:[]} as unknown as LineupRecord,side,[],players);
  return {home:club("home","Plymouth"),away:club("away","Falmouth")};
}

beforeAll(()=>{
  const context=new Proxy({
    measureText:()=>({width:40}),
    getImageData:()=>({data:new Uint8ClampedArray(4)}),
    createLinearGradient:()=>({addColorStop:()=>undefined}),
    createRadialGradient:()=>({addColorStop:()=>undefined}),
  },{get:(target,key)=>Reflect.get(target,key) ?? (()=>undefined)});
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(context as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
});

it.each(Object.keys(TABLE_FORMATS) as TableLayoutId[])("interleaves both attacks in %s",id=>{
  const layout=layoutById(id);
  expect(layout.id).toBe(id);
  const order=layout.rods.sort((a,b)=>a.x-b.x).map(r=>r.side[0]+r.role);
  expect(order).toEqual(["hGK","hDEF","aATT","hMID","aMID","hATT","aDEF","aGK"]);
  expect(layout.dims.ballRadius*2/layout.dims.length).toBeCloseTo(.028,2);
});

it("cycles six cameras with the ball in frame at both ends",()=>{
  const c=new TableCamera(16/9);
  const dims=layoutById("FRENCH_CLASSIC").dims;
  const views=new Set<string>();
  for(let i=0;i<TABLE_VIEWS.length;i++) {
    views.add(c.cycleView());
    for(const sign of [1,-1]) {
      c.update(dims,sign*6,sign*3.2,8,1);
      c.camera.updateMatrixWorld();
      const point=new THREE.Vector3(sign*48,1.36,sign*25.6).project(c.camera);
      expect(Math.max(Math.abs(point.x),Math.abs(point.y))).toBeLessThan(1);
    }
  }
  expect(views.size).toBe(6);
  expect(views.has("PLAYER")).toBe(false);
});

it("plays in the chosen venue with auto rod, manual override and view controls",()=>{
  const scene=new THREE.Scene();
  const ui=document.createElement("div");
  const stadium=venues[1] as StadiumRecord;
  const home={shirt:"#006554",shorts:"#ffffff",socks:"#114433"};
  const away={shirt:"#ff4444",shorts:"#111111",socks:"#ffffff"};
  const m=new TableMatch(scene,1.75,ui,{autoRod:true,opponent:"HUMAN",layoutId:"SPANISH_CLASSIC"},{
    teams:teams(),players:{home:[],away:[]},stadium, advertising:[], kits:{home,away},homeName:"Plymouth",awayName:"Falmouth",
    homeAbbr:"PLY",awayAbbr:"FAL",homePrimary:home.shirt,awayPrimary:away.shirt,timeOfDay:"DAY",graphics:"LOW"
  });
  const key=(code:string,down=true)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code}));
  try {
    m.update(.75);
    const clock=ui.querySelector(".match-card-clock")!;
    expect(clock.textContent).toBe("FIRST TO "+m.config.firstTo);
    const roofs=m.stadium.group.getObjectsByProperty("name","standRoof");
    expect(roofs.length).toBeGreaterThan(0);
    expect(roofs.every(r=>r.visible)).toBe(true);
    const panels=m.stadium.group.getObjectByName("canopy-panels") as THREE.InstancedMesh;
    expect(panels.count).toBeGreaterThan(30);
    expect(panels.count).toBeLessThanOrEqual(panels.instanceMatrix.count);
    m.stadium.openBirdView=true;
    m.update(.01);
    expect(roofs.every(r=>!r.visible)).toBe(true);
    expect(m.stadium.record.id).toBe(stadium.id);
    m.camera.view="BIRD_FAR";
    m.update(.01);
    expect(roofs.every(r=>!r.visible)).toBe(true);
    m.camera.view="WIDE";
    m.update(.01);
    expect(roofs.every(r=>r.visible)).toBe(true);
    m.camera.view="BIRD_TILT";
    expect(scene.children).toContain(m.stadium.group);
    expect(m.layout.dims.width*m.visual.group.scale.z).toBeCloseTo(stadium.pitchWidth);
    expect(m.visual.group.getObjectsByProperty("name","kick-foot")).toHaveLength(44);
    Object.assign(m.ball,{x:m.rods[3].spec.x,z:.6,vx:0,vz:0});
    key("Space");
    m.update(1/60);
    expect(m.intent.home.selected).toEqual([3]);
    expect(m.rods[3].spinVel).toBeGreaterThan(0);
    key("Space",false);
    key("Digit1");
    m.update(1/60);
    expect(clock.textContent).toBe("FIRST TO "+m.config.firstTo);
    expect(m.intent.home.selected).toEqual([0]);
    key("Digit1",false);
    m.update(1/60);
    expect(m.intent.home.selected).toEqual([3]);
    const before=m.camera.view;
    key("KeyV");
    m.update(1/60);
    expect(m.camera.view).not.toBe(before);
    key("KeyV",false);
    const canvas=document.createElement("canvas");
    canvas.getBoundingClientRect=()=>new DOMRect(0,0,875,500);
    m.attachCanvas(canvas);
    const touch=(type:string,i:number)=>{
      m.camera.camera.updateMatrixWorld();
      const v=new THREE.Vector3(m.rods[i].spec.x,m.layout.dims.playY+.65,0)
        .multiplyScalar(m.visual.group.scale.x).project(m.camera.camera);
      canvas.dispatchEvent(Object.assign(new MouseEvent(type,{
        button:0,clientX:(1+v.x)*437.5,clientY:(1-v.y)*250
      }),{pointerId:7,pointerType:"touch"}));
    };
    touch("pointerdown",0);
    touch("pointerup",0);
    m.update(1/60);
    expect(m.intent.home.selected).toEqual([0]);
    expect(m.rods[0].strikeArc).toBeGreaterThan(0);
    touch("pointerdown",1);
    for (let i=0;i<30;i++) m.update(1/60);
    expect(m.intent.home.selected).toEqual([1]);
    expect(m.rods[1].spinVel).toBeGreaterThan(5);
    const speed=m.rods[1].spinVel;
    touch("pointerup",0);
    m.update(1/60);
    expect(m.rods[1].spinVel).toBeLessThan(speed*.2);
    m.update(1/60);
    expect(m.intent.home.directRod).toBeFalsy();
    const pause=new PauseMenu(ui);
    pause.render(null,undefined,m.config);
    expect(pause.root.querySelector('[data-pause="autoRod"]')?.getAttribute("aria-pressed")).toBe("true");
    pause.hide();
  } finally {m.dispose();}
  expect(scene.children).not.toContain(m.stadium.group);
});

it("shows squad details, applies slide sensitivity, edits rods and restarts after a win",()=>{
  const ui=document.createElement("div");
  const kit={shirt:"#008855",shorts:"#ffffff",socks:"#114433"};
  const players=Array.from({length:16},(_,i)=>({
    shirtNumber:i+1,overall:75,attrs:{stamina:75},player:{id:"p"+i,name:"Test Player"+i,displayName:"Player"+i,primaryPosition:i?"CM":"GK"}
  } as SquadPlayer));
  const onSensitivity=vi.fn(),onNewGame=vi.fn();
  const m=new TableMatch(new THREE.Scene(),1.75,ui,{firstTo:1,opponent:"HUMAN"},{
    teams:teams(players),players:{home:players,away:players},stadium:venues[0] as StadiumRecord,advertising:[],
    kits:{home:kit,away:kit},homeName:"Plymouth",awayName:"Falmouth",
    homeAbbr:"PLY",awayAbbr:"FAL",homePrimary:kit.shirt,awayPrimary:kit.shirt,timeOfDay:"DAY",graphics:"LOW",
    onSensitivity,onNewGame,onFormation:()=>{
      m.paused=true;
      m.openFormation(apply=>{m.closeFormation(apply);m.paused=false;});
    }
  });
  const click=(selector:string)=>ui.querySelector<HTMLButtonElement>(selector)!.click();
  try {
    m.update(.8);
    expect(ui.querySelector('.hud-home-card .name')?.textContent).toMatch(/PLAYER/);
    expect(ui.querySelector('.hud-opp-card .ovr')?.textContent).toContain("OVR 75");
    const slider=ui.querySelector("input")!;
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD"}));
    m.update(1/60);
    const normal=m.rods[2].slide;
    expect(normal).toBeGreaterThan(0);
    slider.value="150";
    slider.dispatchEvent(new Event("input"));
    slider.dispatchEvent(new Event("change"));
    expect(onSensitivity).toHaveBeenCalledWith(150);
    m.update(1/60);
    expect(m.rods[2].slide-normal).toBeCloseTo(1.5*normal);
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyD"}));
    const spot=m.ball.x;
    const change=()=>{
      click(".radar");
      expect(m.paused).toBe(true);
      const shape=ui.querySelector<HTMLSelectElement>('[aria-label="home formation"]')!;
      shape.value="SPANISH_CLASSIC";
      shape.dispatchEvent(new Event("change"));
    };
    change();
    click("[data-cancel]");
    expect(m.rods[1].spec.men).toBe(2);
    change();
    click("[data-apply]");
    expect(m.rods[1].spec.men).toBe(3);
    expect(m.rods[5].spec.men).toBe(2);
    expect(m.rods[3].manZs).toHaveLength(4);
    expect(m.ball.x).toBe(spot);
    expect(m.paused).toBe(false);
    for(const side of [1,-1]) {
      Object.assign(m.ball,{x:side*m.layout.dims.length/2,z:0,vx:side*10,vz:0});
      m.update(.04);
      m.update(1.5);
      expect(m.phase).toBe("over");
      expect(ui.querySelector<HTMLElement>(".table-result")!.hidden).toBe(false);
      expect(ui.querySelector(".table-result strong")?.textContent).toContain(side===1?"Plymouth":"Falmouth");
      if (side===1) {
        click('[data-tool="restart"]');
        expect(m.phase).toBe("serve");
        expect(m.homeScore+m.awayScore).toBe(0);
        expect(m.rods[3].manZs).toHaveLength(4);
        expect(m.config.sensitivity).toBe(150);
        expect(ui.querySelector<HTMLElement>(".table-result")!.hidden).toBe(true);
        m.update(.8);
      } else {
        click('[data-tool="new"]');
        expect(onNewGame).toHaveBeenCalledOnce();
      }
    }
  } finally {m.dispose();}
});

it("hands a simulated team to the touched rod or keyboard and resumes after ten idle seconds",()=>{
  const kit={shirt:"#008855",shorts:"#ffffff",socks:"#114433"};
  const m=new TableMatch(new THREE.Scene(),1.75,document.createElement("div"),{opponent:"HUMAN"},{
    simulation:true,teams:teams(),players:{home:[],away:[]},stadium:venues[0] as StadiumRecord,advertising:[],
    kits:{home:kit,away:kit},homeName:"Plymouth",awayName:"Falmouth",
    homeAbbr:"PLY",awayAbbr:"FAL",homePrimary:kit.shirt,awayPrimary:kit.shirt,timeOfDay:"DAY",graphics:"LOW",
  });
  try {
    const home=vi.spyOn(m["homeAI"],"tick");
    const away=vi.spyOn(m.ai,"tick");
    m.update(.8);
    m.update(.01);
    expect(home).toHaveBeenCalledOnce();
    expect(away).toHaveBeenCalledOnce();
    const canvas=document.createElement("canvas");
    canvas.getBoundingClientRect=()=>new DOMRect(0,0,875,500);
    m.attachCanvas(canvas);
    m.camera.camera.updateMatrixWorld();
    const v=new THREE.Vector3(m.rods[0].spec.x,m.layout.dims.playY+.65,0)
      .multiplyScalar(m.visual.group.scale.x).project(m.camera.camera);
    const send=(type:string)=>canvas.dispatchEvent(Object.assign(new MouseEvent(type,{
      button:0,clientX:(1+v.x)*437.5,clientY:(1-v.y)*250
    }),{pointerId:9,pointerType:"touch"}));
    send("pointerdown");
    m.update(.02);
    expect(m.intent.home.kickPressed).toBe(true);
    expect(home).toHaveBeenCalledOnce();
    expect(away).toHaveBeenCalledTimes(2);
    send("pointerup");
    m.update(.02);
    // Keep the ball away from either goal while measuring idle time.
    const idle=()=>{ Object.assign(m.ball,{x:0,z:0,vx:.2,vz:0}); m.update(.1); };
    for(let i=0;i<90;i++) idle();
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyW"}));
    m.update(.02);
    window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyW"}));
    for(let i=0;i<99;i++) idle();
    expect(home).toHaveBeenCalledOnce();
    m.update(.1);
    expect(home).toHaveBeenCalledTimes(2);
  } finally {m.dispose();}
});

it.each(["home","away"] as const)("cycles in pitch order, spins, nudges and resets only idle rods for %s",humanSide=>{
  const ui=document.createElement("div");
  const kit={shirt:"#008855",shorts:"#ffffff",socks:"#114433"};
  const m=new TableMatch(new THREE.Scene(),1.75,ui,{humanSide,resetRods:true,opponent:"AI"},{
    teams:teams(),players:{home:[],away:[]},stadium:venues[0] as StadiumRecord,advertising:[],
    kits:{home:kit,away:kit},homeName:"Plymouth",awayName:"Falmouth",
    homeAbbr:"PLY",awayAbbr:"FAL",homePrimary:kit.shirt,awayPrimary:kit.shirt,timeOfDay:"DAY",graphics:"LOW"
  });
  const key=(code:string,down=true)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code}));
  const tap=(code:string)=>{key(code);key(code,false);m.update(1/60);};
  try {
    m.update(.8);
    const rods=m.rods.filter(r=>r.spec.side===humanSide);
    const ai=vi.spyOn(humanSide==="home"?m.ai:m["homeAI"],"tick");
    tap("ArrowRight");
    expect(ai).toHaveBeenCalledOnce();
    expect(m.intent[humanSide].selected).toEqual([humanSide==="home"?3:1]);
    expect(m.intent[humanSide].slide).toBe(0);
    tap("ArrowLeft");
    tap("ShiftLeft");
    expect(rods[2].powerSpin).toBe(true);
    expect(Math.abs(rods[2].spinVel)).toBeGreaterThan(28);
    rods[2].slide=.75;
    tap("ArrowRight");
    key("ArrowDown");
    const frame=()=>{Object.assign(m.ball,{x:0,z:0,vx:.22,vz:0});m.update(1/60);};
    for(let i=0;i<165;i++) frame();
    expect(rods[2].slide).toBeCloseTo(.75);
    for(let i=0;i<50;i++) frame();
    expect(rods[2].slide).toBeCloseTo(0);
    expect(rods[humanSide==="home"?3:1].slide).toBeCloseTo(1);
    key("ArrowDown",false);
    const button=ui.querySelector<HTMLButtonElement>('[data-tool="nudge"]')!;
    button.click();
    m.update(.01);
    expect(Math.abs(m.ball.vz)).toBeGreaterThan(1);
    expect(button.disabled).toBe(true);
    expect(m.visual.group.getObjectsByProperty("name","corner-ramp")).toHaveLength(4);
    expect(m.stadium.group.getObjectsByProperty("name","goal-chute")).toHaveLength(2);
    expect(m.layout.dims.goalDepth).toBeGreaterThan(m.ball.radius*2);
    m.stadium.group.updateMatrixWorld();
    for(const sign of [-1,1]) {
      const ramps=m.stadium.group.getObjectsByProperty("name","goal-ramp");
      const line=m.stadium.record.pitchLength/2;
      const rayAt=(dx:number)=>new THREE.Raycaster(new THREE.Vector3(sign*(line+dx),2,0),new THREE.Vector3(0,-1,0));
      expect(rayAt(0).intersectObjects(ramps)[0].point.y).toBeLessThan(rayAt(-.1).intersectObjects(ramps)[0].point.y);
      const x=sign*(m.stadium.record.pitchLength/2+m.layout.dims.goalDepth*m.visual.group.scale.x/2);
      const ray=new THREE.Raycaster(new THREE.Vector3(x,2,0),new THREE.Vector3(0,-1,0));
      for(const name of ["grass","surround"]) expect(ray.intersectObject(m.stadium.group.getObjectByName(name)!)).toHaveLength(0);
    }
  } finally {m.dispose();}
});
