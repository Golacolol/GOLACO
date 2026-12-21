/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { DEFAULT_KEY_BINDINGS } from "../football/controls/KeyBindings";
import { renderMatchShortcuts } from "./MatchShortcuts";

it("shows current keyboard or touch shortcuts without a takeover prompt", () => {
  const banner = document.createElement("div");
  const keys = () => Array.from(banner.querySelectorAll("kbd"), key => key.textContent);
  renderMatchShortcuts(banner, DEFAULT_KEY_BINDINGS, false);
  expect(keys()).toEqual(["X","Space","N","J","K","E","R","Y"]);
  expect(banner.textContent).not.toMatch(/move to play/i);
  renderMatchShortcuts(banner, {...DEFAULT_KEY_BINDINGS, chip:"KeyL",keeperCharge:"KeyM"},false);
  expect(keys()).toContain("L");
  expect(banner.getAttribute("aria-label")).toContain("M Hold for keeper");
  renderMatchShortcuts(banner, DEFAULT_KEY_BINDINGS, true);
  expect(keys()).toEqual(["□","×","○","△","Y","Tap X/Y","Stick edge","Pinch"]);
});
