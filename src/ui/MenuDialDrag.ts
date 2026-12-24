type Dial = { el: HTMLElement; step: (direction: 1 | -1) => void; finish?: () => void };
type Drag = {
  id: number; key: string; anchor: number; moved: boolean;
  y: number; time: number; velocity: number; run: number;
};
const notch = 24;

// Keep capture on the persistent menu. A selection can replace the dial.
export class MenuDialDrag {
  private bindings = new Map<string, Dial>();
  private drag?: Drag;
  private coast?: { key: string; frame: number };
  private suppressClick = false;

  constructor(private root: HTMLElement) {
    root.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.isPrimary === false) return;
      const el = (e.target as Element).closest<HTMLElement>("[data-roll]");
      const key = el?.dataset.roll;
      const braking = !!key && this.coast?.key === key;
      this.stop();
      this.suppressClick = braking;
      if (!key || el?.closest(".disabled,.era-locked,.team-dials-locked")) return;
      this.drag = { id: e.pointerId, key, anchor: e.clientY, moved: false,
        y: e.clientY, time: e.timeStamp, velocity: 0, run: 0 };
    });
    root.addEventListener("pointermove", e => this.move(e));
    root.addEventListener("pointerup", e => {
      this.move(e);
      this.end(e.pointerId, e);
    });
    root.addEventListener("pointercancel", e => this.end(e.pointerId));
    root.addEventListener("lostpointercapture", e => {
      if (e.target === root) this.end(e.pointerId);
    });
    root.addEventListener("wheel", () => this.stop(), { capture: true, passive: true });
    root.addEventListener("keydown", () => this.stop(), true);
    root.addEventListener("click", e => {
      if (!this.suppressClick || !e.detail) return;
      this.suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  bind(el: HTMLElement, key: string, step: Dial["step"], finish?: () => void) {
    el.dataset.roll = key;
    this.bindings.set(key, { el, step, finish });
  }

  resetBindings() {
    this.bindings.clear();
  }

  get rolling() { return !!this.coast; }

  get selecting() { return !!this.drag || this.rolling; }

  cancel() {
    this.drag = undefined;
    this.stop();
  }

  stop() {
    if (this.coast) {
      cancelAnimationFrame(this.coast.frame);
      this.finish(this.coast.key);
    }
  }

  private move(e: PointerEvent) {
    const drag = this.drag;
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.abs(drag.anchor - e.clientY) < 8) return;
    if (!drag.moved && e.type === "pointermove") this.root.setPointerCapture?.(e.pointerId);
    drag.moved = true;
    const dy = e.clientY - drag.y;
    if (dy) {
      const dt = e.timeStamp - drag.time;
      const speed = dy / Math.max(8, dt);
      drag.run = dt < 80 && drag.run * dy > 0 ? drag.run + dy : dy;
      drag.velocity = dt < 80 && drag.velocity * speed > 0
        ? 0.4 * drag.velocity + 0.6 * speed : speed;
      drag.time = e.timeStamp;
      drag.y = e.clientY;
    }
    this.roll(drag, e.clientY);
  }

  private roll(drag: Drag, y: number) {
    // Leave a little slack around the half-notch to avoid chatter on reversal.
    const direction = drag.anchor > y ? 1 : -1;
    while (Math.abs(drag.anchor - y) >= 15) {
      const dial = this.bindings.get(drag.key);
      if (!dial || !this.root.contains(dial.el)) return;
      drag.anchor -= direction * notch;
      dial.step(direction);
    }
    this.bindings.get(drag.key)?.el.style.setProperty("--roll-offset", (y - drag.anchor) * 0.5 + "px");
  }

  private end(id: number, release?: PointerEvent) {
    const drag = this.drag;
    if (!drag || drag.id !== id) return;
    this.drag = undefined;
    if (!drag.moved) return;
    this.suppressClick = true;
    // Holding still before lifting selects the exact visible item.
    const speed = Math.min(2, Math.abs(drag.velocity));
    const limit = ["team", "opposition", "stadium"].includes(drag.key) ? 14 :
      ["league", "oppositionLeague", "era"].includes(drag.key) ? 4 : 0;
    if (!limit || release?.pointerType !== "touch" || release.timeStamp - drag.time > 75 ||
        Math.abs(drag.run) < notch * 1.25 || speed < 0.38 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      this.finish(drag.key);
      return;
    }
    const steps = Math.min(limit, Math.max(1, Math.round(speed * speed * 4)));
    const travel = Math.sign(drag.velocity) * steps * notch;
    const start = performance.now();
    const duration = Math.max(120, 2 * Math.abs(travel) / speed);
    const coast = { key: drag.key, frame: 0 };
    this.coast = coast;
    const tick = (now: number) => {
      if (this.coast !== coast) return;
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      this.roll(drag, drag.y + travel * t * (2 - t));
      if (t < 1) coast.frame = requestAnimationFrame(tick);
      else this.finish(drag.key);
    };
    coast.frame = requestAnimationFrame(tick);
  }

  private finish(key: string) {
    this.coast = undefined;
    const dial = this.bindings.get(key);
    dial?.el.style.removeProperty("--roll-offset");
    dial?.finish?.();
  }
}
