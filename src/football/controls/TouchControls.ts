import type { InputIntent } from "./InputIntent";

type Action = "pass" | "shoot" | "back" | "forward" | "keeper" | "close" |
  "switch" | "slide" | "press" | "support" | "pause" | "view";
const attack: Action[] = ["back", "forward", "shoot", "pass", "close"];
const defend: Action[] = ["switch", "support", "slide", "keeper", "close", "press"];
const symbols = ["□", "○", "×", "△"];
const labels = { back: "Back", forward: "Fwd", shoot: "Shoot", pass: "Pass",
  switch: "Switch", support: "Help", slide: "Slide", keeper: "Keeper" };

/** Independent captured pointers let one thumb steer while the other charges a kick. */
export class TouchControls {
  readonly root = document.createElement("div");
  private pad: HTMLElement;
  private knob: HTMLElement;
  private buttons: HTMLButtonElement[];
  private stick: number | null = null;
  private x = 0;
  private z = 0;
  private held = new Map<number, Action>();
  private taps = new Set<Action>();
  private releases = new Set<Action>();
  private idle = 0;
  private sprint = false;
  private persistent = false;
  private pauseOnly = false;
  private defending?: boolean;

  constructor(parent: HTMLElement) {
    this.root.className = "touch-football";
    this.root.hidden = true;
    this.root.innerHTML = `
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
    this.root.addEventListener("pointerdown", e => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("button,.touch-pad");
      if (!el || this.root.hidden || e.button !== 0) return;
      e.preventDefault();
      if (el === this.pad) {
        if (this.stick !== null) return;
        this.stick = e.pointerId;
        this.move(e);
      } else {
        const action = el.dataset.action as Action;
        if ([...this.held.values()].includes(action)) return;
        this.held.set(e.pointerId, action);
        this.taps.add(action);
        el.classList.add("pressed");
      }
      el.setPointerCapture(e.pointerId);
    });
    this.root.addEventListener("pointermove", e => {
      if (e.pointerId === this.stick) this.move(e);
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      this.root.addEventListener(event, e => {
        if (this.stick === e.pointerId) this.centre();
        const action = this.held.get(e.pointerId);
        if (!action) return;
        this.held.delete(e.pointerId);
        (e.target as HTMLElement).closest("button")?.classList.remove("pressed");
        if (event !== "pointerup") this.taps.delete(action);
        else if (action === "pass" || action === "shoot") this.releases.add(action);
      });
    }
    this.root.addEventListener("contextmenu", e => e.preventDefault());
    window.addEventListener("blur", this.clear);
    window.addEventListener("resize", this.clear);
    document.addEventListener("visibilitychange", this.clear);
  }

  dispose() {
    window.removeEventListener("blur", this.clear);
    window.removeEventListener("resize", this.clear);
    document.removeEventListener("visibilitychange", this.clear);
    this.root.remove();
  }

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

  private reveal(show: boolean) {
    this.idle = 0;
    this.root.querySelector<HTMLElement>(".touch-actions")!.hidden = !show;
    this.root.querySelector<HTMLElement>(".touch-tools")!.hidden = false;
    this.root.querySelector<HTMLElement>('[data-action="view"]')!.hidden = !show;
    this.pad.classList.toggle("active", show);
  }

  private clear = () => {
    this.centre();
    this.held.clear();
    this.taps.clear();
    this.releases.clear();
    this.root.querySelectorAll(".pressed").forEach(el => el.classList.remove("pressed"));
    this.reveal(false);
  };

  sync(active: boolean, defending: boolean, persistent = false, pauseOnly = false) {
    if (!active) {
      if (!this.root.hidden) this.clear();
      this.root.hidden = true;
      return;
    }
    if (this.root.hidden || this.pauseOnly !== pauseOnly) {
      this.pauseOnly = pauseOnly;
      this.root.hidden = false;
      this.pad.hidden = pauseOnly;
      this.clear();
    }
    if (pauseOnly) return;
    this.persistent = persistent;
    if (persistent && !this.pad.classList.contains("active")) this.reveal(true);
    if (this.defending !== defending) {
      // A finger held through a turnover must neither kick nor start a new action.
      for (const [id, action] of this.held) {
        if (action !== "close" && action !== "pause" && action !== "view") {
          this.held.delete(id);
          this.root.querySelector(`[data-action="${action}"]`)?.classList.remove("pressed");
        }
      }
      this.releases.clear();
      for (const action of this.taps) if (action !== "pause" && action !== "view") this.taps.delete(action);
      this.defending = defending;
      this.buttons.forEach((el, i) => {
        const action = (defending ? defend : attack)[i];
        el.hidden = !action;
        if (!action) return;
        el.dataset.action = action;
        const label = action === "close" ? (defending ? "Jockey" : "Close") :
          action === "press" ? "Press" : labels[action as keyof typeof labels];
        el.setAttribute("aria-label", action === "keeper" ? "Hold to charge goalkeeper" : label);
        el.innerHTML = symbols[i] ? `<b aria-hidden="true">${symbols[i]}</b>${label}` : label;
      });
    }
  }

  poll(intent: InputIntent, dt: number) {
    if (this.root.hidden) return;
    if (this.stick !== null || this.held.size) this.idle = 0;
    else if (!this.persistent && this.pad.classList.contains("active") && (this.idle += dt) >= 3) this.reveal(false);

    intent.moveX += this.x;
    intent.moveZ += this.z;
    intent.aimX += this.x;
    intent.aimY += this.z;
    if (this.x || this.z) intent.anyGameplay = true;
    for (const action of this.held.values()) {
      if (action === "pause" || action === "view") continue;
      intent.anyGameplay = true;
      if (action === "keeper") intent.keeperCharge = true;
      if (action === "close") intent.jockey = true;
      if (action === "support") intent.secondaryPressHeld = true;
      if (action === "press") intent.passHeld = true;
      if (action === "back" || action === "forward") intent.shouldersHeld = true;
      if (action === "pass" && !intent.passHeld) {
        intent.passHeld = true;
        intent.passHold += dt;
      }
      if (action === "shoot" && !intent.shootHeld) {
        intent.shootHeld = true;
        intent.shootHold += dt;
      }
    }
    if (this.sprint && !intent.jockey) intent.sprint = true;
    for (const action of this.taps) {
      if (action === "pause") intent.pause = true;
      else if (action === "view") intent.cycleView = true;
      else intent.anyGameplay = true;
      if (action === "shoot") intent.shootPressed = true;
      if (action === "back" || action === "forward") intent.quickPass = action === "back" ? -1 : 1;
      if (action === "slide") intent.tackle = true;
      if (action === "switch") intent.switchPlayer = true;
    }
    if (this.releases.has("pass")) {
      intent.pass = intent.anyGameplay = true;
      intent.passHold = Math.max(dt, intent.passHold);
    }
    if (this.releases.has("shoot")) {
      intent.shoot = intent.anyGameplay = true;
      intent.shootHold = Math.max(dt, intent.shootHold);
    }
    this.taps.clear();
    this.releases.clear();
  }
}
