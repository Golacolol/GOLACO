/** @vitest-environment jsdom */
import { SettingsMenu } from "./Settings";
import { DEFAULT_SETTINGS } from "../core/SaveManager";
import { it, expect } from "vitest";
import { kitMarkerHtml, portraitHtml, setPlayerImages } from "./Portrait";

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
  const bars = host.querySelector<HTMLSelectElement>("#match-bar-images")!;
  expect(bars.value).toBe("name");
  bars.value = "photo";
  host.querySelector<HTMLSelectElement>("#player-images")!.value = "name";
  host.querySelector<HTMLButtonElement>('[data-options-tab="audio"]')!.click();
  expect(menu.read().usePlayerImages).toBe(false);
  expect(menu.read().matchBarImages).toBe(true);
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{embedHost:host, section:"display"});
  expect(host.querySelector<HTMLSelectElement>("#player-images")!.value).toBe("name");
  expect(host.querySelector<HTMLSelectElement>("#match-bar-images")!.value).toBe("photo");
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
