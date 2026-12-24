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
  const notifications = () => menu.root.querySelector('[data-pause="notifications"]');
  expect(notifications()?.textContent).toBe("Notifications Off");
  menu.notificationsEnabled = true;
  menu.onscreenControls = true;
  menu.render({} as Match);
  expect(toggle()?.textContent).toBe("Controls On");
  expect(notifications()?.textContent).toBe("Notifications On");
  menu.render(null);
  expect(toggle()).toBeNull();
});

it("remembers both explicit choices and leaves new saves on device defaults", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: values.get.bind(values), setItem: values.set.bind(values) });
  const save = new SaveManager();
  expect(save.data.settings.onscreenControls).toBeUndefined();
  expect(save.data.settings.notificationsEnabled).toBe(false);
  expect(save.data.settings.showShotFeedback).toBe(false);
  for (const enabled of [true, false]) {
    save.data.settings.notificationsEnabled = enabled;
    save.data.settings.showShotFeedback = !enabled;
    save.data.settings.showRestartNotifications = enabled;
    save.data.settings.onscreenControls = enabled;
    save.data.settings.showMatchShortcuts = !enabled;
    save.save();
    expect(new SaveManager().data.settings.notificationsEnabled).toBe(enabled);
    expect(new SaveManager().data.settings.showShotFeedback).toBe(!enabled);
    expect(new SaveManager().data.settings.showMatchShortcuts).toBe(!enabled);
    expect(new SaveManager().data.settings.showRestartNotifications).toBe(enabled);
    expect(new SaveManager().data.settings.onscreenControls).toBe(enabled);
  }
  vi.unstubAllGlobals();
});

it("combines shortcuts and notifications in one match-only row", () => {
  const menu = new PauseMenu(document.createElement("div"));
  menu.render({} as Match);
  expect(menu.root.querySelector('[data-pause="selection"]')).toBeNull();
  expect(menu.root.querySelectorAll('[data-pause="notifications"]')).toHaveLength(1);
  expect(menu.root.querySelector('[data-pause="details"], [data-pause="shortcuts"]')).toBeNull();
  menu.render(null);
  expect(menu.root.querySelector('[data-pause="notifications"]')).toBeNull();
});

it("puts match shortcuts above Resume without changing the default selection", () => {
  const menu = new PauseMenu(document.createElement("div"));
  menu.render({ userSide: "away", userOwnRuns: true, awayHudRing: true } as Match);
  const row = menu.root.querySelector(".pause-quick")!;
  expect(row.nextElementSibling?.getAttribute("data-pause")).toBe("resume");
  expect(menu.current().action).toBe("resume");
  expect(row.querySelectorAll("button svg")).toHaveLength(9);
  expect(row.querySelector('[data-pause="autoSubs"]')?.getAttribute("aria-pressed")).toBe("true");
  for (const key of ["manualSwap","replaysEnabled","broadcastEnabled"])
    expect(row.querySelector('[data-pause="'+key+'"]')?.getAttribute("aria-pressed")).toBe("false");
  expect(row.querySelector('[data-pause="groundCounters"]')?.getAttribute("aria-pressed")).toBe("false");
  expect(row.querySelector('[data-pause="userOwnRuns"]')?.getAttribute("aria-pressed")).toBe("true");
  expect(row.querySelector('[data-pause="awayHudRing"]')?.getAttribute("aria-pressed")).toBe("true");
  menu.move(-1);
  expect(menu.current().action).toBe("ballGoldRing");
  menu.render(null);
  expect(menu.root.querySelector(".pause-quick")).toBeNull();
});

it("keeps the custom pause title when the shortcuts redraw",()=>{
  const menu = new PauseMenu(document.createElement("div"));
  menu.menuTitle = "Cornish Football";
  menu.render(null);
  menu.render({} as Match);
  const brand = menu.root.querySelector(".pause-brand")!;
  expect(brand.getAttribute("aria-label")).toBe("Cornish Football");
  expect(brand.querySelector(".title-line")?.textContent).toBe("Cornish Football");
});
