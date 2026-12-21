/** @vitest-environment jsdom */
import { beforeAll, expect, it, vi } from "vitest";
import * as THREE from "three";
import venues from "../../../public/data/stadiums.json";
import type { StadiumRecord } from "../../data/schema";
import { PauseMenu } from "../../ui/PauseMenu";
import { TableMatch } from "./TableMatch";
import { TABLE_VIEWS, TableCamera } from "./TableCamera";
import { layoutById, TABLE_FORMATS, type TableLayoutId } from "./TableLayouts";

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
    stadium, advertising:[], kits:{home,away},homeName:"Plymouth",awayName:"Falmouth",
    homeAbbr:"PLY",awayAbbr:"FAL",homePrimary:home.shirt,awayPrimary:away.shirt,timeOfDay:"DAY",graphics:"LOW"
  });
  const key=(code:string,down=true)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code}));
  try {
    m.update(.75);
    expect(m.stadium.record.id).toBe(stadium.id);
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
    expect(m.intent.home.selected).toEqual([0]);
    key("Digit1",false);
    m.update(1/60);
    expect(m.intent.home.selected).toEqual([3]);
    const before=m.camera.view;
    key("KeyV");
    m.update(1/60);
    expect(m.camera.view).not.toBe(before);
    key("KeyV",false);
    const pause=new PauseMenu(ui);
    pause.render(null,undefined,m.config);
    expect(pause.root.querySelector('[data-pause="autoRod"]')?.getAttribute("aria-pressed")).toBe("true");
    pause.hide();
  } finally {m.dispose();}
  expect(scene.children).not.toContain(m.stadium.group);
});
