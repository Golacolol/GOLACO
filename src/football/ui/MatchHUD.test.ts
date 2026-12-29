/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../core/SaveManager";
import { MatchHUD } from "./MatchHUD";
import { setPlayerImages } from "../../ui/Portrait";
import type { SubAnnouncement } from "../Substitution";

it("keeps both substitution cards stable during the fade and honours the PNG switch", () => {
  const hud = new MatchHUD(document.createElement("div"));
  const home = hud.root.querySelector<HTMLElement>('[data-sub="home"]')!;
  const away = hud.root.querySelector<HTMLElement>('[data-sub="away"]')!;
  const sub: SubAnnouncement = {
    side: "home", teamColor: "#ffffff", age: 0,
    offName: "A. Smith", offPortrait: "/smith.png", offNumber: 11,
    onName: "B. <West>", onPortrait: null, onNumber: 23,
  };
  const update = (el: HTMLElement, ann: SubAnnouncement | null) => hud["syncSubBanner"](el, el === home ? "home-club" : "away-club", ann);
  try {
    update(home, sub);
    update(away, { ...sub, side: "away", teamColor: "#007A3D" });
    expect(away.style.getPropertyValue("--sub-strip")).toBe("#007A3D");
    expect(home.querySelector(".on .name")?.textContent).toBe(sub.onName);
    expect(home.querySelector(".off .dir")?.textContent).toContain("OFF");
    const img = home.querySelector("img");
    expect(img).toBeTruthy();
    const closed = (el: HTMLElement) => Number(el.style.getPropertyValue("--sub-closed"));
    expect(closed(home)).toBe(1);
    expect(closed(away)).toBe(1);
    sub.age = .325;
    update(home, sub);
    expect(closed(home)).toBeCloseTo(.5);
    expect(closed(away)).toBe(1);
    sub.age = 2;
    update(home, sub);
    expect(closed(home)).toBe(0);
    sub.age = 4.5;
    update(home, sub);
    expect(home.classList.contains("fade-out")).toBe(true);
    expect(closed(home)).toBeCloseTo(.5);
    expect(home.querySelector("img")).toBe(img);
    setPlayerImages(false);
    update(home, sub);
    expect(home.querySelector("img")).toBeNull();
    expect(home.querySelector(".off .num")?.textContent).toBe("11");
    update(home, { ...sub, age: 0, onName: "C. Brown" });
    expect(home.classList.contains("fade-out")).toBe(false);
    expect(closed(home)).toBe(1);
    expect(home.querySelector(".on .name")?.textContent).toBe("C. Brown");
    update(home, null);
    expect(home.hidden).toBe(true);
    expect(away.hidden).toBe(false);
  } finally {
    setPlayerImages(true);
  }
});

it("keeps the same power track in place for idle, passing, shooting and losing possession", () => {
  const hud = new MatchHUD(document.createElement("div"));
  const card = hud.root.querySelector<HTMLElement>(".hud-home-card")!;
  const player = { id: "p1", side: "home", appearance: {}, name: "West", displayName: "West",
    energy: { percent: 75 }, shirtNumber: 9 } as import("../players/Player").Player;
  let pass = 0;
  const match = { home: { record: { primaryColor: "#008800" } }, possessing: player,
    shootCharge: 0, passMeterFor: () => pass } as unknown as import("../Match").Match;
  const draw = () => hud["fillCard"](card, player, match, false);
  draw();
  const meter = card.querySelector<HTMLElement>(".kick-power")!;
  const energy = card.querySelector<HTMLElement>(".energy")!;
  Object.assign(player.energy,{ sprintReserve:.1, capacity:.82, canSprint:false });
  draw();
  expect(energy.style.getPropertyValue("--stamina")).toBe("75%");
  expect(energy.style.getPropertyValue("--reserve")).toBe("10%");
  expect(energy.style.getPropertyValue("--capacity")).toBe("82%");
  expect(energy.dataset.effort).toBe("rest");
  Object.assign(player.energy,{ secondWind:true, effortRemaining:.65 });
  draw();
  expect(energy.dataset.effort).toBe("late");
  expect(energy.style.getPropertyValue("--reserve")).toBe("65%");
  expect(meter.hidden).toBe(false);
  expect(meter.dataset.kind).toBe("idle");
  pass = .53;
  draw();
  expect(meter.dataset.kind).toBe("pass");
  expect(meter.style.getPropertyValue("--power")).toBe("53%");
  pass = 0;
  match.shootCharge = .5;
  draw();
  expect(meter.classList.contains("hot")).toBe(false);
  match.shootCharge = .501;
  draw();
  expect(meter.classList.contains("hot")).toBe(true);
  expect(meter.getAttribute("aria-valuenow")).toBe("51");
  match.shootCharge = .93;
  draw();
  expect(meter.classList.contains("hot")).toBe(true);
  match.possessing = null;
  draw();
  expect(card.querySelector(".kick-power")).toBe(meter);
  expect(meter.getAttribute("aria-valuenow")).toBe("0");
  expect(meter.hidden).toBe(false);
});

