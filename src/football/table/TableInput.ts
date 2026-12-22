import { TABLE_SPIN_ENGAGE_SECONDS } from "./TableRod";
/**
 * TABLE foosball input — separate from football KeyboardControls.
 * Primary: 1–5 or left/right select, Space kick, Shift spin, WASD/up/down slide.
 * Second: 6–0 select (latched), Enter kick, IJKL slide.
 */

export interface TableSideIntent {
  /** Rod indices 0..3 selected (multi). Empty = none. */
  selected: number[];
  directRod?: boolean;
  cycle?: number;
  bigSpin?: boolean;
  /** Slide along rod: −1..1 (negative = toward −Z). */
  slide: number;
  kickHeld: boolean;
  kickHoldSeconds: number;
  kickReleased: boolean;
  /** Rising edge this frame — fires an immediate strike. */
  kickPressed: boolean;
  /** Select-all away via Digit0. */
  selectAll: boolean;
}

export interface TableIntent {
  home: TableSideIntent;
  away: TableSideIntent;
  nudge:boolean;
  cycleView: boolean;
  zoomIn: boolean;
  zoomOut: boolean;
  pause: boolean;
}

function emptySide(selected: number[] = []): TableSideIntent {
  return {
    selected: [...selected],
    slide: 0,
    kickHeld: false,
    kickHoldSeconds: 0,
    kickReleased: false,
    kickPressed: false,
    selectAll: false,
  };
}

export function createTableIntent(): TableIntent {
  return {
    // Default midfield rod — most useful starting handle.
    home: emptySide([2]),
    away: emptySide([2]),
    nudge:false,
    cycleView: false,
    zoomIn: false,
    zoomOut: false,
    pause: false,
  };
}

export class TableInput {
  private nudge=false;
  private cycle=0;
  private spinEdge=false;
  private keys = new Set<string>();
  private viewLatch = false;
  private pauseLatch = false;
  private homeHold = 0;
  private awayHold = 0;
  private homeWasHeld = false;
  private awayWasHeld = false;
  private homePressedEdge = false;
  private awayPressedEdge = false;
  /** Latched rod selection — digits tap to change, release keeps control. */
  private homeSelected: number[] = [2];
  private awaySelected: number[] = [2];
  private prevHomeMask = "";
  private prevAwayMask = "";

  private bindings?: AbortController;
  private grips = new Map<"home"|"away", {id:number; index:number; seconds:number; released:boolean}>();

  attach(canvas: HTMLElement, pick: (e:PointerEvent)=>{side:"home"|"away";index:number}|null): void {
    this.bindings?.abort();
    this.bindings = new AbortController();
    const options = {signal:this.bindings.signal};
    canvas.addEventListener("pointerdown",e=>{
      if (e.button!==0) return;
      const rod=pick(e);
      if (!rod || this.grips.has(rod.side)) return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      this.grips.set(rod.side,{id:e.pointerId,index:rod.index,seconds:0,released:false});
      if (rod.side===this.primary) this.homeSelected=[rod.index];
      else this.awaySelected=[rod.index];
    },options);
    canvas.addEventListener("pointerup",e=>{
      for (const grip of this.grips.values()) if (grip.id===e.pointerId) grip.released=true;
    },options);
    const cancel=(e:PointerEvent)=>{
      for (const [side,grip] of this.grips) {
        if (grip.id===e.pointerId && !grip.released) this.grips.delete(side);
      }
    };
    canvas.addEventListener("pointercancel",cancel,options);
    canvas.addEventListener("lostpointercapture",cancel,options);
    window.addEventListener("blur",()=>this.reset(),options);
  }

  constructor(private primary:"home"|"away"="home") {
    window.addEventListener("keydown", this.onDown, true);
    window.addEventListener("keyup", this.onUp, true);
  }

  dispose(): void {
    this.bindings?.abort();
    window.removeEventListener("keydown", this.onDown, true);
    window.removeEventListener("keyup", this.onUp, true);
  }

