import type { Side } from "../players/Player";
import { DEFAULT_KEY_BINDINGS, type KeyBindings } from "./KeyBindings";
import { InputManager } from "./InputManager";
import type { TouchControls } from "./TouchControls";

export const layouts = {
  pads: "Two gamepads",
  mixed: "Keyboard + gamepad",
  shared: "Shared keyboard",
  touch: "Touch + gamepad",
};
export type Layout = keyof typeof layouts;
export interface LocalOptions {
  players: 1 | 2;
  coop: boolean;
  devices: Layout;
  firstSide: Side;
  secondManual: boolean;
  secondRuns: boolean;
  secondSubs: boolean;
  secondSwitch: "nearest" | "position" | "role";
}
export const localDefaults: LocalOptions = {
  players:1, coop:false, devices:"mixed", firstSide:"home", secondManual:false, secondRuns:false,
  secondSubs:true, secondSwitch:"nearest",
};
export function normalizeLocal(raw?: Partial<LocalOptions>): LocalOptions {
  return {
    coop:raw?.players===2 && raw.coop===true,
    players:raw?.players===2 ? 2 : 1,
    devices:raw?.devices && Object.hasOwn(layouts,raw.devices) ? raw.devices : "mixed",
    firstSide:raw?.firstSide==="away" ? "away" : "home",
    secondManual:raw?.secondManual===true, secondRuns:raw?.secondRuns===true,
    secondSubs:raw?.secondSubs!==false,
    secondSwitch:raw?.secondSwitch==="position" || raw?.secondSwitch==="role" ? raw.secondSwitch : "nearest",
  };
}
export const opposite = (side:Side):Side => side==="home" ? "away" : "home";

// Fixed disjoint presets avoid collisions with custom solo bindings, even on compact keyboards.
const rightKeys: KeyBindings = {
  ...DEFAULT_KEY_BINDINGS, up:"ArrowUp",down:"ArrowDown",left:"ArrowLeft",right:"ArrowRight",
  pass:"Enter", shoot:"Slash", through:"Period", cross:"Comma", sprint:"ShiftRight",
  switch:"Semicolon", tackle:"Quote", chip:"BracketLeft", keeperCharge:"BracketRight",
  boost:"Backslash", jockey:"ControlRight", secondaryPress:"Backspace", quickBack:"Digit8",
  quickForward:"Digit9",special:"Digit0",view:"",track:"",homePlayers:"",awayPlayers:"",
  homePortraits:"",awayPortraits:"",pause:"",
};
export const sharedHelp = "P1 · WASD move · Space pass/press · X shoot · Shift + Space through · C cross · E sprint · Q switch · T tackle. P2 · Arrows move · Enter pass/press · / shoot · . through · , cross · Right Shift sprint · ; switch · ' tackle · [ chip · ] keeper · Right Ctrl jockey · Backspace second press · 8/9 quick pass · 0 special.";

export class LocalPlayers {
  private first = new InputManager();
  private second = new InputManager();
  private slots: (number | undefined)[] = [];
  private lost = false;

  constructor(readonly options:LocalOptions, private keys:KeyBindings) {
    this.configure();
  }

  private configure() {
    const {options,keys}=this;
    this.first.keyboard.setBindings(options.devices==="shared" ? DEFAULT_KEY_BINDINGS : keys);
    this.second.keyboard.setBindings(rightKeys);
    this.first.keyboard.split = this.second.keyboard.split = options.devices==="shared";
    this.second.keyboard.secondary = true;
  }

  get missing() {
    const count = this.options.devices==="pads" ? 2 : this.options.devices==="shared" ? 0 : 1;
    if (!count) return 0;
    const pads = Array.from(navigator.getGamepads?.() ?? []).filter((p):p is Gamepad=>!!p && p.connected!==false);
    // Keep surviving pads on their original side even when the browser leaves a hole.
    const available = new Set(pads.map(p=>p.index));
    for (let i=0;i<count;i++) if (!available.has(this.slots[i] ?? -1)) this.slots[i]=undefined;
    for (let i=0;i<count;i++) this.slots[i] ??= pads.find(p=>!this.slots.includes(p.index))?.index;
    const missing = this.slots.filter(index=>index===undefined).length;
    if (missing) this.lost=true;
    return missing;
  }

  poll(dt:number, touch?:TouchControls, collecting=false) {
    const {devices,firstSide} = this.options;
    if (this.lost) {
      this.dispose();
      this.first=new InputManager();
      this.second=new InputManager();
      this.configure();
      this.lost=false;
    }
    const p1=this.first.update(dt,devices==="touch" ? touch : undefined,collecting,{
      keyboard:devices==="shared" || devices==="mixed", pad:devices==="pads" ? this.slots[0] : undefined,
    });
    const p2=this.second.update(dt,undefined,false,{
      keyboard:devices==="shared",pad:this.slots[devices==="pads" ? 1 : 0],
    });
    return {p1,p2,home:firstSide==="home"?p1:p2,away:firstSide==="away"?p1:p2};
  }

  consumePresentationKeys() {
    this.first.keyboard.consumePresentationKeys();
    this.second.keyboard.consumePresentationKeys();
  }

  dispose() { this.first.dispose(); this.second.dispose(); }
}
