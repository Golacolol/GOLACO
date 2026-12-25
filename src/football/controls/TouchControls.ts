import type { InputIntent } from "./InputIntent";

type Action = "creative" | "pass" | "shoot" | "through" | "forward" | "keeper" | "close" |
  "back" | "switch" | "slide" | "press" | "double" | "support" | "pause" | "view";
const attack: Action[] = ["shoot", "forward", "pass", "through", "creative", "switch", "close"];
const defend: (Action | undefined)[] = ["support", "double", "press", "keeper", "slide", "switch", "close"];
// Shared optical bounds avoid font-dependent glyph sizes on Android and iOS.
const symbols = [
  ["□", '<rect x="4" y="4" width="16" height="16" rx="1"/>'],
  ["○", '<circle cx="12" cy="12" r="9"/>'],
  ["×", '<path d="M4 4L20 20M20 4L4 20"/>'],
  ["△", '<path d="M12 3L22 20H2Z"/>'],
  ["Y", '<path d="M4 4L12 13L20 4M12 13V21"/>'],
].map(([label, shape]) => `<b aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><title>${label}</title>${shape}</svg></b>`);
const kicks: Action[] = ["shoot", "creative", "pass", "forward", "through"];
const holdThreshold = .18;
const labels = { through: "Through", forward: "Loft", shoot: "Shoot", pass: "Pass", creative: "Back",
  switch: "Swap", support: "Help", double: "Double", slide: "Slide", keeper: "Rush" };

/** Independent captured pointers let one thumb steer while the other charges a kick. */
export class TouchControls {
  readonly root = document.createElement("div");
  private pad: HTMLElement;
  private knob: HTMLElement;
  private buttons: HTMLButtonElement[];
  private stick: number | null = null;
  private x = 0;
  private z = 0;
  // Physical contact outlives an action cancelled on a change of possession.
  private actionPointers = new Set<number>();
  private held = new Map<number, Action>();
  private taps = new Set<Action>();
  private releases = new Set<Action>();
  private durations = new Map<Action, number>();
  private idle = 0;
  private sprint = false;
  private carrier: object | null = null;
  private tight = false;

  private setTight(active: boolean) {
    if (this.tight === active) return;
    this.tight = active;
    const key = this.buttons[6];
    key.textContent = active ? "Dive" : "Close";
    key.setAttribute("aria-label", active ? "Dive — simulation risks a booking" : "Close");
  }
  private manual = false;
  private pauseOnly = false;
  private defending?: boolean;
  private soccer: "play"|"duel"|null=null;

