/** @vitest-environment jsdom */
import clubs from "../../public/data/teams.json";
import records from "../../public/data/stadiums.json";
import { describe, expect, it, vi } from "vitest";
import { fitGameplayModeRow, fitMenuLabels, MainMenu, type MainMenuView } from "./MainMenu";
import type { FixtureRecord, StadiumRecord, TeamRecord } from "../data/schema";
import type { GameDatabase } from "../core/Database";

const team = (id: string, name: string, abbr: string): TeamRecord =>
  ({
    id,
    name,
    abbreviation: abbr,
    shortName: abbr,
    defaultStadiumId: "ground",
    primaryColor: "#007A3D",
    secondaryColor: "#FFFFFF",
    defaultKit: { primary: "#007A3D", secondary: "#FFFFFF", socks: "#007A3D" },
    teamType: "CURRENT_TEAM",
    league: "LEAGUE_ONE",
  }) as unknown as TeamRecord;

const stadium = (id: string, name: string): StadiumRecord =>
  ({ id, name, capacity: 18000 }) as unknown as StadiumRecord;

describe("MainMenu LEAGUE mode button", () => {
  function paint(showLeague: boolean, extra: TeamRecord[] = [], menuTitle?: string, allVenues=false): MainMenu {
    const home = team("home", "Home", "HOM");
    const away = team("away", "Away", "AWY");
    const ground = stadium("home_park", "Home Park");
    const fixture = {
      id: "f1",
      homeTeamId: home.id,
      awayTeamId: away.id,
      venueId: ground.id,
      competition: "League One",
      date: "2026-09-08",
      time: "15:00",
      played: false,
    } as FixtureRecord;
    const db = {
      fixtures: [fixture],
      stadiums: new Map([
        ["central_park_pitch",stadium("central_park_pitch","Central Park")],
        ["home_park",ground],
        ["san_siro",stadium("san_siro","San Siro")],
        ["wembley",stadium("wembley","Wembley")],
        ["stadio_olimpico",stadium("stadio_olimpico","Stadio Olimpico")],
        ["anfield",stadium("anfield","Anfield")],
        ["old_trafford",stadium("old_trafford","Old Trafford")],
        ["stadio_delle_alpi",stadium("stadio_delle_alpi","Stadio delle Alpi")],
        ["old_wembley",stadium("old_wembley","Old Wembley")],
        ...records.filter(r=>allVenues || extra.some(t=>t.defaultStadiumId===r.id)).map(r=>[r.id,r as StadiumRecord] as const),
      ]),
      teams: new Map([
        [home.id, home],
        [away.id, away],
        ...extra.map(t=>[t.id,t] as const),
      ]),
    } as unknown as GameDatabase;
    const host = document.createElement("div");
    const menu = new MainMenu(host);
    const view: MainMenuView = {
      menuTitle,
      timeOfDay: "EVENING",
      gameplayMode: "REAL",
      playMode: "REAL",
      showLeague,
      kickOffTime: "15:00",
      matchDuration: 600,
      kitChoice: "home",
    };
    menu.render(fixture, home, away, view, { team: home, homeGround: ground, matchGround: ground, teams: [home, away, ...extra] }, db);
    return menu;
  }

  it("renders the custom title as text and leaves the tab alone",()=>{
    const tab = document.title;
    const menu = paint(false,[],"Argyle & <City>");
    const title = menu.root.querySelector(".menu-hero h1 .title-line")!;
    menu.dispose();
    expect(title.textContent).toBe("Argyle & <City>");
    expect(title.childElementCount).toBe(0);
    expect(document.title).toBe(tab);
    const original = paint(false);
    expect(original.root.querySelector(".title-emoji")).not.toBeNull();
    original.dispose();
  });

  it("remeasures after fullscreen settles and carries the menu height into fixtures", () => {
    const viewport = Object.assign(new EventTarget(), { height: 320, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const menu = paint(false);
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(fn => frames.push(fn));
    const height = () => menu.root.style.getPropertyValue("--visible-menu-height");
    try {
      expect(height()).toBe("320px");
      menu.root.scrollTop = 24;
      document.dispatchEvent(new Event("fullscreenchange"));
      viewport.height = 392;
      frames.shift()!(0);
      frames.shift()!(16);
      expect(height()).toBe("392px");
      expect(menu.root.scrollTop).toBe(0);
      Object.defineProperty(menu.root.querySelector(".menu-list"), "offsetHeight", { value: 382 });
      menu.setPanel("league");
      menu.setPanel("fixtures");
      expect(menu.root.style.getPropertyValue("--original-menu-height")).toBe("382px");
      viewport.height = 320;
      viewport.dispatchEvent(new Event("resize"));
      expect(height()).toBe("320px");
    } finally {
      menu.dispose();
      raf.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  function touch(el: HTMLElement, type: string, clientY: number) {
    el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientY }), {
      pointerId: 1, pointerType: "touch", isPrimary: true,
    }));
  }

  it("rolls multiple notches, reverses live and loads only the released ground", () => {
    const menu = paint(false);
    const dial = menu.root.querySelector<HTMLElement>("[data-stadium-spin]")!;
    const change = vi.fn();
    menu.onVenue = change;
    touch(dial.querySelector("strong")!, "pointerdown", 120);
    touch(menu.root, "pointermove", 48);
    expect(dial.querySelector("strong")?.textContent).toBe("Stadio Olimpico");
    touch(menu.root, "pointermove", 72);
    expect(dial.querySelector("strong")?.textContent).toBe("Wembley");
    expect(change).not.toHaveBeenCalled();
    touch(menu.root, "pointerup", 72);
    dial.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith("wembley");
    touch(dial, "pointerdown", 90);
    touch(dial, "pointerup", 92);
    dial.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(change).toHaveBeenLastCalledWith("stadio_olimpico");
  });

  it("skips empty groups in both directions between Serie A and Classic",()=>{
    const italy={...team("milan","Milan","MIL"),league:"SERIE_A" as const};
    const classic={...team("verona","Verona","VER"),league:undefined,teamType:"HISTORIC_TEAM" as const};
    const menu=paint(false,[italy,classic]);
    try {
      menu.unlockTeamSelect();
      const step=(delta:number,group:string)=>{
        menu["stepLeague"](delta);
        expect(menu["teamGroup"]).toBe(group);
        expect(menu.root.querySelector("[data-league-spin]")?.textContent).not.toContain("Other Clubs");
      };
      step(1,"SERIE_A");
      step(1,"CLASSIC");
      step(-1,"SERIE_A");
    } finally {menu.dispose();}
  });

  it("previews the club result and competition while rolling the team and league dials",()=>{
    vi.useFakeTimers();
    const menu=paint(false,clubs.filter(c=>c.league) as TeamRecord[]);
    try {
      const result=()=>menu.root.querySelector<HTMLElement>(".score-line")!;
      const check=()=>{
        const name=menu.root.querySelector(".club-team")!.textContent!;
        expect(result().classList.contains("selected-club"),name+" "+result().textContent).toBe(true);
        expect(result().textContent).toContain(name);
      };
      menu.unlockTeamSelect();
      menu["stepTeam"](1);
      check();
      const league=result().dataset.league;
      menu["stepLeague"](-1);
      check();
      expect(result().dataset.league).not.toBe(league);
    } finally {menu.dispose();vi.useRealTimers();}
  });

  it("waits to commit the club when a finger pauses on the dial", () => {
    vi.useFakeTimers();
    const menu = paint(false, [team("alpha", "Alpha", "ALP")]);
    try {
      menu.lockTeamSelect();
      menu.unlockTeamSelect();
      const change = vi.fn();
      menu.onClubChange = change;
      const dial = menu.root.querySelector<HTMLElement>("[data-team-spin]")!;
      touch(dial, "pointerdown", 120);
      touch(menu.root, "pointermove", 96);
      const label=dial.querySelector("strong")!.textContent;
      expect(label).not.toBe("Home");
      expect(menu.root.querySelector(".club-team")?.textContent).toBe(label);
      vi.advanceTimersByTime(450);
      expect(change).not.toHaveBeenCalled();
      touch(menu.root, "pointerup", 96);
      vi.advanceTimersByTime(150);
      expect(change).toHaveBeenCalledTimes(1);
    } finally {
      menu.dispose();
      vi.useRealTimers();
    }
  });

  it("continues a roll across replaced kits and stops on cancellation", () => {
    const menu = paint(false);
    menu.unlockTeamSelect();
    const kit = () => menu.root.querySelector<HTMLElement>("[data-kit-spin]")!;
    const change = vi.fn();
    menu.onKitChange = change;
    touch(kit(), "pointerdown", 120);
    touch(menu.root, "pointermove", 96);
    expect(kit().dataset.kit).toBe("away");
    touch(menu.root, "pointermove", 72);
    expect(kit().dataset.kit).toBe("home");
    touch(menu.root, "pointercancel", 72);
    touch(menu.root, "pointermove", 48);
    expect(change).toHaveBeenCalledTimes(2);
  });

  it("rolls back from Home Park to Central Park and wraps the stadium dial",()=>{
    const menu=paint(false);
    const picker=menu.root.querySelector<HTMLElement>(".lighting-main + .lighting-stadium [data-stadium-spin]")!;
    const change=vi.fn();
    menu.onVenue=change;
    expect(picker.querySelector("strong")?.textContent).toBe("Home Park");
    picker.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp"}));
    expect(change).toHaveBeenCalledWith("central_park_pitch");
    for (const name of ["Central Park","Home Park","San Siro","Wembley","Stadio Olimpico","Anfield","Old Trafford","Stadio delle Alpi","Old Wembley","Central Park"]) {
      expect(picker.hasAttribute("title")).toBe(false);
      expect(picker.getAttribute("aria-label")).toBe("Stadium " + name);
      expect(picker.querySelector("strong")?.textContent).toBe(name);
      picker.click();
    }
    expect(change).toHaveBeenLastCalledWith(null);
  });

  it("cycles all 20 Premier League grounds once alongside the existing venues",()=>{
    const league=clubs.filter(t=>t.league==="PREMIER_LEAGUE") as TeamRecord[];
    const menu=paint(false,league);
    const dial=menu.root.querySelector<HTMLElement>("[data-stadium-spin]")!;
    const ids=new Set<string>();
    menu.onVenue=id=>{if(id) ids.add(id);};
    for(let i=0;i<27;i++) dial.click();
    expect(ids.size).toBe(26);
    expect(dial.getAttribute("aria-label")).toBe("Stadium Home Park");
    expect(league).toHaveLength(20);
    for(const team of league) expect(ids.has(team.defaultStadiumId)).toBe(true);
    menu.dispose();
  });

  it("includes every Championship and League One ground once with the correct club",()=>{
    const clubsIn=(id:string)=>clubs.filter(t=>t.league===id) as TeamRecord[];
    const second=clubsIn("CHAMPIONSHIP"), third=clubsIn("LEAGUE_ONE");
    expect(second).toHaveLength(24);
    expect(third).toHaveLength(24);
    expect(third.find(t=>t.id==="barnsley_current")?.defaultStadiumId).toBe("oakwell");
    const menu=paint(false,[...third,...second,...clubsIn("PREMIER_LEAGUE")]);
    const dial=menu.root.querySelector<HTMLElement>("[data-stadium-spin]")!;
    const seen:string[]=[];
    menu.onVenue=id=>seen.push(id??"home_park");
    for(let i=0;i<74;i++) dial.click();
    expect(new Set(seen).size).toBe(74);
    expect(seen.at(-1)).toBe("home_park");
    expect(seen.slice(25,49)).toEqual(second.map(t=>t.defaultStadiumId));
    for(const team of third) expect(seen).toContain(team.defaultStadiumId);
    menu.dispose();
  });

  it("cycles every distinct world and classic ground including Bickland Park",()=>{
    const menu=paint(false,clubs as TeamRecord[],undefined,true);
    const dial=menu.root.querySelector<HTMLElement>("[data-stadium-spin]")!;
    const seen:string[]=[];
    menu.onVenue=id=>seen.push(id??"home_park");
    const expected=records.map(r=>r.id).filter(id=>id!=="stadio_luigi_ferraris");
    for(const _ of expected) {
      dial.click();
      if(seen.at(-1)==="bickland_park") expect(dial.getAttribute("aria-label")).toBe("Stadium Bickland Park");
    }
    expect(seen.at(-1)).toBe("home_park");
    expect(seen.sort()).toEqual(expected.sort());
    menu.dispose();
  });

  it("offers 45 minutes total and full 45 minute halves", () => {
    const menu = paint(false);
    const change = vi.fn();
    menu.onHalf = change;
    const half = menu.root.querySelector<HTMLElement>("[data-half-spin]")!;
    for (let step = 0; step < 9; step++) half.click();
    expect(change).toHaveBeenCalledWith(2700);
    expect(change).toHaveBeenLastCalledWith(5400);
  });

  it("filters opponents by league and commits only the last club selected", () => {
    vi.useFakeTimers();
    try {
      const menu = paint(false, [
        { ...team("alpha", "Alpha", "ALP"), league: "LA_LIGA" },
        { ...team("beta", "Beta", "BET"), league: "LA_LIGA" },
      ]);
      menu.unlockTeamSelect();
      const change = vi.fn();
      menu.onOppositionChange = change;
      const league = menu.root.querySelector<HTMLElement>("[data-opposition-league]")!;
      const club = menu.root.querySelector<HTMLElement>("[data-opposition-spin]")!;
      league.click();
      expect(league.getAttribute("aria-label")).toMatch(/La Liga/i);
      for (const dial of [league, club]) {
        Object.defineProperty(dial, "clientWidth", { configurable: true, value: 80 });
      }
      fitMenuLabels(menu.root);
      for (const dial of [league, club]) {
        expect(dial.querySelector("strong")?.style.fontSize).toBe("");
      }
      club.click();
      vi.advanceTimersByTime(300);
      expect(change).toHaveBeenCalledTimes(1);
      expect(change).toHaveBeenCalledWith("beta");
      league.click();
      club.click();
      vi.advanceTimersByTime(300);
      expect(change).toHaveBeenLastCalledWith("away");
    } finally { vi.useRealTimers(); }
  });

  it("hides LEAGUE before the first Play Next Fixture", () => {
    const menu = paint(false);
    expect(menu.root.querySelector('[data-mode="LEAGUE"]')).toBeNull();
    expect(menu.root.querySelector('[data-mode="REAL"]')?.textContent).toBe("FOOTBALL");
    expect(menu.root.querySelector('[data-mode="ARCADE"]')?.textContent).toBe("SOCCER");
    expect(menu.root.querySelector('[data-mode="TABLE"]')?.textContent).toBe("FOOSBALL");
    expect(menu.root.querySelector('[data-mode="FLICK"]')?.textContent).toBe("FLICKBALL");
    expect(menu.root.querySelector('[data-mode="MITEAM"]')).toBeNull();
  });

  it("orders the five match dials and cycles the three football levels",()=>{
    const menu=paint(false);
    const change=vi.fn();
    menu.onLevel=change;
    expect([...menu.root.querySelectorAll(".lighting-fixture > div > span:first-child")].map(el=>el.textContent))
      .toEqual(["Length","Lighting","Stadium","Weather","Level"]);
    const level=menu.root.querySelector<HTMLElement>("[data-level-spin]")!;
    expect(level.querySelector("strong")?.textContent).toBe("Normal");
    for(const choice of ["HARD","EASY","NORMAL"]) {
      level.click();
      expect(change).toHaveBeenLastCalledWith(choice);
    }
    menu.dispose();
  });

  it("rolls weather and lighting together without offering sunshine at night",()=>{
    const menu=paint(false);
    const change=vi.fn();
    menu.onEnvironment=change;
    const light=menu.root.querySelector<HTMLElement>("[data-lighting-spin]")!;
    const weather=menu.root.querySelector<HTMLElement>("[data-weather-spin]")!;
    weather.click();
    expect(change).toHaveBeenLastCalledWith("EVENING","SUNNY");
    light.click();
    expect(change).toHaveBeenLastCalledWith("NIGHT","MILD");
    weather.click();
    expect(change).toHaveBeenLastCalledWith("NIGHT","FOGGY");
    weather.click();
    expect(change).toHaveBeenLastCalledWith("NIGHT","DRIZZLE");
    light.click();
    expect(change).toHaveBeenLastCalledWith("RANDOM","DRIZZLE");
    expect(light.querySelector("strong")?.textContent).toBe("Random");
    expect(weather.querySelector("strong")?.textContent).toBe("Drizzle");
    expect(light.getAttribute("aria-label")).toBe("Lighting Random");
    light.click();
    expect(change).toHaveBeenLastCalledWith("DAY","DRIZZLE");
    menu.dispose();
  });

  it("shows KIT dial after Team Select and Gameplay / Lighting section labels", () => {
    const menu = paint(false);
    expect(menu.root.querySelector("[data-kit-spin]")?.textContent).toMatch(/Home/);
    expect(menu.root.querySelector(".fixture-section-label")?.textContent).toBe("Gameplay");
    const labels = [...menu.root.querySelectorAll(".fixture-section-label")].map((el) => el.textContent);
    expect(labels).toEqual(["Gameplay", "Lighting", "Stadium", "Weather", "Level"]);
    expect(menu.root.querySelector(".lighting-length-label")?.textContent).toBe("Length");
    expect(menu.root.querySelector(".fixture-match [data-opposition-spin]")).toBeTruthy();
    expect(menu.root.querySelector("[data-lighting-spin] strong")?.textContent).toBe("Evening");
    expect(menu.root.querySelector("[data-weather-spin] strong")?.textContent).toBe("Forecast");
    expect(menu.root.querySelector(".lighting-fixture .lighting-length-group [data-half-spin]")).toBeTruthy();
    expect(menu.root.querySelector(".fixture-match [data-half-spin]")).toBeNull();
    expect(menu.root.querySelector(".fixture-teams-row [data-half-spin]")).toBeNull();
    const lightingKids = [...menu.root.querySelector(".lighting-fixture")!.children].map((el) => el.className);
    expect(lightingKids).toEqual(["lighting-length-group","lighting-main","lighting-stadium","lighting-weather","lighting-level"]);
    const lengthKids = [...menu.root.querySelector(".lighting-length-group")!.children].map((el) => el.className);
    expect(lengthKids[0]).toContain("lighting-length-label");
    expect(lengthKids[1]).toContain("lighting-half-slot");
    const mainKids = [...menu.root.querySelector(".lighting-main")!.children].map((el) => el.className);
    expect(mainKids[0]).toContain("fixture-section-label");
    expect(mainKids[1]).toContain("time-spin");
    const matchKids = [...menu.root.querySelector(".fixture-match")!.children];
    expect(matchKids[0]?.classList.contains("fixture-match-main")).toBe(true);
    expect(matchKids[1]?.classList.contains("fixture-match-dials")).toBe(true);
    const dialKids = [...menu.root.querySelector(".fixture-match-dials")!.children];
    expect(dialKids).toHaveLength(1);
    expect(dialKids[0]?.classList.contains("opposition-dial-field")).toBe(true);
    expect(menu.root.querySelector(".fixture-detail-row .meta")?.textContent).toContain("League One");
  });

  it("shows LEAGUE after career progress is unlocked", () => {
    const menu = paint(true);
    expect(menu.root.querySelector('[data-mode="LEAGUE"]')).toBeTruthy();
  });

  it("renders kick-off time fully and a countdown after the fixture teams", () => {
    const menu = paint(false);
    const meta = menu.root.querySelector(".fixture-match .meta");
    expect(meta?.textContent).toContain("15:00");
    const teams = menu.root.querySelector(".fixture-teams");
    const kick = menu.root.querySelector("[data-kick-count]");
    const block = menu.root.querySelector<HTMLElement>("[data-kick-block]");
    expect(teams?.querySelectorAll(".fixture-crest").length).toBe(2);
    expect(teams?.contains(kick)).toBe(true);
    expect(kick?.querySelector("[data-kick-unit]")).toBeTruthy();
    menu.setKickOffCountdown(45);
    expect(block?.hidden).toBe(false);
    expect(kick!.classList.contains("phase-seconds")).toBe(true);
    expect(kick!.querySelector("strong")?.textContent).toBe("45");
    expect(kick!.querySelector("[data-kick-unit]")?.textContent).toBe("S");
    menu.setKickOffCountdown(120);
    expect(kick!.querySelector("[data-kick-unit]")?.textContent).toBe("M");
    menu.setKickOffCountdown(7200);
    expect(kick!.querySelector("[data-kick-unit]")?.textContent).toBe("H");
    menu.setKickOffCountdown(48 * 3600);
    expect(kick!.classList.contains("phase-days")).toBe(true);
    expect(kick!.querySelector("[data-kick-unit]")?.textContent).toBe("D");
    menu.setKickOffCountdown(0);
    expect(block?.hidden).toBe(true);
  });

  it("colours stadium and club name with the club primary", () => {
    const menu = paint(false);
    const meta = menu.root.querySelector<HTMLElement>(".club-meta");
    expect(meta?.style.getPropertyValue("--club-primary").trim()).toBe("#007A3D");
    expect(menu.root.querySelector(".club-ground")?.textContent).toBe("Home Park");
    expect(menu.root.querySelector(".club-team")?.textContent).toBe("Home");
    expect(menu.root.querySelector(".club-line")?.textContent).toContain("Home Park");
    expect(menu.root.querySelector(".menu-badge")).toBeNull();
  });

  it("scales the club line and title to fit, and shrinks long Club dial names", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = `
      <div class="menu-hero-stack">
        <style>.menu-hero-stack h1 { font-size: 52px; }</style>
        <h1><span class="title-line">GOLAÇO<span class="title-emoji">⚽️</span>SOCCER</span></h1>
        <div class="club-meta">
          <div class="club-crest"></div>
          <span class="club-line"><span class="club-ground">Very Long Stadium Name</span><span class="club-sep">·</span><span class="club-team">Very Long United Football Club</span></span>
        </div>
      </div>
      <span class="time-spin team-spin" data-team-spin>
        <span class="spin-ghost">Prev</span>
        <strong>Current Extremely Long Team Name</strong>
        <span class="spin-ghost">Next</span>
      </span>
    `;
    const stack = host.querySelector<HTMLElement>(".menu-hero-stack")!;
    const h1 = host.querySelector<HTMLElement>("h1")!;
    const titleLine = host.querySelector<HTMLElement>(".title-line")!;
    const meta = host.querySelector<HTMLElement>(".club-meta")!;
    const crest = host.querySelector<HTMLElement>(".club-crest")!;
    const line = host.querySelector<HTMLElement>(".club-line")!;
    const spin = host.querySelector<HTMLElement>("[data-team-spin]")!;
    const strong = spin.querySelector<HTMLElement>("strong")!;
    Object.defineProperty(stack, "clientWidth", { configurable: true, get: () => 220 });
    Object.defineProperty(meta, "clientWidth", { configurable: true, get: () => 200 });
    Object.defineProperty(crest, "offsetWidth", { configurable: true, get: () => 52 });
    Object.defineProperty(spin, "clientWidth", { configurable: true, get: () => 140 });
    vi.spyOn(titleLine, "scrollWidth", "get").mockImplementation(() => {
      const px = parseFloat(h1.style.fontSize) || 52;
      return Math.max(100, 420 * (px / 52));
    });
    vi.spyOn(line, "scrollWidth", "get").mockImplementation(() => {
      const px = parseFloat(line.style.fontSize) || 16;
      return Math.max(120, 340 * (px / 16));
    });
    vi.spyOn(strong, "scrollWidth", "get").mockImplementation(() => {
      const px = parseFloat(strong.style.fontSize) || 15;
      return Math.max(80, 280 * (px / 15));
    });

    fitMenuLabels(host);

    expect(parseFloat(h1.style.fontSize)).toBeLessThan(52);
    expect(parseFloat(line.style.fontSize)).toBeLessThan(16);
    expect(line.style.textOverflow).toBe("clip");
    expect(parseFloat(strong.style.fontSize)).toBeLessThan(15);

    Object.defineProperty(stack, "clientWidth", { configurable: true, value: 480 });
    fitMenuLabels(host);
    expect(parseFloat(h1.style.letterSpacing)).toBeCloseTo(5);
    fitMenuLabels(host);
    expect(parseFloat(h1.style.letterSpacing)).toBeCloseTo(5);

    host.remove();
    vi.restoreAllMocks();
  });

  it("keeps the fifth gameplay mode inside a narrow phone column and restores it on rotation", () => {
    const menu = paint(true);
    const panel = menu.root.querySelector<HTMLElement>(".gameplay-fixture")!;
    const row = panel.querySelector<HTMLElement>(".tod-row")!;
    const league = row.querySelector<HTMLElement>('[data-mode="LEAGUE"]')!;
    let width = 250;
    Object.defineProperty(panel, "clientWidth", { get: () => width });
    Object.defineProperty(row, "scrollWidth", {
      get: () => (parseFloat(league.style.fontSize) || 13) * 25,
    });
    fitGameplayModeRow(menu.root);
    expect(row.scrollWidth).toBeLessThanOrEqual(width);
    width = 400;
    fitGameplayModeRow(menu.root);
    expect(parseFloat(league.style.fontSize)).toBe(13);
    menu.dispose();
  });

  it("brings the last item into view when navigation wraps on a short screen", () => {
    const menu = paint(false);
    const options = menu.root.querySelector<HTMLElement>('[data-id="settings"]')!;
    options.scrollIntoView = vi.fn();
    menu.move(-1);
    expect(menu.currentId()).toBe("settings");
    expect(options.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    menu.dispose();
  });

  it("refits Gameplay chips up from an undersize when the panel has room", () => {
    const host = document.createElement("div");
    host.innerHTML = `
      <div class="menu-fixture menu-fixture-labeled gameplay-fixture" style="width:420px;padding:8px 12px;box-sizing:border-box">
        <span class="meta fixture-section-label">Gameplay</span>
        <span class="tod-row">
          <button type="button" class="tod-opt" style="font-size:9px">FOOTBALL</button>
          <span class="vs">·</span>
          <button type="button" class="tod-opt" style="font-size:9px">SOCCER</button>
          <span class="vs">·</span>
          <button type="button" class="tod-opt" style="font-size:9px">FOOSBALL</button>
          <span class="vs">·</span>
          <button type="button" class="tod-opt" style="font-size:9px">FLICKBALL</button>
        </span>
      </div>`;
    document.body.appendChild(host);
    const panel = host.querySelector<HTMLElement>(".gameplay-fixture")!;
    const row = host.querySelector<HTMLElement>(".tod-row")!;
    const opt = host.querySelector<HTMLElement>(".tod-opt")!;
    Object.defineProperty(panel, "clientWidth", { configurable: true, get: () => 420 });
    // max-content measure: wide enough that 13px still fits the 396px content budget.
    vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => {
      const px = parseFloat(opt.style.fontSize) || 13;
      const w = 220 * (px / 13);
      return { width: w, height: 16, top: 0, left: 0, bottom: 16, right: w, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    Object.defineProperty(row, "scrollWidth", {
      configurable: true,
      get: () => {
        const px = parseFloat(opt.style.fontSize) || 13;
        return 220 * (px / 13);
      },
    });

    fitGameplayModeRow(host);
    expect(parseFloat(opt.style.fontSize)).toBeGreaterThanOrEqual(12.5);
    expect(parseFloat(opt.style.fontSize)).toBeLessThanOrEqual(13);

    host.remove();
    vi.restoreAllMocks();
  });

  it("places the title above club text and keeps Team + League dials", () => {
    const menu = paint(false);
    const hero = menu.root.querySelector(".menu-hero")!;
    const stack = hero.querySelector(".menu-hero-stack");
    const title = hero.querySelector("h1");
    const club = hero.querySelector(".club-wrap");
    const teamSelect = hero.querySelector(".team-select-fixture");
    const gameplay = [...hero.querySelectorAll(".menu-fixture")].find((el) =>
      el.querySelector(".fixture-section-label")?.textContent === "Gameplay",
    );
    expect(stack).toBeTruthy();
    expect(stack?.contains(title!)).toBe(true);
    expect(stack?.contains(club!)).toBe(true);
    expect(stack?.contains(teamSelect!)).toBe(true);
    expect(title?.textContent?.replace(/\s+/g, "").trim()).toBe("GOLAÇO⚽️SOCCER");
    expect(title?.querySelector(".title-emoji")?.textContent).toBe("⚽️");
    expect(title!.compareDocumentPosition(club!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(club!.compareDocumentPosition(teamSelect!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(gameplay).toBeTruthy();
    expect(teamSelect!.compareDocumentPosition(gameplay!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(menu.root.querySelector("[data-team-spin]")).toBeTruthy();
    expect(menu.root.querySelector("[data-league-spin]")).toBeTruthy();
    expect(menu.root.querySelector("[data-kit-spin]")).toBeTruthy();
    expect(menu.root.querySelector("[data-era-spin]")).toBeNull();
    expect(teamSelect?.querySelector(".meta")).toBeNull();
    const fields = [...teamSelect!.querySelectorAll(".team-dial-field")];
    expect(fields).toHaveLength(3);
    expect(fields[0]?.querySelector(".team-dial-label")?.textContent).toBe("League");
    expect(fields[1]?.querySelector(".team-dial-label")?.textContent).toBe("Club");
    expect(fields[2]?.querySelector(".team-dial-label")?.textContent).toBe("Kit");
    const dials = [...teamSelect!.querySelectorAll(".time-spin")];
    expect(dials[0]?.hasAttribute("data-league-spin")).toBe(true);
    expect(dials[1]?.hasAttribute("data-team-spin")).toBe(true);
  });

  it("locks team dials and drops pending club commits", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const menu = paint(false);
    let commits = 0;
    menu.onClubChange = () => {
      commits += 1;
    };
    menu.unlockTeamSelect();
    menu.lockTeamSelect();
    expect(menu.root.querySelector(".team-dials")?.classList.contains("team-dials-locked")).toBe(true);
    expect(
      menu.root.querySelector(".opposition-dial-field")?.classList.contains("team-dials-locked"),
    ).toBe(true);
    menu.root.querySelector<HTMLElement>("[data-team-spin]")?.click();
    menu.root.querySelector<HTMLElement>("[data-opposition-spin]")?.click();
    expect(commits).toBe(0);
    menu.hide();
    host.remove();
  });

  it("shows Classic Era date roll after Team, without nicknames on the dials", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const menu = new MainMenu(host);
    const chelsea0405 = {
      id: "classic_chelsea_2004_05",
      name: "Chelsea — 2004/05 Mourinho",
      abbreviation: "CHE",
      shortName: "Chelsea",
      defaultStadiumId: "stamford_bridge",
      primaryColor: "#034694",
      secondaryColor: "#fff",
      defaultKit: { shirt: "#034694", shorts: "#034694", socks: "#fff" },
      teamType: "HISTORIC_TEAM" as const,
      historicSeason: "2004/05",
    };
    const chelsea1112 = {
      ...chelsea0405,
      id: "classic_chelsea_2011_12",
      name: "Chelsea — 2011/12",
      historicSeason: "2011/12",
    };
    const ground = { id: "stamford_bridge", name: "Stamford Bridge", capacity: 40000, city: "London" };
    menu.render(
      {
        id: "f1",
        homeTeamId: chelsea0405.id,
        awayTeamId: "away",
        competition: "FRIENDLY",
        date: "2024-01-01",
        kickOffTime: "15:00",
        status: "SCHEDULED",
      } as never,
      chelsea0405 as never,
      { ...chelsea0405, id: "away", name: "Away" } as never,
      {
        timeOfDay: "EVENING",
        gameplayMode: "REAL",
        playMode: "REAL",
        showLeague: false,
        kickOffTime: "15:00",
        matchDuration: 600,
        kitChoice: "home",
      },
      {
        team: chelsea0405 as never,
        homeGround: ground as never,
        matchGround: ground as never,
        teams: [chelsea0405, chelsea1112] as never,
      },
      { teams: new Map([chelsea0405, chelsea1112].map(t => [t.id, t])) } as never,
    );

    const teamSelect = menu.root.querySelector(".team-select-fixture")!;
    expect(teamSelect.querySelector(".team-dials")?.classList.contains("has-era")).toBe(true);
    const fields = [...teamSelect.querySelectorAll(".team-dial-field")];
    expect(fields).toHaveLength(4);
    expect(fields[1]?.querySelector(".team-dial-label")?.textContent).toBe("Club");
    expect(fields[2]?.querySelector(".team-dial-label")?.textContent).toBe("Team");
    expect(fields[3]?.querySelector(".team-dial-label")?.textContent).toBe("Kit");
    expect(menu.root.querySelector("[data-team-spin] strong")?.textContent).toBe("Chelsea");
    expect(menu.root.querySelector("[data-era-spin] strong")?.textContent).toBe("04/05");
    expect(menu.root.querySelector("[data-kit-spin] strong")?.textContent).toBe("Home");
    expect(menu.root.querySelector("[data-team-spin]")?.textContent).not.toContain("Mourinho");
    expect(menu.root.querySelector("[data-era-spin]")?.textContent).not.toContain("Mourinho");
    // Full display name stays on the club line / Formation title source.
    expect(menu.root.querySelector(".club-team")?.textContent).toBe("Chelsea 04/05");

    menu.dispose();
    host.remove();
  });

  it("uses a single League Fixtures menu item and remembers the last tab", () => {
    const menu = paint(false);
    expect(menu.root.querySelector('[data-id="league"]')).toBeNull();
    expect(menu.root.querySelector('[data-id="fixtures"]')).toBeNull();
    expect(menu.root.querySelector('[data-id="league-fixtures"]')?.textContent).toContain("League Fixtures");
    expect(menu.root.querySelector('[data-id="predictions"]')?.textContent).toContain("Predictions");
    const ids = [...menu.root.querySelectorAll(".menu-item")].map((el) => el.getAttribute("data-id"));
    expect(ids.indexOf("miteam")).toBeGreaterThan(ids.indexOf("league-fixtures")!);
    expect(ids.indexOf("quick")).toBeGreaterThan(ids.indexOf("miteam")!);
    expect(ids.indexOf("spot")).toBeGreaterThan(ids.indexOf("quick")!);
    expect(ids.indexOf("predictions")).toBeGreaterThan(ids.indexOf("spot")!);
    expect(ids.indexOf("predictions")).toBeLessThan(ids.indexOf("database")!);

    menu.openLeagueFixtures("LEAGUE_ONE");
    menu.render(
      {
        id: "f1",
        homeTeamId: "home",
        awayTeamId: "away",
        venueId: "ground",
        competition: "League One",
        date: "2026-09-08",
        time: "15:00",
        played: false,
      } as FixtureRecord,
      team("home", "Home", "HOM"),
      team("away", "Away", "AWY"),
      {
        timeOfDay: "EVENING",
        gameplayMode: "REAL",
        playMode: "REAL",
        showLeague: false,
        kickOffTime: "15:00",
        matchDuration: 600,
        kitChoice: "home",
      },
      {
        team: team("home", "Home", "HOM"),
        homeGround: stadium("ground", "Home Park"),
        matchGround: stadium("ground", "Home Park"),
        teams: [team("home", "Home", "HOM"), team("away", "Away", "AWY")],
      },
      {
        fixtures: [],
        teams: new Map([
          ["home", team("home", "Home", "HOM")],
          ["away", team("away", "Away", "AWY")],
        ]),
      } as unknown as GameDatabase,
    );
    expect(menu.panel).toBe("league");
    expect(menu.root.querySelector('[data-lf="league"]')?.classList.contains("on")).toBe(true);
    expect(menu.root.querySelector('[data-lf="fixtures"]')?.classList.contains("on")).toBe(false);

    menu.setLeagueTab("PREMIER_LEAGUE");
    menu.setLeagueFixturesTab("fixtures");
    expect(menu.fixtureLeague).toBe("PREMIER_LEAGUE");

    menu.setLeagueFixturesTab("fixtures", "LEAGUE_ONE");
    expect(menu.leagueFixturesTab).toBe("fixtures");
    expect(menu.panel).toBe("fixtures");
    // Still Premier — currently viewed league, not club default.
    expect(menu.fixtureLeague).toBe("PREMIER_LEAGUE");

    menu.setPanel("menu", false);
    menu.openLeagueFixtures("LEAGUE_ONE");
    expect(menu.panel).toBe("fixtures");
  });

  it("opens Options as a menu panel with section buttons then an embed host", () => {
    const menu = paint(false);
    menu.openOptions();
    menu.render(
      {
        id: "f1",
        homeTeamId: "home",
        awayTeamId: "away",
        venueId: "ground",
        competition: "League One",
        date: "2026-09-08",
        time: "15:00",
        played: false,
      } as FixtureRecord,
      team("home", "Home", "HOM"),
      team("away", "Away", "AWY"),
      {
        timeOfDay: "EVENING",
        gameplayMode: "REAL",
        playMode: "REAL",
        showLeague: false,
        kickOffTime: "15:00",
        matchDuration: 600,
        kitChoice: "home",
      },
      {
        team: team("home", "Home", "HOM"),
        homeGround: stadium("ground", "Home Park"),
        matchGround: stadium("ground", "Home Park"),
        teams: [team("home", "Home", "HOM"), team("away", "Away", "AWY")],
      },
      {
        fixtures: [],
        teams: new Map([
          ["home", team("home", "Home", "HOM")],
          ["away", team("away", "Away", "AWY")],
        ]),
      } as unknown as GameDatabase,
    );
    expect(menu.panel).toBe("options");
    expect(menu.optionsSection).toBeNull();
    expect(menu.root.querySelector('[data-options-section="match"]')?.textContent).toContain("Match Settings");
    expect(menu.root.querySelectorAll("[data-options-section]").length).toBe(8);
    expect(menu.root.querySelector('[data-options-section="notifications"]')?.textContent).toContain("Notifications");

    menu.openOptionsSection("controls");
    menu.render(
      {
        id: "f1",
        homeTeamId: "home",
        awayTeamId: "away",
        venueId: "ground",
        competition: "League One",
        date: "2026-09-08",
        time: "15:00",
        played: false,
      } as FixtureRecord,
      team("home", "Home", "HOM"),
      team("away", "Away", "AWY"),
      {
        timeOfDay: "EVENING",
        gameplayMode: "REAL",
        playMode: "REAL",
        showLeague: false,
        kickOffTime: "15:00",
        matchDuration: 600,
        kitChoice: "home",
      },
      {
        team: team("home", "Home", "HOM"),
        homeGround: stadium("ground", "Home Park"),
        matchGround: stadium("ground", "Home Park"),
        teams: [team("home", "Home", "HOM"), team("away", "Away", "AWY")],
      },
      {
        fixtures: [],
        teams: new Map([
          ["home", team("home", "Home", "HOM")],
          ["away", team("away", "Away", "AWY")],
        ]),
      } as unknown as GameDatabase,
    );
    expect(menu.optionsSection).toBe("controls");
    expect(menu.root.querySelector("[data-options-embed]")).toBeTruthy();
    expect(menu.root.querySelector('[data-act="options-back"]')).toBeTruthy();
  });
});