  private onDown = (e: KeyboardEvent): void => {
    if (e.repeat || e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
    const was = this.keys.has(e.code);
    this.keys.add(e.code);
    if(!was && e.code==="KeyN") this.nudge=true;
    if(!was && e.code==="ArrowLeft") this.cycle--;
    if(!was && e.code==="ArrowRight") this.cycle++;
    if(!was && (e.code==="ShiftLeft" || e.code==="ShiftRight")) this.spinEdge=true;
    if (!was && (e.code === "Space")) this.homePressedEdge = true;
    if (!was && (e.code === "Enter" || e.code === "NumpadEnter")) this.awayPressedEdge = true;
    if (
      ["Space", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)
    ) {
      e.preventDefault();
    }
  };

  private onUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  reset(): void {
    this.grips.clear();
    this.nudge=false;
    this.cycle=0;
    this.spinEdge=false;
    this.keys.clear();
    this.homePressedEdge = this.awayPressedEdge = false;
    this.homeWasHeld = this.awayWasHeld = false;
    this.homeHold = this.awayHold = 0;
    this.prevHomeMask = this.prevAwayMask = "";
  }

  holdingRod(side: "home" | "away"): boolean {
    return (side === this.primary ? this.readHomeMask() : this.readAwayMask()).length > 0;
  }

  private held(code: string): boolean {
    return this.keys.has(code);
  }

  private readHomeMask(): number[] {
    const homeSel: number[] = [];
    if (this.held("Digit1") || this.held("Numpad1")) homeSel.push(0);
    if (this.held("Digit2") || this.held("Numpad2")) homeSel.push(1);
    if (this.held("Digit3") || this.held("Numpad3")) homeSel.push(2);
    if (this.held("Digit4") || this.held("Numpad4")) homeSel.push(3);
    if (this.held("Digit5") || this.held("Numpad5")) return [0, 1, 2, 3];
    return homeSel;
  }

  private readAwayMask(): number[] {
    if (this.held("Digit0") || this.held("Numpad0")) return [0, 1, 2, 3];
    const awaySel: number[] = [];
    if (this.held("Digit6") || this.held("Numpad6")) awaySel.push(0);
    if (this.held("Digit7") || this.held("Numpad7")) awaySel.push(1);
    if (this.held("Digit8") || this.held("Numpad8")) awaySel.push(2);
    if (this.held("Digit9") || this.held("Numpad9")) awaySel.push(3);
    return awaySel;
  }

  poll(intent: TableIntent, dt: number): void {
    intent.nudge=this.nudge;
    this.nudge=false;
    const homeMask = this.readHomeMask();
    const homeKey = homeMask.join(",");
    if (homeMask.length && homeKey !== this.prevHomeMask) {
      this.homeSelected = [...homeMask];
    }
    this.prevHomeMask = homeKey;

    const awayMask = this.readAwayMask();
    const awayKey = awayMask.join(",");
    if (awayMask.length && awayKey !== this.prevAwayMask) {
      this.awaySelected = [...awayMask];
    }
    this.prevAwayMask = awayKey;

    let homeSlide = 0;
    if (this.held("KeyA")) homeSlide -= 1;
    if (this.held("KeyD")) homeSlide += 1;
    // W / ↑ → −Z (screen-up on the default table view); was inverted.
    if (this.held("KeyW") || this.held("ArrowUp")) homeSlide -= 0.85;
    if (this.held("KeyS") || this.held("ArrowDown")) homeSlide += 0.85;

    let awaySlide = 0;
    if (this.held("KeyJ")) awaySlide -= 1;
    if (this.held("KeyL")) awaySlide += 1;
    if (this.held("KeyI")) awaySlide -= 0.85;
    if (this.held("KeyK")) awaySlide += 0.85;

    const homeKick = this.held("Space");
    const awayKick = this.held("Enter") || this.held("NumpadEnter");

    const homePressed = this.homePressedEdge;
    const awayPressed = this.awayPressedEdge;
    this.homePressedEdge = false;
    this.awayPressedEdge = false;

    let homeReleased = false;
    if (homeKick) {
      this.homeHold += dt;
      this.homeWasHeld = true;
    } else {
      if (this.homeWasHeld) homeReleased = true;
      this.homeWasHeld = false;
      this.homeHold = 0;
    }

    let awayReleased = false;
    if (awayKick) {
      this.awayHold += dt;
      this.awayWasHeld = true;
    } else {
      if (this.awayWasHeld) awayReleased = true;
      this.awayWasHeld = false;
      this.awayHold = 0;
    }

    if(this.cycle) {
      // Rod indices run from keeper to striker, mirrored for Away.
      const from=intent[this.primary].selected[0] ?? 2;
      this.homeSelected=[((from+this.cycle*(this.primary==="home"?1:-1))%4+4)%4];
    }
    intent[this.primary] = {
      cycle:this.cycle,
      bigSpin:this.spinEdge || this.held("ShiftLeft") || this.held("ShiftRight"),
      selected: [...this.homeSelected],
      slide: Math.max(-1, Math.min(1, homeSlide)),
      kickHeld: homeKick,
      kickHoldSeconds: this.homeHold,
      kickReleased: homeReleased,
      kickPressed: homePressed,
      selectAll: this.homeSelected.length === 4,
    };
    this.cycle=0;
    this.spinEdge=false;
    intent[this.primary==="home"?"away":"home"] = {
      selected: [...this.awaySelected],
      slide: Math.max(-1, Math.min(1, awaySlide)),
      kickHeld: awayKick,
      kickHoldSeconds: this.awayHold,
      kickReleased: awayReleased,
      kickPressed: awayPressed,
      selectAll: this.awaySelected.length === 4,
    };

    // Pin the touched rod through release, even for taps between frames.
    for (const [side,grip] of this.grips) {
      const action=intent[side];
      action.selected=[grip.index];
      action.selectAll=false;
      action.kickPressed=grip.seconds===0;
      action.kickHeld=!grip.released;
      grip.seconds+=dt;
      action.kickHoldSeconds=grip.seconds;
      // Finish a tap's initial swing. Brake continuous spin on release.
      action.kickReleased=grip.released && grip.seconds>=TABLE_SPIN_ENGAGE_SECONDS;
      action.directRod=true;
      if (grip.released) this.grips.delete(side);
    }

    const view = this.held("KeyV");
    intent.cycleView = view && !this.viewLatch;
    this.viewLatch = view;

    intent.zoomIn = this.held("Equal") || this.held("NumpadAdd");
    intent.zoomOut = this.held("Minus") || this.held("NumpadSubtract");

    const pause = this.held("Escape");
    intent.pause = pause && !this.pauseLatch;
    this.pauseLatch = pause;
  }
}

/** Pure helper for tests — which rod indices a digit mask selects. */
export function rodsFromHomeDigits(digits: number[]): number[] {
  const set = new Set<number>();
  for (const d of digits) {
    if (d === 5) return [0, 1, 2, 3];
    if (d >= 1 && d <= 4) set.add(d - 1);
  }
  return [...set].sort((a, b) => a - b);
}

export function rodsFromAwayDigits(digits: number[]): number[] {
  const set = new Set<number>();
  for (const d of digits) {
    if (d === 0) return [0, 1, 2, 3];
    if (d >= 6 && d <= 9) set.add(d - 6);
  }
  return [...set].sort((a, b) => a - b);
}
