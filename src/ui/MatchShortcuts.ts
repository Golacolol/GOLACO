import { codeLabel, type BindAction, type KeyBindings } from "../football/controls/KeyBindings";

const keyboard: [BindAction, string][] = [
  ["shoot", "Shoot"], ["pass", "Pass"], ["chip", "Chip"],
  ["quickBack", "Back"], ["quickForward", "Forward"],
  ["sprint", "Sprint"], ["boost", "Speed burst"], ["keeperCharge", "Hold for keeper rush"],
];
const touch = [
  ["□", "Shoot"], ["×", "Pass / hold to press"], ["○", "Loft"], ["△", "Through / Rush"],
  ["Y", "Back / hold to chip or slide"], ["Tap X/Y", "Switch"], ["Stick edge", "Sprint"], ["Pinch", "Zoom"],
];

export function renderMatchShortcuts(banner: HTMLElement, bindings: KeyBindings, onscreen: boolean) {
  const entries = onscreen ? touch : keyboard.map(([action, label]) => [codeLabel(bindings[action]), label]);
  const legend = entries.map(([key, label]) => `${key} ${label}`).join(" · ");
  if (banner.getAttribute("aria-label") === legend) return;
  banner.setAttribute("role", "note");
  banner.setAttribute("aria-label", legend);
  banner.replaceChildren(...entries.map(([key, label]) => {
    const item = document.createElement("span");
    const cap = document.createElement("kbd");
    cap.textContent = key;
    item.append(cap, label);
    return item;
  }));
}
