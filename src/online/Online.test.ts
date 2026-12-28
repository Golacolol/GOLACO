/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { SettingsMenu } from "../ui/Settings";
import { DEFAULT_SETTINGS } from "../core/SaveManager";
import { Frames, endpoint, startOnline } from "./Online";
import { VERSION, type Frame } from "./protocol";

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

it("offers online multiplayer alongside local play only from Player settings",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  const embedHost=document.createElement("div");
  menu.render(DEFAULT_SETTINGS,[],{section:"player",embedHost});
  expect(embedHost.querySelector(".online-entry")?.getAttribute("href")).toBe("?online=1");
  expect(embedHost.querySelector(".online-entry")?.textContent).toContain("Online multiplayer");
  expect(embedHost.querySelector<HTMLInputElement>("#local-count input:checked")?.value).toBe("1");
  menu.render(DEFAULT_SETTINGS,[],{section:"gameplay",embedHost});
  expect(embedHost.querySelector(".online-entry")).toBeNull();
  menu.render(DEFAULT_SETTINGS,[],{section:"player"});
  expect(menu.root.querySelector(".online-entry")).toBeNull();
});

it.each(["create","join"])("waits for a deliberate %s and sends only room details",async action=>{
  vi.useFakeTimers();
  const sent:string[]=[];
  const connections:Socket[]=[];
  class Socket {
    static OPEN=1;
    readyState=1;
    onopen?:()=>void;
    constructor(readonly url:string){connections.push(this);}
    send(data:string){sent.push(data);}
    close(){this.readyState=3;}
  }
  vi.stubGlobal("WebSocket",Socket);
  vi.stubGlobal("requestAnimationFrame",vi.fn());
  const root=document.createElement("div");
  await startOnline(document.createElement("canvas"),root);
  const field=(key:string)=>root.querySelector<HTMLInputElement>("[data-"+key+"]")!;
  field("url").value="wss://rooms.example/online";
  field("join").click();
  expect(connections).toHaveLength(0);
  field("mode").value="coop";
  field("code").value="ab12-cd34-ef56";
  field(action).click();
  expect(connections).toHaveLength(1);
  connections[0].onopen!();
  expect(JSON.parse(sent[0])).toEqual({type:action,version:VERSION,...(action==="join"?
    {code:"AB12CD34EF56"}:{plan:{sport:"football",home:"plymouth_argyle_current",away:"barnsley_current",coop:true,seconds:180}})});
  window.dispatchEvent(new Event("pagehide"));
});

it("rejects insecure remote endpoints and obsolete snapshots",()=>{
  expect(()=>endpoint("ws://example.com/online")).toThrow();
  expect(endpoint("ws://localhost:8787/online")).toContain("localhost");
  const frames=new Frames();
  const push=(epoch:number,tick:number)=>frames.push({epoch,tick} as Frame,100);
  push(0,6);push(0,3);push(1,6);push(0,9);
  expect(frames.latest).toEqual({epoch:1,tick:6});
  expect(frames.previous).toBe(frames.latest);
});
