import { hairStyles as styles, beardStyles, type AppearanceData } from "../data/schema";

const beards = ["none", ...beardStyles] as const;

export function appearanceFields(a: AppearanceData = {}): string {
  const options = (items: readonly string[], value?: string) => items.map(item =>
    `<option value="${item}"${item === value ? " selected" : ""}>${item[0].toUpperCase()+item.slice(1)}</option>`
  ).join("");
  let color = a.hairColor ?? "#1a140f";
  if (/^#[\da-f]{3}$/i.test(color)) color = "#" + [...color.slice(1)].map(c => c+c).join("");
  if (!/^#[\da-f]{6}$/i.test(color)) color = "#1a140f";
  const tone = Number.isFinite(a.skinTone) ? a.skinTone : .55;
  return `<div class="player-card-edit-row">
    <label>Body<select data-edit-field="bodyModel">${options(["male","female"],a.bodyModel)}</select></label>
    <label>Facial hair<select data-edit-field="beard">${options(beards,a.beard)}</select></label>
  </div>
  <div class="player-card-edit-row">
    <label>Hair style<select data-edit-field="hairStyle">${options(styles,a.hairStyle)}</select></label>
    <label>Hair colour<input type="color" data-edit-field="hairColor" value="${color}"></label>
  </div><div class="player-card-edit-row" style="grid-template-columns:1fr">
    <label>Skin tone<input type="range" min="0" max="1" step="0.01" data-edit-field="skinTone" value="${tone}"
      style="background:linear-gradient(to right,#4e2c1e,#e9a97a)"></label>
  </div>`;
}

export function readAppearance(read: (field: string) => string): AppearanceData {
  const hairStyle = styles.find(s=>s===read("hairStyle"));
  const beard = beards.find(s=>s===read("beard"));
  const hairColor = read("hairColor");
  const skinTone = Number(read("skinTone"));
  if (!hairStyle || !beard || !/^#[\da-f]{6}$/i.test(hairColor) || !Number.isFinite(skinTone)) return {};
  return { customLook: true, bodyModel: read("bodyModel")==="female" ? "female" : "male", hairStyle, beard: beard === "none" ? undefined : beard, hairColor, skinTone: Math.max(0,Math.min(1,skinTone)) };
}
