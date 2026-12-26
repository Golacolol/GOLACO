/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { KitPanelPreview } from "./KitPanelPreview";
import { kitDraft, kitEditForm, openKitEditor, saveKitPlayer } from "./KitPlayerEditor";

beforeEach(() => {
  const storage = new Map<string,string>();
  vi.stubGlobal("localStorage", {getItem:(key:string)=>storage.get(key)??null,
    setItem:(key:string,value:string)=>storage.set(key,value)});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("previews a separate draft, keeps identity and saves the print for this club across reloads", async () => {
  const save = new SaveManager();
  const db = await GameDatabase.load(save);
  const member = db.memberships.find(m=>!m.to && db.players.get(m.playerId)?.primaryPosition !== "GK")!;
  const sp = db.resolveSquadPlayer(member);
  const before = JSON.stringify(sp);
  const form = kitEditForm(sp);
  const field = (key:string) => form.querySelector<HTMLInputElement>(`[data-edit-field="${key}"]`)!;
  field("shirtName").value = "The Ace";
  field("number").value = "92";
  field("namePlate").checked = true;
  field("numberFont").value = "retro";
  field("nameFont").value = "square";
  field("nameSize").value = "125";
  field("numberSize").value = "85";
  field("hairStyle").value = "cornrows";
  field("hairVolume").value = "115";
  field("headScale").value = "104";
  field("heightCm").value = "193";
  field("weightKg").value = "87";
  const draft = kitDraft(form,sp);
  expect(JSON.stringify(sp)).toBe(before);
  expect(draft.player.name).toBe(sp.player.name);
  expect(draft.player.displayName).toBe(sp.player.displayName);
  saveKitPlayer(db,save,draft);
  const cleanSave = new SaveManager();
  cleanSave.data.memberships = [];
  const blank = await GameDatabase.load(cleanSave);
  expect(blank.getSquad(member.teamId).find(row=>row.player.id===member.playerId)!.membership.shirtPrint).toBeUndefined();
  const reloaded = await GameDatabase.load(new SaveManager());
  const restored = reloaded.getSquad(member.teamId).find(row=>row.player.id===member.playerId)!;
  expect(restored.player).toMatchObject({heightCm:193,weightKg:87,appearance:{hairStyle:"cornrows",hairVolume:1.15,headScale:1.04}});
  expect(restored.shirtNumber).toBe(92);
  expect(restored.membership.shirtPrint).toEqual({name:"THE ACE",namePlate:true,nameFont:"square",numberFont:"retro",nameSize:1.25,numberSize:.85});
  expect(save.data.players).toHaveLength(1);
  expect(save.data.memberships).toHaveLength(1);
  expect(kitDraft(kitEditForm(restored),restored).membership.shirtPrint).toEqual(restored.membership.shirtPrint);
});

it("leaves the database alone if saving the draft fails",async()=>{
  const save = new SaveManager();
  const db = await GameDatabase.load(save);
  const sp = db.resolveSquadPlayer(db.memberships.find(m=>!m.to)!);
  const before = JSON.stringify(sp);
  const form = kitEditForm(sp);
  form.querySelector<HTMLInputElement>('[data-edit-field="number"]')!.value="89";
  vi.spyOn(save,"save").mockImplementation(()=>{throw new Error("Quota");});
  expect(()=>saveKitPlayer(db,save,kitDraft(form,sp))).toThrow("Quota");
  expect(JSON.stringify(sp)).toBe(before);
  expect(save.data.players).toHaveLength(0);
});

it("rotates to the print, discards cancelled edits, and saves only on confirmation", async () => {
  const db = await GameDatabase.load(new SaveManager());
  const sp = db.resolveSquadPlayer(db.memberships.find(m=>!m.to)!);
  const kit = db.getTeam(sp.membership.teamId).defaultKit;
  const parent = document.createElement("div");
  document.body.append(parent);
  const preview = new KitPanelPreview();
  const restore = vi.fn(), save = vi.fn(), finish = vi.fn();
  vi.spyOn(preview,"beginEdit").mockReturnValue(restore);
  const angle = vi.spyOn(preview,"angle").mockImplementation(()=>{});
  vi.spyOn(preview,"showPlayers").mockImplementation(()=>{});
  const original = HTMLDialogElement.prototype;
  const modal = typeof original.showModal === "function";
  if (!modal) Object.assign(original,{showModal(){},close(){}});
  try {
    for(const action of ["cancel","save"]) {
      openKitEditor(parent,{sp,side:"home",kit},preview,save,finish);
      const input = parent.querySelector<HTMLInputElement>('[data-edit-field="shirtName"]')!;
      input.value="Sibley";
      input.dispatchEvent(new Event("input",{bubbles:true}));
      expect(angle).toHaveBeenCalledWith("back");
      parent.querySelector<HTMLButtonElement>(action==="cancel"?"[data-cancel]":".kit-save")!.click();
      expect(parent.querySelector("dialog")).toBeNull();
      if (action==="cancel") expect(save).not.toHaveBeenCalled();
    }
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0].membership.shirtPrint.name).toBe("SIBLEY");
    expect(restore).toHaveBeenCalledTimes(2);
    expect(finish).toHaveBeenCalledTimes(2);
  } finally {
    parent.remove();
    if (!modal) { Reflect.deleteProperty(original,"showModal"); Reflect.deleteProperty(original,"close"); }
  }
});
