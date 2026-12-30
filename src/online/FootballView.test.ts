/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { Scene } from "three";
import { GameDatabase } from "../core/Database";
import { DEFAULT_SETTINGS, SaveManager } from "../core/SaveManager";
import { InputIntent } from "../football/controls/InputIntent";
import { Football } from "./Football";
import { FootballView } from "./FootballView";

it("renders the guest camera, HUD, interval and final score without advancing the local clock",async()=>{
  vi.stubGlobal("matchMedia",()=>({matches:false}));
  const proto:{getContext(type:string):RenderingContext|null}=HTMLCanvasElement.prototype;
  const canvas=vi.spyOn(proto,"getContext");
  canvas.mockImplementation(function(this:HTMLCanvasElement){
    return new Proxy({canvas:this,measureText:()=>({width:20}),
      createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
      getImageData:()=>({data:new Uint8ClampedArray(4),width:1,height:1})},
      {get:(target,key)=>Reflect.get(target,key)??(()=>{})}) as unknown as CanvasRenderingContext2D;
  });
  try {
    const db=await GameDatabase.load(new SaveManager(true));
    const plan={home:"plymouth_argyle_current",away:"barnsley_current",coop:true,seconds:180};
    const server=new Football(db,plan);
    const ui=document.createElement("div");
    const view=new FootballView(new Scene(),ui,db,plan,DEFAULT_SETTINGS,1);
    view.setAspect(16/9);
    for(const state of ["PLAYING","HALF_TIME","FULL_TIME"] as const){
      server.match.state=state;
      server.match.homeScore=2;
      server.match.clock.elapsed=43;
      const active=state==="PLAYING";
      Object.assign(server.players[4],{headerFollow:active?.2:0,headerKind:"flick",headerTurn:.6,
        jumpTimer:active?.24:0,jumpDuration:.5,headerLeap:{lead:-1,spring:.85,peak:.38}});
      Object.assign(server.players[5],{slideRecoverTimer:active?.35:0,slideRecoverMax:.6,tripSide:-1});
      const f=JSON.parse(JSON.stringify(server.snapshot(3,0,[1,1])));
      view.engine.display(f,f,1);
      view.renderOnline(1/60,new InputIntent());
      expect(view.engine.players[4].headerKind).toBe(active?"flick":undefined);
      expect(view.engine.players[4].jumpTimer).toBe(active?.24:0);
      expect(view.engine.players[5].tripSide).toBe(active?-1:0);
      expect(view.engine.players[5].slideRecoverTimer).toBe(active?.35:0);
      expect(view.engine.match.clock.elapsed).toBe(43);
      expect(view.camera.position.toArray().every(Number.isFinite)).toBe(true);
      expect(ui.querySelector<HTMLElement>(".online-result")!.hidden).toBe(state==="PLAYING");
    }
    expect(ui.querySelector(".online-result")!.textContent).toContain("2 – 0");
    expect(view.engine.players.filter(p=>p.mesh)).toHaveLength(22);
    view.engine.match.dispose();
  } finally {
    canvas.mockRestore();vi.unstubAllGlobals();
  }
},30000);
