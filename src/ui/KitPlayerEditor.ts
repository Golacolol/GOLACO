import type { GameDatabase, SquadPlayer } from "../core/Database";
import { MITEAM_TEAM_ID, type SaveManager } from "../core/SaveManager";
import type { PlayerRecord, TeamMembership } from "../data/schema";
import { applyPhysicalToAppearance, resolvePlayerRatings } from "../football/players/PlayerStats";
import { shirtFonts, type ShirtPrint } from "../football/players/ShirtPrint";
import { appearanceFields, readAppearance } from "./AppearanceFields";
import { kitSurnameFromName } from "./Portrait";
import type { KitPanelPreview } from "./KitPanelPreview";

type Model = Parameters<KitPanelPreview["showPlayers"]>[0][number];

// Persist just the edited records. A failed localStorage write leaves both
// the live player and the previous save intact.
export function saveKitPlayer(db:GameDatabase, save:SaveManager, draft:SquadPlayer): SquadPlayer {
  const id = draft.player.id, team = draft.membership.teamId;
  const member = db.membershipsForTeam(team).find(m => m.playerId === id);
  const player = db.players.get(id);
  if (!member || !player) throw new Error("Player no longer in this squad");
  const previous = save.data;
  const membership = {...member, shirtNumber:draft.shirtNumber, shirtPrint:draft.membership.shirtPrint};
  const updated = {...draft.player, overall:resolvePlayerRatings(draft.player).overall};
  const mt = previous.miteam;
  const miteam = team === MITEAM_TEAM_ID && mt ? {...mt, roster:mt.roster.map(row =>
    row.playerId === id ? {...row,shirtNumber:draft.shirtNumber} : row)} : mt;
  save.data = {...previous, miteam,
    players:[...(previous.players as PlayerRecord[]).filter(p=>p.id!==id),updated],
    memberships:[...(previous.memberships as TeamMembership[]).filter(m=>m.teamId!==team || m.playerId!==id),membership],
  };
  try { save.save(); }
  catch (error) { save.data = previous; throw error; }
  Object.assign(player,updated);
  Object.assign(member,membership);
  return db.resolveSquadPlayer(member);
}

function range(key:string, label:string, value:number, min:number, max:number, unit="%", step=1) {
  return `<label class="kit-range"><span>${label} <output></output></span>
    <input type="range" data-edit-field="${key}" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${unit}"></label>`;
}

function font(key:string, label:string, current:keyof typeof shirtFonts) {
  return `<label>${label}<select data-edit-field="${key}">${Object.keys(shirtFonts).map(f =>
    `<option value="${f}" ${current===f?"selected":""}>${f[0].toUpperCase()+f.slice(1)}</option>`).join("")}</select></label>`;
}

export function kitEditForm(sp: SquadPlayer) {
  const a = sp.player.appearance ?? {}, print = sp.membership.shirtPrint ?? {};
  const form = document.createElement("form");
  form.innerHTML = `
    <header><h2></h2><button type="button" data-cancel>Cancel</button><button class="kit-save" type="submit">Save</button></header>
    <section aria-label="Appearance"><h3>Appearance</h3>
      ${appearanceFields(a)}
      ${range("hairVolume","Hair volume",Math.round((a.hairVolume??1)*100),85,140)}
      ${range("headScale","Head size",Math.round((a.headScale??1)*100),90,112)}
      ${range("heightCm","Height",sp.player.heightCm??Math.round(165+((a.heightScale??1)-.92)*175),150,220," cm")}
      ${range("weightKg","Weight",sp.player.weightKg??76,50,120," kg")}
      <label>Sleeves<select data-edit-field="sleeveStyle"><option value="short">Short</option>
        <option value="long" ${a.sleeveStyle==="long"?"selected":""}>Long</option></select></label>
    </section>
    <div class="kit-edit-stage">
      <div class="kit-preview-host" role="img" aria-label="Selected player. Drag to turn."></div>
      <div class="kit-angles">
        <button type="button" data-angle="front">Front</button><button type="button" data-angle="back">Back</button>
        <button type="button" data-preview="detail">Detail</button>
      </div>
    </div>
    <section aria-label="Shirt printing" data-print><h3>Shirt back</h3>
      <label>Shirt name<input data-edit-field="shirtName" maxlength="24" autocomplete="off" spellcheck="false"></label>
      <label>Number<input data-edit-field="number" type="number" inputmode="numeric" required min="1" max="99" value="${sp.shirtNumber}"></label>
      ${font("nameFont","Name font",print.nameFont??"classic")}
      ${range("nameSize","Name size",Math.round((print.nameSize??1)*100),65,140,"%",5)}
      ${font("numberFont","Number font",print.numberFont??"block")}
      ${range("numberSize","Number size",Math.round((print.numberSize??1)*100),65,130,"%",5)}
      <label class="kit-plate"><input type="checkbox" data-edit-field="namePlate" ${print.namePlate?"checked":""}>Name backing</label>
      <p role="alert"></p>
    </section>`;
  form.querySelector("h2")!.textContent = sp.player.name;
  const name = form.querySelector<HTMLInputElement>('[data-edit-field="shirtName"]')!;
  name.placeholder = kitSurnameFromName(sp.player.displayName || sp.player.name);
  name.value = print.name ?? name.placeholder;
  const update = () => {
    for (const el of form.querySelectorAll<HTMLInputElement>("[data-unit]")) {
      el.closest("label")!.querySelector("output")!.textContent = el.value + el.dataset.unit;
    }
  };
  update();
  form.addEventListener("input",update);
  return form;
}

