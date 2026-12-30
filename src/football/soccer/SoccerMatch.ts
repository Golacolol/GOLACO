import { hexColor } from "../../core/math";
import { MatchHUD } from "../ui/MatchHUD";
import { MatchCard } from "../../ui/MatchCard";
import * as THREE from "three";
import type { GameDatabase } from "../../core/Database";
import type { SavedSettings } from "../../core/SaveManager";
import type { FixtureRecord, KitChoice } from "../../data/schema";
import { applyStudioFigure, disposeStudioFigure, updateFigureDetail } from "../../ui/StudioFootballer";
import { GOAL_WIDTH } from "../constants";
import type { InputIntent } from "../controls/InputIntent";
import { matchLighting, resolveEnvironment } from "../environment/Environment";
import { ContactShadows } from "../players/ContactShadows";
import { updateStrideLoad } from "../players/PlayerMovement";
import type { Side } from "../players/Player";
import { createPlayerVisual, setControlledMarker, updatePlayerAnimation } from "../players/PlayerVisual";
import { Stadium } from "../stadium/Stadium";
import { resolveMatchKits } from "../teams/KitClash";
import { Team } from "../teams/Team";
import { DUEL_SECONDS, END, SIDE, SoccerEngine, GOAL_SECONDS } from "./SoccerEngine";

import { soccerLineup, type SoccerLineup } from "./SoccerLineup";

export class SoccerMatch {
  onFormation?: ()=>void;
  onMenu?: ()=>void;
  onRematch?: ()=>void;
  readonly camera = new THREE.PerspectiveCamera(47,1,.1,350);
  readonly stadium: Stadium;
  readonly engine: SoccerEngine;
  readonly env;
  readonly hud = document.createElement("div");
  private boards = new THREE.Group();
  private group = new THREE.Group();
  private shadows = new ContactShadows();
  private time = 0;
  private seenHits=0;
  private zoom = 1;
  private overhead = false;
  private focus = new THREE.Vector3();
  private worldFocus = new THREE.Vector3();
  private localCamera = new THREE.Vector3();
  private last = "";
  private teams: Record<Side,Team>;
  private banner = document.createElement("div");
  private score: MatchCard;
  private details: MatchHUD;
  readonly kickOffTime:string;
  readonly clock:{duration:number;display:()=>string};
  get home(){return this.teams.home;}
  get away(){return this.teams.away;}
  get homeScore(){return this.engine.score.home;}
  get awayScore(){return this.engine.score.away;}
  get goals(){return this.engine.goals;}
  get coop(){return this.engine.coop;}
  get firstSide(){return this.engine.versus || this.coop ? this.engine.user : undefined;}
  get secondControlled(){return this.engine.secondControlled;}
  get controlled(){return this.engine.selected;}
  get possessing(){return this.engine.owner;}
  get userSide(){return this.engine.user;}
  get autoplay(){return this.engine.control.automatic;}
  get ball(){return this.engine.ball;}
  get shootCharge(){return this.engine.charge;}
  allPlayers(){return this.engine.players;}
  passMeterFor(p:Team["players"][number]){return p===this.possessing ? this.engine.passCharge : 0;}
  private p1Color?:number;
  private p2Color?:number;
  setSelectionColors(settings:SavedSettings) {
    this.p1Color=settings.selectionColor ? hexColor(settings.selectionColor) : undefined;
    this.p2Color=settings.selectionColorP2 ? hexColor(settings.selectionColorP2) : undefined;
  }
  private finish = document.createElement("div");

