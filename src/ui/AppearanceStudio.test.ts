/** @vitest-environment jsdom */
import { expect,it,vi } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { restoreCompoundSurname } from "../data/surname";
import { kitSurnameFromName } from "./Portrait";
import { lookStatus,startStudio } from "./AppearanceStudio";
import { sampledTone,studioPhoto } from "./StudioPhoto";
import { KitPanelPreview } from "./KitPanelPreview";

it("checks every squad and reports remaining look coverage",async()=>{
  const db=await GameDatabase.load(new SaveManager(true));
  let total=0, matched=0, clubs=0, milan=0;
  for(const team of db.teams.values()){
    const squad=db.getSquad(team.id);
    if(!squad.length) continue;
    clubs++;
    for(const {player:p} of squad){
      total++;
      const t=p.appearance?.skinTone;
      if(t!=null) expect(t>=0 && t<=1).toBe(true);
      if(lookStatus(p)==="Matched") matched++;
    }
    if(team.id.startsWith("classic_milan_")){
      milan++;
      const xi=db.getStartingSquad(db.getLineup(undefined,team.id));
      expect(xi.filter(s=>lookStatus(s.player)==="Check").map(s=>s.player.name)).toEqual([]);
    }
  }
  console.info({clubs,total,matched,remaining:total-matched});
  expect(milan).toBe(5);
  expect(clubs).toBeGreaterThan(230);
});

it("restores missing prefixes without replacing unrelated shirt names",async()=>{
  expect(restoreCompoundSurname("Edwin van der Sar","Sar")).toBe("van der Sar");
  expect(restoreCompoundSurname("Virgil van Dijk","Virgil")).toBe("Virgil");
  expect(kitSurnameFromName("John van 't Schip")).toBe("VAN 'T SCHIP");
  const save=new SaveManager(true);
  const original=await GameDatabase.load(save);
  const marco=original.getSquad("classic_milan_1988_89").find(s=>s.player.name==="Marco van Basten")!.player;
  const alexis=original.getSquad("liverpool_current").find(s=>s.player.name==="Alexis Mac Allister")!.player;
  expect(kitSurnameFromName(alexis.displayName)).toBe("MAC ALLISTER");
  expect(restoreCompoundSurname(alexis.name,"Alexis")).toBe("Alexis");
  save.data.players=[{...alexis,displayName:"A. Allister"},{...marco,displayName:"Basten",appearance:{...marco.appearance,skinTone:.5}}];
  const db=await GameDatabase.load(save);
  expect(db.getPlayer(alexis.id).displayName).toBe("Mac Allister");
  const restored=db.players.get(marco.id)!;
  expect(kitSurnameFromName(restored.displayName)).toBe("VAN BASTEN");
  expect(restored.appearance?.skinTone).toBe(.91);
});

it("samples the palette endpoints and saves a Studio edit through a reload",async()=>{
  expect(sampledTone(78,44,30)).toBe(0);
  expect(sampledTone(233,169,122)).toBe(1);
  const storage=new Map<string,string>();
  vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(k:string,v:string)=>storage.set(k,v)});
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(null);
  vi.spyOn(KitPanelPreview.prototype,"beginEdit").mockReturnValue(()=>{});
  vi.spyOn(window,"requestAnimationFrame").mockReturnValue(1);
  try {
    await startStudio();
    const field=(k:string)=>document.querySelector<HTMLInputElement>('[data-edit-field="'+k+'"]')!;
    const id=document.querySelector<HTMLSelectElement>("#person")!.value;
    field("bodyModel").value="female";
    field("beard").value="van dyke";
    field("skinTone").value=".5";
    document.querySelector("form")!.requestSubmit();
    document.querySelector<HTMLButtonElement>("#next")!.click();
    expect(document.querySelector<HTMLSelectElement>("#person")!.value).not.toBe(id);
    const db=await GameDatabase.load(new SaveManager());
    expect(db.players.get(id)?.appearance).toMatchObject({bodyModel:"female",beard:"van dyke",skinTone:.5,customLook:true});
  } finally { vi.unstubAllGlobals(); vi.restoreAllMocks(); window.onbeforeunload=null; }
});

it("samples a local crop and only attaches a portrait on explicit selection",async()=>{
  const host=document.createElement("section");
  document.body.append(host);
  const tone=document.createElement("input");
  const attach=vi.fn(), drawImage=vi.fn();
  const ctx={drawImage,fillRect:vi.fn(),getImageData:()=>({data:Uint8Array.from(Array(25).fill([233,169,122,255]).flat())})};
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
  vi.spyOn(HTMLCanvasElement.prototype,"toDataURL").mockReturnValue("data:image/jpeg;base64,local");
  vi.stubGlobal("createImageBitmap",async()=>({width:800,height:600}));
  try {
    studioPhoto(host,tone,attach);
    const file=host.querySelector("input")!;
    Object.defineProperty(file,"files",{value:[new File(["local"],"example.jpg")]});
    file.dispatchEvent(new Event("change"));
    await Promise.resolve();
    expect(drawImage).toHaveBeenCalledWith(expect.anything(),100,0,600,600,0,0,240,240);
    host.querySelector("canvas")!.click();
    expect(tone.value).toBe("1");
    expect(attach).not.toHaveBeenCalled();
    host.querySelector("button")!.click();
    expect(attach).toHaveBeenCalledWith("data:image/jpeg;base64,local");
  } finally { host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); }
});
