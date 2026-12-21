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
      <div class="flick-hud-help" data-help></div>
    `;
    parent.appendChild(this.root);
    this.root.style.setProperty("--home-strip",opts?.homeStrip ?? "#fff");
    this.root.style.setProperty("--away-strip",opts?.awayStrip ?? "#fff");
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button=>{
      button.onclick = () => this.onTool?.(button.dataset.tool!);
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
    gkWindow?: boolean;
    winner?: "home" | "away" | null;
    hints: boolean;
    banner?: string | null;
  }): void {
    const h = this.root.querySelector("[data-home]");
    const a = this.root.querySelector("[data-away]");
    const turn = this.root.querySelector("[data-turn]");

    const help = this.root.querySelector<HTMLElement>("[data-help]");
    const banner = this.root.querySelector<HTMLElement>("[data-banner]");
    const set = (el: Element | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    set(h,String(opts.home));
    set(a,String(opts.away));
    const club = opts.turn === "HOME" ? this.homeAbbr : this.awayAbbr;
    const label = opts.winner ? (opts.winner === "home" ? this.homeAbbr : this.awayAbbr) + " WINS"
      : opts.gkWindow ? "GK" : opts.turnBased === false ? "OPEN PLAY" : club + " TURN";
    set(turn,`${label} · FIRST TO ${opts.firstTo}`);
    if (banner) {
      const text = opts.banner?.trim() || "";
      banner.hidden = !text;
      set(banner,text);
    }
    if (help) {
      help.hidden = !opts.hints || !!opts.banner || !!opts.winner;
      const mode = opts.opponent === "AI" ? "AI " + opts.difficulty : "2P";
      set(help,`${mode} · Pull back to flick · Drag keeper · V view · + / − zoom · Esc pause`);
    }
  }

  dispose(): void {
    this.root.remove();
  }
}

function escapeHud(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}
