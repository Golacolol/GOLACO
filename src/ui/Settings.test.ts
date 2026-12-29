/** @vitest-environment jsdom */
import { expect, it, vi, onTestFinished } from "vitest";
import { DEFAULT_KEY_BINDINGS } from "../football/controls/KeyBindings";
import { SettingsMenu } from "./Settings";
import { DEFAULT_SETTINGS, SaveManager } from "../core/SaveManager";

it("saves extra match sounds separately from master audio",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"audio"});
  const toggle=menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!;
  const goal=menu.root.querySelector<HTMLInputElement>("#goal-reaction-audio")!;
  expect(goal.checked).toBe(true);
  goal.click();
  expect(toggle.checked).toBe(false);
  toggle.click();
  expect(menu.read()).toMatchObject({extraMatchSounds:true,audioEnabled:true,goalReactionAudio:false});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"audio"});
  expect(menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!.checked).toBe(true);
  expect(menu.root.querySelector<HTMLInputElement>("#goal-reaction-audio")!.checked).toBe(false);
});

it("allows the shortcut strip to be disabled from Notifications", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], { section: "notifications" });
  const shortcuts = menu.root.querySelector<HTMLInputElement>("#match-shortcuts")!;
  expect(shortcuts.checked).toBe(true);
  shortcuts.click();
  expect(menu.read().showMatchShortcuts).toBe(false);
});

it("omits the shortcut option on mobile without overwriting desktop preferences", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "notifications" });
  expect(menu.root.querySelector("#match-shortcuts")).toBeNull();
  expect(menu.read().showMatchShortcuts).toBeUndefined();
  expect(menu.root.querySelector("#shot-feedback")).toBeNull();
  expect(menu.read().showShotFeedback).toBeUndefined();
});

it("keeps the restart notification choice separate from shortcuts on mobile", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "notifications" });
  const notices = menu.root.querySelector<HTMLInputElement>("#restart-notifications")!;
  expect(notices.checked).toBe(true);
  notices.click();
  expect(menu.read().showRestartNotifications).toBe(false);
});

it("keeps notification choices across tabs with the master off", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], { section: "notifications" });
  const field = (id: string) => menu.root.querySelector<HTMLInputElement>("#" + id)!;
  expect(field("notifications-enabled").checked).toBe(false);
  expect(field("shot-feedback").checked).toBe(false);
  field("shot-feedback").click();
  field("sub-notifications").click();
  field("tactical-notifications").click();
  menu.root.querySelector<HTMLButtonElement>('[data-options-tab="display"]')!.click();
  expect(menu.root.querySelector("#match-shortcuts")).toBeNull();
  menu.root.querySelector<HTMLButtonElement>('[data-options-tab="notifications"]')!.click();
  expect(field("shot-feedback").checked).toBe(true);
  field("notifications-enabled").click();
  expect(menu.read()).toMatchObject({
    notificationsEnabled: true, showShotFeedback: true, showRestartNotifications: true,
    showSubNotifications: false, showTacticalNotifications: false,
  });
});

it("round-trips X and Y switching from mobile settings", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], {section:"player"});
  const mode = menu.root.querySelector<HTMLSelectElement>("#switch-mode")!;
  expect(mode.value).toBe("nearest");
  mode.value = "role";
  expect(menu.read().switchMode).toBe("role");
  menu.render({...DEFAULT_SETTINGS,...menu.read()}, [], {section:"player"});
  expect(menu.root.querySelector<HTMLSelectElement>("#switch-mode")!.value).toBe("role");
});

it("swaps Save and Reset in the options card and menu panel", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], {section:"controls"});
  expect(menu.root.querySelector('.settings-header [data-act="save"]')).toBeTruthy();
  expect(menu.root.querySelector('.settings-footer-actions [data-act="reset"]')).toBeTruthy();
  const embedHost = document.createElement("div");
  menu.render(DEFAULT_SETTINGS, [], {embedHost,section:"controls"});
  expect([...embedHost.querySelectorAll<HTMLElement>(".options-embed-actions button")].map(b=>b.dataset.act))
    .toEqual(["reset","save"]);
});