it.each(["home","away"] as const)("uses the formation shirt layout in the %s bar when photos are disabled", side => {
  const hud = new MatchHUD(document.createElement("div"));
  const card = hud.root.querySelector<HTMLElement>(`.hud-card[data-kind="${side}"]`)!;
  const player = { id:"keeper", side, position:"GK", displayName:"E. van der Sar",
    appearance:{portraitAsset:"/keeper.png"}, shirtNumber:12, energy:{percent:90} } as import("../players/Player").Player;
  const match = { [side]:{record:{abbreviation:"JUV",primaryColor:"#112233",secondaryColor:"#ffffff"}},
    passMeterFor:()=>0 } as unknown as import("../Match").Match;
  const draw = () => hud["fillCard"](card,player,match,side==="away");
  try {
    setPlayerImages(false);
    draw();
    expect(card.textContent).not.toContain("JUV");
    expect(card.querySelector("img")).toBeNull();
    player.yellowCards = 1;
    draw();
    expect(card.classList.contains("booked")).toBe(true);
    expect(card.textContent).not.toContain("YELLOW");
    player.yellowCards = 0;
    draw();
    expect(card.classList.contains("booked")).toBe(false);
    const badge = card.querySelector<HTMLElement>(".portrait-badge-kit")!;
    expect(badge.style.backgroundColor).toBe("rgb(17, 34, 51)");
    const kit = badge.querySelector("svg.roster-kit")!;
    expect(kit.getAttribute("viewBox")).toBe("0 0 100 100");
    expect(kit.firstElementChild?.textContent).toBe("VAN DER SAR");
    expect(kit.lastElementChild?.textContent).toBe("12");
    expect(Number(kit.firstElementChild?.getAttribute("y"))).toBeLessThan(Number(kit.lastElementChild?.getAttribute("y")));
    expect(badge.style.color).toBe("rgb(255, 255, 255)");
    setPlayerImages(true);
    draw();
    expect(card.style.getPropertyValue("--hud-secondary")).toBe("#ffffff");
    expect(card.querySelector("img")?.getAttribute("src")).toContain("keeper.png");
    expect(card.querySelector<HTMLElement>(".portrait-badge-kit")?.hidden).toBe(true);
    setPlayerImages(false);
    draw();
    expect(card.textContent).not.toContain("JUV");
    expect(card.querySelector("img")).toBeNull();
  } finally { setPlayerImages(true); }
});

it.each([true, false])("shows the floating shot panel only on desktop, mobile=%s", mobile => {
  const hud = new MatchHUD(document.createElement("div"), true, mobile);
  const team = { record: { abbreviation: "ARG" } };
  const match = {
    home: team, away: team, clock: { display: () => "10:00" },
    ball: { x: 0, z: 0 }, allPlayers: () => [], subAnnouncements: [],
    cameraToast: "GOAL KICK · SPACE TO SKIP", cameraToastT: 1,
    state: "GOAL_KICK", shootCharge: 0, shotTarget: { x: 1, y: 1 },
  } as unknown as import("../Match").Match;
  const on = { ...DEFAULT_SETTINGS, notificationsEnabled: true, showShotFeedback: true };
  hud["updateDom"](match, false, on);
  expect(hud.root.querySelector(".hud-toast")?.textContent).toContain(mobile ? "TAP TO SKIP" : "SPACE TO SKIP");
  for (const power of [.2, .5, .8]) {
    match.shootCharge = power;
    for (const options of [DEFAULT_SETTINGS, { ...on, notificationsEnabled: false }, { ...on, showShotFeedback: false }]) {
      hud["updateDom"](match, false, options);
      expect(hud.root.querySelector<HTMLElement>(".hud-shot")!.hidden).toBe(true);
    }
    hud["updateDom"](match, false, on);
    expect(hud.root.querySelector<HTMLElement>(".hud-shot")!.hidden).toBe(mobile);
    if (mobile) {
      expect(hud.root.querySelector<HTMLElement>(".hud-toast")!.hidden).toBe(true);
      expect(hud.root.querySelector<HTMLElement>(".hud-auto")!.hidden).toBe(true);
    }
  }
});