export function kitDraft(form: HTMLFormElement, sp: SquadPlayer): SquadPlayer {
  const field = (key:string) => form.querySelector<HTMLInputElement>(`[data-edit-field="${key}"]`)!;
  const read = (key:string) => field(key).value;
  const measured = (key:"heightCm"|"weightKg") =>
    read(key) === field(key).defaultValue ? sp.player[key] : Number(read(key));
  const heightCm = measured("heightCm"), weightKg = measured("weightKg");
  const appearance = applyPhysicalToAppearance({
    ...sp.player.appearance,...readAppearance(read),
    hairVolume:Number(read("hairVolume"))/100, headScale:Number(read("headScale"))/100,
    sleeveStyle:read("sleeveStyle")==="long" ? "long" as const : "short" as const,
  },heightCm,weightKg);
  const player = {...sp.player,appearance,heightCm,weightKg};
  const name = read("shirtName").trim().toUpperCase();
  const shirtPrint:ShirtPrint = {
    name:name && name !== field("shirtName").placeholder ? name : undefined,
    nameFont:read("nameFont") as keyof typeof shirtFonts,
    numberFont:read("numberFont") as keyof typeof shirtFonts,
    nameSize:Number(read("nameSize"))/100, numberSize:Number(read("numberSize"))/100,
    namePlate:field("namePlate").checked,
  };
  const shirtNumber = field("number").validity.valid ? Number(read("number")) : sp.shirtNumber;
  const membership = {...sp.membership,shirtNumber,shirtPrint};
  const attrs = resolvePlayerRatings(player,membership.ratingOverride);
  return {player,membership,shirtNumber,attrs,overall:attrs.overall};
}

export function openKitEditor(parent:HTMLElement, model:Model, preview:KitPanelPreview,
  save:(draft:SquadPlayer)=>void, finish:()=>void) {
  const dialog = document.createElement("dialog");
  dialog.className = "kit-quick-edit";
  dialog.setAttribute("aria-label","Edit player");
  const form = kitEditForm(model.sp);
  dialog.append(form);
  parent.append(dialog);
  dialog.showModal();
  const restore = preview.beginEdit(form.querySelector<HTMLElement>(".kit-preview-host")!);
  let frame = 0;
  const draw = () => {
    frame = 0;
    preview.showPlayers([{...model,selected:true,sp:kitDraft(form,model.sp)}]);
  };
  draw();
  const close = () => {
    cancelAnimationFrame(frame);
    dialog.close();
    dialog.remove();
    restore();
    finish();
  };
  dialog.oncancel = e => { e.preventDefault(); close(); };
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onkeyup = e => e.stopPropagation();
  dialog.onclick = e => {
    e.stopPropagation();
    const button = (e.target as Element).closest("button");
    if (!button) return;
    if (button.hasAttribute("data-cancel")) close();
    else if (button.dataset.angle) preview.angle(button.dataset.angle);
    else if (button.dataset.preview) preview.toggle("detail");
  };
  form.oninput = e => {
    const el = e.target as HTMLElement;
    if (el.closest("[data-print]")) preview.angle("back");
    if (!frame) frame = requestAnimationFrame(draw);
  };
  form.onsubmit = e => {
    e.preventDefault();
    try { save(kitDraft(form,model.sp)); }
    catch {
      form.querySelector('[role="alert"]')!.textContent = "Could not save. Check browser storage and try again.";
      return;
    }
    close();
  };
}