it("defaults User Own Runs to assisted and saves manual control", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "player" });
  const runs = () => menu.root.querySelector<HTMLInputElement>("#user-own-runs")!;
  const swap = () => menu.root.querySelector<HTMLInputElement>("#manual-swap")!;
  const subs = () => menu.root.querySelector<HTMLInputElement>("#auto-subs")!;
  expect(subs().checked).toBe(true);
  subs().click();
  expect(swap().checked).toBe(false);
  swap().click();
  expect(runs().checked).toBe(false);
  runs().click();
  expect(menu.read().userOwnRuns).toBe(true);
  menu.render({ ...DEFAULT_SETTINGS, ...menu.read() }, [], { section: "player" });
  expect(runs().checked).toBe(true);
  expect(swap().checked).toBe(true);
  expect(subs().checked).toBe(false);
});

it("reflects a pause toggle on reopening without resetting the selected feedback", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], { section: "notifications" });
  menu.root.querySelector<HTMLInputElement>("#shot-feedback")!.click();
  const saved = { ...DEFAULT_SETTINGS, ...menu.read() };
  menu.hide();
  menu.render({ ...saved, notificationsEnabled: true });
  expect(menu.root.querySelector<HTMLInputElement>("#notifications-enabled")!.checked).toBe(true);
  expect(menu.root.querySelector<HTMLInputElement>("#shot-feedback")!.checked).toBe(true);
});

it("saves the mirrored touch layout and restores it in the embedded controls panel", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "controls" });
  const mirror = menu.root.querySelector<HTMLInputElement>("#mirror-touch-controls")!;
  expect(mirror.checked).toBe(false);
  mirror.click();
  const saved = { ...DEFAULT_SETTINGS, ...menu.read() };
  expect(saved.mirrorTouchControls).toBe(true);
  const embedHost = document.createElement("div");
  menu.render(saved, [], { section: "controls", embedHost });
  expect(embedHost.querySelector<HTMLInputElement>("#mirror-touch-controls")!.checked).toBe(true);
});

it("defaults to Home and keeps a new simulation side across tabs", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], { section: "player" });
  const side = menu.root.querySelector<HTMLInputElement>("#player-side :checked")!;
  expect(side.value).toBe("home");
  menu.root.querySelector<HTMLInputElement>('#player-side [value="away"]')!.click();
  menu.root.querySelector<HTMLButtonElement>('[data-options-tab="controls"]')!.click();
  expect(menu.root.querySelector("#player-side")).toBeNull();
  expect(menu.read().simulationSide).toBe("away");
});

it("persists a custom menu title across settings tabs and restores the default when cleared",()=>{
  const menu = new SettingsMenu(document.createElement("div"));
  const store = new Map<string,string>();
  vi.stubGlobal("localStorage",{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)});
  const save = new SaveManager();
  try {
    menu.render(DEFAULT_SETTINGS,[],{section:"display"});
    const title = () => menu.root.querySelector<HTMLInputElement>("#menu-title")!;
    expect(menu.root.querySelector(".settings-section input")).toBe(title());
    expect(title().maxLength).toBe(36);
    title().value = "  Home   Park FC  ";
    menu.root.querySelector<HTMLButtonElement>('[data-options-tab="player"]')!.click();
    Object.assign(save.data.settings,menu.read());
    save.save();
    const loaded = new SaveManager().data.settings;
    expect(loaded.menuTitle).toBe("Home Park FC");
    menu.render(loaded,[],{section:"display"});
    expect(title().value).toBe("Home Park FC");
    title().value="  ";
    expect(menu.read().menuTitle).toBe("");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("shows detailed roofs by default and keeps the optional open bird's-eye framing",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"display"});
  const option=()=>menu.root.querySelector<HTMLInputElement>("#open-bird-view")!;
  expect(option().checked).toBe(false);
  option().click();
  expect(menu.read().openBirdView).toBe(true);
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"display"});
  expect(option().checked).toBe(true);
});

