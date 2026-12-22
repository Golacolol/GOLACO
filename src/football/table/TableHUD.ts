import { MatchCard } from "../../ui/MatchCard";
import { MatchHUD } from "../ui/MatchHUD";
import type { Player } from "../players/Player";
import type { Team } from "../teams/Team";
import { figurePlayer, type Side, type TablePlayers } from "./TableFormation";
import type { TableMatch } from "./TableMatch";

export class TableHUD {
  readonly root=document.createElement("div");
  onTool?: (tool:string)=>void;
  onSensitivity?: (value:number,save:boolean)=>void;
  private score:MatchCard;
  private details:MatchHUD;
  private result=document.createElement("section");
  private help:HTMLElement;
  private nudge:HTMLButtonElement;
  private lineup:Player[]=[];
  private rows:(Player|undefined)[][]=[];
  controlled:Player|null=null;
  readonly untimed=true;
  readonly kickOffTime="";
  readonly clock={duration:0,display:()=>this.status()};
  get home(){return this.teams.home;}
  get away(){return this.teams.away;}
  get stadium(){return this.match.stadium;}
  get ball(){return this.match.ball;}
  get homeScore(){return this.match.homeScore;}
  get awayScore(){return this.match.awayScore;}
  get goals(){return this.match.goals;}
  get userSide(){return this.match.config.humanSide;}
  get autoplay(){return this.match.control.automatic;}
  get possessing(){return this.controlled;}
  get shootCharge(){return 0;}
  passMeterFor(){return 0;}
  allPlayers(){return this.lineup;}

  constructor(parent:HTMLElement,private match:TableMatch,private teams:Record<Side,Team>,private players:TablePlayers) {
    const sensitivity=match.config.sensitivity;
    this.root.className="table-hud";
    this.root.innerHTML=`
      <label class="rod-slider">Rod sensitivity <output>${sensitivity}%</output>
        <input aria-label="Rod sensitivity" type="range" min="25" max="200" step="5" value="${sensitivity}">
      </label>
      <div class="flick-tools">
        <button type="button" data-tool="nudge" title="Nudge the table (N)">Nudge</button>
        <button type="button" data-tool="pause" aria-label="Pause">Ⅱ</button>
        <button type="button" data-tool="in" aria-label="Zoom in">+</button>
        <button type="button" data-tool="out" aria-label="Zoom out">−</button>
        <button type="button" data-tool="view" aria-label="Change view">V</button>
      </div>
      <div class="flick-hud-help" data-help></div>`;
    this.result.className="table-result";
    this.result.hidden=true;
    this.result.innerHTML='<strong role="status"></strong><div><button type="button" data-tool="restart">Restart</button><button type="button" data-tool="new">New game</button></div>';
    this.root.append(this.result);
    this.help=this.root.querySelector("[data-help]")!;
    this.nudge=this.root.querySelector('[data-tool="nudge"]')!;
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
    this.score=new MatchCard(this.root);
    this.details=new MatchHUD(this.root,true,false,()=>this.onTool?.("formation"));
    this.rebuild();
  }

  rebuild(){
    this.lineup=[];
    this.rows=this.match.rods.map(rod=>rod.manZs.map((_,i)=>{
      const sp=figurePlayer(this.players,rod,i,this.match.rods);
      if(!sp) return;
      const p=this.teams[rod.spec.side].makePlayer(sp,rod.spec.role);
      this.lineup.push(p);
      return p;
    }));
  }

  recordGoal(side:Side){
    const hit=this.ball.lastTouch;
    if(!hit) return;
    const row=this.match.rods.findIndex(r=>r.spec.side===hit.side && r.spec.index===hit.rod);
    const p=this.rows[row]?.[hit.man];
    if(p) this.goals.push({scoringTeam:side,scorerId:p.id,scorerName:p.displayName,
      scorerNumber:p.shirtNumber,ownGoal:p.side!==side,homeScore:this.homeScore,awayScore:this.awayScore,
      shotType:"open",venueId:this.stadium.record.id,gameTime:0});
  }

  private status(){
    const {phase,config,intent,rods}=this.match;
    const active=rods.filter(r=>r.spec.side===this.userSide && intent[this.userSide].selected.includes(r.spec.index));
    const label=phase==="serve"?"SERVE":(config.autoRod?"AUTO ":"")+active.map(r=>r.spec.role).join("+");
    return this.teams[this.userSide].record.abbreviation+" · "+label+" · FIRST TO "+config.firstTo;
  }

  show(){this.root.hidden=false;this.details.show();}
  hide(){this.root.hidden=true;this.details.hide();this.score.hide();}

  update(){
    const {phase,winner,layout,rods,intent,config}=this.match;
    const focus:Record<Side,Player|null>={home:null,away:null};
    const best={home:Infinity,away:Infinity};
    rods.forEach((rod,row)=>{
      const {side,index,x}=rod.spec;
      this.rows[row].forEach((p,i)=>{
        if(!p) return;
        p.x=x;
        p.z=rod.manZs[i]+rod.slide*rod.maxSlide;
        p.vz=rod.slideVelocity;
        const distance=p.distTo(this.ball.x,this.ball.z);
        if(intent[side].selected.includes(index) && distance<best[side]){
          best[side]=distance;
          focus[side]=p;
        }
      });
    });
    const selected=focus[this.userSide];
    const changed=this.controlled!==selected;
    this.controlled=selected;
    this.details.renderPlayers(this,layout.dims.length,layout.dims.width,changed,focus);
    const ceremony=phase==="goal"?"goal":phase==="over"?"full":null;
    if(ceremony){
      if(this.score.root.hidden || this.score.root.dataset.phase!==ceremony) this.score.show(this,ceremony);
    } else this.score.compact(this);
    const over=phase==="over" && !!winner;
    this.root.classList.toggle("game-over",over);
    this.result.hidden=!over;
    if(over && winner && this.result.parentElement!==this.score.root){
      this.result.querySelector("strong")!.textContent=this.teams[winner].record.name+" win!";
      this.score.root.append(this.result);
    } else if(!over && this.result.parentElement!==this.root) this.root.append(this.result);
    this.nudge.disabled=phase!=="play" || this.match.nudgeCooldown>0;
    const second=config.opponent==="HUMAN"?" · 6–9 / IJKL / Enter":"";
    const help="← → Rod · ↑ ↓ Slide · Space Strike · Shift Spin · N Nudge"+second+" · V View · + / − Zoom";
    if(this.help.textContent!==help) this.help.textContent=help;
  }

  dispose(){this.details.dispose();this.score.dispose();this.root.remove();}
}
