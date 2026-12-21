/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { SaveManager } from "../core/SaveManager";
import type { Match } from "../football/Match";
import { PauseMenu } from "./PauseMenu";

describe("pause menu", () => {
  it("lists Formation instead of Substitutions", () => {
    const host = document.createElement("div");
    const menu = new PauseMenu(host);
    menu.render(null);
    expect(menu.root.querySelector(".pause-brand .title-line")?.textContent).toContain("⚽️");
    const labels = [...menu.root.querySelectorAll(".menu-item")].map((el) => el.textContent);
    expect(labels).toContain("Formation");
    expect(labels).not.toContain("Substitutions");
    expect(menu.items.some((i) => i.action === "formation")).toBe(true);
    menu.hide();
    host.remove();
  });
});

it("shows the current onscreen setting for football matches", () => {
  const menu = new PauseMenu(document.createElement("div"));
  const toggle = () => menu.root.querySelector('[data-pause="onscreen"]');
  menu.render({} as Match);
  expect(toggle()?.textContent).toBe("Controls Off");
  const shortcuts = () => menu.root.querySelector('[data-pause="shortcuts"]');
  expect(shortcuts()?.textContent).toBe("Shortcuts On");
  menu.showMatchShortcuts = false;
  menu.onscreenControls = true;
  menu.render({} as Match);
  expect(toggle()?.textContent).toBe("Controls On");
  expect(shortcuts()?.textContent).toBe("Shortcuts Off");
  menu.render(null);
  expect(toggle()).toBeNull();
});

it("remembers both explicit choices and leaves new saves on device defaults", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: values.get.bind(values), setItem: values.set.bind(values) });
  const save = new SaveManager();
  expect(save.data.settings.onscreenControls).toBeUndefined();
  for (const enabled of [true, false]) {
    save.data.settings.showRestartNotifications = enabled;
    save.data.settings.onscreenControls = enabled;
    save.data.settings.showMatchShortcuts = !enabled;
    save.save();
    expect(new SaveManager().data.settings.showMatchShortcuts).toBe(!enabled);
    expect(new SaveManager().data.settings.showRestartNotifications).toBe(enabled);
    expect(new SaveManager().data.settings.onscreenControls).toBe(enabled);
  }
  vi.unstubAllGlobals();
});

it("keeps Controls but omits Shortcuts on mobile", () => {
  const menu = new PauseMenu(document.createElement("div"), true);
  menu.render({} as Match);
  expect(menu.root.querySelector('[data-pause="selection"]')).toBeNull();
  expect(menu.root.querySelector('[data-pause="onscreen"]')).not.toBeNull();
  expect(menu.root.querySelector('[data-pause="notifications"]')?.textContent).toBe("Notifications On");
  menu.showRestartNotifications = false;
  menu.render({} as Match);
  expect(menu.root.querySelector('[data-pause="notifications"]')?.textContent).toBe("Notifications Off");
  expect(menu.root.querySelector('[data-pause="shortcuts"]')).toBeNull();
});
