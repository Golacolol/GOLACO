import type { TeamKit } from "../../data/schema";

import { drawTablePitch, figurePlayer, type Side, type TablePlayers } from "./TableFormation";
import type { TableRodState } from "./TableRod";
import type { TableLayout } from "./TableLayouts";
import type { TableBallState } from "./TableBall";
import { tabletopStrip, fillTabletopCard } from "../ui/TabletopStrip";

export class TableHUD {
  readonly root: HTMLElement;
  onTool?: (tool:string)=>void;

  onSensitivity?: (value:number,save:boolean)=>void;
  private colors: Record<Side,string>;
  private teams: Record<Side,string>;
  constructor(parent: HTMLElement, home: string, away: string, kits: {home:TeamKit;away:TeamKit}, sensitivity:number) {
    this.colors={home:kits.home.shirt,away:kits.away.shirt};
    this.teams={home,away};
    this.root = document.createElement("div");
    this.root.className = "table-hud";
    this.root.style.setProperty("--home-strip",kits.home.shirt);
    this.root.style.setProperty("--away-strip",kits.away.shirt);
    this.root.innerHTML = `
      <label class="rod-slider">Rod sensitivity <output>${sensitivity}%</output>
        <input aria-label="Rod sensitivity" type="range" min="25" max="200" step="5" value="${sensitivity}">
      </label>
      <div class="match-card compact">
        <div class="match-card-clock" data-meta></div>
        <div class="match-card-teams">
          <div class="match-card-club"><div class="match-card-club-text"><strong data-team></strong></div></div>
          <div class="match-card-score">
            <span class="match-card-num" data-home>0</span><span class="match-card-sep">–</span>
            <span class="match-card-num" data-away>0</span>
          </div>
          <div class="match-card-club away"><div class="match-card-club-text"><strong data-team></strong></div></div>
        </div>
        <section class="table-result" hidden>
          <strong role="status"></strong>
          <div><button type="button" data-tool="restart">Restart</button>
          <button type="button" data-tool="new">New game</button></div>
        </section>
      </div>
      <div class="flick-tools">
        <button type="button" data-tool="pause" aria-label="Pause">Ⅱ</button>
        <button type="button" data-tool="in" aria-label="Zoom in">+</button>
        <button type="button" data-tool="out" aria-label="Zoom out">−</button>
        <button type="button" data-tool="view" aria-label="Change view">V</button>
      </div>
      <div class="flick-hud-help" data-help></div>
      ${tabletopStrip}
    `;
    this.root.onkeydown=e=>{if(e.key!=="Escape" && e.target instanceof HTMLButtonElement) e.stopPropagation();};
    this.root.querySelectorAll("[data-team]").forEach((el,i)=>{el.textContent=i?away:home;});
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(btn=>{
      btn.onclick=()=>{btn.blur();this.onTool?.(btn.dataset.tool!);};
    });
    const slider=this.root.querySelector("input")!;
    slider.onkeydown=e=>{if(e.key!=="Escape") e.stopPropagation();};
    slider.oninput=()=>{
      this.root.querySelector("output")!.textContent=slider.value+"%";
      this.onSensitivity?.(slider.valueAsNumber,false);
    };
    slider.onchange=()=>this.onSensitivity?.(slider.valueAsNumber,true);
    slider.onpointerup=()=>slider.blur();
    parent.appendChild(this.root);
  }

  updatePitch(layout:TableLayout, rods:TableRodState[], ball:TableBallState, players:TablePlayers,
      selected:Record<Side,number[]>): void {
    drawTablePitch(this.root.querySelector("canvas")!,layout,rods,this.colors,ball);
    for (const side of ["home","away"] as const) {
      let closest=Infinity, index=0;
      let active: TableRodState | undefined;
      for(const rod of rods) {
        if(rod.spec.side!==side || !selected[side].includes(rod.spec.index)) continue;
        rod.manZs.forEach((z,i)=>{
          const d=Math.hypot(rod.spec.x-ball.x,z+rod.slide*rod.maxSlide-ball.z);
          if (d<closest) {closest=d;active=rod;index=i;}
        });
      }
      if (!active) continue;
      const row: TableRodState=active;
      const member=figurePlayer(players,row,index,rods);
      fillTabletopCard(this.root,side,this.teams[side],this.colors[side],row.spec.role,member);
    }
  }

  show(): void { this.root.hidden = false; }
  hide(): void { this.root.hidden = true; }

  update(opts: {
    home: number; away: number; firstTo: number; opponent: string;
    view: string; autoRod: boolean; active: string;
    result: string | null; serving: string | null; winner: "home" | "away" | null;
  }): void {
    const set = (key:string,text:string)=>{
      const el=this.root.querySelector("[data-"+key+"]")!;
      if(el.textContent!==text) el.textContent=text;
    };
    const result=this.root.querySelector<HTMLElement>(".table-result")!;
    result.hidden=!opts.result;
    if (opts.result && result.dataset.winner!==opts.result) {
      result.dataset.winner=opts.result;
      result.querySelector("strong")!.textContent=opts.result+" win!";
    }
    this.root.classList.toggle("game-over",!!opts.result);
    set("home",String(opts.home));
    set("away",String(opts.away));
    const status = opts.winner ? opts.winner.toUpperCase()+" WINS" : opts.serving ? "SERVE" :
      (opts.autoRod ? "AUTO " : "")+opts.active;
    set("meta",status+" · FIRST TO "+opts.firstTo);
    const view = opts.view.replace("BIRD","BIRD’S EYE").replace("_"," ");
    const second = opts.opponent==="HUMAN" ? " · 6–9 / IJKL / Enter" : "";
    set("help",`1–4 Rod · 5 All · WASD Slide · Space Strike / Spin${second} · V ${view} · + / − Zoom`);
  }

  dispose(): void { this.root.remove(); }
}
