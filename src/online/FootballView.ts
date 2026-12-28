import type { Scene } from "three";
import type { GameDatabase } from "../core/Database";
import type { SavedSettings } from "../core/SaveManager";
import type { InputIntent } from "../football/controls/InputIntent";
import { MatchHUD } from "../football/ui/MatchHUD";
import { Football } from "./Football";
import type { MatchPlan, Seat } from "./protocol";

export class FootballView {
  readonly engine:Football;
  readonly hud=document.createElement("div");
  private readonly details:MatchHUD;
  private readonly result=document.createElement("section");
  private readonly title=document.createElement("strong");
  private readonly score=document.createElement("div");
  onMenu?:()=>void;
  onRematch?:()=>void;
  get camera(){return this.engine.match.camera.camera;}
  get env(){return this.engine.match.env;}
  setAspect(aspect:number){this.engine.match.camera.setAspect(aspect);}

  constructor(scene:Scene,ui:HTMLElement,db:GameDatabase,plan:MatchPlan,
      private prefs:SavedSettings,private seat:Seat){
    this.engine=new Football(db,plan,scene,prefs.graphicsPreset);
    const m=this.engine.match;
    m.camera.setViewMode(prefs.viewMode??"WIDE");
    m.camera.setCameraZoom(prefs.cameraZoom);
    ui.append(this.hud);
    this.details=new MatchHUD(this.hud,false,matchMedia("(pointer: coarse)").matches);
    this.details.show();
    this.result.className="online-result";
    this.result.hidden=true;
    const buttons=document.createElement("div");
    for(const label of ["New room","Menu"]){
      const button=document.createElement("button");
      button.textContent=label;
      button.onclick=()=>label==="Menu"?this.onMenu?.():this.onRematch?.();
      buttons.append(button);
    }
    this.result.append(this.title,this.score,buttons);
    this.hud.append(this.result);
  }

  renderOnline(dt:number,intent:InputIntent){
    const e=this.engine,m=e.match;
    const follow=m.coop ? (m.coop.p2Leads===!!this.seat?m.controlled:m.coop.runner) :
      (m.userSide===(this.seat?"away":"home")?m.controlled:e.other);
    m.renderRemote(dt,follow??m.controlled,e.other,intent);
    this.details.render(m,false,this.prefs);
    const label=m.state==="GOAL_CELEBRATION"?"Goal":m.state==="HALF_TIME"?"Half time":m.state==="FULL_TIME"?"Full time":"";
    this.result.hidden=!label;
    if(label){
      this.title.textContent=label;
      this.score.textContent=m.home.record.abbreviation+"  "+m.homeScore+" – "+m.awayScore+"  "+m.away.record.abbreviation;
      this.result.lastElementChild!.toggleAttribute("hidden",m.state!=="FULL_TIME");
    }
  }
}
