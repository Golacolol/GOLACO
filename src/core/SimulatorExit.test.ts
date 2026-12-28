/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { AppState } from "./AppState";
import { DEFAULT_SETTINGS } from "./SaveManager";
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

  it.each(["tableMatch","flickMatch"])("returns only completed simulations to the menu for %s", key => {
    const goMenu=vi.fn();
    const mode={phase:"over",control:{enabled:false,automatic:false}};
    const game:Game=Object.assign(Object.create(Game.prototype),{[key]:mode,attractHold:0,goMenu});
    game["tickSimulatorExit"](10);
    mode.control.enabled=true;
    game["tickSimulatorExit"](4);
    mode.phase="play";
    game["tickSimulatorExit"](1);
    mode.phase="over";
    game["tickSimulatorExit"](AUTOPLAY_NEXT_MATCH_HOLD-.1);
    expect(goMenu).not.toHaveBeenCalled();
    game["tickSimulatorExit"](.1);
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
  const save = { data: { settings: { notificationsEnabled: true, showShotFeedback: true, showMatchShortcuts: true, showRestartNotifications: false } }, save: vi.fn() };
  const game: Game = Object.assign(Object.create(Game.prototype), {
    ui, save, appState: AppState.PAUSED, simBannerPlayT: 100,
    match: { autoplay: true, state: FootballState.PLAYING },
    touch: { sync: vi.fn(), setTapContext: vi.fn() }, pause: { render: vi.fn() },
    matchCard: { hide: vi.fn(), root: { hidden: true } },
    ensureSimulatorBanner: () => banner,
  });
  game["renderPause"]();
  expect(banner.hidden).toBe(true);
  game["handlePauseAction"]("notifications");
  expect(save.save).toHaveBeenCalledOnce();
  expect(save.data.settings.notificationsEnabled).toBe(false);
  expect(save.data.settings.showMatchShortcuts).toBe(true);
  game.appState = AppState.MATCH;
  game["syncSimulatorBanner"](60);
  expect(banner.hidden).toBe(true);
  expect(save.data.settings.showRestartNotifications).toBe(false);
  game.appState = AppState.PAUSED;
  game["handlePauseAction"]("notifications");
  expect(save.data.settings.showMatchShortcuts).toBe(true);
  expect(save.data.settings.notificationsEnabled).toBe(true);
  expect(save.data.settings.showShotFeedback).toBe(true);
  expect(save.data.settings.showRestartNotifications).toBe(false);
  game.appState = AppState.MATCH;
  game["syncSimulatorBanner"](1);
  expect(banner.hidden).toBe(false);
  Object.assign(game, { mobile: true });
  game["syncSimulatorBanner"](60);
  expect(banner.hidden).toBe(true);
});

it.each([true,false])("pauses from the small pitch and resumes directly on close, apply=%s", apply => {
  const ui = document.createElement("div");
  const match = {enterPause:vi.fn(),leavePause:vi.fn(),userTeam:()=>({side:"home",record:{id:"ARG"}}),
    subsRemaining:()=>3,autoplay:false};
  const chars = {setContext:vi.fn(),setDualFormationSides:vi.fn(),setControlMode:vi.fn(),render:vi.fn(),
    hide:vi.fn(),getEditedLineups:()=>({})};
  const game: Game = Object.assign(Object.create(Game.prototype), {
    ui, match, chars, appState:AppState.MATCH, save:{data:{settings:{}}},
    touch:{sync:vi.fn(),setTapContext:vi.fn()}, pause:{render:vi.fn(),reset:vi.fn(),hide:vi.fn()},
    audio:{pauseStadiumAmbience:vi.fn(),resumeStadiumAmbience:vi.fn()},
    matchCard:{hide:vi.fn()}, settings:{hide:vi.fn()}, applyInfoOverlaysSetting:vi.fn(),pauseFormationSideConfig:vi.fn(),
  });
  game["attachHud"]();
  game["hud"]!.show();
  ui.querySelector<HTMLCanvasElement>("#radar-canvas")!.click();
  expect(game.appState).toBe(AppState.PAUSED);
  expect(match.enterPause).toHaveBeenCalledOnce();
  expect(game["audio"].pauseStadiumAmbience).toHaveBeenCalledOnce();
  expect(chars.render).toHaveBeenCalledOnce();
  expect(game["pauseFormationOpen"]).toBe("radar");
  game["closePauseFormation"](apply);
  expect(game.appState).toBe(AppState.MATCH);
  expect(match.leavePause).toHaveBeenCalledOnce();
  expect(game["audio"].resumeStadiumAmbience).toHaveBeenCalledOnce();
  expect(game["pauseFormationOpen"]).toBe(false);
});

