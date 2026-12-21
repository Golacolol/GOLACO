type Dial = { el: HTMLElement; step: (direction: 1 | -1) => void; finish?: () => void };

// Some selections rebuild the dial (or the whole menu). Keep capture on the
// persistent menu and look up the current binding for each notch.
export class MenuDialDrag {
  private bindings = new Map<string, Dial>();
  private drag?: { id: number; key: string; anchor: number; moved: boolean };
  private suppressClick = false;

  constructor(private root: HTMLElement) {
    root.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.isPrimary === false) return;
      this.suppressClick = false;
      const el = (e.target as Element).closest<HTMLElement>("[data-roll]");
      const key = el?.dataset.roll;
      if (!key || el?.closest(".disabled,.era-locked,.team-dials-locked")) return;
      this.drag = { id: e.pointerId, key, anchor: e.clientY, moved: false };
    });
    root.addEventListener("pointermove", e => this.move(e));
    root.addEventListener("pointerup", e => {
      this.move(e);
      this.end(e.pointerId);
    });
    root.addEventListener("pointercancel", e => this.end(e.pointerId));
    root.addEventListener("lostpointercapture", e => {
      if (e.target === root) this.end(e.pointerId);
    });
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

  private move(e: PointerEvent) {
    const drag = this.drag;
    if (!drag || drag.id !== e.pointerId) return;
    const distance = drag.anchor - e.clientY;
    if (!drag.moved && Math.abs(distance) < 8) return;
    if (!drag.moved && e.type === "pointermove") this.root.setPointerCapture?.(e.pointerId);
    drag.moved = true;
    // Leave a little slack around the half-notch to avoid chatter on reversal.
    const direction = distance > 0 ? 1 : -1;
    while (Math.abs(drag.anchor - e.clientY) >= 15) {
      const dial = this.bindings.get(drag.key);
      if (!dial || !this.root.contains(dial.el)) return;
      drag.anchor -= direction * 24;
      dial.step(direction);
    }
    const el = this.bindings.get(drag.key)?.el;
    el?.style.setProperty("--roll-offset", (e.clientY - drag.anchor) * 0.5 + "px");
  }

  private end(id: number) {
    const drag = this.drag;
    if (!drag || drag.id !== id) return;
    this.drag = undefined;
    if (!drag.moved) return;
    this.suppressClick = true;
    const dial = this.bindings.get(drag.key);
    dial?.el.style.removeProperty("--roll-offset");
    dial?.finish?.();
  }
}
