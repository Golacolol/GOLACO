import { SimulationControl } from "../SimulationControl";
import * as THREE from "three";
import { layoutById } from "./TableLayouts";
import type { TableLayout } from "./TableLayouts";
import { createRodState, stepRodKick, stepRodSlide, type TableRodState } from "./TableRod";
import { createTableBall, serveTableBall, stepGoalSink, type TableBallState } from "./TableBall";
import { stepTableBall } from "./TablePhysics";
import { TableCamera } from "./TableCamera";
import { TableInput, createTableIntent, type TableIntent } from "./TableInput";
import { TableAI } from "./TableAI";
import { TableVisual } from "./TableVisual";
import { TableHUD } from "./TableHUD";
import { normalizeTableConfig, type TableMatchConfig } from "./TableSetup";

import { Stadium } from "../stadium/Stadium";
import { openGoalChutes } from "./TableSurface";
import { resolveEnvironment, type TimeOfDay } from "../environment/Environment";
import type { StadiumRecord, AdvertisingBoardRecord, TeamKit } from "../../data/schema";

import { TableFormation, type TablePlayers } from "./TableFormation";

interface TableWorld {
  simulation?: boolean;
  teams:Record<"home"|"away",import("../teams/Team").Team>;
  players: TablePlayers;
  onFormation?: ()=>void;
  onNewGame?: ()=>void;
  onSensitivity?: (value:number)=>void;
  stadium: StadiumRecord;
  advertising: AdvertisingBoardRecord[];
  homePrimary: string;
  awayPrimary: string;
  homeName: string;
  awayName: string;
  homeAbbr: string;
  awayAbbr: string;
  kits: {home: TeamKit; away: TeamKit};
  timeOfDay: TimeOfDay;
  graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
}

export type TableMatchPhase = "serve" | "play" | "goal" | "over";

export class TableMatch {
  readonly config: TableMatchConfig;
  readonly layout: TableLayout;
  readonly camera: TableCamera;
  readonly rods: TableRodState[];
  readonly ball: TableBallState;
  visual: TableVisual;
  private formation?: TableFormation;
  readonly input: TableInput;
  readonly intent: TableIntent;
  ai: TableAI;
  private homeAI: TableAI;
  readonly control: SimulationControl;
  readonly hud: TableHUD;

  homeScore = 0;
  awayScore = 0;
  phase: TableMatchPhase = "serve";
  winner: "home" | "away" | null = null;
  private pauseRequested = false;
  private serveT = 0;
  private goalT = 0;
  private stuckT = 0;
  nudgeCooldown=0;
  private nudgeRequested=false;
  private manualRodTime=0;
  readonly goals:import("../GoalEvent").GoalEvent[]=[];
  /** Side that just scored — drives the ball into the goal abyss during `goal` phase. */
  private lastScorer: "home" | "away" | null = null;
  private nextServeToward: "home" | "away" = "away";
  readonly stadium: Stadium;
  readonly env: ReturnType<typeof resolveEnvironment>;
  private readonly scale: number;
  private disposed = false;
  private stopped = false;
  get paused(): boolean { return this.stopped; }
  set paused(value: boolean) {
    this.stopped = value;
    this.input.reset();
  }

