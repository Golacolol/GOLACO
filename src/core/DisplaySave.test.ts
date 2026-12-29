/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { AppState } from "./AppState";
import { Game } from "./Game";
import { SaveManager } from "./SaveManager";

it("saves display choices without copying the database or replacing career progress", () => {
  let stored = "";
  vi.stubGlobal("localStorage", {
    getItem: () => stored || null,
    setItem: (_:string, value:string) => { stored = value; },
  });
  try {
    const save = new SaveManager();
    save.data.players = [{id:"edited"}];
    save.data.fixtures = [{id:"played"}];
    const game: Game = Object.assign(Object.create(Game.prototype), {
      appState:AppState.MAIN_MENU, save, db:{players:new Map([["untouched",{id:"untouched"}]])},
      menu:{openOptions:vi.fn()},paintMainMenu:vi.fn(),
      settings:{isOpen:true,isEmbedded:true,hide:vi.fn(),read:()=>({useTeamEmblems:false,homeAllRings:true}),readAds:()=>[]},
      touch:{setMirrored:vi.fn()},input:{keyboard:{setBindings:vi.fn()}},
      applyGraphics:vi.fn(),applyAudioSettings:vi.fn(),audio:{ui:vi.fn()},
    });
    game["saveCurrent"]();
    const restored = new SaveManager().data;
    expect(game["settings"].hide).toHaveBeenCalledOnce();
    expect(game["menu"].openOptions).toHaveBeenCalledOnce();
    expect(restored.settings.homeAllRings).toBe(true);
    expect(restored.settings.awayAllRings).toBe(false);
    expect(restored.settings.useTeamEmblems).toBe(false);
    expect(restored.players).toEqual([{id:"edited"}]);
    expect(restored.fixtures).toEqual([{id:"played"}]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("applies all-player rings and returns to Pause without resuming the match",()=>{
  const game: Game = Object.assign(Object.create(Game.prototype), {
    appState:AppState.PAUSED, save:new SaveManager(), match:{},
    settings:{isOpen:true,isEmbedded:false,hide:vi.fn(),read:()=>({awayAllRings:true}),readAds:()=>[]},
    touch:{setMirrored:vi.fn()},input:{keyboard:{setBindings:vi.fn()}},
    applyGraphics:vi.fn(),applyAudioSettings:vi.fn(),audio:{ui:vi.fn()},
    applyInfoOverlaysSetting:vi.fn(),chars:{root:{hidden:true}},
    unitLines:{update:vi.fn()},unitLineSettings:vi.fn(),renderPause:vi.fn(),
  });
  vi.spyOn(game["save"],"save").mockImplementation(()=>{});
  game["saveCurrent"]();
  expect(game["match"]?.awayAllRings).toBe(true);
  expect(game["settings"].hide).toHaveBeenCalledOnce();
  expect(game["renderPause"]).toHaveBeenCalledOnce();
  expect(game["appState"]).toBe(AppState.PAUSED);
});

it("upgrades the legacy marker defaults once and keeps later opt-outs",()=>{
  let stored=JSON.stringify({settings:{homeShowPortraits:false,awayShowPortraits:false,
    homePortraitScale:1.55,awayPortraitScale:1.55}});
  vi.stubGlobal("localStorage",{getItem:()=>stored,setItem:(_:string,value:string)=>{stored=value;}});
  try {
    const save=new SaveManager();
    expect(save.data.settings).toMatchObject({homeShowPortraits:true,awayShowPortraits:true,
      homePortraitScale:1.55,awayPortraitScale:1.55});
    save.data.settings.homeShowPortraits=save.data.settings.awayShowPortraits=false;
    save.save();
    expect(new SaveManager().data.settings).toMatchObject({homeShowPortraits:false,awayShowPortraits:false});
    stored=JSON.stringify({settings:{homeShowPortraits:false,awayShowPortraits:true,homePortraitScale:1.25}});
    expect(new SaveManager().data.settings).toMatchObject({homeShowPortraits:false,awayShowPortraits:true,homePortraitScale:1.25});
  } finally { vi.unstubAllGlobals(); }
});