  bindingKey?: () => boolean;
  private fullscreen: HTMLButtonElement;
  private fullscreenKey = (event: KeyboardEvent) => {
    if (event.code !== "KeyF" || event.altKey || event.ctrlKey || event.metaKey ||
        event.defaultPrevented || this.bindingKey?.()) return;
    const el = event.target;
    if (el instanceof HTMLElement && (el.isContentEditable || el.closest("input,textarea,select"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) void this.toggleFullscreen();
  };
  private hint: HTMLElement;
  private hintTimer?: number;
  private pauseButton: HTMLButtonElement;
  private viewButton: HTMLButtonElement;
  private fadeTimers = new Map<HTMLButtonElement, number>();
  private tapContext: "goal" | "collection" | null = null;
  private advance = false;
  private fingers = new Map<number, PointerEvent>();
  private zoomDelta = 0;
  private tapStart?: PointerEvent;
  onPitchTap?: (event: PointerEvent) => void;

  constructor(parent: HTMLElement, private readonly pitch?: HTMLElement) {
    this.root.className = "touch-football";
    this.root.hidden = true;
    this.root.innerHTML = `
      <button type="button" class="touch-fullscreen" aria-label="Enter fullscreen">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path/>
        </svg>
      </button>
      <div class="fullscreen-hint" role="status" hidden></div>
      <div class="touch-pad" aria-label="Move player"><div class="touch-ring"><span></span></div></div>
      <div class="touch-actions" hidden>${defend.map(() => '<button type="button"></button>').join("")}</div>
      <div class="touch-tools" hidden>
        <button type="button" data-action="view">View</button>
        <button type="button" data-action="pause" aria-label="Pause">Ⅱ</button>
      </div>`;
    this.pad = this.root.querySelector(".touch-pad")!;
    this.knob = this.pad.querySelector("span")!;
    this.buttons = [...this.root.querySelectorAll<HTMLButtonElement>(".touch-actions button")];
    parent.append(this.root);
    this.fullscreen = this.root.querySelector(".touch-fullscreen")!;
    this.hint = this.root.querySelector(".fullscreen-hint")!;
    this.fullscreen.addEventListener("click", this.toggleFullscreen);
    this.fullscreen.setAttribute("aria-keyshortcuts","F");
    this.fullscreen.title = "Fullscreen (F)";
    window.addEventListener("keydown",this.fullscreenKey,true);
    this.pauseButton = this.root.querySelector('[data-action="pause"]')!;
    this.viewButton = this.root.querySelector('[data-action="view"]')!;
    for (const button of [this.fullscreen, this.pauseButton, this.viewButton])
      button.addEventListener("pointerdown", () => this.revealButton(button));
    document.addEventListener("fullscreenchange", this.syncFullscreen);
    document.addEventListener("webkitfullscreenchange", this.syncFullscreen);
    this.syncFullscreen();
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"] as const)
      pitch?.addEventListener(type, this.pinch);
    this.root.addEventListener("pointerdown", e => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("button,.touch-pad");
      if (!el || el === this.fullscreen || this.root.hidden || e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (el !== this.viewButton && el !== this.pauseButton) {
        if (el !== this.pad) this.actionPointers.add(e.pointerId);
        this.reveal(true);
      }
      if (el === this.pad) {
        if (this.stick !== null) return;
        this.stick = e.pointerId;
        this.move(e);
      } else {
        const action = el.dataset.action as Action;
        if ([...this.held.values()].includes(action)) return;
        if (kicks.includes(action) && [...this.held.values()].some(a => kicks.includes(a))) return;
        this.durations.set(action, 0);
        this.held.set(e.pointerId, action);
        this.taps.add(action);
        el.classList.add("pressed");
      }
    });
    this.root.addEventListener("pointermove", e => {
      if (e.pointerId === this.stick) this.move(e);
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      this.root.addEventListener(event, e => {
        if (this.actionPointers.delete(e.pointerId) || this.stick === e.pointerId) this.idle = 0;
        if (this.stick === e.pointerId) this.centre();
        const action = this.held.get(e.pointerId);
        if (!action) return;
        this.held.delete(e.pointerId);
        (e.target as HTMLElement).closest("button")?.classList.remove("pressed");
        if (event !== "pointerup") this.taps.delete(action);
        else if (action === "creative" && (this.durations.get(action) ?? 0) < holdThreshold)
          this.releases.add("back");
        else if (action === "close" && this.defending && (this.durations.get(action) ?? 0) < holdThreshold)
          this.releases.add("close");
        else if (kicks.includes(action) ||
          ((action === "press" || action === "slide") && (this.durations.get(action) ?? 0) < holdThreshold))
          this.releases.add(action);
        this.durations.delete(action);
      });
    }
    this.root.addEventListener("contextmenu", e => e.preventDefault());
    window.addEventListener("blur", this.clear);
    window.addEventListener("resize", this.clear);
    document.addEventListener("visibilitychange", this.clear);
  }

  setMirrored(mirrored: boolean): void {
    this.root.classList.toggle("mirrored", mirrored);
  }

  dispose() {
    this.titleBinding?.abort();
    window.removeEventListener("keydown",this.fullscreenKey,true);
    window.removeEventListener("blur", this.clear);
    window.removeEventListener("resize", this.clear);
    document.removeEventListener("visibilitychange", this.clear);
    document.removeEventListener("fullscreenchange", this.syncFullscreen);
    document.removeEventListener("webkitfullscreenchange", this.syncFullscreen);
    window.clearTimeout(this.hintTimer);
    for (const timer of this.fadeTimers.values()) window.clearTimeout(timer);
    this.fullscreen.remove();
    this.hint.remove();
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"] as const)
      this.pitch?.removeEventListener(type, this.pinch);
    this.root.remove();
  }

  private titleBinding?: AbortController;

  mountFullscreen(title?: HTMLElement, matchHost: HTMLElement = this.root) {
    matchHost.append(this.fullscreen);
    this.titleBinding?.abort();
    this.hint.hidden = true;
    (title ?? matchHost).append(this.hint);
    if (!title) {
      this.revealButton(this.viewButton);
      this.revealButton(this.pauseButton);
      this.revealButton(this.fullscreen);
      return;
    }
    const trigger = title.querySelector<HTMLElement>(".title-line") ?? title;
    trigger.setAttribute("role", "button");
    trigger.setAttribute("aria-label", (title.getAttribute("aria-label") || "GOLAÇO Soccer") + ", toggle fullscreen");
    trigger.tabIndex = 0;
    this.titleBinding = new AbortController();
    const { signal } = this.titleBinding;
    trigger.addEventListener("click", this.toggleFullscreen, { signal });
    trigger.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) void this.toggleFullscreen();
    }, { signal });
  }

