/** @vitest-environment jsdom */
import { SettingsMenu } from "./Settings";
import { DEFAULT_SETTINGS, SaveManager } from "../core/SaveManager";
import { it, expect, vi } from "vitest";
import { applyImageSettings, playerImagesFor, teamBadgeHtml, fitPlayerCardTeamNames, kitMarkerHtml, portraitHtml, setPlayerImages } from "./Portrait";

it("uses name and number for both explicit and inferred PNGs without deleting assets", () => {
  const player = { id:"cooper", displayName:"M. Cooper", appearance:{portraitAsset:"/images/cooper.png"} };
  try {
    setPlayerImages(false);
    for (const html of [kitMarkerHtml(player,12),kitMarkerHtml({...player,appearance:{}},12),
      portraitHtml(player,12,"#007A3D",{badgeMode:"initials"})]) {
      expect(html).not.toContain("<img");
      expect(html).toContain("COOPER");
      expect(html).toContain(">12<");
    }
  } finally { setPlayerImages(true); }
  expect(kitMarkerHtml(player,12)).toContain("cooper.png");
});

it("keeps the selected marker mode when switching tabs before Save", () => {
  const parent = document.createElement("div");
  const menu = new SettingsMenu(parent);
  const host = document.createElement("div");
  menu.render(DEFAULT_SETTINGS, [], {embedHost:host, section:"display"});
  expect(host.querySelector("#match-bar-images")).toBeNull();
  host.querySelector<HTMLSelectElement>("#player-images")!.value = "name";
  host.querySelector<HTMLButtonElement>('[data-options-tab="audio"]')!.click();
  expect(menu.read().usePlayerImages).toBe(false);
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{embedHost:host, section:"display"});
  expect(host.querySelector<HTMLSelectElement>("#player-images")!.value).toBe("name");
  menu.hide();
});

it("sizes HUD surnames for the strip and expanded sheet independently of the pitch", () => {
  const player = {id:"short", displayName:"A. Gray", appearance:{portraitAsset:"/images/short.png"}};
  const host = document.createElement("div");
  for (const [className, size] of [["kit-marker-hud","7px"],["kit-marker-hud-sheet","10px"],["","16px"]]) {
    host.innerHTML = kitMarkerHtml(player, 7, {className,primaryColor:"#123456",textColor:"#ffffff"});
    expect(host.querySelector<HTMLElement>(".kit-marker-name")?.style.fontSize).toBe(size);
  }
});

it("fits the full club and season between the position and overall after opening", () => {
  const host = document.createElement("div");
  host.innerHTML = '<span class="player-card-team">Manchester United 98/99</span>';
  const label = host.firstElementChild as HTMLElement;
  let width = 0;
  Object.defineProperties(label, {
    clientWidth: { get: () => width },
    scrollWidth: { get: () => Math.ceil(parseFloat(label.style.fontSize) * 12) },
  });
  fitPlayerCardTeamNames(host);
  expect(label.style.fontSize).toBe("");
  width = 180;
  fitPlayerCardTeamNames(host);
  expect(label.scrollWidth).toBeLessThanOrEqual(width);
  expect(label.textContent).toBe("Manchester United 98/99");
  width = 104;
  fitPlayerCardTeamNames(host);
  expect(label.style.transform).toContain("scale(");
  width = 300;
  fitPlayerCardTeamNames(host);
  expect(label.style.transform).toBe("");
  expect(label.style.fontSize).toBe("24px");
});

it("saves independent team portraits and emblem counters across display tabs and reloads", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key:string) => storage.get(key) ?? null,
    setItem: (key:string, value:string) => storage.set(key, value),
  });
  const save = new SaveManager();
  const settings = save.data.settings;
  const club = { id:"other", badgeAsset:"/crest.png", primaryColor:"#ffffff", secondaryColor:"#ffffff", abbreviation:"OTH" };
  const menu = new SettingsMenu(document.createElement("div"));
  const host = document.createElement("div");
  try {
    applyImageSettings(settings);
    expect(playerImagesFor("argyle_fans_xi")).toBe(true);
    expect(playerImagesFor("other")).toBe(false);
    expect(teamBadgeHtml(club)).toContain("crest.png");

    settings.playerImagesByTeam = {argyle_fans_xi:false, other:true};
    menu.render(settings, [], {embedHost:host, section:"display"});
    expect(host.querySelector<HTMLSelectElement>("#player-images")!.value).toBe("custom");
    host.querySelector<HTMLInputElement>("#team-emblems")!.click();
    host.querySelector<HTMLButtonElement>('[data-options-tab="audio"]')!.click();
    Object.assign(settings,menu.read());
    save.save();
    applyImageSettings(new SaveManager().data.settings);
    expect(teamBadgeHtml(club)).not.toContain("<img");
    expect(teamBadgeHtml(club)).toContain("color:#111111");
    expect(playerImagesFor("argyle_fans_xi")).toBe(false);
    expect(playerImagesFor("other")).toBe(true);
    expect(playerImagesFor("third")).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    menu.hide();
    applyImageSettings({...DEFAULT_SETTINGS,usePlayerImages:true,playerImagesByTeam:{},useTeamEmblems:true});
  }
});
