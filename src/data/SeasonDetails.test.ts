/** @vitest-environment jsdom */
import pack from "../../public/data/assetPack.json";
import { setAssetPackManifestForTests } from "./AssetPack";
import { CLASSIC_TEAM_DEFINITIONS } from "./classicTeams";
import { buildClassicTeamArtifacts } from "./classicTeams/types";
import { it, expect } from "vitest";
import { reviewedTone } from "./RosterLooks";
import { seasonPlayer, seasonTeam, mergeSavedPlayer, mergeSavedTeam, portraits } from "./SeasonDetails";
import teams from "../../public/data/teams.json";
import players from "../../public/data/players.json";
import facts from "./playerMeasurements.json";
import kits from "./seasonKits.json";
import { teamHomeKit, teamResolvedAwayKit } from "../football/teams/KitClash";
import { appearanceFields, readAppearance } from "../ui/AppearanceFields";
import type { PlayerRecord, TeamRecord } from "./schema";

it("loads linked palettes for every current club without replacing them with older PNGs", () => {
  const current = (teams as TeamRecord[]).filter(t=>t.id.endsWith("_current"));
  expect(current).toHaveLength(108);
  for (const old of current) {
    const t = seasonTeam(old);
    const data = kits[t.id as keyof typeof kits];
    for (const [kit,ref] of [[teamHomeKit(t),data.home],[teamResolvedAwayKit(t),data.away]] as const) {
      expect(ref.source).toMatch(/^https:/);
      expect(kit.pattern).toBeTruthy();
      expect(kit.shirtAsset).toBeFalsy();
      for (const hex of [kit.shirt,kit.trim,kit.shorts,kit.socks]) expect(hex).toMatch(/^#[a-f0-9]{6}$/i);
    }
    expect(mergeSavedTeam(old,t,old).defaultKit).toEqual(t.defaultKit);
  }
});

it("links measurements to the right name and preserves a manually edited height", () => {
  const records = new Map((players as PlayerRecord[]).map(p=>[p.id,p]));
  for (const [id,[name,h,w,source]] of Object.entries(facts.players)) {
    const p = seasonPlayer(records.get(id)!);
    expect(p.name).toBe(name);
    expect(p.heightCm).toBe(h);
    if (w) expect(p.weightKg).toBe(w);
    expect(facts.sources[Number(source)]).toMatch(/^https:/);
  }
  const old = records.get("player_arg_people")!;
  const updated = seasonPlayer(old);
  const merged = mergeSavedPlayer(old,updated,{...old,heightCm:190});
  expect(merged.heightCm).toBe(190);
  expect(merged.weightKg).toBe(83);
  expect(merged.appearance?.skinTone).toBe(portraits[old.id].skinTone);
  expect(seasonPlayer({...old,name:"Replacement",heightCm:179}).heightCm).toBe(179);
});

it("round trips visual edits independently of the portrait photo", () => {
  const host = document.createElement("div");
  host.innerHTML = appearanceFields({ hairColor:"#abc", skinTone:.34, hairStyle:"waves", beard:"full" });
  const read = () => readAppearance(k=>host.querySelector<HTMLInputElement>(`[data-edit-field="${k}"]`)!.value);
  expect(read()).toEqual({ customLook:true, bodyModel:"male", hairColor:"#aabbcc", skinTone:.34, hairStyle:"waves", beard:"full" });
  host.querySelector<HTMLSelectElement>('[data-edit-field="beard"]')!.value="none";
  expect(read().beard).toBeUndefined();
});

it("preserves roster tones, repairs legacy presets and honours custom looks", () => {
  const records = (players as PlayerRecord[]).filter(p => !portraits[p.id] && reviewedTone(seasonPlayer(p)) == null && p.appearance?.skinTone != null);
  expect(records.length).toBeGreaterThan(2000);
  expect(records.every(p => seasonPlayer(p).appearance?.skinTone === p.appearance?.skinTone)).toBe(true);
  const old = records.find(p => p.id === "player_arsenal_kepa_arrizabalaga_13")!;
  const current = seasonPlayer(old);
  const saved = {...old,appearance:{...old.appearance,skinTone:.94}};
  expect(mergeSavedPlayer(old,current,saved).appearance?.skinTone).toBe(.28);
  const custom = {...saved,appearance:{...saved.appearance,customLook:true}};
  expect(mergeSavedPlayer(old,current,custom).appearance?.skinTone).toBe(.94);
});

it("pairs reviewed shirt photos with the right strip and keeps AC Milan striped across eras",()=>{
  setAssetPackManifestForTests(pack);
  try {
    const current=(id:string)=>seasonTeam((teams as TeamRecord[]).find(t=>t.id===id+"_current")!);
    const newcastle=current("newcastle_united");
    expect(teamHomeKit(newcastle)).toMatchObject({pattern:"Stripes",shirtAsset:"/assets/kits/newcastle_united_current_home.png"});
    expect(teamResolvedAwayKit(newcastle).shirtAsset).toContain("newcastle_united_current_away");
    expect(teamResolvedAwayKit(current("arsenal")).shirtAsset).toBeFalsy();
    expect(teamHomeKit(current("milan"))).toMatchObject({pattern:"Stripes",shirt:"#141418",trim:"#D71C30"});
    const classic=CLASSIC_TEAM_DEFINITIONS.filter(d=>/^classic_(milan|juventus|inter|argentina|newcastle)_/.test(d.teamId));
    expect(classic.length).toBeGreaterThan(10);
    for(const def of classic) {
      const {team}=buildClassicTeamArtifacts(def);
      expect(teamHomeKit(team)).toMatchObject({pattern:"Stripes",trim:def.secondaryColor});
      expect(teamResolvedAwayKit(team).pattern).not.toBe("Stripes");
    }
  } finally { setAssetPackManifestForTests(null); }
});
