/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { SettingsMenu } from "./Settings";
import { DEFAULT_SETTINGS } from "../core/SaveManager";

it("saves extra match sounds separately from master audio",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"audio"});
  const toggle=menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!;
  expect(toggle.checked).toBe(false);
  toggle.click();
  expect(menu.read()).toMatchObject({extraMatchSounds:true,audioEnabled:true});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"audio"});
  expect(menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!.checked).toBe(true);
});

it("allows the shortcut strip to be disabled from Display", () => {
  const menu = new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS, [], { section: "display" });
  const shortcuts = menu.root.querySelector<HTMLInputElement>("#match-shortcuts")!;
  expect(shortcuts.checked).toBe(true);
  shortcuts.click();
  expect(menu.read().showMatchShortcuts).toBe(false);
});

it("omits the shortcut option on mobile without overwriting desktop preferences", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "display" });
  expect(menu.root.querySelector("#match-shortcuts")).toBeNull();
  expect(menu.read().showMatchShortcuts).toBeUndefined();
});

it("keeps the restart notification choice separate from shortcuts on mobile", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], { section: "display" });
  const notices = menu.root.querySelector<HTMLInputElement>("#restart-notifications")!;
  expect(notices.checked).toBe(true);
  notices.click();
  expect(menu.read().showRestartNotifications).toBe(false);
});

it("round-trips X and Y switching from mobile settings", () => {
  const menu = new SettingsMenu(document.createElement("div"), true);
  menu.render(DEFAULT_SETTINGS, [], {section:"controls"});
  const mode = menu.root.querySelector<HTMLSelectElement>("#switch-mode")!;
  expect(mode.value).toBe("nearest");
  mode.value = "role";
  expect(menu.read().switchMode).toBe("role");
  menu.render({...DEFAULT_SETTINGS,...menu.read()}, [], {section:"controls"});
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
  menu.render(DEFAULT_SETTINGS, [], { section: "controls" });
  const runs = () => menu.root.querySelector<HTMLInputElement>("#user-own-runs")!;
  expect(runs().checked).toBe(false);
  runs().click();
  expect(menu.read().userOwnRuns).toBe(true);
  menu.render({ ...DEFAULT_SETTINGS, ...menu.read() }, [], { section: "controls" });
  expect(runs().checked).toBe(true);
});
