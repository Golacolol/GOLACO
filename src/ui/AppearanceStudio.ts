import { assetUrl } from "../core/assetUrl";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { reviewedTone } from "../data/RosterLooks";
import { portraits } from "../data/SeasonDetails";
import type {PlayerRecord} from "../data/schema";
import { teamHomeKit } from "../football/teams/KitClash";
import { kitDraft, kitEditForm, saveKitPlayer } from "./KitPlayerEditor";
import { KitPanelPreview } from "./KitPanelPreview";
import { studioPhoto } from "./StudioPhoto";

declare const __STUDIO_PORTRAITS__: Record<string,string>;

export function lookStatus(p:PlayerRecord) {
  if (p.appearance?.customLook) return "Edited";
  return reviewedTone(p)!=null || portraits[p.id] ? "Matched" : "Check";
}

export async function startStudio() {
  document.title="Appearance Studio · Golaço";
  document.body.className="appearance-studio";
  document.body.innerHTML=`<main><nav><h1>GOLAÇO <span>Appearance Studio</span></h1>
    <button id="export">Export edits</button><a href="?">Game</a></nav>
    <div class="roster"><input id="filter" type="search" placeholder="Find team or player" aria-label="Find team or player">
    <select id="club" aria-label="Team"></select><select id="person" aria-label="Player"></select>
    <button id="next">Next ›</button><button id="unchecked">Next unchecked</button></div>
    <p id="progress" role="status">Loading squads…</p>
    <div class="kit-quick-edit" id="workspace"></div>
    <p>Saved in this browser. Export includes player edits across teams and excludes photos.</p></main>`;
  const el=(id:string)=>document.getElementById(id)!;
  const club=el("club") as HTMLSelectElement, person=el("person") as HTMLSelectElement;
  const filter=el("filter") as HTMLInputElement, workspace=el("workspace"), progress=el("progress");
  const save=new SaveManager();
  const db=await GameDatabase.load(save);
  const teams=[...db.teams.values()].map(team=>({team,squad:db.getSquad(team.id)}))
    .filter(t=>t.squad.length).sort((a,b)=>a.team.name.localeCompare(b.team.name));
  const preview=new KitPanelPreview();
  let dirty=false, release:(()=>void)|undefined, frame=0;
  let selectedTeam="", selectedPlayer="";
  const leave=()=>!dirty || confirm("Discard unsaved changes to this player?");
  window.onbeforeunload=e=>{ if(dirty) { e.preventDefault(); e.returnValue=true; } };
  const teamRow=()=>teams.find(t=>t.team.id===club.value)!;
  function list(id:string) {
    const {squad}=teamRow();
    person.replaceChildren(...squad.map(({player:p,shirtNumber:n})=>new Option(n+" · "+p.name+" · "+lookStatus(p),p.id)));
    if(squad.some(s=>s.player.id===id)) person.value=id;
    const check=squad.filter(s=>lookStatus(s.player)==="Check").length;
    progress.textContent=`${squad.length-check} of ${squad.length} matched or edited · ${check} to check`;
  }
  function open() {
    cancelAnimationFrame(frame);
    release?.();
    dirty=false;
    selectedTeam=club.value;
    selectedPlayer=person.value;
    const {team,squad}=teamRow();
    const sp=squad.find(s=>s.player.id===person.value)!;
    const form=kitEditForm(sp);
    workspace.replaceChildren(form);
    const photo=document.createElement("section");
    photo.className="photo";
    const print=form.querySelector<HTMLElement>("[data-print]")!;
    print.style.display="none";
    print.querySelectorAll("input").forEach(input=>input.required=false);
    form.noValidate=true;
    form.append(photo);
    let portrait=sp.player.appearance?.portraitAsset;
    studioPhoto(photo,form.querySelector('[data-edit-field="skinTone"]')!,src=>{portrait=src;dirty=true;});
    const draft=()=>{
      const row=kitDraft(form,sp);
      row.player.appearance!.portraitAsset=portrait;
      return {...row, membership:sp.membership,shirtNumber:sp.shirtNumber};
    };
    const draw=()=>preview.showPlayers([{sp:draft(),side:"home",kit:teamHomeKit(team),selected:true}]);
    const existing=document.createElement("img");
    existing.alt="Current player portrait";
    existing.onerror=()=>existing.remove();
    const bundled=typeof __STUDIO_PORTRAITS__==="undefined" ? undefined : __STUDIO_PORTRAITS__[sp.player.id];
    if (portrait || bundled) {
      existing.src=assetUrl(portrait || "assets/players/"+bundled);
      photo.querySelector("h3")!.after(existing);
    }
    const advance=document.createElement("button");
    advance.textContent="Save & next";
    form.querySelector("header")!.append(advance);
    form.querySelector("[data-cancel]")!.textContent="Revert";
    form.onclick=e=>{
      const b=(e.target as HTMLElement).closest("button");
      if(b?.hasAttribute("data-cancel")) open();
      if(b?.dataset.angle) preview.angle(b.dataset.angle);
      if(b?.dataset.preview) preview.toggle("detail");
    };
    form.oninput=e=>{
      if(!(e.target as Element).matches("[data-edit-field]")) return;
      dirty=true;
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(draw);
    };
    form.onsubmit=e=>{
      e.preventDefault();
      try {
        saveKitPlayer(db,save,draft());
        dirty=false;
        list(selectedPlayer);
        if(portrait) {
          existing.src=assetUrl(portrait);
          photo.querySelector("h3")!.after(existing);
        } else if(portrait===null) existing.remove();
        if(e.submitter===advance) el("next").click();
        progress.textContent="Saved · "+progress.textContent;
      } catch { progress.textContent="Save failed. Check browser storage or try without the portrait."; }
    };
    const host=form.querySelector<HTMLElement>(".kit-preview-host")!;
    try { release=preview.beginEdit(host); draw(); }
    catch { host.textContent="3D preview unavailable. You can still edit and save."; }
  }
  function search(preferred="") {
    const q=filter.value.toLowerCase().trim();
    const matches=teams.filter(({team,squad})=>team.name.toLowerCase().includes(q)||squad.some(s=>s.player.name.toLowerCase().includes(q)));
    if(!matches.length) { progress.textContent="No matching team or player"; return; }
    club.replaceChildren(...matches.map(({team})=>new Option(team.name,team.id)));
    if(matches.some(t=>t.team.id===preferred)) club.value=preferred;
    choose();
  }
  function choose(){
    list(teamRow().squad.find(s=>s.player.name.toLowerCase().includes(filter.value.toLowerCase().trim()))?.player.id ?? "");
    open();
  }
  filter.oninput=()=>{ if(leave()) search(); else filter.value=""; };
  club.onchange=()=>{ if(leave()) choose(); else club.value=selectedTeam; };
  person.onchange=()=>{ if(leave()) open(); else person.value=selectedPlayer; };
  el("next").onclick=()=>{
    if(!leave()) return;
    if(person.selectedIndex+1===person.length) {
      club.selectedIndex=(club.selectedIndex+1)%club.length;
      list("");
    } else person.selectedIndex++;
    open();
  };
  el("unchecked").onclick=()=>{
    if(!leave()) return;
    const squad=teamRow().squad;
    for(let i=1;i<=squad.length;i++) {
      const index=(person.selectedIndex+i)%squad.length;
      if(lookStatus(squad[index].player)==="Check") {
        person.selectedIndex=index;
        open();
        return;
      }
    }
    progress.textContent="Everyone in this squad is matched or edited.";
  };
  el("export").onclick=()=>{
    const rows=(save.data.players as PlayerRecord[]).filter(p=>p.appearance?.customLook).map(p=>{
      const {bodyModel,skinTone,hairStyle,hairVolume,headScale,hairColor,beard,sleeveStyle}=p.appearance!;
      return {id:p.id,name:p.name,heightCm:p.heightCm,weightKg:p.weightKg,bodyModel,skinTone,hairStyle,hairVolume,headScale,hairColor,beard:beard??null,sleeveStyle};
    });
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));
    link.download="golaco-appearances.json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  search("classic_milan_1988_89");
  let previous=performance.now();
  function tick(now:number) {
    preview.tick(Math.min((now-previous)/1000,.05));
    previous=now;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
