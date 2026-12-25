export type BindAction =
  | "up"
  | "down"
  | "left"
  | "right"
  | "quickBack"
  | "quickForward"
  | "pass"
  | "shoot"
  | "special"
  | "through"
  | "chip"
  | "cross"
  | "tackle"
  | "switch"
  | "sprint"
  | "boost"
  | "jockey"
  | "keeperCharge"
  | "secondaryPress"
  | "view"
  | "track"
  | "homePortraits"
  | "awayPortraits"
  | "homePlayers"
  | "awayPlayers"
  | "pause";

export type KeyBindings = Record<BindAction, string>;

export const BIND_LABELS: Record<BindAction, string> = {
  up: "Move forward",
  down: "Move back",
  left: "Move left",
  right: "Move right",
  quickBack: "Quick pass back",
  quickForward: "Quick pass forward",
  pass: "Pass / Press (hold)",
  shoot: "Shoot",
  special: "Special finish",
  through: "Through ball",
  chip: "Chip / lofted pass",
  cross: "Cross",
  tackle: "Tackle",
  switch: "Switch player",
  sprint: "Sprint",
  boost: "Speed burst",
  jockey: "Jockey / Close control",
  keeperCharge: "Keeper rush (hold)",
  secondaryPress: "Second presser",
  view: "Cycle camera view",
  track: "Cycle camera track",
  homePortraits: "Toggle home PNGs",
  awayPortraits: "Toggle away PNGs",
  homePlayers: "Toggle home 3D players",
  awayPlayers: "Toggle away 3D players",
  pause: "Pause",
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  up: "KeyW",
  down: "KeyS",
  left: "KeyA",
  right: "KeyD",
  pass: "Space",
  quickBack: "KeyJ",
  quickForward: "KeyK",
  shoot: "KeyX",
  special: "KeyL",
  through: "ShiftLeft",
  chip: "KeyN",
  cross: "KeyC",
  tackle: "KeyT",
  switch: "KeyQ",
  sprint: "KeyE",
  boost: "KeyR",
  jockey: "ControlLeft",
  keeperCharge: "KeyY",
  secondaryPress: "KeyB",
  view: "KeyV",
  track: "KeyG",
  homePortraits: "KeyO",
  awayPortraits: "KeyP",
  homePlayers: "KeyU",
  awayPlayers: "KeyI",
  pause: "Escape",
};

export function mergeKeyBindings(partial?: Partial<KeyBindings> | null): KeyBindings {
  const bindings = { ...DEFAULT_KEY_BINDINGS, ...(partial ?? {}) };
  if (!partial?.special && Object.values(partial ?? {}).includes(bindings.special)) {
    bindings.special=["KeyL","KeyM","BracketLeft","BracketRight"].find(k=>!Object.values(bindings).includes(k)) ?? "Semicolon";
  }
  // Migrate saved F bindings without displacing a user's existing N binding.
  for (const action of Object.keys(bindings) as BindAction[]) {
    if (bindings[action] !== "KeyF") continue;
    const used = new Set(Object.values(bindings));
    bindings[action] = [DEFAULT_KEY_BINDINGS[action],"KeyN","KeyM","KeyL","KeyJ","KeyU"]
      .find(code=>!used.has(code)) ?? "BracketRight";
  }
  return bindings;
}

export function codeLabel(code: string): string {
  if (code === "Space") return "Space";
  if (code === "Escape") return "Esc";
  if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
  if (code === "ControlLeft" || code === "ControlRight") return "Ctrl";
  if (code === "AltLeft" || code === "AltRight") return "Alt";
  if (code.startsWith("Arrow")) return code.slice(5);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Key")) return code.slice(3);
  return code;
}

export function controlsLegend(bindings: KeyBindings): string {
  const b = mergeKeyBindings(bindings);
  return [
    `${codeLabel(b.up)}${codeLabel(b.left)}${codeLabel(b.down)}${codeLabel(b.right)} move`,
    `${codeLabel(b.pass)} pass/press`,
    `${codeLabel(b.quickBack)}/${codeLabel(b.quickForward)} pass back/forward`,
    `${codeLabel(b.shoot)} shoot`,
    `${codeLabel(b.special)} special`,
    `${codeLabel(b.cross)} cross`,
    `${codeLabel(b.through)} through`,
    `${codeLabel(b.chip)} chip`,
    `${codeLabel(b.tackle)} tackle`,
    `${codeLabel(b.secondaryPress)} 2nd press`,
    `${codeLabel(b.switch)} switch`,
    `${codeLabel(b.sprint)} sprint`,
    `${codeLabel(b.boost)} burst`,
    `${codeLabel(b.keeperCharge)} hold for keeper rush`,
    `${codeLabel(b.pause)} pause`,
    "F fullscreen",
  ].join(" · ");
}
