import type { TableMatchConfig } from "../football/table/TableSetup";
import type { FlickMatchConfig } from "../football/flick/FlickSetup";
import { fitGameTitle, setGameTitle } from "./GameTitle";
import type { Match } from "../football/Match";

export type PauseView = "root";

export interface PauseItem {
  action: string;
  label: string;
  id?: string;
  icon?: string;
  pressed?: boolean;
}

export class PauseMenu {
  readonly root: HTMLElement;
  private titleObserver?: ResizeObserver;
  selected = 0;
  view: PauseView = "root";
  items: PauseItem[] = [];
  menuTitle = "";
  note = "";
  audioEnabled = true;
  onscreenControls = false;
  notificationsEnabled = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "pause-menu";
    parent.appendChild(this.root);
    this.hide();
  }

  reset(): void {
    this.view = "root";
    this.selected = 0;
    this.note = "";
  }

  current(): PauseItem {
    return this.items[this.selected] ?? this.items[0] ?? { action: "resume", label: "Resume" };
  }

  render(match?: Match | null, flick?: FlickMatchConfig, table?: TableMatchConfig, soccer?: {walls:boolean}): void {
    this.root.hidden = false;
    this.items = this.buildItems(match ?? null);
    if (soccer) {
      this.items = [
        {action:"resume",label:"Resume"},
        {action:"formation",label:"Formation"},
        {action:"soccerWalls",label:"Walls " + (soccer.walls ? "On" : "Off")},
        {action:"onscreen",label:"Controls " + (this.onscreenControls ? "On" : "Off")},
        {action:"audio",label:"Audio " + (this.audioEnabled ? "On" : "Off")},
        {action:"soccerRestart",label:"Restart"},
        {action:"quit",label:"Quit to Menu"},
      ];
    }
    if (table) {
      this.items.push({action:"resetRods", label:"Reset 3s", pressed:table.resetRods,
        icon:'<path d="M4 12a8 8 0 1 1 2 5M4 6v6h6m2-5v5l3 2"/>'});
      this.items.push({action:"autoRod", label:"Auto rod", pressed:table.autoRod,
        icon:'<path d="M4 2v20M12 2v20M20 2v20M1 6h6m10 12h6"/><circle cx="12" cy="12" r="4"/>'});
    }
    if (flick) {
      this.items.push(
        { action: "walls", label: "Walls", pressed: flick.walls, icon: '<path d="M3 3v18M21 3v18M6 17l11-6-9-5m0 5V6h5"/>' },
        { action:"disallowWallGoals", label:"No wall goals", pressed:flick.disallowWallGoals,
          icon:'<path d="M3 3v18M7 18l12-6L8 5M3 3l18 18"/>' },
        { action: "guide", label: "Aim bar", pressed: flick.guide, icon: '<circle cx="5" cy="19" r="3"/><path d="M8 16 20 4m-9 0h9v9"/>' },
      );
    }
    if (this.selected >= this.items.length) this.selected = 0;
    const shortcuts = this.items.filter(item => item.icon);
    this.root.innerHTML = `
      <div class="pause-card">
        <div class="pause-brand" aria-label="GOLAÇO SOCCER">
          <span class="title-line"></span>
        </div>
        ${this.note ? `<p class="pause-note">${this.note}</p>` : ""}
        ${shortcuts.length ? `<div class="pause-quick ${flick || table ? "flick-quick" : ""}" role="group" aria-label="${flick ? "Flickball" : table ? "Foosball" : "Player"} settings">
          ${shortcuts.map(item => `<button type="button" class="pause-toggle" data-pause="${item.action}"
            aria-label="${item.label}" title="${item.label}" aria-pressed="${item.pressed}">
            <svg viewBox="0 0 24 24" aria-hidden="true">${item.icon}</svg>${flick || table ? `<span>${item.label} ${item.pressed ? "On" : "Off"}</span>` : ""}
          </button>`).join("")}
        </div>` : ""}
        ${this.items.filter(item => !item.icon)
          .map(
            (item, i) =>
              `<button type="button" class="menu-item ${i === this.selected ? "active" : ""}" data-pause="${item.action}" ${
                item.id ? `data-id="${item.id}"` : ""
              }>${item.label}</button>`,
          )
          .join("")}
      </div>
    `;
    const brand = this.root.querySelector<HTMLElement>(".pause-brand")!;
    setGameTitle(brand,this.menuTitle);
    const fit = () => fitGameTitle(brand);
    this.titleObserver?.disconnect();
    fit();
    if (typeof ResizeObserver !== "undefined") {
      this.titleObserver = new ResizeObserver(fit);
      this.titleObserver.observe(brand);
    }
    void document.fonts?.ready.then(() => { if (brand.isConnected) fit(); });
    this.highlight();
    this.root.querySelectorAll<HTMLButtonElement>("[data-pause]").forEach(btn => {
      btn.addEventListener("pointerenter", () => {
        this.selected = this.items.findIndex(item => item.action === btn.dataset.pause);
        this.highlight();
      });
    });
  }

  hide(): void {
    this.titleObserver?.disconnect();
    this.root.hidden = true;
  }

  move(d: number): void {
    if (!this.items.length) return;
    this.selected = (this.selected + d + this.items.length) % this.items.length;
    this.highlight();
  }

  private highlight(): void {
    const action = this.current().action;
    this.root.querySelectorAll<HTMLElement>("[data-pause]").forEach(btn =>
      btn.classList.toggle("active", btn.dataset.pause === action));
  }

  /** @returns true if a nested view was closed (always false now — root only). */
  back(): boolean {
    return false;
  }

  private buildItems(match: Match | null): PauseItem[] {
    this.note = "";

    const items: PauseItem[] = [
      { action: "resume", label: "Resume" },
      { action: "audio", label: this.audioEnabled ? "Audio: On" : "Audio: Off" },
      ...(match ? [
        { action: "notifications", label: `Notifications ${this.notificationsEnabled ? "On" : "Off"}` },
        { action: "onscreen", label: `Controls ${this.onscreenControls ? "On" : "Off"}` },
      ] : []),
      { action: "formation", label: "Formation" },
      { action: "settings", label: "Settings" },
      { action: "quit", label: "Quit to Menu" },
    ];
    // Append in navigation order so Resume stays the default and Up reaches the icons.
    if (match) items.push(
      { action: "userOwnRuns", label: "User Own Runs", pressed: !!match.userOwnRuns,
        icon: '<circle cx="15" cy="4" r="2"/><path d="m4 11 4-4 5 1 3 5h5M13 8l-3 6 5 3-1 5M10 14l-3 5H2"/>' },
      { action: "autoSubs", label: "Auto Subs", pressed: match.autoSubs !== false,
        icon: '<path d="M2 7h9l-3-3m3 3-3 3M22 17h-9l3 3m-3-3 3-3"/><circle cx="17" cy="5" r="2"/><path d="M13 12a4 4 0 0 1 8 0"/><circle cx="7" cy="14" r="2"/><path d="M3 21a4 4 0 0 1 8 0"/>' },
      { action: "manualSwap", label: "Manual Swap", pressed: !!match.manualSwap,
        icon: '<path d="M3 7h17m-5-5 5 5-5 5M21 17H4m5 5-5-5 5-5"/>' },
      { action: "showPassTargetHighlight", label: "Highlight pass target", pressed: !!match.showPassTargetHighlight,
        icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>' },
      { action: match.userSide === "away" ? "awayHudRing" : "homeHudRing", label: "Your team’s HUD player ring",
        pressed: !!(match.userSide === "away" ? match.awayHudRing : match.homeHudRing),
        icon: '<circle cx="12" cy="5" r="3"/><path d="M6 16v-2a6 5 0 0 1 12 0v2"/><ellipse cx="12" cy="18" rx="10" ry="3"/>' },
      { action: "groundCounters", label: "Player counters — names and numbers", pressed: !!(match.homeShowPortraits && match.awayShowPortraits),
        icon: '<circle cx="12" cy="12" r="10"/><path d="M9 7h6l-4 7m-3 3h8"/>' },
      { action: "replaysEnabled", label: "Goal replays", pressed: !!match.replaysEnabled,
        icon: '<path d="M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6"/><path d="M10 9v7l6-3.5Z"/>' },
      { action: "broadcastEnabled", label: "Broadcast", pressed: !!match.broadcastEnabled,
        icon: '<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3M7 9v4m5-6v8m5-6v4"/>' },
      { action: "ballGoldRing", label: "Gold ball ring", pressed: !!match.ballGoldRing,
        icon: '<circle cx="12" cy="9" r="7"/><path d="m12 6 3 2-1 3h-4L9 8zM12 6V2m-2 9-3 3m7-3 3 3M5 16c-8 3 0 6 7 6s15-3 7-6"/>' },
    );
    return items;
  }
}