it("saves independent ring meters and restores the club colour when the override is cleared",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"display"});
  const field=(id:string)=>menu.root.querySelector<HTMLInputElement>("#"+id)!;
  expect(field("home-ring-color").disabled).toBe(true);
  field("home-ring-custom").checked=true;
  field("home-ring-custom").dispatchEvent(new Event("change"));
  expect(field("home-ring-color").disabled).toBe(false);
  field("home-ring-color").value="#de3810";
  field("ring-energy").click();
  const saved={...DEFAULT_SETTINGS,...menu.read()};
  expect(saved).toMatchObject({ringEnergy:false,ringPower:true,homeRingColor:"#de3810",awayRingColor:""});
  menu.render(saved,[],{section:"display"});
  expect(field("home-ring-color").value).toBe("#de3810");
  field("home-ring-custom").click();
  field("ring-power").click();
  expect(menu.read()).toMatchObject({ringEnergy:false,ringPower:false,homeRingColor:""});
});

it("starts both teams at 155% and preserves separately saved counter sizes",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"display"});
  const scale=(side:string)=>menu.root.querySelector<HTMLInputElement>("#"+side+"-portrait-scale")!;
  expect(scale("home").value).toBe("155");
  expect(scale("away").value).toBe("155");
  menu.render({...DEFAULT_SETTINGS,homePortraitScale:1,awayPortraitScale:1.8},[],{section:"display"});
  expect(menu.read()).toMatchObject({homePortraitScale:1,awayPortraitScale:1.8});
});

it("keeps team-wide rings independent of the HUD player and meter preferences",()=>{
  const menu=new SettingsMenu(document.createElement("div"),true);
  menu.render(DEFAULT_SETTINGS,[],{section:"display"});
  menu.root.querySelector<HTMLInputElement>("#away-all-rings")!.click();
  expect(menu.read()).toMatchObject({homeAllRings:false,awayAllRings:true,awayHudRing:false,ringEnergy:true,ringPower:true});
});

it("keeps the digital board switch alongside custom copy and lists Wide first",()=>{
  const menu = new SettingsMenu(document.createElement("div"));
  const boards = [{board:1,label:"HOME",color:"#dddddd"}];
  menu.render(DEFAULT_SETTINGS,boards,{section:"display"});
  const toggle = menu.root.querySelector<HTMLInputElement>("[data-ad-digital]")!;
  expect(toggle.checked).toBe(true);
  toggle.click();
  menu.root.querySelector<HTMLInputElement>("[data-ad-label]")!.value = "LOCAL CLUB";
  const saved = menu.readAds();
  expect(saved[0]).toMatchObject({digital:false,label:"LOCAL CLUB"});
  menu.render({...DEFAULT_SETTINGS,viewMode:"PLAYER"},saved,{section:"display"});
  expect(menu.root.querySelector<HTMLInputElement>("[data-ad-digital]")!.checked).toBe(false);
  const view = menu.root.querySelector<HTMLSelectElement>("#view")!;
  expect(view.options[0].value).toBe("WIDE");
  expect(view.value).toBe("PLAYER");
});

it("round trips local Versus without changing the simulator side",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"player"});
  const pick=(id:string)=>menu.root.querySelector<HTMLSelectElement>("#local-"+id)!;
  menu.root.querySelector<HTMLInputElement>('#local-count [value="2"]')!.click();
  pick("devices").value="shared";
  menu.root.querySelector<HTMLInputElement>('#local-side [value="away"]')!.click();
  pick("switch").value="role";
  expect(menu.read()).toMatchObject({local:{players:2,devices:"shared",firstSide:"away",secondSwitch:"role"},simulationSide:"home"});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"player"});
  expect(menu.root.querySelector<HTMLInputElement>("#local-side :checked")!.value).toBe("away");
  expect(pick("devices").value).toBe("shared");
});

it("saves co-op on the away team and clears it when returning to Versus or solo",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"player"});
  menu.root.querySelector<HTMLInputElement>('#local-count [value="coop"]')!.click();
  menu.root.querySelector<HTMLInputElement>('#local-side [value="away"]')!.click();
  expect(menu.read().local).toMatchObject({players:2,coop:true,firstSide:"away"});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"player"});
  expect(menu.root.querySelector<HTMLInputElement>("#local-count :checked")!.value).toBe("coop");
  menu.root.querySelector<HTMLInputElement>('#local-count [value="2"]')!.click();
  expect(menu.read().local).toMatchObject({players:2,coop:false});
  menu.root.querySelector<HTMLInputElement>('#local-count [value="1"]')!.click();
  expect(menu.read().local).toMatchObject({players:1,coop:false});
});

