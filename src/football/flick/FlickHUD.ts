import { MatchCard } from "../../ui/MatchCard";
import { MatchHUD } from "../ui/MatchHUD";
import type { SquadPlayer } from "../../core/Database";
import type { Player } from "../players/Player";
import type { Team } from "../teams/Team";
import type { FlickFigureState, FlickSide } from "./FlickFigure";
import type { FlickMatch } from "./FlickMatch";
import { FLICK_PITCH } from "./FlickPitch";

/** Project the counters onto Football's player cards, power meter and radar.
 * The flick engine remains the only authority for position and velocity. */
export class FlickHUD {
  onTool?: (tool:string)=>void;
  readonly root=document.createElement("div");
  private readonly score:MatchCard;
  private readonly details:MatchHUD;
  private readonly banner=document.createElement("div");
  private readonly counters=new Map<string,Player>();
  private lineup:Player[]=[];
  private dirty=true;
  private lastClock="";
  controlled:Player|null=null;
  shootCharge=0;
  readonly untimed=true;
  readonly kickOffTime="";
  readonly clock={duration:0,display:()=>this.turnText()};
  get home(){return this.teams.home;}
  get away(){return this.teams.away;}
  get stadium(){return this.match.stadium;}
  get ball(){return this.match.ball;}
  get homeScore(){return this.match.homeScore;}
  get awayScore(){return this.match.awayScore;}
  get goals(){return this.match.goals;}
  get resultLabel(){return this.match.winner ? this.teams[this.match.winner].record.name+" win" : "";}
  get userSide(){return this.controlled?.side ?? this.match.config.humanSide;}
  get autoplay(){return !this.controlled;}
  get possessing(){return this.controlled;}
  passMeterFor(){return 0;}
  allPlayers(){return this.lineup;}
  player(id?:string|null){return id ? this.counters.get(id) : undefined;}

  constructor(parent:HTMLElement,private match:FlickMatch,private teams:Record<FlickSide,Team>) {
    this.root.className="flick-hud";
    this.root.innerHTML=`
      <div class="flick-tools">
        <button type="button" data-tool="pause" aria-label="Pause">Ⅱ</button>
        <button type="button" data-tool="in" aria-label="Zoom in">+</button>
        <button type="button" data-tool="out" aria-label="Zoom out">−</button>
        <button type="button" data-tool="view" aria-label="Change view">V</button>
      </div>
      <div class="flick-orbit flick-tools">
        <button type="button" data-tool="left" aria-label="Rotate left" title="Rotate left (Q)">↶</button>
        <button type="button" data-tool="right" aria-label="Rotate right" title="Rotate right (E)">↷</button>
        <button type="button" data-tool="reset" aria-label="Reset both formations" title="Reset both formations">Reset</button>
      </div>`;
    this.root.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button=>{
      button.onclick=()=>{button.blur();this.onTool?.(button.dataset.tool!);};
    });
    this.banner.className="hud-auto";
    this.banner.hidden=true;
    this.banner.setAttribute("role","status");
    this.root.append(this.banner);
    parent.appendChild(this.root);
    this.score=new MatchCard(this.root);
    this.details=new MatchHUD(this.root,true,false,()=>this.onTool?.("formation"));
  }

  assign(piece:FlickFigureState,sp:SquadPlayer,slot:string) {
    this.counters.set(piece.id,this.teams[piece.side].makePlayer(sp,slot));
    this.dirty=true;
  }

  private turnText(){
    const {turnSide,config}=this.match;
    const turn=config.turnBased ? this.teams[turnSide].record.abbreviation+" TURN" : "OPEN PLAY";
    return turn+" · FIRST TO "+config.firstTo;
  }

  show(){this.root.hidden=false;this.details.show();}
  hide(){this.root.hidden=true;this.details.hide();this.score.hide();}

  update(selected:string|null,banner:string|null){
    const {phase,figures}=this.match;
    const active=this.player(selected) ?? null;
    const refresh=this.dirty || active!==this.controlled;
    if(this.dirty) {
      this.lineup=Array.from(this.counters.values());
      this.dirty=false;
    }
    this.controlled=active;
    for(const f of figures){
      const p=this.counters.get(f.id);
      if(!p) continue;
      p.x=f.x; p.z=f.z; p.vx=f.vx; p.vz=f.vz;
    }
    this.details.renderPlayers(this,FLICK_PITCH.length,FLICK_PITCH.width,refresh);
    const ceremony=phase==="goal"?"goal":phase==="over"?"full":null;
    if(ceremony) {
      if(this.score.root.hidden || this.score.root.dataset.phase!==ceremony) this.score.show(this,ceremony);
    } else this.score.compact(this);
    this.banner.hidden=!banner;
    if(banner && this.banner.textContent!==banner) this.banner.textContent=banner;
    const clock=ceremony ? (phase==="goal"?"GOAL":this.resultLabel) : this.turnText();
    const key=clock+"|"+this.homeScore+"|"+this.awayScore;
    if(this.lastClock===key) return;
    this.lastClock=key;
    const home=this.home.record,away=this.away.record;
    this.stadium.scoreboard.draw({homeAbbr:home.abbreviation,awayAbbr:away.abbreviation,
      homeName:home.name,awayName:away.name,homeColor:this.home.kit.shirt,awayColor:this.away.kit.shirt,
      home:this.homeScore,away:this.awayScore,clock,state:phase});
  }

  dispose(){this.details.dispose();this.score.dispose();this.root.remove();}
}
