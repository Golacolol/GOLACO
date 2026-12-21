/** @vitest-environment jsdom */
import { expect, it } from "vitest";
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
  const update = (el: HTMLElement, ann: SubAnnouncement | null) => hud["syncSubBanner"](el, ann);
  try {
    update(home, sub);
    update(away, { ...sub, side: "away", teamColor: "#007A3D" });
    expect(away.style.getPropertyValue("--sub-strip")).toBe("#007A3D");
    expect(home.querySelector(".on .name")?.textContent).toBe(sub.onName);
    expect(home.querySelector(".off .dir")?.textContent).toContain("OFF");
    const img = home.querySelector("img");
    expect(img).toBeTruthy();
    sub.age = 4.2;
    update(home, sub);
    expect(home.classList.contains("fade-out")).toBe(true);
    expect(home.querySelector("img")).toBe(img);
    setPlayerImages(false);
    update(home, sub);
    expect(home.querySelector("img")).toBeNull();
    expect(home.querySelector(".off .num")?.textContent).toBe("11");
    update(home, { ...sub, age: 0, onName: "C. Brown" });
    expect(home.classList.contains("fade-out")).toBe(false);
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
  const match = { [side]:{record:{primaryColor:"#112233",secondaryColor:"#ffffff"}},
    passMeterFor:()=>0 } as unknown as import("../Match").Match;
  const draw = () => hud["fillCard"](card,player,match,side==="away");
  try {
    setPlayerImages(false);
    draw();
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
    expect(badge.firstElementChild?.textContent).toBe("VAN DER SAR");
    expect(badge.lastElementChild?.textContent).toBe("12");
    expect(badge.style.color).toBe("rgb(255, 255, 255)");
    setPlayerImages(true);
    draw();
    expect(card.style.getPropertyValue("--hud-secondary")).toBe("#ffffff");
    expect(card.querySelector("img")?.getAttribute("src")).toContain("keeper.png");
    expect(card.querySelector<HTMLElement>(".portrait-badge-kit")?.hidden).toBe(true);
    setPlayerImages(false);
    draw();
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
  hud["updateDom"](match, false);
  expect(hud.root.querySelector(".hud-toast")?.textContent).toContain(mobile ? "TAP TO SKIP" : "SPACE TO SKIP");
  for (const power of [.2, .5, .8]) {
    match.shootCharge = power;
    hud["updateDom"](match, false);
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
  hud["updateDom"](match, false);
  expect(shown()?.dataset.team).toBe("ARG");
  hud["updateDom"](match, false, false);
  expect(shown()).toBeNull();
  match.cameraToastT = 0;
  hud["updateDom"](match, false, false);
  expect(shown()).toBeNull();
  hud["updateDom"](match, false, true);
  expect(shown()?.dataset.team).toBe("ARG");
  match.cameraToastT = 1;
  match.cameraToast = "LINE-UP UPDATED";
  hud["updateDom"](match, false, false);
  expect(shown()?.textContent).toBe("LINE-UP UPDATED");
});