  constructor(
    private scene: THREE.Scene,
    aspect: number,
    uiParent: HTMLElement,
    config: Partial<TableMatchConfig>,
    private readonly world: TableWorld,
  ) {
    this.control = new SimulationControl(!!world.simulation);
    this.config = normalizeTableConfig(world.simulation ? {...config,opponent:"AI"} : config);
    this.homeAI = new TableAI(this.config.difficulty);
    this.layout = layoutById(this.config.layoutId, this.config.customMen);
    const {dims} = this.layout;
    // Keep simulation distances in table units and project uniformly onto this venue.
    this.scale = world.stadium.pitchLength / dims.length;
    dims.width = world.stadium.pitchWidth / this.scale;
    dims.goalDepth = dims.ballRadius*2+.1;
    this.env = resolveEnvironment(world.timeOfDay,"MILD");
    this.stadium = new Stadium(scene,world.stadium,world.advertising,world.homePrimary,world.awayPrimary,this.env,world.kits,world.teams);
    this.stadium.applyEnvironment(this.env,world.graphics);
    openGoalChutes(this.stadium,dims,this.scale);
    this.camera = new TableCamera(aspect);
    this.rods = this.layout.rods.map((spec) => createRodState(spec, this.layout.dims));
    this.ball = createTableBall(this.layout.dims);
    this.visual = new TableVisual(this.layout,world.kits);
    this.visual.group.scale.setScalar(this.scale);
    this.input = new TableInput(this.config.humanSide);
    this.intent = createTableIntent();
    this.ai = new TableAI(this.config.difficulty);
    this.hud = new TableHUD(uiParent,this,world.teams,world.players);
    this.hud.onSensitivity=(value,save)=>{
      this.config.sensitivity=value;
      if (save) world.onSensitivity?.(value);
    };
    this.scene.add(this.visual.group);
    this.hud.onTool = tool => {
      if (tool==="pause") this.pauseRequested = true;
      else if (tool==="nudge") this.nudgeRequested=true;
      else if (tool==="formation") world.onFormation?.();
      else if (tool==="new") world.onNewGame?.();
      else if (tool==="restart") this.restart();
      else if (tool==="view") this.camera.cycleView();
      else this.camera.adjustZoom(tool==="in" ? .12 : -.12);
    };

    this.hud.show();
    this.beginServe(this.nextServeToward);
  }

  attachCanvas(canvas: HTMLCanvasElement): void {
    this.input.attach(canvas, e=>{
      if (this.paused || this.phase!=="play") return null;
      const rect=canvas.getBoundingClientRect();
      const point=new THREE.Vector2(e.clientX-rect.left,e.clientY-rect.top);
      const camera=this.camera.camera;
      camera.updateMatrixWorld();
      // Measure in CSS pixels so the grip stays usable at every camera zoom.
      const end=(x:number,sign:number)=>{
        const v=new THREE.Vector3(x,this.layout.dims.playY+.65,
          sign*(this.layout.dims.width/2+.34)).multiplyScalar(this.scale).project(camera);
        return new THREE.Vector2((1+v.x)*rect.width/2,(1-v.y)*rect.height/2);
      };
      let best=e.pointerType==="mouse"?12:24;
      let picked: TableRodState | undefined;
      for (const rod of this.rods) {
        const start=end(rod.spec.x,-1);
        const line=end(rod.spec.x,1).sub(start);
        const t=THREE.MathUtils.clamp(point.clone().sub(start).dot(line)/Math.max(.001,line.lengthSq()),0,1);
        const distance=point.distanceTo(start.addScaledVector(line,t));
        if (distance<best) { best=distance; picked=rod; }
      }
      if (!picked || (picked.spec.side!==this.config.humanSide && this.config.opponent==="AI")) return null;
      return picked.spec;
    });
  }

  openFormation(done:(apply:boolean)=>void): void {
    if (this.formation) return;
    const {kits,homeName,awayName,players}=this.world;
    this.formation = new TableFormation(this.hud.root.parentElement!,this.layout,this.rods,players,
      {home:kits.home.shirt,away:kits.away.shirt},{home:homeName,away:awayName},done);
  }

  closeFormation(apply:boolean): void {
    if (!this.formation) return;
    const draft=this.formation.close();
    this.formation=undefined;
    if (!apply) return;
    let changed=false;
    this.layout.rods.forEach((spec,i)=>{
      const count=draft[spec.side][spec.index];
      if (count===spec.men) return;
      spec.men=count;
      this.rods[i]=createRodState(spec,this.layout.dims);
      changed=true;
    });
    if (!changed) return;
    this.hud.rebuild();
    this.visual.dispose();
    this.visual=new TableVisual(this.layout,this.world.kits);
    this.visual.group.scale.setScalar(this.scale);
    this.scene.add(this.visual.group);
  }

