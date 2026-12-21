import { tabletopStrip, fillTabletopCard } from "../ui/TabletopStrip";
import type { FlickFigureState } from "./FlickFigure";
import type { FlickBallState } from "./FlickBall";
import { FLICK_PITCH } from "./FlickPitch";
import type { SquadPlayer } from "../../core/Database";

/**
 * Flickball score panel — same chrome as the compact match card.
 */
export class FlickHUD {
  onTool?: (tool: string) => void;
  readonly root: HTMLElement;
  private homeAbbr: string;
  private awayAbbr: string;

  constructor(parent: HTMLElement, opts?: { homeAbbr?: string; awayAbbr?: string; homeStrip: string; awayStrip: string }) {
    this.homeAbbr = (opts?.homeAbbr || "HOME").slice(0, 4).toUpperCase();
    this.awayAbbr = (opts?.awayAbbr || "AWAY").slice(0, 4).toUpperCase();
    this.root = document.createElement("div");
    this.root.className = "hud flick-hud";
    this.root.innerHTML = `
      <div class="match-card compact" role="status">
        <div class="match-card-clock" data-turn></div>
        <div class="match-card-teams">
          <div class="match-card-club"><div class="match-card-club-text"><strong>${escapeHud(this.homeAbbr)}</strong></div></div>
          <div class="match-card-score">
            <span class="match-card-num" data-home>0</span>
            <span class="match-card-sep">–</span>
            <span class="match-card-num" data-away>0</span>
          </div>
          <div class="match-card-club away"><div class="match-card-club-text"><strong>${escapeHud(this.awayAbbr)}</strong></div></div>
        </div>
      </div>
      <div class="flick-tools">
        <button type="button" data-tool="pause" aria-label="Pause">Ⅱ</button>
        <button type="button" data-tool="in" aria-label="Zoom in">+</button>
        <button type="button" data-tool="out" aria-label="Zoom out">−</button>
        <button type="button" data-tool="view" aria-label="Change view">V</button>
      </div>
      <div class="hud-auto" data-banner hidden></div>
      <div class="flick-orbit flick-tools">
        <button type="button" data-tool="left" aria-label="Rotate left" title="Rotate left (Q)">↶</button>
        <button type="button" data-tool="right" aria-label="Rotate right" title="Rotate right (E)">↷</button>
      </div>
      ${tabletopStrip}
    `;
    parent.appendChild(this.root);
    this.root.style.setProperty("--home-strip",opts?.homeStrip ?? "#fff");
    this.root.style.setProperty("--away-strip",opts?.awayStrip ?? "#fff");
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button=>{
      button.onclick = () => {button.blur(); this.onTool?.(button.dataset.tool!);};
    });
  }

  show(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  update(opts: {
    home: number;
    away: number;
    firstTo: number;
    opponent: string;
    difficulty?: string;
    view: string;
    turn: string;
    turnBased?: boolean;
    winner?: "home" | "away" | null;

    banner?: string | null;
  }): void {
    const h = this.root.querySelector("[data-home]");
    const a = this.root.querySelector("[data-away]");
    const turn = this.root.querySelector("[data-turn]");


    const banner = this.root.querySelector<HTMLElement>("[data-banner]");
    const set = (el: Element | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    set(h,String(opts.home));
    set(a,String(opts.away));
    const club = opts.turn === "HOME" ? this.homeAbbr : this.awayAbbr;
    const label = opts.winner ? (opts.winner === "home" ? this.homeAbbr : this.awayAbbr) + " WINS"
      : opts.turnBased === false ? "OPEN PLAY" : club + " TURN";
    set(turn,`${label} · FIRST TO ${opts.firstTo}`);
    if (banner) {
      const text = opts.banner?.trim() || "";
      banner.hidden = !text;
      set(banner,text);
    }
  }

  updatePitch(figures:FlickFigureState[],ball:FlickBallState,players:Map<string,SquadPlayer>,selected:string|null) {
    const ctx=this.root.querySelector("canvas")!.getContext("2d");
    const x=(v:number)=>160+296*v/FLICK_PITCH.length;
    const z=(v:number)=>104+192*v/FLICK_PITCH.width;
    const dot=(cx:number,cz:number,r:number,color:string)=>{
      if(!ctx) return;
      ctx.beginPath();ctx.arc(x(cx),z(cz),r,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();ctx.stroke();
    };
    if (ctx) {
      ctx.fillStyle="#04191cec";
      ctx.clearRect(0,0,320,208);
      ctx.fillRect(0,0,320,208);
      ctx.strokeStyle="#ffffff88";
      ctx.strokeRect(12,8,296,192);
      ctx.strokeRect(12,8,148,192);
      ctx.strokeRect(12,62,44,84);
      ctx.strokeRect(264,62,44,84);
      dot(0,0,24,"transparent");
    }
    for (const side of ["home","away"] as const) {
      const color=this.root.style.getPropertyValue("--"+side+"-strip");
      let focus:FlickFigureState | undefined;
      let nearest=Infinity;
      for (const f of figures) {
        if (f.side!==side) continue;
        const distance=f.id===selected ? -1 : Math.hypot(f.x-ball.x,f.z-ball.z);
        if (distance<nearest) {focus=f;nearest=distance;}
        dot(f.x,f.z,6,color);
      }
      if (!focus) continue;
      dot(focus.x,focus.z,9,"transparent");
      fillTabletopCard(this.root,side,side==="home"?this.homeAbbr:this.awayAbbr,color,focus.slot,players.get(focus.id));
    }
    dot(ball.x,ball.z,5,"#ffdc59");
  }

  dispose(): void {
    this.root.remove();
  }
}

function escapeHud(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}