  constructor(scene:THREE.Scene, ui:HTMLElement, db:GameDatabase, fixture:FixtureRecord,
    settings:SavedSettings, user:Side, simulation:boolean, lineups=new Map<string,SoccerLineup>(), choice:KitChoice="auto", pair?:{homeChoice:KitChoice;awayChoice:KitChoice},coop=false) {
    this.setSelectionColors(settings);
    const home=db.getTeam(fixture.homeTeamId), away=db.getTeam(fixture.awayTeamId);
    const kits=resolveMatchKits(home,away,pair ?? (user==="home"?{homeChoice:choice}:{awayChoice:choice}));
    const lineup=(side:Side)=>{
      const team=side==="home"?home:away;
      const line=db.getLineup(side==="home"?fixture.homeLineupId:fixture.awayLineupId,team.id);
      const pool=db.getSquad(team.id);
      const seven=soccerLineup(pool,lineups.get(team.id));
      return new Team(team,{...line,...seven},side,pool,pool,kits[side]);
    };
    this.teams={home:lineup("home"),away:lineup("away")};
    this.engine=new SoccerEngine({home:this.teams.home.players,away:this.teams.away.players},user,
      fixture.durationSeconds,simulation,settings.matchLevel,fixture.venueId,!!pair && !coop,coop);
    this.kickOffTime=fixture.time || "15:00";
    this.clock={duration:fixture.durationSeconds, display:()=>{
      const e=this.engine;
      const seconds=Math.min(5400,Math.floor(e.elapsed*5400/e.duration));
      return (e.half===1?"1ST ":"2ND ")+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    }};
    this.engine.walls=settings.soccerWalls ?? true;
    this.env=resolveEnvironment(matchLighting(settings.timeOfDay,settings.weather),settings.weather);
    const record=db.getStadium(fixture.venueId);
    this.stadium=new Stadium(scene,record,db.advertising,home.primaryColor,away.primaryColor,this.env,kits,this.teams);
    this.stadium.applyEnvironment(this.env,settings.graphicsPreset);
    // Keep the venue, terraces and pitch at their authored size. Map the
    // small-sided simulation and its goal mouth into those world units.
    const sx=record.pitchLength/(2*END), sz=record.pitchWidth/(2*SIDE);
    this.group.scale.set(sx,sx,sz);
    // Scale depth along with the ball while keeping both frames on their lines.
    this.stadium.goals.scale.set(sx,sx,sz);
    this.stadium.goals.children.forEach((goal,i)=>goal.position.x=(i?1:-1)*(END-record.pitchLength/2));
    this.ball.setContrast(this.env.highContrastBall);
    this.makeBoards();
    this.addFigures(this.engine.players);
    this.engine.ball.setVisualScale(2);
    this.group.add(this.engine.ball.mesh,this.boards,this.shadows.mesh);
    scene.add(this.group);
    this.hud.className="soccer-hud";
    this.score=new MatchCard(this.hud);
    this.details=new MatchHUD(this.hud,true,false,()=>this.onFormation?.());
    this.details.show();
    this.banner.className="soccer-banner";
    this.finish.className="soccer-finish";
    this.finish.innerHTML='<button type="button">Rematch</button><button type="button">Menu</button>';
    this.finish.children[0].addEventListener("click",()=>this.onRematch?.());
    this.finish.children[1].addEventListener("click",()=>this.onMenu?.());
    this.hud.append(this.banner,this.finish);
    ui.append(this.hud);
    this.setAspect(innerWidth/innerHeight);
    this.paint(0);
  }

  private makeBoards() {
    const panel=new THREE.MeshStandardMaterial({color:0x09283d,roughness:.6});
    const trim=new THREE.MeshBasicMaterial({color:0x48ffdb});
    const box=new THREE.BoxGeometry();
    const segment=(x:number,z:number,length:number,turn:boolean)=>{
      for (const edge of [false,true]) {
        const m=new THREE.Mesh(box,edge?trim:panel);
        m.position.set(x,edge ? .79 : .38,z);
        m.scale.set(length,edge ? .065 : .76,.16);
        if (turn) m.rotation.y=Math.PI/2;
        this.boards.add(m);
      }
    };
    for (const sign of [-1,1]) {
      segment(0,sign*(SIDE+.08),END*2,false);
      const length=SIDE-GOAL_WIDTH/2;
      for (const flank of [-1,1]) segment(sign*(END+.08),flank*(SIDE-length/2),length,true);
    }
  }

  private addFigures(players:Team["players"]) {
    for (const p of players) {
      const team=this.teams[p.side], kit=p.isGK?team.record.goalkeeperKit:team.kit;
      const rig=createPlayerVisual(p,kit,p.isGK);
      applyStudioFigure(rig,p.displayName,kit,true,p.shirtPrint);
      p.mesh=rig.group;
      p.mesh.scale.multiplyScalar(1.19);
      this.group.add(p.mesh);
    }
  }

  changeLineup(side:Side,edit:SoccerLineup) {
    const old=this.teams[side];
    const next=new Team(old.record,{...old.lineup,...soccerLineup(old.roster,edit)},side,old.roster,old.roster,old.kit);
    for (const p of old.players) {
      p.mesh!.removeFromParent();
      disposeStudioFigure(p.mesh!);
    }
    this.teams[side]=next;
    this.engine.replaceTeam(side,next.players);
    this.addFigures(next.players);
    this.paint(0);
  }

  setAspect(aspect:number) {
    this.camera.aspect=aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt:number,input:InputIntent,rival?:InputIntent) {
    this.adjustView(dt,input);
    this.engine.update(dt,input,rival);
    this.paint(dt);
  }

  private adjustView(dt:number,input:InputIntent) {
    if (input.cycleView) this.overhead=!this.overhead;
    this.zoom=THREE.MathUtils.clamp(this.zoom+input.zoomDelta+dt*(Number(input.zoomIn)-Number(input.zoomOut)),.74,1.7);
  }

  // Network fixtures render received frames without a second simulation.
  renderOnline(dt:number,input:InputIntent) {
    this.adjustView(dt,input);
    this.paint(dt);
  }

