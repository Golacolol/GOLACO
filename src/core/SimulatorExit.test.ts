/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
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
