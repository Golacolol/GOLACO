/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InputManager } from "./InputManager";
import { TouchControls } from "./TouchControls";
import { takesOverSimulation } from "./InputIntent";

describe("mobile match controls", () => {
  let manager: InputManager;
  let touch: TouchControls;
  let pad: HTMLElement;
  let pitch: HTMLElement;
  let actions: HTMLElement;
  const frame = (dt = 1/60) => manager.update(dt, touch);
  const key = (name: string) => touch.root.querySelector<HTMLElement>(`[data-action="${name}"]`)!;
  function pointer(el: HTMLElement, type: string, pointerId: number, clientX = 50, clientY = 50) {
    el.setPointerCapture = vi.fn();
    el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY }), { pointerId, pointerType: "touch" }));
  }
  beforeEach(() => {
    manager = new InputManager();
    pitch = document.createElement("canvas");
    touch = new TouchControls(document.body, pitch);
    touch.sync(true, false);
    pad = touch.root.querySelector(".touch-pad")!;
    actions = touch.root.querySelector(".touch-actions")!;
    vi.spyOn(pad.querySelector(".touch-ring")!, "getBoundingClientRect").mockReturnValue(new DOMRect(0,0,100,100));
  });
  it("labels SOCCER pass ranges and restores the standard Football controls",()=>{
    touch.sync(true,false,true,false,true,null,"play");
    expect(key("pass").textContent).toContain("Short");
    expect(key("forward").textContent).toContain("Long");
    pointer(key("forward"),"pointerdown",1);
    expect(frame(.4).passHeld).toBe(true);
    pointer(key("forward"),"pointerup",1);
    const pass=frame();
    expect(pass.passHold).toBeCloseTo(.4);
    expect(pass.loftedPass).toBe(true);
    expect(pass.pass).toBe(true);
    touch.sync(true,false,true,false,true,null,"duel");
    expect(key("pass").hidden).toBe(true);
    expect(key("shoot").hidden).toBe(false);
    touch.sync(true,false,true);
    expect(key("pass").textContent).toContain("Pass");
    expect(key("forward").textContent).toContain("Loft");
    expect(key("close").hidden).toBe(false);
  });
  afterEach(() => {
    touch.dispose();
    manager.dispose();
    vi.restoreAllMocks();
  });

  it("latches Close for one carrier, then sends one Dive and cancels on sprint or turnover",()=>{
    const player = {};
    touch.sync(true,false,true,false,true,player);
    const tap=()=>{
      pointer(key("close"),"pointerdown",2);
      pointer(key("close"),"pointerup",2);
      return frame();
    };
    expect(tap().jockey).toBe(true);
    expect(key("close").textContent).toBe("Dive");
    expect(frame().jockey).toBe(true);
    expect(tap().attemptDive).toBe(true);
    expect(frame().attemptDive).toBe(false);
    expect(key("close").textContent).toBe("Close");
    tap();
    pointer(pad,"pointerdown",1,100);
    expect(frame()).toMatchObject({sprint:true,jockey:false});
    pointer(pad,"pointerup",1);
    tap();
    touch.sync(true,false,true,false,true,{});
    expect(frame().jockey).toBe(false);
    tap();
    touch.sync(true,true,true);
    expect(key("close").textContent).toBe("Jockey");
    expect(tap().attemptDive).toBe(false);
  });

  it("pulls once on a Jockey tap, never on a hold, cancel or turnover",()=>{
    touch.sync(true,true,true);
    const keyDown=()=>pointer(key("close"),"pointerdown",2);
    const up=()=>pointer(key("close"),"pointerup",2);
    keyDown();
    expect(frame(.08).jockey).toBe(false);
    up();
    expect(frame()).toMatchObject({pull:true,jockey:false});
    expect(frame().pull).toBe(false);
    keyDown();
    expect(frame(.2)).toMatchObject({pull:false,jockey:true});
    up();
    expect(frame().pull).toBe(false);
    keyDown();
    pointer(key("close"),"pointercancel",2);
    expect(frame().pull).toBe(false);
    keyDown();
    touch.sync(true,false,true);
    up();
    expect(frame().pull).toBe(false);
  });

  it("advances a goal once with the pad hidden and skips only restart collection", () => {
    touch.setTapContext("goal");
    touch.sync(false, false);
    pointer(pitch, "pointerdown", 1);
    pointer(pitch, "pointerup", 1);
    expect(frame()).toMatchObject({ skip: true, pass: false, anyGameplay: false });
    expect(frame().skip).toBe(false);
    touch.tapGoalCard();
    expect(frame().skip).toBe(true);
    touch.setTapContext("collection");
    touch.sync(true, false, true, true);
    pointer(pitch, "pointerdown", 2);
    pointer(pitch, "pointerup", 2);
    expect(frame()).toMatchObject({ skipCollection: true, skip: false, pass: false, anyGameplay: false });
    expect(frame().skipCollection).toBe(false);
    pointer(pitch, "pointerdown", 3);
    touch.setTapContext(null);
    pointer(pitch, "pointerup", 3);
    expect(frame().skipCollection).toBe(false);
  });

  it("ignores drags and pinches during the celebration", () => {
    touch.setTapContext("goal");
    touch.sync(false, false);
    pointer(pitch, "pointerdown", 1);
    pointer(pitch, "pointermove", 1, 100);
    pointer(pitch, "pointerup", 1);
    expect(frame().skip).toBe(false);
    pointer(pitch, "pointerdown", 2);
    pointer(pitch, "pointerdown", 3);
    pointer(pitch, "pointerup", 2);
    pointer(pitch, "pointerup", 3);
    expect(frame().skip).toBe(false);
  });

  it("reserves F for fullscreen and moves chip and sliding celebration to N",()=>{
    const toggle=vi.spyOn(touch as unknown as {toggleFullscreen:()=>Promise<void>},"toggleFullscreen").mockResolvedValue();
    const press=(shiftKey:boolean,repeat=false)=>window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyF",shiftKey,repeat}));
    press(false);
    press(false,true);
    expect(toggle).toHaveBeenCalledOnce();
    expect(frame().chip).toBe(false);
    expect(frame().celebrateB).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyN"}));
    const input=frame();
    expect(input.chip).toBe(true);
    expect(input.celebrateB).toBe(true);
    touch.bindingKey=()=>true;
    press(true);
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("shares the fullscreen toggle between both tabletop HUDs and regular play",()=>{
    for (const name of ["table-hud","flick-hud"]) {
      const host=document.createElement("div");
      host.className=name;
      touch.mountFullscreen(undefined,host);
      const button=host.querySelector<HTMLButtonElement>(".touch-fullscreen")!;
      expect(button.getAttribute("aria-label")).toBe("Enter fullscreen");
      button.click();
      expect(host.querySelector<HTMLElement>(".fullscreen-hint")!.hidden).toBe(false);
    }
    touch.mountFullscreen();
    expect(touch.root.querySelectorAll(".touch-fullscreen")).toHaveLength(1);
  });

  it("resets fullscreen on match start and dims Pause and fullscreen independently", () => {
    vi.useFakeTimers();
    try {
      const title = document.createElement("h1");
      touch.mountFullscreen(title);
      expect(title.querySelector(".touch-fullscreen")).toBeNull();
      expect(title.getAttribute("role")).toBe("button");
      const full = touch.root.querySelector<HTMLElement>(".touch-fullscreen")!;
      const pause = key("pause");
      const dimmed = (el: HTMLElement) => el.classList.contains("dimmed");
      title.click();
      expect(title.querySelector<HTMLElement>(".fullscreen-hint")!.hidden).toBe(false);
      touch.mountFullscreen();
      expect(touch.root.contains(full)).toBe(true);
      expect(dimmed(full)).toBe(false);
      vi.advanceTimersByTime(2999);
      expect(dimmed(full)).toBe(false);
      vi.advanceTimersByTime(1);
      expect(dimmed(full)).toBe(true);
      pointer(full, "pointerdown", 1);
      expect(dimmed(full)).toBe(false);
      vi.advanceTimersByTime(177000);
      expect(dimmed(full)).toBe(true);
      expect(dimmed(pause)).toBe(true);
      pointer(pause, "pointerdown", 2);
      expect(frame().pause).toBe(true);
      expect(dimmed(pause)).toBe(false);
      touch.sync(false, false);
      vi.advanceTimersByTime(6000);
      touch.sync(true, false, true);
      pause.focus();
      vi.advanceTimersByTime(2999);
      expect(dimmed(pause)).toBe(false);
      vi.advanceTimersByTime(1);
      expect(dimmed(pause)).toBe(true);
      expect(dimmed(full)).toBe(true);
      full.click();
      vi.advanceTimersByTime(3000);
      expect(dimmed(full)).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("keeps Swap fixed and changes Y without triggering a kick on turnover", () => {
    touch.sync(true, false, true);
    const swap = key("switch"), cross = key("creative");
    expect(swap.textContent).toBe("Swap");
    expect(cross.textContent).toContain("Special");
    expect(cross.getAttribute("aria-label")).toContain("pass back");
    pointer(swap, "pointerdown", 1);
    expect(frame().switchPlayer).toBe(true);
    expect(frame().switchPlayer).toBe(false);
    pointer(swap, "pointerup", 1);
    touch.sync(true, true, true);
    expect(key("switch")).toBe(swap);
    expect(key("slide")).toBe(cross);
    expect(cross.textContent).toContain("Slide");
    pointer(cross, "pointerdown", 2);
    expect(frame(.2).tackle).toBe(true);
    expect(frame().tackle).toBe(false);
    touch.sync(true, false, true);
    pointer(cross, "pointerup", 2);
    expect(frame().shoot).toBe(false);
  });

  it("pinches on the pitch independently of gameplay and clears cancelled touches", () => {
    pointer(pad, "pointerdown", 1, 50);
    pointer(pitch, "pointerdown", 2, 100);
    pointer(pitch, "pointermove", 2, 150);
    expect(frame().zoomDelta).toBe(0);
    pointer(pitch, "pointerdown", 3, 250);
    pointer(pitch, "pointermove", 3, 300);
    const input = frame();
    expect(input.zoomDelta).toBeGreaterThan(0);
    expect(takesOverSimulation(input)).toBe(false);
    expect(frame().zoomDelta).toBe(0);
    pointer(pitch, "pointermove", 3, 240);
    expect(frame().zoomDelta).toBeLessThan(0);
    pointer(pitch, "pointercancel", 3);
    pointer(pitch, "pointermove", 2, 200);
    expect(frame().zoomDelta).toBe(0);
  });

  it("places a practice ball on a tap but never after a pinch", () => {
    const place = touch.onPitchTap = vi.fn();
    pointer(pitch, "pointerdown", 1);
    pointer(pitch, "pointerdown", 2, 150);
    pointer(pitch, "pointermove", 2, 200);
    pointer(pitch, "pointerup", 2, 200);
    pointer(pitch, "pointerup", 1);
    expect(place).not.toHaveBeenCalled();
    pointer(pitch, "pointerdown", 3);
    pointer(pitch, "pointerup", 3);
    expect(place).toHaveBeenCalledOnce();
  });

  it("refreshes the fullscreen icon after a slow transition and stays dim on pitch and pad touches", async () => {
    vi.useFakeTimers();
    const full = touch.root.querySelector<HTMLButtonElement>(".touch-fullscreen")!;
    const page = document.documentElement;
    const icon = () => full.querySelector("path")!.getAttribute("d");
    const initial = icon();
    const dim = () => full.classList.contains("dimmed");
    Object.defineProperty(page, "requestFullscreen", { configurable: true, value: vi.fn() });
    try {
      full.click();
      await Promise.resolve();
      vi.advanceTimersByTime(4000);
      expect(dim()).toBe(true);
      Object.defineProperty(document, "fullscreenElement", { configurable: true, value: page });
      document.dispatchEvent(new Event("fullscreenchange"));
      expect(dim()).toBe(false);
      expect(icon()).not.toBe(initial);
      expect(full.closest("[hidden]")).toBeNull();
      vi.advanceTimersByTime(3000);
      expect(dim()).toBe(true);
      pointer(pitch, "pointerdown", 1);
      pointer(pitch, "pointerup", 1);
      expect(dim()).toBe(true);
      frame(10);
      vi.advanceTimersByTime(3000);
      pointer(pad, "pointerdown", 2);
      expect(dim()).toBe(true);
      expect(frame().cycleView).toBe(false);
      pointer(pad, "pointerup", 2);
      pointer(full, "pointerdown", 3);
      expect(dim()).toBe(false);
      pointer(full, "pointerup", 3);
      vi.advanceTimersByTime(3000);
      Reflect.deleteProperty(document, "fullscreenElement");
      document.dispatchEvent(new Event("webkitfullscreenchange"));
      expect(dim()).toBe(false);
      expect(icon()).toBe(initial);
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
      Reflect.deleteProperty(page, "requestFullscreen");
      vi.useRealTimers();
    }
  });

  it("shows fullscreen in standalone and with all gamepad buttons off", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(display-mode: standalone)" }));
    try {
      const full = touch.root.querySelector<HTMLElement>(".touch-fullscreen")!;
      document.dispatchEvent(new Event("fullscreenchange"));
      touch.sync(true, false, false, true, false);
      expect(full.closest("[hidden]")).toBeNull();
      for (const el of [pad, actions, key("pause"), key("view")]) expect(el.hidden).toBe(true);
      touch.sync(false, false);
      expect(full.closest("[hidden]")).toBe(touch.root);
      touch.sync(true, false, true, true);
      expect(full.closest("[hidden]")).toBeNull();
      expect(key("pause").hidden).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it("toggles fullscreen with the pad off and tracks browser exits", () => {
    touch.sync(true, false, true, true);
    const button = touch.root.querySelector<HTMLButtonElement>(".touch-fullscreen")!;
    const enter = vi.fn(), exit = vi.fn();
    const page = document.documentElement;
    Object.defineProperty(page, "requestFullscreen", { configurable: true, value: enter });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exit });
    try {
      button.click();
      expect(enter).toHaveBeenCalledOnce();
      Object.defineProperty(document, "fullscreenElement", { configurable: true, value: page });
      document.dispatchEvent(new Event("fullscreenchange"));
      expect(button.getAttribute("aria-label")).toBe("Exit fullscreen");
      button.click();
      expect(exit).toHaveBeenCalledOnce();
      Reflect.deleteProperty(document, "fullscreenElement");
      document.dispatchEvent(new Event("fullscreenchange"));
      expect(button.getAttribute("aria-label")).toBe("Enter fullscreen");
    } finally {
      Reflect.deleteProperty(page, "requestFullscreen");
      Reflect.deleteProperty(document, "exitFullscreen");
      Reflect.deleteProperty(document, "fullscreenElement");
    }
  });

  it.each([true, false])("hides at ten seconds and wakes faintly on pitch taps, manual %s", manual => {
    touch.sync(true, false, manual);
    frame(3);
    frame(6.9);
    expect(touch.root.classList.contains("asleep")).toBe(false);
    frame(.11);
    expect(touch.root.classList.contains("asleep")).toBe(true);
    pointer(pitch, "pointerdown", 1);
    pointer(pitch, "pointerup", 1);
    expect(frame().anyGameplay).toBe(false);
    expect(touch.root.classList.contains("idle")).toBe(true);
    expect(touch.root.classList.contains("asleep")).toBe(false);
    expect(actions.hidden).toBe(true);
    frame(10);
    expect(touch.root.classList.contains("asleep")).toBe(true);
    pointer(pad, "pointerdown", 2, 100);
    expect(frame(12).moveX).toBe(1);
    expect(touch.root.classList.contains("asleep")).toBe(false);
    expect(actions.hidden).toBe(false);
  });

  it("dims View independently of joystick activity and wakes only View on a camera tap", () => {
    vi.useFakeTimers();
    try {
      touch.sync(false, false);
      touch.sync(true, false, true);
      const view = key("view");
      vi.advanceTimersByTime(3000);
      pointer(pad, "pointerdown", 1);
      expect(view.classList.contains("dimmed")).toBe(true);
      pointer(pad, "pointerup", 1);
      frame(10);
      expect(view.hidden).toBe(false);
      pointer(view, "pointerdown", 2);
      expect(frame().cycleView).toBe(true);
      pointer(view, "pointerup", 2);
      expect(view.classList.contains("dimmed")).toBe(false);
      expect(touch.root.classList.contains("asleep")).toBe(true);
      expect(actions.hidden).toBe(true);
      vi.advanceTimersByTime(3000);
      expect(view.classList.contains("dimmed")).toBe(true);
      touch.sync(true, false, true, true);
      expect(view.hidden).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("sleeps in team play across per-frame syncs and wakes on the first touch", () => {
    touch.sync(true,false,true);
    frame(3);
    expect(touch.root.classList.contains("idle")).toBe(true);
    pointer(pad,"pointerdown",1,100);
    expect(frame().moveX).toBe(1);
    expect(touch.root.classList.contains("idle")).toBe(false);
    pointer(pad,"pointerup",1);
    for (let i=0;i<200;i++) {
      touch.sync(true, i > 90, true);
      frame();
    }
    expect(actions.hidden).toBe(true);
    expect(pad.hidden).toBe(false);
    touch.sync(true,false,true);
    expect(actions.hidden).toBe(true);
    pointer(pad,"pointerdown",1);
    expect(actions.hidden).toBe(false);
    pointer(key("pass"),"pointerdown",2);
    expect(touch.root.classList.contains("idle")).toBe(false);
    expect(frame().passHeld).toBe(true);
  });

  it("keeps stick direction and button actions when mirrored on the right", () => {
    touch.setMirrored(true);
    touch.sync(true, false, true);
    expect(touch.root.classList.contains("mirrored")).toBe(true);
    vi.mocked(pad.querySelector(".touch-ring")!.getBoundingClientRect).mockReturnValue(new DOMRect(600,0,100,100));
    pointer(pad,"pointerdown",1,700);
    pointer(key("pass"),"pointerdown",2);
    expect(frame()).toMatchObject({moveX:1,passHeld:true});
    pointer(pad,"pointermove",1,600);
    expect(frame().moveX).toBe(-1);
    pointer(key("pass"),"pointerup",2);
    pointer(pad,"pointerup",1);
    touch.sync(false,false);
    touch.sync(true,true,true);
    expect(touch.root.classList.contains("mirrored")).toBe(true);
    touch.setMirrored(false);
    expect(touch.root.classList.contains("mirrored")).toBe(false);
  });

  it("waits for the last action finger even across possession changes", () => {
    touch.sync(true,true,true);
    const x = key("press"), circle = key("double");
    frame(2.9);
    pointer(x,"pointerdown",1);
    pointer(circle,"pointerdown",2);
    frame(4);
    pointer(x,"pointerup",1);
    touch.sync(true,false,true);
    expect(frame(11).passHeld).toBe(false);
    expect(actions.hidden).toBe(false);
    expect(pad.classList.contains("active")).toBe(true);
    pointer(circle,"pointercancel",2);
    frame(2.9);
    expect(actions.hidden).toBe(false);
    frame(.2);
    expect(actions.hidden).toBe(true);
    frame(7);
    expect(touch.root.classList.contains("asleep")).toBe(true);
  });

  it("keeps the celebration stick separate from a tap to skip", () => {
    touch.setTapContext("goal");
    touch.sync(true,false,true);
    pointer(pad,"pointerdown",1,100);
    expect(frame()).toMatchObject({moveX:1,skip:false});
    expect(actions.hidden).toBe(true);
    pointer(pad,"pointerup",1);
    expect(frame().skip).toBe(false);
    pointer(pitch,"pointerdown",2);
    pointer(pitch,"pointerup",2);
    expect(frame().skip).toBe(true);
    touch.setTapContext(null);
    touch.sync(true,false,true);
    expect(actions.hidden).toBe(false);
  });

  it("reveals actions on touch, normalises diagonals and returns watched games to idle", () => {
    expect(actions.hidden).toBe(true);
    pointer(pad, "pointerdown", 1);
    expect(actions.hidden).toBe(false);
    expect(takesOverSimulation(frame())).toBe(false);
    pointer(pad, "pointermove", 1, 68);
    expect(actions.hidden).toBe(false);
    const input = frame();
    expect(input.moveX).toBeGreaterThan(0);
    expect(input.moveX).toBeLessThan(1);
    expect(takesOverSimulation(input)).toBe(true);
    pointer(pad, "pointermove", 1, 100, 100);
    expect(frame().moveX).toBeCloseTo(Math.SQRT1_2);
    pointer(pad, "pointerup", 1);
    expect(frame(1).anyGameplay).toBe(false);
    expect(actions.hidden).toBe(false);
    frame(2);
    expect(actions.hidden).toBe(true);
  });

  it.each(["shoot","pass"] as const)("charges %s while steering, then releases only once", action => {
    pointer(pad,"pointerdown",1,100);
    pointer(key(action),"pointerdown",2);
    for (let i=0; i<30; i++) expect(frame()[action]).toBe(false);
    pointer(key(action),"pointerup",2);
    const input = frame();
    expect(input[action]).toBe(true);
    expect(input.moveX).toBe(1);
    expect(action === "shoot" ? input.shootHold : input.passHold).toBeCloseTo(.5);
    expect(frame()[action]).toBe(false);
  });

  it("preserves quick taps, cancels interrupted shots and clears on pause", () => {
    pointer(pad,"pointerdown",1,100);
    pointer(pad,"pointerup",1);
    pointer(key("creative"),"pointerdown",2);
    pointer(key("creative"),"pointerup",2);
    expect(frame().quickPass).toBe(-1);
    expect(frame().quickPass).toBe(0);
    pointer(key("shoot"),"pointerdown",3);
    expect(frame().shootHeld).toBe(true);
    pointer(key("shoot"),"pointercancel",3);
    expect(frame().shoot).toBe(false);
    expect(frame().shootHold).toBe(0);
    pointer(pad,"pointerdown",4,100);
    touch.sync(false, false);
    expect(frame().moveX).toBe(0);
    expect(actions.hidden).toBe(true);
  });

  it("holds Circle for a double press and never lofts the ball on a turnover", () => {
    touch.sync(true, true, true);
    const circle = key("double");
    expect(circle.textContent).toContain("Double");
    expect(circle.querySelector("b")?.textContent).toBe("○");
    expect(key("close").textContent).toBe("Jockey");
    pointer(circle, "pointerdown", 1);
    expect(frame()).toMatchObject({ doublePressHeld: true, passHeld: false, jockey: false });
    expect(frame(.3).doublePressHeld).toBe(true);
    pointer(circle, "pointerup", 1);
    expect(frame()).toMatchObject({ doublePressHeld: false, pass: false });
    pointer(circle, "pointerdown", 2);
    expect(frame().doublePressHeld).toBe(true);
    touch.sync(true, false, true);
    expect(key("forward")).toBe(circle);
    pointer(circle, "pointerup", 2);
    expect(frame()).toMatchObject({ doublePressHeld: false, pass: false, loftedPass: false });
  });

  it("does not turn a held defensive press into a pass after a turnover", () => {
    touch.sync(true, true);
    pointer(pad,"pointerdown",1,80);
    const press = key("press");
    pointer(press,"pointerdown",2);
    expect(frame(.2)).toMatchObject({passHeld:true, standingTackle:true});
    touch.sync(true, false);
    pointer(press,"pointerup",2);
    touch.sync(true, false);
    expect(frame().pass).toBe(false);
    expect(key("pass")).toBeTruthy();
  });

  it("reserves short defensive taps for selection and cancels lost touches", () => {
    touch.sync(true,true,true);
    for (const action of ["press","slide"]) {
      pointer(key(action),"pointerdown",1);
      expect(frame(.1)).toMatchObject({passHeld:false,tackle:false,switchPlayer:false});
      pointer(key(action),"pointerup",1);
      expect(frame()).toMatchObject({switchPlayer:true,switchDirection:action==="press"?-1:1,tackle:false,pass:false});
      pointer(key(action),"pointerdown",2);
      pointer(key(action),"pointercancel",2);
      expect(frame().switchPlayer).toBe(false);
    }
  });

  it("charges Triangle and keeps a short Y press out of the shot queue", () => {
    pointer(key("through"),"pointerdown",1);
    expect(frame(.6)).toMatchObject({passHeld:true,throughHeld:true,through:false,passHold:.6});
    pointer(key("through"),"pointerup",1);
    expect(frame()).toMatchObject({through:true,passHold:.6,pass:false});
    pointer(key("creative"),"pointerdown",2);
    expect(frame(.1)).toMatchObject({shootHeld:false,shootPressed:false});
    pointer(key("creative"),"pointerup",2);
    expect(frame()).toMatchObject({quickPass:-1,shoot:false});
  });

  it("charges lofts and creative shots until release", () => {
    pointer(key("forward"),"pointerdown",1);
    expect(frame(.75)).toMatchObject({passHeld:true,quickPass:0});
    pointer(key("forward"),"pointerup",1);
    expect(frame()).toMatchObject({pass:true,passHold:.75,loftedPass:true,quickPass:1});
    pointer(key("creative"),"pointerdown",2);
    expect(frame(.4)).toMatchObject({shootHeld:true,creativeShot:true});
    pointer(key("creative"),"pointerup",2);
    expect(frame()).toMatchObject({shoot:true,shootHold:.4,creativeShot:true});
    expect(frame().creativeShot).toBe(false);
  });

  it("sprints at the outer ring and eases off without losing direction", () => {
    pointer(pad,"pointerdown",1,84);
    expect(frame().sprint).toBe(false);
    pointer(pad,"pointermove",1,96);
    expect(frame().sprint).toBe(true);
    pointer(pad,"pointermove",1,89);
    expect(frame().sprint).toBe(true);
    pointer(pad,"pointermove",1,82);
    expect(frame().sprint).toBe(false);
    expect(frame().moveX).toBeGreaterThan(.8);
    pointer(pad,"pointercancel",1);
    expect(frame().moveX).toBe(0);
  });

  it("allows stationary play and keeps Pause reachable with the controls off", () => {
    touch.sync(true,false,true);
    frame(4);
    expect(actions.hidden).toBe(true);
    pointer(pad,"pointerdown",5);
    pointer(pad,"pointerup",5);
    expect(actions.hidden).toBe(false);
    expect(["shoot","forward","pass","through","creative"].map(k=>key(k).querySelector("b")?.textContent))
      .toEqual(["□","○","×","△","Y"]);
    const icons = actions.querySelectorAll("b svg");
    expect(icons).toHaveLength(5);
    for (const icon of icons) {
      expect(icon.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(icon.getAttribute("stroke-width")).toBe("2.5");
    }
    pointer(key("forward"),"pointerdown",2);
    expect(frame().quickPass).toBe(0);
    pointer(key("forward"),"pointerup",2);
    expect(frame()).toMatchObject({quickPass:1, loftedPass:true, pass:true});
    pointer(pad,"pointerdown",1,100);
    touch.sync(true,false,true,true);
    expect(frame().sprint).toBe(false);
    expect(frame().shouldersHeld).toBe(false);
    expect(actions.hidden && pad.hidden).toBe(true);
    expect(key("pause").closest("[hidden]")).toBeNull();
    pointer(key("pause"),"pointerdown",3);
    expect(frame().pause).toBe(true);
    touch.sync(true,false,true,false);
    expect(actions.hidden || pad.hidden).toBe(false);
  });

  it("charges the keeper while held and cancels actions across turnovers", () => {
    touch.sync(true,true,true);
    const triangle = key("keeper");
    expect(triangle.textContent).toContain("Rush");
    pointer(triangle,"pointerdown",2);
    expect(frame().keeperCharge).toBe(true);
    expect(frame().passHeld).toBe(false);
    pointer(triangle,"pointerup",2);
    expect(frame().keeperCharge).toBe(false);
    pointer(triangle,"pointerdown",3);
    touch.sync(true,false,true);
    expect(frame().keeperCharge).toBe(false);
    pointer(triangle,"pointerup",3);
    expect(frame().pass).toBe(false);
    pointer(triangle,"pointerdown",4);
    expect(frame().throughHeld).toBe(true);
    touch.sync(true,true,true);
    pointer(triangle,"pointerup",4);
    expect(frame()).toMatchObject({pass:false,through:false});
    expect(frame().keeperCharge).toBe(false);
  });
});