it("keeps the shared club font when changing teams rebuilds Display",()=>{
  const saved={...DEFAULT_SETTINGS};
  const menu=new SettingsMenu(document.createElement("div"));
  menu.onClubNameFontChange=font=>{saved.clubNameFont=font;};
  const host=document.createElement("div");
  const render=()=>{
    menu.render(saved,[],{section:"display",embedHost:host});
    return host.querySelector<HTMLSelectElement>("#club-name-font")!;
  };
  const select=render();
  select.value="spacegrotesk";
  select.dispatchEvent(new Event("change"));
  expect(saved.clubNameFont).toBe("spacegrotesk");
  expect(render().value).toBe("spacegrotesk");
  expect(document.documentElement.style.getPropertyValue("--club-name-font")).toContain("Space Grotesk");
});

it("offers the live teams side by side and escapes club names",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"player",liveFixture:{home:"Argyle",away:"A & B <United>",simulation:true}});
  const field=menu.root.querySelector("#player-side")!;
  expect(field.textContent).toContain("A & B <United>");
  expect(field.querySelectorAll("input[type=radio]")).toHaveLength(2);
  field.querySelectorAll("label")[1]!.click();
  expect(menu.read().simulationSide).toBe("away");
});

it("keeps selection colours separate from team rims and restores auto colour",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"display"});
  const input=(id:string)=>menu.root.querySelector<HTMLInputElement>("#"+id)!;
  input("selectionColor").value="#123456";
  input("selectionColor").dispatchEvent(new Event("input"));
  input("selectionColorP2-enabled").click();
  expect(menu.read()).toMatchObject({selectionColor:"#123456",selectionColorP2:"#ffb648",homeRingColor:"",awayRingColor:""});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"display"});
  input("selectionColor-enabled").click();
  expect(menu.read().selectionColor).toBe("");
});

it.each([false, true])("keeps Display edits across pages and teams (embedded %s)", (embedded) => {
  const menu = new SettingsMenu(document.createElement("div"));
  const host = embedded ? document.createElement("div") : menu.root;
  menu.render(DEFAULT_SETTINGS, [{board:1,label:"HOME",color:"#dddddd"}], {
    section: "display", embedHost: embedded ? host : undefined,
  });
  const click = (selector: string) => host.querySelector<HTMLElement>(selector)!.click();
  const page = (name: string) => {
    const panels = host.querySelectorAll<HTMLElement>("[data-display-panel]:not([hidden])");
    expect(panels).toHaveLength(1);
    expect(panels[0].dataset.displayPanel).toBe(name);
    expect(host.querySelector('[data-display-page][aria-pressed="true"]')?.getAttribute("data-display-page")).toBe(name);
  };
  page("View");
  click('[data-display-page="Markers"]');
  page("Markers");
  const scale = (side: string) => host.querySelector<HTMLInputElement>("#" + side + "-portrait-scale")!;
  expect(scale("home").closest("[hidden]")).toBeNull();
  scale("home").value = "125";
  scale("home").dispatchEvent(new Event("input", { bubbles:true }));
  expect(scale("home").parentElement!.querySelector(".settings-range-value")!.textContent).toBe("125%");
  click('[data-display-team="away"]');
  expect(scale("home").closest("[hidden]")).toBeTruthy();
  expect(scale("away").closest("[hidden]")).toBeNull();
  expect(scale("away").value).toBe("155");
  click('[data-display-page="Rings"]');
  page("Rings");
  expect(host.querySelector("#away-all-rings")!.closest("[hidden]")).toBeNull();
  click("#away-all-rings");
  for (const name of ["Style", "Boards"]) {
    click('[data-display-page="' + name + '"]');
    page(name);
  }
  host.querySelector<HTMLInputElement>("[data-ad-label]")!.value = "LOCAL CLUB";
  click('[data-options-tab="audio"]');
  click('[data-options-tab="display"]');
  page("Boards");
  expect(menu.readAds()[0].label).toBe("LOCAL CLUB");
  click('[data-display-page="Markers"]');
  expect(menu.read()).toMatchObject({homePortraitScale:1.25,awayPortraitScale:1.55,awayAllRings:true,homeAllRings:false});
});