  private restart(): void {
    if (this.phase!=="over") return;
    this.homeScore=this.awayScore=0;
    this.goals.length=0;
    this.winner=this.lastScorer=null;
    this.input.reset();
    this.control.reset();
    this.homeAI=new TableAI(this.config.difficulty);
    this.ai=new TableAI(this.config.difficulty);
    this.rods.forEach((rod,i)=>{this.rods[i]=createRodState(rod.spec,this.layout.dims);});
    this.nextServeToward="away";
    this.beginServe(this.nextServeToward);
    this.update(0);
  }

  private homeRods(): TableRodState[] {
    return this.rods.filter((r) => r.spec.side === "home");
  }

  private awayRods(): TableRodState[] {
    return this.rods.filter((r) => r.spec.side === "away");
  }

  private beginServe(toward: "home" | "away"): void {
    this.phase = "serve";
    this.nudgeCooldown=0;
    this.serveT = 0.7;
    this.stuckT = 0;
    serveTableBall(this.ball, this.layout.dims, toward);
    // Keep enough pace that the first rods can actually strike.
    this.ball.vx *= 0.92;
    this.ball.vz *= 0.92;
  }

  private isHuman(side:"home"|"away") {
    return side===this.config.humanSide ? !this.control.automatic : this.config.opponent==="HUMAN";
  }

  private applyRods(dt:number) {
    for(const rod of this.rods) {
      const {side,index}=rod.spec;
      const action=this.intent[side];
      const selected=action.selected.includes(index);
      const human=this.isHuman(side);
      const used=selected && (action.slide || action.kickHeld || action.kickPressed || action.kickReleased ||
        action.bigSpin || action.directRod || action.cycle || (human && this.input.holdingRod(side)));
      rod.idleSeconds=used ? 0 : rod.idleSeconds+dt;
      if(this.config.resetRods && rod.idleSeconds>=3 && !used) {
        // Return independently and at a fixed speed, with no overshoot.
        const distance=Math.min(Math.abs(rod.slide),Math.min(dt,1/30)*2);
        stepRodSlide(rod,-Math.sign(rod.slide),dt,distance/Math.max(.0001,Math.min(dt,1/30)));
      } else {
        stepRodSlide(rod,selected?action.slide:0,dt,2.15*(human?this.config.sensitivity/100:1));
      }
      stepRodKick(rod,selected && action.kickHeld,selected?action.kickHoldSeconds:0,
        selected && action.kickReleased,dt,side==="home"?1:-1,selected && action.kickPressed,
        selected && !!action.bigSpin);
    }
  }

