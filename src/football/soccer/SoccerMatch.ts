import * as THREE from "three";
import type { GameDatabase } from "../../core/Database";
import type { SavedSettings } from "../../core/SaveManager";
import type { FixtureRecord, KitChoice } from "../../data/schema";
import { applyStudioFigure, disposeStudioFigure, updateFigureDetail } from "../../ui/StudioFootballer";
import { GOAL_WIDTH } from "../constants";
import type { InputIntent } from "../controls/InputIntent";
import { matchLighting, resolveEnvironment } from "../environment/Environment";
import { ContactShadows } from "../players/ContactShadows";
import type { Side } from "../players/Player";
import { createPlayerVisual, setControlledMarker, updatePlayerAnimation } from "../players/PlayerVisual";
import { Stadium } from "../stadium/Stadium";
import { resolveMatchKits } from "../teams/KitClash";
import { Team } from "../teams/Team";
import { DUEL_SECONDS, END, SIDE, SoccerEngine } from "./SoccerEngine";

import { soccerLineup, type SoccerLineup } from "./SoccerLineup";

export class SoccerMatch {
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
  private zoom = 1;
  private overhead = false;
  private focus = new THREE.Vector3();
  private last = "";
  private teams: Record<Side,Team>;
  private banner = document.createElement("div");
  private score = document.createElement("div");
  private info = document.createElement("div");
  private finish = document.createElement("div");
  private power = document.createElement("div");

  constructor(scene:THREE.Scene, ui:HTMLElement, db:GameDatabase, fixture:FixtureRecord,
    settings:SavedSettings, user:Side, simulation:boolean, lineups=new Map<string,SoccerLineup>(), choice:KitChoice="auto") {
    const home=db.getTeam(fixture.homeTeamId), away=db.getTeam(fixture.awayTeamId);
    const kits=resolveMatchKits(home,away,user==="home"?{homeChoice:choice}:{awayChoice:choice});
    const lineup=(side:Side)=>{
      const team=side==="home"?home:away;
      const line=db.getLineup(side==="home"?fixture.homeLineupId:fixture.awayLineupId,team.id);
      const pool=db.getSquad(team.id);
      const seven=soccerLineup(pool,lineups.get(team.id));
      return new Team(team,{...line,...seven},side,pool,pool,kits[side]);
    };
    this.teams={home:lineup("home"),away:lineup("away")};
    this.engine=new SoccerEngine({home:this.teams.home.players,away:this.teams.away.players},user,
      fixture.durationSeconds,simulation,settings.matchLevel);
    this.engine.walls=settings.soccerWalls ?? true;
    this.env=resolveEnvironment(matchLighting(settings.timeOfDay,"MILD"),"MILD");
    const record=db.getStadium(fixture.venueId);
    this.stadium=new Stadium(scene,record,db.advertising,home.primaryColor,away.primaryColor,this.env,kits,undefined,home);
    this.stadium.applyEnvironment(this.env,settings.graphicsPreset);
    const grass=this.stadium.group.getObjectByName("grass") as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    const pitch=grass.parent!;
    pitch.scale.set(2*END/record.pitchLength,1,2*SIDE/record.pitchWidth);
    const surround=pitch.getObjectByName("surround")!;
    surround.scale.set(1/pitch.scale.x,1/pitch.scale.z,1);
    grass.material.color.set(0x82ffdf);
    this.stadium.goals.scale.x=END/Math.max(40,record.pitchLength/2);
    this.makeBoards();
    this.addFigures(this.engine.players);
    this.engine.ball.setVisualScale(2);
    this.group.add(this.engine.ball.mesh,this.boards,this.shadows.mesh);
    scene.add(this.group);
    this.hud.className="soccer-hud";
    this.score.className="soccer-score";
    this.info.className="soccer-status";
    this.banner.className="soccer-banner";
    this.power.className="soccer-power";
    this.finish.className="soccer-finish";
    this.finish.innerHTML='<button type="button">Rematch</button><button type="button">Menu</button>';
    this.finish.children[0].addEventListener("click",()=>this.onRematch?.());
    this.finish.children[1].addEventListener("click",()=>this.onMenu?.());
    this.hud.append(this.score,this.info,this.banner,this.power,this.finish);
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

  update(dt:number,input:InputIntent) {
    if (input.cycleView) this.overhead=!this.overhead;
    this.zoom=THREE.MathUtils.clamp(this.zoom+input.zoomDelta+dt*(Number(input.zoomIn)-Number(input.zoomOut)),.74,1.7);
    this.engine.update(dt,input);
    this.paint(dt);
  }

  private paint(dt:number) {
    const e=this.engine, b=e.ball, cam=this.camera;
    this.time+=dt;
    const t=dt===0 ? 1 : 1-Math.exp(-dt*8);
    this.focus.x+=(b.x*.83-this.focus.x)*t;
    this.focus.z+=(b.z*.77-this.focus.z)*t;
    const scale=Math.max(1,1.45/cam.aspect)/this.zoom;
    cam.position.set(this.focus.x,(this.overhead?51:39)*scale,this.focus.z+(this.overhead ? .01 : 24)*scale);
    cam.lookAt(this.focus);
    this.stadium.update(dt,cam.position,this.overhead,true);
    this.boards.visible=e.walls;
    for (const p of e.players) {
      updatePlayerAnimation(p,dt,this.time);
      updateFigureDetail(p.mesh!,cam.position);
      setControlledMarker(p,p===e.selected && !e.control.automatic,0xffeb55);
    }
    b.syncMesh(dt);
    this.shadows.update(e.players,b);
    const home=this.teams.home.record,away=this.teams.away.record;
    const seconds=Math.max(0,Math.ceil(e.duration-e.elapsed));
    const clock=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    const pens=e.shootout ? "  ·  PEN "+e.penalties.home+" – "+e.penalties.away : "";
    const countdown=e.phase==="duel"?Math.max(0,e.timer).toFixed(1)+" s":"";
    const banner=e.phase==="full"?this.teams[e.winner!].record.name+" win":
      e.phase==="ready"?"SOCCER  ·  7 v 7":e.phase==="half"?"Half time":
      e.phase==="goal"?"GOAL  ·  "+this.teams[e.side].record.abbreviation:
      e.phase==="duelReady"?(e.shootout?"Shootout":"Penalty")+"  ·  "+this.teams[e.side].record.abbreviation+"  ·  "+DUEL_SECONDS+" seconds":
      e.phase==="result"?(e.lastGoal?"GOAL":"No goal"):"";
    const key=[e.score.home,e.score.away,clock,pens,countdown,banner,e.selected.id,e.control.automatic,e.phase].join("|");
    this.power.hidden=e.charge<=0;
    this.power.style.setProperty("--charge",Math.round(e.charge*100)+"%");
    if (key===this.last) return;
    this.last=key;
    this.score.textContent=home.abbreviation+"   "+e.score.home+" – "+e.score.away+"   "+away.abbreviation;
    this.info.textContent=(countdown || clock)+pens+"   ·   "+(e.control.automatic?"Simulation":e.selected.displayName);
    this.finish.hidden=e.phase!=="full";
    this.banner.hidden=!banner;
    this.banner.textContent=banner;
    this.stadium.scoreboard.draw({homeAbbr:home.abbreviation,awayAbbr:away.abbreviation,homeName:home.name,
      awayName:away.name,homeColor:home.primaryColor,awayColor:away.primaryColor,...e.score,clock:countdown||clock,state:e.phase});
  }

  dispose() {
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