it("keeps the active binding in view and stops listening when leaving Controls", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  const host = document.createElement("div");
  menu.render(DEFAULT_SETTINGS, [], {section:"controls", embedHost:host});
  const bind = host.querySelector<HTMLButtonElement>('[data-bind="pass"]')!;
  const press = (code:string) => window.dispatchEvent(new KeyboardEvent("keydown", {code,cancelable:true}));
  bind.click();
  expect(press("KeyF")).toBe(false);
  expect(bind.textContent).toContain("fullscreen");
  press("KeyJ");
  expect(menu.read().keyBindings?.pass).toBe("KeyJ");
  expect(host.contains(bind)).toBe(true);
  bind.click();
  host.querySelector<HTMLButtonElement>('[data-options-tab="match"]')!.click();
  expect(menu.isListening).toBe(false);
  expect(press("KeyK")).toBe(true);
  expect(menu.read().keyBindings?.pass).toBe("KeyJ");
  host.querySelector<HTMLButtonElement>('[data-options-tab="controls"]')!.click();
  host.querySelector<HTMLButtonElement>('[data-bind="shoot"]')!.click();
  menu.hide();
  expect(press("KeyL")).toBe(true);
});

it("opens the relevant gameplay options and retains edits to other modes", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render({...DEFAULT_SETTINGS,gameplayMode:"TABLE"}, [], {section:"gameplay"});
  const mode = menu.root.querySelector<HTMLSelectElement>("#gplay")!;
  const group = (name:string) => menu.root.querySelector<HTMLElement>(`[data-pane="${name}"]`)!;
  expect(group("Foosball").hidden).toBe(false);
  menu.root.querySelector<HTMLInputElement>("#table-first")!.value="7";
  mode.value="FLICK";
  mode.dispatchEvent(new Event("change"));
  expect(group("Foosball").hidden).toBe(true);
  expect(group("Flickball").hidden).toBe(false);
  expect(menu.read()).toMatchObject({gameplayMode:"FLICK",tableFirstTo:7});
});

it.each([false,true])("keeps compact settings pages independent of saved choices (embedded %s)",embedded=>{
  const menu=new SettingsMenu(document.createElement("div"));
  const host=embedded?document.createElement("div"):menu.root;
  document.body.append(host);
  onTestFinished(()=>{menu.hide();host.remove();});
  menu.render(DEFAULT_SETTINGS,[],{embedHost:embedded?host:undefined,section:"gameplay"});
  const click=(selector:string)=>host.querySelector<HTMLElement>(selector)!.click();
  const page=(name:string)=>click(`[data-page="${name}"]`);
  const active=()=>[...host.querySelectorAll<HTMLElement>("[data-pane]:not([hidden])")].map(p=>p.dataset.pane);
  page("Foosball");
  expect(active()).toEqual(["Foosball"]);
  expect(menu.read().gameplayMode).toBe(DEFAULT_SETTINGS.gameplayMode);
  click('[data-options-tab="player"]');
  expect(active()).toEqual(["Player 1"]);
  click('#local-count [value="2"]');
  expect(active()).toEqual(["Setup"]);
  page("Player 2");
  click("#local-manual");
  page("Player 1");
  expect(active()).toEqual(["Player 1"]);
  click('#local-count [value="coop"]');
  expect(host.querySelector("#local-side legend")!.textContent).toBe("Shared team");
  expect(menu.read().local?.secondManual).toBe(!DEFAULT_SETTINGS.local.secondManual);
  click('[data-options-tab="controls"]');
  const keys=[...host.querySelectorAll<HTMLElement>("[data-bind]")].map(b=>b.dataset.bind);
  expect(keys.sort()).toEqual(Object.keys(DEFAULT_KEY_BINDINGS).sort());
  for(const group of ["Attack","Move","Defend","View"]) {
    page(group);
    expect(active()).toEqual([group]);
    const rows=host.querySelectorAll("[data-pane]:not([hidden]) [data-bind]");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(8);
  }
  click('[data-bind="pause"]');
  page("Attack");
  expect(menu.isListening).toBe(false);
  expect(host.querySelector(".listening")).toBeNull();
});