  private paint(dt:number) {
    const e=this.engine, b=e.ball, cam=this.camera;
    this.time+=dt;
    const t=dt===0 ? 1 : 1-Math.exp(-dt*8);
    const lead=e.celebratingGoal && e.players.find(p=>p.celebrationSlot===0);
    const close=lead ? THREE.MathUtils.smoothstep(GOAL_SECONDS-e.timer,.12,1.18)*
      THREE.MathUtils.smoothstep(e.timer,0,.68) : 0;
    this.focus.x+=((lead ? lead.x : b.x*.83)-this.focus.x)*t;
    this.focus.z+=((lead ? lead.z : b.z*.77)-this.focus.z)*t;
    const scale=Math.max(1,1.45/cam.aspect)/this.zoom*(1-.57*close);
    cam.position.set(this.focus.x,(this.overhead?51:39)*scale,this.focus.z+(this.overhead ? .01 : 24)*scale);
    cam.position.multiply(this.group.scale);
    cam.lookAt(this.worldFocus.copy(this.focus).multiply(this.group.scale));
    if(!e.netHits.length) this.seenHits=0;
    while(this.seenHits<e.netHits.length) this.stadium.hitNet(e.netHits[this.seenHits++]);
    this.stadium.update(dt,cam.position,this.overhead,this.overhead && this.stadium.openBirdView);
    this.boards.visible=e.walls;
    const localCamera=this.localCamera.copy(cam.position).divide(this.group.scale);
    for (const p of e.players) {
      // Seven-a-side uses its own movement integrator. Measure changes
      // between displayed frames for both local and network matches.
      const pose=p.mesh!.userData;
      if(pose.lastSpeed===undefined || dt>.12 || dt<=0){
        p.driveLean=p.brakeLoad=p.turnLean=0;
        p.prevFacing=p.facing;
      } else {
        p.prevFacing=pose.lastHeading;
        updateStrideLoad(p,pose.lastSpeed,dt,!p.isGK && !p.kickTimer && !p.sliding && !p.celebrating);
      }
      pose.lastHeading=p.facing;
      pose.lastSpeed=p.speed;
      updatePlayerAnimation(p,dt,this.time);
      updateFigureDetail(p.mesh!,localCamera);
      const second=e.coop ? e.coop.seat(p)==="P2" : e.versus && p.side!==e.user;
      setControlledMarker(p,(p===e.selected || p===e.secondControlled || (p===e.coop?.runner && !e.duel)) && !e.control.automatic,
        second ? (this.p2Color ?? 0xffb648) : (this.p1Color ?? (e.coop || e.versus ? 0x41e6ff : 0xffeb55)));
    }
    b.syncMesh(dt);
    this.shadows.update(e.players,b);
    const home=this.teams.home.record,away=this.teams.away.record;
    const clock=this.clock.display();
    const phase=e.phase==="ready"?"kickoff":e.phase==="half"?"half":e.celebratingGoal && e.timer>GOAL_SECONDS-1.15?"goal":e.phase==="full"?"full":null;
    if(phase) {
      if(this.score.root.dataset.phase!==phase || this.score.root.hidden) this.score.show(this,phase);
    } else this.score.compact(this);
    if(e.phase!=="full") this.details.renderPlayers(this,END*2,SIDE*2);
    const pens=e.shootout ? "PEN "+e.penalties.home+" – "+e.penalties.away : "";
    const countdown=e.phase==="duel"?Math.max(0,e.timer).toFixed(1)+" s":"";
    const status=e.phase==="full"?this.teams[e.winner!].record.name+" win":
      e.phase==="duelReady"?(e.shootout?"Shootout":"Penalty")+" · "+this.teams[e.side].record.abbreviation+" · "+DUEL_SECONDS+" seconds":
      e.phase==="result"?(e.lastGoal?"GOAL":"No goal"):countdown;
    const banner=[status,pens].filter(Boolean).join(" · ");
    const key=[e.score.home,e.score.away,clock,banner,e.phase].join("|");
    if (key===this.last) return;
    this.last=key;
    this.finish.hidden=e.phase!=="full";
    this.banner.hidden=!banner;
    this.banner.textContent=banner;
    if(e.phase==="full") {
      this.details.hide();
      // Keep the winner and buttons below the actual list of scorers.
      this.score.root.append(this.banner,this.finish);
    }
    this.stadium.scoreboard.draw({homeAbbr:home.abbreviation,awayAbbr:away.abbreviation,homeName:home.name,
      awayName:away.name,homeColor:home.primaryColor,awayColor:away.primaryColor,...e.score,clock:countdown||clock,state:e.phase});
  }

  dispose() {
    this.score.dispose();
    this.details.dispose();
    this.hud.remove();
    this.boards.traverse(o=>{
      if (o instanceof THREE.Mesh) {o.geometry.dispose();o.material.dispose();}
    });
    disposeStudioFigure(this.group);
    this.shadows.dispose();
    this.group.removeFromParent();
    this.stadium.dispose();
  }
}
