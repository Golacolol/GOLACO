import type { TeamKit } from "../../data/schema";

export class TableHUD {
  readonly root: HTMLElement;
  onTool?: (tool:string)=>void;

  constructor(parent: HTMLElement, home: string, away: string, kits: {home:TeamKit;away:TeamKit}) {
    this.root = document.createElement("div");
    this.root.className = "table-hud";
    this.root.style.setProperty("--home-strip",kits.home.shirt);
    this.root.style.setProperty("--away-strip",kits.away.shirt);
    this.root.innerHTML = `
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
      </div>
      <div class="flick-tools">
        <button type="button" data-tool="pause" aria-label="Pause">Ⅱ</button>
        <button type="button" data-tool="in" aria-label="Zoom in">+</button>
        <button type="button" data-tool="out" aria-label="Zoom out">−</button>
        <button type="button" data-tool="view" aria-label="Change view">V</button>
      </div>
      <div class="flick-hud-help" data-help></div>
    `;
    this.root.querySelectorAll("[data-team]").forEach((el,i)=>{el.textContent=i?away:home;});
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(btn=>{
      btn.onclick=()=>{btn.blur();this.onTool?.(btn.dataset.tool!);};
    });
    parent.appendChild(this.root);
  }

  show(): void { this.root.hidden = false; }
  hide(): void { this.root.hidden = true; }

  update(opts: {
    home: number; away: number; firstTo: number; opponent: string;
    view: string; autoRod: boolean; active: string;
    serving: string | null; winner: "home" | "away" | null;
  }): void {
    const set = (key:string,text:string)=>{
      const el=this.root.querySelector("[data-"+key+"]")!;
      if(el.textContent!==text) el.textContent=text;
    };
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