  update(dt: number): { pauseRequested: boolean } {
    if (this.disposed) return { pauseRequested: false };
    this.input.poll(this.intent, dt);
    if (this.intent.pause || this.pauseRequested) {
      this.pauseRequested = false;
      return { pauseRequested: true };
    }
    if (this.paused) return { pauseRequested: false };

    if (this.intent.cycleView) this.camera.cycleView();
    if (this.intent.zoomIn) this.camera.adjustZoom(0.03);
    if (this.intent.zoomOut) this.camera.adjustZoom(-0.03);

    this.nudgeCooldown=Math.max(0,this.nudgeCooldown-dt);
    const nudge=(this.nudgeRequested || this.intent.nudge) && this.phase==="play" && this.nudgeCooldown===0;
    this.nudgeRequested=false;
    if(nudge) {
      // A short diagonal shake towards open play, independent of attacking side.
      this.ball.vx-=Math.sign(this.ball.x||1)*.65;
      this.ball.vz-=Math.sign(this.ball.z||1)*1.35;
      this.nudgeCooldown=1.5;
      this.stuckT=0;
    }
    const primary=this.config.humanSide;
    const input=this.intent[primary];
    const active=!!(nudge || input.directRod || this.input.holdingRod(primary) || input.cycle || input.slide ||
      input.kickPressed || input.kickHeld || input.kickReleased || input.bigSpin);
    this.control.update(dt,active);
    // Allow deliberate arrow selection even with automatic tracking enabled.
    this.manualRodTime=input.cycle || (this.manualRodTime>0 && active) ? 3 : Math.max(0,this.manualRodTime-dt);
    for(const side of ["home","away"] as const) {
      const rods=side==="home"?this.homeRods():this.awayRods();
      const action=this.intent[side];
      if(!this.isHuman(side)) {
        if(this.phase==="play") (side==="home"?this.homeAI:this.ai).tick(dt,this.ball,rods,this.layout.dims,action);
      } else if(this.config.autoRod && !action.directRod && !this.input.holdingRod(side) &&
          !(side===primary && this.manualRodTime>0)) {
        const nearest=rods.reduce((a,b)=>Math.abs(a.spec.x-this.ball.x)<=Math.abs(b.spec.x-this.ball.x)?a:b);
        action.selected=[nearest.spec.index];
        action.selectAll=false;
      }
    }

    if (this.phase === "serve") {
      this.serveT -= dt;
      if (this.serveT <= 0) this.phase = "play";
    } else if (this.phase === "goal") {
      if (this.lastScorer) stepGoalSink(this.ball, this.layout.dims, this.lastScorer, dt);
      this.goalT -= dt;
      if (this.goalT <= 0) {
        this.lastScorer = null;
        if (this.winner) this.phase = "over";
        else this.beginServe(this.nextServeToward);
      }
    } else if (this.phase === "play") {
      this.applyRods(dt);
      const goal = stepTableBall(this.ball, this.layout.dims, this.rods, dt);
      if (goal) {
        if (goal === "home") this.homeScore += 1;
        else this.awayScore += 1;
        this.hud.recordGoal(goal);
        this.input.reset();
        this.manualRodTime=0;
        this.phase = "goal";
        this.lastScorer = goal;
        this.goalT = 1.35;
        this.stuckT = 0;
        // Keep residual pace into the mouth so the sink reads immediately.
        const sign = goal === "home" ? 1 : -1;
        this.ball.vx = sign * Math.max(Math.abs(this.ball.vx), 5.5);
        this.nextServeToward = goal === "home" ? "away" : "home";
        if (this.homeScore >= this.config.firstTo) this.winner = "home";
        if (this.awayScore >= this.config.firstTo) this.winner = "away";
      } else {
        // Dead ball under a man — nudge so the table never freezes.
        const speed = Math.hypot(this.ball.vx, this.ball.vz);
        if (speed < 0.15) this.stuckT += dt;
        else this.stuckT = 0;
        if (this.stuckT > 1.35) {
          this.stuckT = 0;
          const nudge = 2.4 + Math.random() * 1.6;
          this.ball.vx += (Math.random() - 0.5) * nudge;
          this.ball.vz += (Math.random() - 0.5) * nudge;
        }
      }
    }

    this.visual.sync(
      this.rods,
      this.ball,
      this.intent.home.selected,
      this.intent.away.selected,
    );
    this.camera.update(this.layout.dims, this.ball.x, this.ball.z, this.scale, dt);
    const shake=1.5-this.nudgeCooldown;
    if(shake<.22) this.camera.camera.position.z+=Math.sin(shake*55)*(.22-shake)*1.25;
    this.stadium.update(dt,this.camera.camera.position,this.camera.view.startsWith("BIRD"),this.camera.view.startsWith("BIRD"));
    const {homeAbbr,awayAbbr,homeName,awayName,kits} = this.world;
    this.stadium.scoreboard.draw({
      homeAbbr,awayAbbr,homeName,awayName,home:this.homeScore,away:this.awayScore,
      clock:"First to "+this.config.firstTo, state:this.phase.toUpperCase(),
      homeColor:kits.home.shirt, awayColor:kits.away.shirt,
    });
    this.hud.update();
    return { pauseRequested: false };
  }

  setAspect(aspect: number): void {
    this.camera.setAspect(aspect);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.input.dispose();
    this.closeFormation(false);
    this.hud.dispose();
    this.visual.dispose();
    this.scene.remove(this.visual.group);
    this.stadium.dispose();
  }
}
