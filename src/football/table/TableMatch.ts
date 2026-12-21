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
import { GOAL_WIDTH, GOAL_DEPTH } from "../constants";
import { resolveEnvironment, type TimeOfDay } from "../environment/Environment";
import type { StadiumRecord, AdvertisingBoardRecord, TeamKit } from "../../data/schema";

import { TableFormation, type TablePlayers } from "./TableFormation";

interface TableWorld {
  simulation?: boolean;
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
    dims.goalDepth = GOAL_DEPTH / this.scale;
    this.env = resolveEnvironment(world.timeOfDay,"MILD");
    this.stadium = new Stadium(scene,world.stadium,world.advertising,world.homePrimary,world.awayPrimary,this.env,world.kits);
    this.stadium.applyEnvironment(this.env,world.graphics);
    const goalScale = dims.goalWidth * this.scale / GOAL_WIDTH;
    this.stadium.goals.scale.set(1,goalScale,goalScale);
    this.camera = new TableCamera(aspect);
    this.rods = this.layout.rods.map((spec) => createRodState(spec, this.layout.dims));
    this.ball = createTableBall(this.layout.dims);
    this.visual = new TableVisual(this.layout,world.kits);
    this.visual.group.scale.setScalar(this.scale);
    this.input = new TableInput();
    this.intent = createTableIntent();
    this.ai = new TableAI(this.config.difficulty);
    this.hud = new TableHUD(uiParent, world.homeAbbr, world.awayAbbr, world.kits,this.config.sensitivity);
    this.hud.onSensitivity=(value,save)=>{
      this.config.sensitivity=value;
      if (save) world.onSensitivity?.(value);
    };
    this.scene.add(this.visual.group);
    this.hud.onTool = tool => {
      if (tool==="pause") this.pauseRequested = true;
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
      if (!picked || (picked.spec.side==="away" && this.config.opponent==="AI")) return null;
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
    this.visual.dispose();
    this.visual=new TableVisual(this.layout,this.world.kits);
    this.visual.group.scale.setScalar(this.scale);
    this.scene.add(this.visual.group);
  }

  private restart(): void {
    if (this.phase!=="over") return;
    this.homeScore=this.awayScore=0;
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
    this.serveT = 0.7;
    this.stuckT = 0;
    serveTableBall(this.ball, this.layout.dims, toward);
    // Keep enough pace that the first rods can actually strike.
    this.ball.vx *= 0.92;
    this.ball.vz *= 0.92;
  }

  private applySide(
    side: "home" | "away",
    selected: number[],
    slide: number,
    kickHeld: boolean,
    kickHold: number,
    kickReleased: boolean,
    kickPressed: boolean,
    dt: number,
  ): void {
    const rods = side === "home" ? this.homeRods() : this.awayRods();
    const sign = side === "home" ? 1 : -1;
    for (const rod of rods) {
      if (!selected.includes(rod.spec.index)) continue;
      const human = side==="home" ? !this.control.automatic : this.config.opponent==="HUMAN";
      stepRodSlide(rod,slide,dt,2.15*(human ? this.config.sensitivity/100 : 1));
      stepRodKick(rod, kickHeld, kickHold, kickReleased, dt, sign, kickPressed);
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

    const home = this.intent.home;
    this.control.update(dt, !!home.directRod || this.input.holdingRod("home") ||
      home.slide !== 0 || home.kickPressed || home.kickHeld || home.kickReleased);

    if (this.config.autoRod) {
      for (const side of ["home","away"] as const) {
        if ((side === "away" && this.config.opponent === "AI") || this.intent[side].directRod || this.input.holdingRod(side)) continue;
        const rods = side === "home" ? this.homeRods() : this.awayRods();
        const nearest = rods.reduce((a,b)=>Math.abs(a.spec.x-this.ball.x)<=Math.abs(b.spec.x-this.ball.x) ? a : b);
        this.intent[side].selected = [nearest.spec.index];
        this.intent[side].selectAll = false;
      }
    }

    if (this.control.automatic && this.phase === "play") {
      this.homeAI.tick(dt, this.ball, this.homeRods(), this.layout.dims, home);
    }
    // AI fills away intent when needed
    if (this.config.opponent === "AI" && this.phase === "play") {
      this.ai.tick(dt, this.ball, this.awayRods(), this.layout.dims, this.intent.away);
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
      this.applySide(
        "home",
        this.intent.home.selected,
        this.intent.home.slide,
        this.intent.home.kickHeld,
        this.intent.home.kickHoldSeconds,
        this.intent.home.kickReleased,
        this.intent.home.kickPressed,
        dt,
      );
      if (this.config.opponent === "HUMAN" || this.config.opponent === "AI") {
        this.applySide(
          "away",
          this.intent.away.selected,
          this.intent.away.slide,
          this.intent.away.kickHeld,
          this.intent.away.kickHoldSeconds,
          this.intent.away.kickReleased,
          this.intent.away.kickPressed,
          dt,
        );
      }

      // Decay unselected rods' spin lightly already handled in stepRodKick when not kicked
      for (const rod of this.rods) {
        const sel =
          rod.spec.side === "home"
            ? this.intent.home.selected.includes(rod.spec.index)
            : this.intent.away.selected.includes(rod.spec.index);
        if (!sel) stepRodKick(rod, false, 0, false, dt, rod.spec.side === "home" ? 1 : -1);
      }

      const goal = stepTableBall(this.ball, this.layout.dims, this.rods, dt);
      if (goal) {
        if (goal === "home") this.homeScore += 1;
        else this.awayScore += 1;
        this.input.reset();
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
    this.stadium.update(dt,this.camera.camera.position,this.camera.view.startsWith("BIRD"),this.camera.view === "BIRD");
    const {homeAbbr,awayAbbr,homeName,awayName,kits} = this.world;
    this.stadium.scoreboard.draw({
      homeAbbr,awayAbbr,homeName,awayName,home:this.homeScore,away:this.awayScore,
      clock:"First to "+this.config.firstTo, state:this.phase.toUpperCase(),
      homeColor:kits.home.shirt, awayColor:kits.away.shirt,
    });
    this.hud.updatePitch(this.layout,this.rods,this.ball,this.world.players,
      {home:this.intent.home.selected,away:this.intent.away.selected});
    this.hud.update({
      result: this.phase==="over" ? (this.winner==="home" ? homeName : awayName) : null,
      home: this.homeScore,
      autoRod: this.config.autoRod,
      active: this.intent.home.selected.map(i=>this.rods[i].spec.role).join("+"),
      away: this.awayScore,
      firstTo: this.config.firstTo,
      opponent: this.config.opponent,

      view: this.camera.view,
      serving: this.phase === "serve" ? this.nextServeToward : null,
      winner: this.winner,
    });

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
