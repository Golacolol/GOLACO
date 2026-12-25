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
      settings:{isOpen:true,read:()=>({useTeamEmblems:false}),readAds:()=>[]},
      touch:{setMirrored:vi.fn()},input:{keyboard:{setBindings:vi.fn()}},
      applyGraphics:vi.fn(),applyAudioSettings:vi.fn(),audio:{ui:vi.fn()},
    });
    game["saveCurrent"]();
    const restored = new SaveManager().data;
    expect(restored.settings.useTeamEmblems).toBe(false);
    expect(restored.players).toEqual([{id:"edited"}]);
    expect(restored.fixtures).toEqual([{id:"played"}]);
  } finally {
    vi.unstubAllGlobals();
  }
});