  private revealButton(button: HTMLButtonElement) {
    button.classList.remove("dimmed");
    window.clearTimeout(this.fadeTimers.get(button));
    this.fadeTimers.set(button, window.setTimeout(() => button.classList.add("dimmed"), 3_000));
  }

  private syncFullscreen = () => {
    const active = !!(document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement);
    this.fullscreen.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
    this.fullscreen.classList.toggle("expanded", active);
    this.fullscreen.querySelector("path")!.setAttribute("d", active
      ? "M9 4V9H4 M20 9H15V4 M15 20V15H20 M4 15H9V20"
      : "M4 9V4H9 M15 4H20V9 M20 15V20H15 M9 20H4V15");
    // Start the timer after the browser completes the transition, even
    // when the animation took longer than the original button timeout.
    if (!this.root.hidden) this.revealButton(this.fullscreen);
  };

  private toggleFullscreen = async () => {
    const page = document.documentElement as Partial<HTMLElement> & { webkitRequestFullscreen?: () => void };
    const doc = document as Partial<Document> & { webkitExitFullscreen?: () => void };
    const enter = page.requestFullscreen || page.webkitRequestFullscreen;
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
    this.revealButton(this.fullscreen);
    const hint = this.hint;
    hint.hidden = true;
    try {
      const active = this.fullscreen.classList.contains("expanded");
      const toggle: (() => void | Promise<void>) | undefined = active ? exit : enter;
      if (!toggle) throw new Error("Fullscreen unavailable");
      await toggle.call(active ? doc : page);
      this.syncFullscreen();
    } catch {
      hint.textContent = enter ? "Fullscreen blocked by this browser" : "For fullscreen, try Add to Home Screen";
      hint.hidden = false;
      window.clearTimeout(this.hintTimer);
      this.hintTimer = window.setTimeout(() => { hint.hidden = true; }, 3500);
    }
  };

  tapGoalCard() {
    if (this.tapContext === "goal") this.advance = true;
  }

  setTapContext(context: "goal" | "collection" | null) {
    if (this.tapContext === context) return;
    const leavingGoal = this.tapContext === "goal";
    this.tapContext = context;
    if (leavingGoal) {
      this.clear();
      this.manual = false;
    }
    if (context === "goal") {
      this.cancelButtons();
      this.reveal(false);
    }
    this.tapStart = undefined;
    this.advance = false;
    this.fingers.clear();
    this.zoomDelta = 0;
  }