it.each(["CORNER", "PENALTY", "FREE_KICK", "GOAL_KICK", "THROW_IN"])("switches off both %s notices while retaining tactical feedback", state => {
  const hud = new MatchHUD(document.createElement("div"), true);
  const team = { record: { abbreviation: "ARG", primaryColor: "#005533", secondaryColor: "#fff" } };
  const match = {
    home: team, away: team, clock: { display: () => "12:00" }, restartSide: "home",
    ball: { x: 0, z: 0 }, allPlayers: () => [], subAnnouncements: [],
    cameraToast: state.replace("_", state === "THROW_IN" ? "-" : " "), cameraToastT: 1, state,
  } as unknown as import("../Match").Match;
  const shown = () => hud.root.querySelector<HTMLElement>(".hud-auto:not([hidden])");
  const on = { ...DEFAULT_SETTINGS, notificationsEnabled: true };
  const off = { ...on, showRestartNotifications: false };
  hud["updateDom"](match, false, on);
  expect(shown()?.dataset.team).toBe("ARG");
  hud["updateDom"](match, false, off);
  expect(shown()).toBeNull();
  match.cameraToastT = 0;
  hud["updateDom"](match, false, off);
  expect(shown()).toBeNull();
  hud["updateDom"](match, false, on);
  expect(shown()?.dataset.team).toBe("ARG");
  match.cameraToastT = 1;
  match.cameraToast = "LINE-UP UPDATED";
  hud["updateDom"](match, false, off);
  expect(shown()?.textContent).toBe("LINE-UP UPDATED");
  hud["updateDom"](match, false, { ...off, showTacticalNotifications: false });
  expect(shown()).toBeNull();
  hud["updateDom"](match, false, DEFAULT_SETTINGS);
  expect(shown()).toBeNull();
});

it("clears both active substitution banners when muted and respects their own switch", () => {
  const hud = new MatchHUD(document.createElement("div"), true);
  const team = { record: { abbreviation: "ARG" } };
  const match = {
    home: team, away: team, clock: { display: () => "61:00" }, state: "PLAYING",
    ball: { x: 0, z: 0 }, allPlayers: () => [], cameraToast: "", cameraToastT: 0,
    subAnnouncements: ["home", "away"].map(side => ({
      side, teamColor: "#114433", age: 1, offName: "Off", offNumber: 10, onName: "On", onNumber: 12,
    })),
  } as unknown as import("../Match").Match;
  const visible = () => hud.root.querySelectorAll(".hud-sub:not([hidden])").length;
  const enabled = { ...DEFAULT_SETTINGS, notificationsEnabled: true };
  hud["updateDom"](match, false, enabled);
  expect(visible()).toBe(2);
  hud["updateDom"](match, false, DEFAULT_SETTINGS);
  expect(visible()).toBe(0);
  hud["updateDom"](match, false, { ...enabled, showSubNotifications: false });
  expect(visible()).toBe(0);
});

it("follows each HUD border width on rotation and disconnects on disposal",()=>{
  let resize!: ResizeObserverCallback;
  const disconnect = vi.fn();
  vi.stubGlobal("ResizeObserver",class {
    constructor(cb:ResizeObserverCallback){ resize = cb; }
    observe() {}
    disconnect = disconnect;
  });
  const hud = new MatchHUD(document.body);
  try {
    for (const side of ["home","away"]) {
      const sheet = hud.root.querySelector<HTMLElement>(`[data-sheet="${side}"]`)!;
      sheet.style.setProperty("--hud-sheet-width","280px");
      const target = hud.root.querySelector(`[data-kind="${side}"]`)!;
      for (const width of [218.4,176.4,140]) {
        resize([{target,borderBoxSize:[{inlineSize:width}]} as unknown as ResizeObserverEntry], {} as ResizeObserver);
        expect(Number(sheet.style.scale)*280).toBeCloseTo(width);
      }
    }
  } finally { hud.dispose(); vi.unstubAllGlobals(); }
  expect(disconnect).toHaveBeenCalledOnce();
});
