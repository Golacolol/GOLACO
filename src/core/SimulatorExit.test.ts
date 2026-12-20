/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { AppState } from "./AppState";
import { Game } from "./Game";
import { FootballState } from "../football/FootballState";
import { AUTOPLAY_NEXT_MATCH_HOLD } from "../football/constants";

describe("simulator full time", () => {
  it.each([true,false])("returns a watched fixture to the menu after the scorecard, autoplay %s", autoplay => {
    const goMenu = vi.fn();
    const game: Game = Object.assign(Object.create(Game.prototype), {
      match:{state:FootballState.FULL_TIME,startedInSimulation:true,autoplay},
      attractHold:0,fixtureSim:true,goMenu,
    });
    game["tickSimulatorExit"](AUTOPLAY_NEXT_MATCH_HOLD-.25);
    expect(goMenu).not.toHaveBeenCalled();
    game["tickSimulatorExit"](.25);
    expect(goMenu).toHaveBeenCalledOnce();
  });

  it("leaves the full-time screen up for a manually played fixture",()=>{
    const goMenu = vi.fn();
    const game: Game = Object.assign(Object.create(Game.prototype), {
      match:{state:FootballState.FULL_TIME,startedInSimulation:false,autoplay:false},
      attractHold:0,fixtureSim:false,goMenu,
    });
    game["tickSimulatorExit"](AUTOPLAY_NEXT_MATCH_HOLD+1);
    expect(goMenu).not.toHaveBeenCalled();
  });
});

it("hides visible shortcuts immediately on pause and honours the toggle on resume", () => {
  const banner = document.createElement("div");
  banner.className = "attract-banner";
  const ui = document.createElement("div");
  ui.append(banner);
  const save = { data: { settings: { showMatchShortcuts: true } }, save: vi.fn() };
  const game: Game = Object.assign(Object.create(Game.prototype), {
    ui, save, appState: AppState.PAUSED, simBannerPlayT: 100,
    match: { autoplay: true, state: FootballState.PLAYING },
    touch: { sync: vi.fn(), setTapContext: vi.fn() }, pause: { render: vi.fn() },
    matchCard: { hide: vi.fn(), root: { hidden: true } },
    ensureSimulatorBanner: () => banner,
  });
  game["renderPause"]();
  expect(banner.hidden).toBe(true);
  game["handlePauseAction"]("shortcuts");
  expect(save.save).toHaveBeenCalledOnce();
  expect(save.data.settings.showMatchShortcuts).toBe(false);
  game.appState = AppState.MATCH;
  game["syncSimulatorBanner"](60);
  expect(banner.hidden).toBe(true);
  save.data.settings.showMatchShortcuts = true;
  game["syncSimulatorBanner"](1);
  expect(banner.hidden).toBe(false);
  Object.assign(game, { mobile: true });
  game["syncSimulatorBanner"](60);
  expect(banner.hidden).toBe(true);
});