  // Only fingers that start on the pitch count. A stick + kick is never a pinch.
  private pinch = (e: PointerEvent) => {
    if (e.type === "pointerdown" && !this.root.hidden) {
      if (this.root.classList.contains("idle")) {
        this.idle = 0;
        this.root.classList.remove("asleep");
      }
    }
    if ((this.root.hidden && !this.tapContext) || e.pointerType !== "touch") return;
    if (e.type === "pointerdown") {
      if (this.fingers.size >= 2) return;
      this.tapStart = this.fingers.size === 0 ? e : undefined;
      this.fingers.set(e.pointerId, e);
      this.pitch?.setPointerCapture(e.pointerId);
    } else if (e.type === "pointermove") {
      const prev = this.fingers.get(e.pointerId);
      if (!prev) return;
      this.fingers.set(e.pointerId, e);
      if (this.tapStart && Math.hypot(e.clientX - this.tapStart.clientX, e.clientY - this.tapStart.clientY) >= 10)
        this.tapStart = undefined;
      if (this.fingers.size !== 2 || this.tapContext === "goal") return;
      const [a, b] = this.fingers.values();
      const other = a === e ? b : a;
      const distance = (p: PointerEvent) => Math.max(20, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
      this.zoomDelta += Math.log(distance(e) / distance(prev));
    } else {
      if (!this.fingers.delete(e.pointerId)) return;
      const start = this.tapStart;
      this.tapStart = undefined;
      if (e.type === "pointerup" && start && Math.hypot(start.clientX - e.clientX, start.clientY - e.clientY) < 10) {
        if (this.tapContext) this.advance = true;
        else this.onPitchTap?.(e);
      }
    }
  };

  private move(e: PointerEvent) {
    const box = this.knob.parentElement!.getBoundingClientRect();
    const dx = e.clientX - box.left - box.width / 2;
    const dz = e.clientY - box.top - box.height / 2;
    const distance = Math.hypot(dx, dz);
    const radius = Math.max(1, box.width * .34);
    const scale = Math.min(1, Math.max(0, (distance / radius - .12) / .88)) / (distance || 1);
    this.x = dx * scale;
    this.z = dz * scale;
    this.knob.style.transform = `translate(${this.x * radius}px,${this.z * radius}px)`;
    // Two thresholds prevent flicker when the thumb rests near the rim.
    if (!this.sprint && distance >= radius * 1.23) this.setTight(false);
    this.sprint = distance >= radius * (this.sprint ? 1.06 : 1.23);
    this.pad.classList.toggle("sprinting", this.sprint);
    if (scale) this.reveal(true);
  }

  private centre() {
    this.stick = null;
    this.sprint = false;
    this.pad.classList.remove("sprinting");
    this.x = this.z = 0;
    this.knob.style.transform = "";
  }

  private reveal(show: boolean, elapsed = 0) {
    this.idle = elapsed;
    this.root.classList.remove("idle", "asleep");
    this.root.querySelector<HTMLElement>(".touch-actions")!.hidden = !show || this.tapContext === "goal";
    this.root.querySelector<HTMLElement>(".touch-tools")!.hidden = false;
    this.viewButton.hidden = this.pauseOnly || this.tapContext === "goal";
    this.pad.classList.toggle("active", show);
  }

  private clear = () => {
    this.centre();
    this.advance = false;
    this.fingers.clear();
    this.tapStart = undefined;
    this.zoomDelta = 0;
    this.cancelButtons();
    this.reveal(false);
  };

  private cancelButtons() {
    this.setTight(false);
    this.actionPointers.clear();
    this.held.clear();
    this.durations.clear();
    this.taps.clear();
    this.releases.clear();
    this.root.querySelectorAll(".pressed").forEach(el => el.classList.remove("pressed"));
  }

  sync(active: boolean, defending: boolean, manual = false, pauseOnly = false, showPause = true, carrier: object | null = null,
    soccer: "play"|"duel"|null=null) {
    const owner = active && !defending && !pauseOnly ? carrier : null;
    if (owner !== this.carrier) {
      this.setTight(false);
      this.carrier = owner;
    }
    if (!active) {
      if (!this.root.hidden) this.clear();
      this.root.hidden = true;
      return;
    }
    // Fullscreen belongs to the match even when every gamepad button is off.
    const starting = this.root.hidden || this.pauseOnly !== pauseOnly || this.pauseButton.hidden === showPause;
    if (starting) {
      // Resuming the match should start fresh timers even if Pause still has focus.
      this.revealButton(this.viewButton);
      this.revealButton(this.pauseButton);
      this.revealButton(this.fullscreen);
      this.pauseButton.hidden = !showPause;
      this.pauseOnly = pauseOnly;
      this.root.hidden = false;
      this.pad.hidden = pauseOnly;
      this.clear();
    }
    if (pauseOnly) return;
    // Team play starts with the actions visible. Subsequent frames must
    // leave the pad asleep until the next stick gesture.
    if (manual && (starting || !this.manual)) this.reveal(true);
    this.manual = manual;
    if (this.defending !== defending || soccer!==this.soccer) {
      this.soccer=soccer;
      // A finger held through a turnover must neither kick nor start a new action.
      for (const [id, action] of this.held) {
        if (action !== "pause" && action !== "view") {
          this.held.delete(id);
          this.root.querySelector(`[data-action="${action}"]`)?.classList.remove("pressed");
        }
      }
      this.releases.clear();
      for (const action of this.taps) if (action !== "pause" && action !== "view") this.taps.delete(action);
      this.defending = defending;
      this.buttons.forEach((el, i) => {
        const action = (defending ? defend : attack)[i];
        const unused=soccer && (soccer==="duel" ? action!==(defending?"keeper":"shoot") :
          action==="close" || action==="support" || (!defending && action==="switch"));
        el.hidden = !action || !!unused;
        if (!action) { delete el.dataset.action; return; }
        el.dataset.action = action;
        const label = !soccer && action==="creative" ? "Special" : soccer && action==="pass" ? "Short" : soccer && action==="forward" ? "Long" :
          action === "close" ? (defending ? "Jockey" : "Close") :
          action === "press" ? "Press" : labels[action as keyof typeof labels];
        el.setAttribute("aria-label", soccer && action==="pass" ? "Short pass, hold to reach farther" :
          soccer && action==="forward" ? "Long lofted pass, hold for distance" :
          soccer && action==="creative" ? "Tap to pass back, hold to chip" :
          soccer && action==="press" ? "Tap to swap, hold to close down" :
          soccer && action==="slide" ? "Tap to swap, hold to slide" :
          action === "press" ? "Tap X to switch back, hold to press and tackle" :
          action === "close" && defending ? "Tap to pull, hold to jockey" :
          action === "double" ? "Hold Circle to send two teammates to press the ball carrier" :
          action === "slide" ? "Tap Y to switch forward, hold to slide" :
          action === "creative" ? "Special: tap Y to pass back, hold for a chip, finesse shot or overhead kick" :
          action === "through" ? "Hold Triangle for a longer through ball" :
          action === "keeper" ? "Hold for goalkeeper rush" : label);
        el.innerHTML = (symbols[i] ?? "") + label;
      });
    }
  }

  poll(intent: InputIntent, dt: number) {
    // Celebrations hide the gamepad. A tap can still dismiss the scorecard.
    if (this.advance) {
      if (this.tapContext === "goal") intent.skip = true;
      if (this.tapContext === "collection") intent.skipCollection = true;
      this.advance = false;
    }
    if (this.root.hidden) return;
    const usingPad = this.stick !== null || this.actionPointers.size > 0;
    if (usingPad) this.idle = 0;
    else if (!this.pauseOnly && (this.idle += dt) >= 3) {
      if (this.pad.classList.contains("active")) this.reveal(false, this.idle);
      this.root.classList.add("idle");
      if (this.idle >= 10) this.root.classList.add("asleep");
    }

    intent.zoomDelta += this.zoomDelta;
    this.zoomDelta = 0;
    intent.moveX += this.x;
    intent.moveZ += this.z;
    intent.aimX += this.x;
    intent.aimY += this.z;
    if (this.x || this.z) intent.anyGameplay = true;
    // Consecutive taps may arrive without an idle frame to reset the last charge.
    if (this.taps.has("pass") || this.taps.has("forward") || this.taps.has("through")) intent.passHold = 0;
    if (this.taps.has("shoot") || this.taps.has("creative")) intent.shootHold = 0;
    for (const action of this.held.values()) {
      if (action === "pause" || action === "view") continue;
      intent.anyGameplay = true;
      if (action === "keeper") intent.keeperCharge = true;
      if (action === "close") {
        const held = (this.durations.get(action) ?? 0) + dt;
        this.durations.set(action,held);
        if (!this.defending || held >= holdThreshold) intent.jockey = true;
      }
      if (action === "support") intent.secondaryPressHeld = true;
      if (action === "double") intent.doublePressHeld = true;
      if (action === "press" || action === "slide") {
        const elapsed = this.durations.get(action) ?? 0;
        this.durations.set(action, elapsed + dt);
        if (elapsed + dt < holdThreshold) continue;
        if (action === "press") intent.standingTackle = intent.passHeld = true;
        else if (elapsed < holdThreshold) intent.tackle = true;
      }
      if (action === "through") intent.throughHeld = true;
      if (action === "forward") intent.loftedPass = true;
      if (action === "creative") {
        const elapsed = this.durations.get(action) ?? 0;
        this.durations.set(action, elapsed + dt);
        if (elapsed + dt < holdThreshold) continue;
        if (elapsed < holdThreshold) {
          intent.shootPressed = true;
          intent.shootHold = elapsed;
        }
        intent.creativeShot = true;
      }
      if ((action === "pass" || action === "forward" || action === "through") && !intent.passHeld) {
        intent.passHeld = true;
        intent.passHold += dt;
      }
      if ((action === "shoot" || action === "creative") && !intent.shootHeld) {
        intent.shootHeld = true;
        intent.shootHold += dt;
      }
    }
    if (this.defending && this.releases.has("close")) intent.pull = intent.anyGameplay = true;
    if (this.carrier && this.taps.has("close")) {
      intent.attemptDive = this.tight;
      this.setTight(!this.tight);
    }
    if (this.tight) intent.jockey = true;
    if (this.sprint && !intent.jockey) intent.sprint = true;
    for (const action of this.taps) {
      if (action === "pause") intent.pause = true;
      else if (action === "view") intent.cycleView = true;
      else intent.anyGameplay = true;
      if (action === "shoot") intent.shootPressed = true;
      if (action === "switch") intent.switchPlayer = true;
    }
    if (this.releases.has("press") || this.releases.has("slide")) {
      intent.switchPlayer = intent.anyGameplay = true;
      intent.switchDirection = this.releases.has("press") ? -1 : 1;
    }
    if (this.releases.has("back")) {
      intent.quickPass = -1;
      intent.anyGameplay = true;
    }
    if (this.releases.has("through")) {
      intent.through = intent.anyGameplay = true;
      intent.passHold = Math.max(dt, intent.passHold);
    }
    if (this.releases.has("forward")) {
      intent.quickPass = 1;
      intent.loftedPass = true;
    }
    if (this.releases.has("pass") || this.releases.has("forward")) {
      intent.pass = intent.anyGameplay = true;
      intent.passHold = Math.max(dt, intent.passHold);
    }
    if (this.releases.has("creative")) intent.creativeShot = true;
    if (this.releases.has("shoot") || this.releases.has("creative")) {
      intent.shoot = intent.anyGameplay = true;
      intent.shootHold = Math.max(dt, intent.shootHold);
    }
    this.taps.clear();
    this.releases.clear();
  }
}