it.each(["manualSwap", "userOwnRuns", "showPassTargetHighlight", "ballGoldRing", "homeHudRing", "awayHudRing"])(
  "saves the pause shortcut %s and updates the current match", action => {
    const save = { data: { settings: { [action]: false } }, save: vi.fn() };
    const match = { [action]: false };
    const game: Game = Object.assign(Object.create(Game.prototype), { match, save, renderPause: vi.fn() });
    for (const enabled of [true, false]) {
      game["handlePauseAction"](action);
      expect(match[action]).toBe(enabled);
      expect(save.data.settings[action]).toBe(enabled);
    }
    expect(save.save).toHaveBeenCalledTimes(2);
  },
);

it.each(["TABLE","FLICK"])("enables automatic takeover only on the %s simulator route",mode=>{
  const launch=vi.fn(), fixture={homeTeamId:"one",awayTeamId:"two",venueId:"original"};
  const game:Game=Object.assign(Object.create(Game.prototype),{
    menu:{hide:vi.fn()},audio:{prepareStadiumAmbience:vi.fn()},
    save:{data:{settings:{gameplayMode:mode,matchDuration:300,defaultTeamId:"two"}}},
    db:{teams:new Map([["one",{}],["two",{}]]),getTeam:()=>({defaultStadiumId:"two_ground"}),nextFixture:()=>fixture},chars:{},
    beginTableMatch:launch,beginFlickMatch:launch,
  });
  game["startSimulator"]();
  expect(game["pendingFixture"]).toEqual({...fixture,venueId:"two_ground"});
  const cfg=expect.objectContaining({humanSide:"away"});
  expect(launch).toHaveBeenCalledWith(cfg,true);
  game["launchTableOrFlick"]();
  expect(launch).toHaveBeenLastCalledWith(cfg,false);
});

it("switches both teams' ground counters without changing Formation images or selection rings",()=>{
  const settings={homeShowPortraits:true,awayShowPortraits:false,usePlayerImages:true,homeHudRing:true};
  const save={data:{settings},save:vi.fn()};
  const match={...settings};
  const game:Game=Object.assign(Object.create(Game.prototype),{match,save,renderPause:vi.fn()});
  for (const enabled of [true,false]) {
    game["handlePauseAction"]("groundCounters");
    for(const target of [match,settings]) expect(target).toMatchObject({
      homeShowPortraits:enabled,awayShowPortraits:enabled,groundCounters:enabled,usePlayerImages:true,homeHudRing:true
    });
  }
  expect(save.save).toHaveBeenCalledTimes(2);
});

it("starts with both presentation options off and saves them independently", () => {
  const settings = {...DEFAULT_SETTINGS};
  const match = {replaysEnabled:false, broadcastEnabled:false};
  const save = {data:{settings},save:vi.fn()};
  const game: Game = Object.assign(Object.create(Game.prototype),{match,save,renderPause:vi.fn()});
  expect(settings.replaysEnabled).toBe(false);
  expect(settings.broadcastEnabled).toBe(false);
  game["handlePauseAction"]("replaysEnabled");
  expect(match).toEqual({replaysEnabled:true,broadcastEnabled:false});
  game["handlePauseAction"]("broadcastEnabled");
  game["handlePauseAction"]("replaysEnabled");
  expect(settings).toMatchObject({replaysEnabled:false,broadcastEnabled:true});
  expect(save.save).toHaveBeenCalledTimes(3);
});

it("starts the simulator from the score or clock while the arrows only browse",async()=>{
  const {ScoreTracker,scoreStrip}=await import("../ui/ScoreTracker");
  const {default:clubs}=await import("../../public/data/teams.json");
  const ui=document.createElement("div");
  ui.innerHTML=scoreStrip;
  const tracker=new ScoreTracker();
  const strip=ui.querySelector<HTMLElement>(".score-tracker")!;
  tracker.mount(strip,new Map(clubs.map(t=>[t.id,t as import("../data/schema").TeamRecord])));
  const startSimulator=vi.fn();
  const game:Game=Object.assign(Object.create(Game.prototype),{
    ui,appState:AppState.MAIN_MENU,menu:{lockTeamSelect:vi.fn()},audio:{ui:vi.fn()},input:{},
    listedFixture:()=>({}),tryLaunchQueuedMiTeamFixture:()=>false,startSimulator,
  });
  try {
    game["bindUi"]();
    const click=(selector:string)=>strip.querySelector<HTMLElement>(selector)!.click();
    const initial=strip.querySelector<HTMLElement>(".score-line")!.textContent;
    click('[aria-label="Next score"]');
    expect(strip.querySelector<HTMLElement>(".score-line")!.textContent).not.toBe(initial);
    click('[aria-label="Previous score"]');
    expect(strip.querySelector<HTMLElement>(".score-line")!.textContent).toBe(initial);
    expect(startSimulator).not.toHaveBeenCalled();
    click(".score-line strong");
    expect(startSimulator).toHaveBeenCalledTimes(1);
    click(".sim-clock time");
    expect(startSimulator).toHaveBeenCalledTimes(2);
  } finally {tracker.dispose();}
});
