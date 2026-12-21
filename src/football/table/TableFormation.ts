import type { SquadPlayer } from "../../core/Database";
import { contrastingKitText } from "../../ui/kitContrast";
import { TABLE_FORMATS, layoutById, type TableLayout, type RodSpec } from "./TableLayouts";
import { createRodState, type TableRodState } from "./TableRod";
import type { TableBallState } from "./TableBall";

export type Side = RodSpec["side"];
export type Formation = Record<Side,TableLayout["menPerRod"]>;
export type TablePlayers = Record<Side,SquadPlayer[]>;

export function formationOf(rods: TableRodState[]): Formation {
  const shape: Formation = {home:[1,2,5,3],away:[1,2,5,3]};
  for (const {spec} of rods) shape[spec.side][spec.index]=spec.men;
  return shape;
}

// A three-figure goalkeeper row uses the keeper in the middle and two
// extra squad members on the wings. Keep the starting ten on the other rods.
export function figurePlayer(players: TablePlayers, rod: TableRodState, index:number, rods: TableRodState[]) {
  const squad = players[rod.spec.side];
  if (rod.spec.role==="GK") {
    return squad[rod.spec.men===1 || index===1 ? 0 : index===0 ? 11 : 12];
  }
  const first=rods[rod.spec.side==="home"?0:4];
  let slot=1+index;
  for (const row of rods) {
    if (row.spec.side===rod.spec.side && row.spec.index>0 && row.spec.index<rod.spec.index) slot+=row.spec.men;
  }
  return squad[slot>10 ? slot+first.spec.men-1 : slot];
}

export function drawTablePitch(canvas:HTMLCanvasElement,layout:TableLayout,rods:TableRodState[],
    colors:Record<Side,string>, ball?:TableBallState, players?:TablePlayers) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const {width,length}=layout.dims;
  ctx.setTransform(canvas.width/320,0,0,canvas.height/208,0,0);
  ctx.fillStyle=players?"#104934":"#04191cec";
  ctx.fillRect(0,0,320,208);
  ctx.strokeStyle="#e0fff680";
  ctx.lineWidth=1;
  ctx.strokeRect(12,8,296,192);
  ctx.strokeRect(12,8,148,192);
  ctx.strokeRect(12,62,44,84);
  ctx.strokeRect(264,62,44,84);
  const circle=(x:number,z:number,r:number)=>{
    ctx.beginPath(); ctx.arc(x,z,r,0,Math.PI*2); ctx.stroke();
  };
  circle(160,104,24);
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.font="bold 10px system-ui";
  for (const rod of rods) {
    const x=160+296*rod.spec.x/length;
    ctx.strokeStyle="#c7dddf66";
    ctx.beginPath(); ctx.moveTo(x,8); ctx.lineTo(x,200); ctx.stroke();
    const color=colors[rod.spec.side];
    rod.manZs.forEach((local,i)=>{
      const z=104+192*(local+rod.slide*rod.maxSlide)/width;
      ctx.fillStyle=color;
      ctx.strokeStyle="#ffffffcf";
      circle(x,z,players?10:5);
      ctx.fill();
      if (players) {
        const member=figurePlayer(players,rod,i,rods);
        ctx.fillStyle=contrastingKitText(color);
        ctx.fillText(String(member?.shirtNumber || "–"),x,z);
      }
    });
  }
  if (ball) {
    ctx.fillStyle="#ffdc59"; ctx.strokeStyle="#000";
    circle(160+296*ball.x/length,104+192*ball.z/width,5.5);
    ctx.fill();
  }
}

export class TableFormation {
  readonly root=document.createElement("div");
  private draft: Formation;
  constructor(parent:HTMLElement, layout:TableLayout, rods:TableRodState[], players:TablePlayers,
    colors:Record<Side,string>, names:Record<Side,string>, done:(apply:boolean)=>void) {
    this.root.className="table-formation";
    this.root.setAttribute("role","dialog");
    this.root.setAttribute("aria-label","Foosball formation");
    this.draft=formationOf(rods);
    this.root.innerHTML=`<section>
      <h2>Formation</h2>
      <canvas width="960" height="624" aria-label="Rod formation preview"></canvas>
      <div class="table-shapes"></div>
      <footer><button type="button" data-cancel>Cancel</button><button type="button" data-apply>Apply</button></footer>
    </section>`;
    const draw=()=>{
      const preview=rods.map(({spec})=>createRodState({...spec,men:this.draft[spec.side][spec.index]},layout.dims));
      drawTablePitch(this.root.querySelector("canvas")!,layout,preview,colors,undefined,players);
    };
    for(const side of ["home","away"] as const) {
      const group=document.createElement("fieldset");
      group.innerHTML=`<legend></legend><select aria-label="${side} formation"></select>
        <div class="table-counts"></div>`;
      group.querySelector("legend")!.textContent=names[side];
      const preset=group.querySelector("select")!;
      const inputs: HTMLSelectElement[]=[];
      const choices = new Map<string,TableLayout["menPerRod"]>();
      for(const id of ["FRENCH_CLASSIC","SPANISH_CLASSIC","VALENCIAN","AMERICAN_THREE"] as const) {
        preset.add(new Option(TABLE_FORMATS[id],id));
        choices.set(id,layoutById(id).menPerRod);
      }
      preset.add(new Option("Custom","custom"));
      const sync=()=>{
        preset.value=[...choices].find(([,shape])=>shape.join()===this.draft[side].join())?.[0] ?? "custom";
        inputs.forEach((input,i)=>input.value=String(this.draft[side][i]));
        draw();
      };
      ["GK","DEF","MID","ATT"].forEach((label,i)=>{
        const field=document.createElement("label");
        field.textContent=label;
        const input=document.createElement("select");
        input.setAttribute("aria-label",side+" "+label);
        for (const n of i===0?[1,3]:[1,2,3,4,5]) input.add(new Option(String(n),String(n)));
        input.onchange=()=>{this.draft[side][i]=Number(input.value);sync();};
        inputs.push(input);
        field.append(input);
        group.querySelector(".table-counts")!.append(field);
      });
      preset.onchange=()=>{
        const shape=choices.get(preset.value);
        if (shape) {this.draft[side]=[...shape];sync();}
        else inputs[1].focus();
      };
      this.root.querySelector(".table-shapes")!.append(group);
      sync();
    }
    this.root.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick=()=>done(false);
    this.root.querySelector<HTMLButtonElement>("[data-apply]")!.onclick=()=>done(true);
    this.root.onkeydown=e=>{if(e.key!=="Escape") e.stopPropagation();};
    parent.append(this.root);
    this.root.querySelector("select")!.focus();
  }
  close() {
    this.root.remove();
    return this.draft;
  }
}
