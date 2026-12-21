import { SimulationControl } from "../SimulationControl";
import * as THREE from "three";
import { hexColor } from "../../core/math";
import { resolveEnvironment } from "../environment/Environment";
import { Stadium } from "../stadium/Stadium";
import { FlickAI } from "./FlickAI";
import { checkFlickGoal, createFlickBall, resetFlickBall, type FlickBallState } from "./FlickBall";
import { FlickCamera } from "./FlickCamera";
import {
  applyFlickImpulse,
  figureSpeed,
  kickoffFormation,
  type FlickFigureState,
  type FlickSide,
} from "./FlickFigure";
import { FlickHUD } from "./FlickHUD";
import { FlickInput, pickFigureAt } from "./FlickInput";
import { keeperSwing, FLICK_PITCH } from "./FlickPitch";
import {
  checkFlickOutOfPlay,
  collideFigureBall,
  everythingSettled,
  FLICK_REST_SPEED,
  FLICK_SETTLE_HOLD,
  stepFlickWorld,
  type FlickRestart,
} from "./FlickPhysics";
import {
  normalizeFlickConfig,
  type FlickMatchConfig,
  type FlickWorldContext,
} from "./FlickSetup";
import { getFormation } from "../teams/Formation";
import type { SquadPlayer } from "../../core/Database";
import type { FormationSideConfig } from "../../ui/CharacterSelect";
import { FlickVisual } from "./FlickVisual";

export type FlickMatchPhase = "kickoff" | "aim" | "moving" | "settle" | "goal" | "over" | "restart";

export class FlickMatch {
  readonly config: FlickMatchConfig;
  readonly camera: FlickCamera;
  readonly figures: FlickFigureState[];
  readonly ball: FlickBallState;
  readonly visual: FlickVisual;
  readonly input: FlickInput;
  readonly ai: FlickAI;
  readonly hud: FlickHUD;
  onFormation?: ()=>void;
  private players = new Map<string,SquadPlayer>();
  private kickoff = kickoffFormation(FLICK_PITCH);
  readonly stadium: Stadium;
  readonly env: ReturnType<typeof resolveEnvironment>;

  homeScore = 0;
  awayScore = 0;
  phase: FlickMatchPhase = "kickoff";
  /** Side about to take (or taking) the outfield flick. */
  turnSide: FlickSide = "home";
  winner: "home" | "away" | null = null;
  private stopped = false;
  get paused(): boolean { return this.stopped; }
  set paused(value: boolean) {
    this.stopped = value;
    this.input.reset();
    this.keeper = this.keeperDrag = null;
    this.selectedId = null;
    this.restartDrag = null;
  }

  private settleT = 0;
  private kickoffT = 0.6;
  private goalT = 0;
  private selectedId: string | null = null;
  private pullStart: {x:number; z:number} | null = null;
  // Keeper handling is independent of both the turn and the outfield drag.
  private keeper: FlickFigureState | null = null;
  private keeperTarget: number | null = null;
  private keeperDrag: {startZ:number;pointerZ:number} | null = null;
  /** Side that last scored — conceding side takes the next kickoff. */
  private lastScorer: FlickSide | null = null;
  /** Last side to strike the ball — drives Subbuteo throw-in / corner awards. */
  private lastTouchSide: FlickSide | null = null;
  /** Figure that was just flicked — hand off once it settles, even if the ball rolls. */
  private flickedFigureId: string | null = null;
  private restartBanner: string | null = null;
  private restartT = 0;
  private restart: FlickRestart | null = null;
  private taker: { figure: FlickFigureState; x: number; z: number; facing: number } | null = null;
  private restartDrag: { x: number; z: number } | null = null;
  /** Brief flash of the active side's outfield pieces when their turn begins. */
  private turnFlashT = 0;
  private turnFlashPhase = 0;
  private disposed = false;
  readonly control: SimulationControl;

  constructor(
    private scene: THREE.Scene,
    aspect: number,
    uiParent: HTMLElement,
    config: Partial<FlickMatchConfig> | undefined,
    world: FlickWorldContext,
  ) {
    this.control = new SimulationControl(!!world.simulation);
    this.config = normalizeFlickConfig({
      ...config,
      ...(world.simulation ? {opponent:"AI" as const} : {}),
      homeColor: hexColor(world.homePrimary),
      awayColor: hexColor(world.awayPrimary),
    });
    this.camera = new FlickCamera(aspect);
    this.figures = kickoffFormation(FLICK_PITCH);
    this.ball = createFlickBall(FLICK_PITCH);
    this.visual = new FlickVisual(this.config.homeColor, this.config.awayColor, FLICK_PITCH);
    this.input = new FlickInput();
    this.ai = new FlickAI(this.config.difficulty);
    this.hud = new FlickHUD(uiParent, {
      homeStrip: world.homeKit.shirt,
      awayStrip: world.awayKit.shirt,
      homeAbbr: world.homeAbbr,
      awayAbbr: world.awayAbbr,
    });

    this.hud.onTool = tool => {
      if (tool === "pause") this.input.getAim().pause = true;
      else if (tool === "formation") this.onFormation?.();
      else if (tool === "left" || tool === "right") this.camera.rotate(tool==="left"?-1:1);
      else if (tool === "view") this.camera.cycleView();
      else this.camera.adjustZoom(tool === "in" ? .12 : -.12);
    };

    this.env = world.env.weather === "MILD" ? world.env : resolveEnvironment(world.env.timeOfDay, "MILD");
    this.stadium = new Stadium(
      this.scene,
      world.stadium,
      world.advertising,
      world.homePrimary,
      world.awayPrimary,
      this.env,
      { home: world.homeKit, away: world.awayKit },
    );
    this.stadium.applyEnvironment(this.env, world.graphicsPreset);

    // Pieces only — Stadium already owns pitch, goals, lights, and sky.
    this.scene.add(this.visual.group);

    this.hud.show();
    this.beginKickoff("home");
  }

  setFormation(side:FlickSide, team:FormationSideConfig): void {
    const shape=getFormation(team.formation ?? "4-4-2");
    const sign=side==="home"?1:-1;
    const pieces=this.figures.filter(f=>f.side===side);
    if(this.taker?.figure.side===side) this.taker=null;
    shape.forEach((slot,i)=>{
      const piece=pieces[i];
      const j=team.starterSlots?.indexOf(slot.id) ?? -1;
      const player=team.starters[j<0?i:j];
      if(player) this.players.set(piece.id,player);
      const offset=team.slotOffsets?.find(item=>item.slot===slot.id);
      const start=this.kickoff.find(f=>f.id===piece.id)!;
      start.slot=slot.id;
      if (!piece.isGK) {
        start.x=sign*(THREE.MathUtils.clamp(slot.x+(offset?.dx ?? 0),.12,.94)-1)*FLICK_PITCH.length/2;
        start.z=sign*THREE.MathUtils.clamp(slot.z+(offset?.dz ?? 0),-.46,.46)*FLICK_PITCH.width;
      }
      Object.assign(piece,start);
    });
  }

  /** Bind pointer to the game canvas (call once after construct when canvas is known). */
  attachCanvas(canvas: HTMLCanvasElement): void {
    this.input.canPanAt = hit => !this.paused && this.camera.canPan &&
      (this.phase === "aim" || this.phase === "moving" || this.phase === "settle" ||
        (this.phase === "restart" && !this.taker)) &&
      !pickFigureAt(this.figures,hit.x,hit.z,()=>true,1);
    this.input.onPan = (dx,dz) => this.camera.pan(dx,dz);
    this.input.attach(canvas, this.camera.camera, FLICK_PITCH.playY);
  }

  private humanSide(): FlickSide {
    return this.config.humanSide;
  }

  private aiSide(): FlickSide {
    return this.humanSide() === "home" ? "away" : "home";
  }

  private beginKickoff(nextTurn: FlickSide): void {
    this.phase = "kickoff";
    this.keeper = this.keeperDrag = null;
    this.kickoffT = 0.55;
    this.turnSide = nextTurn;
    this.selectedId = null;
    this.input.clearSelection();
    // Reset positions lightly — full formation only at match start already done;
    // after goals keep positions but centre ball.
    resetFlickBall(this.ball, FLICK_PITCH);
    for (const f of this.figures) {
      f.vx = 0;
      f.vz = 0;
      f.leanX = 0;
      f.leanZ = 0;
      f.settled = true;
    }
  }

  private enterAim(): void {
    this.phase = "aim";
    this.selectedId = null;
    if (!this.keeperDrag) this.input.clearSelection();
    if (this.shouldRunAi()) this.ai.resetThink();
    // Pulse the side that can flick now (human turn, or both in open play).
    this.beginTurnFlash();
  }

  private beginTurnFlash(): void {
    this.turnFlashT = 1.35;
    this.turnFlashPhase = 0;
  }

  /** Outfield figures the current controller may flick (never GKs). */
  private flashableFigureIds(): Set<string> {
    const ids = new Set<string>();
    if (this.restart && !this.isAiOutfieldTurn()) {
      for (const f of this.figures) if (f.side === this.turnSide && !f.isGK) ids.add(f.id);
      return ids;
    }
    if (this.phase !== "aim") return ids;
    for (const f of this.figures) {
      if (this.canSelectFigure(f)) ids.add(f.id);
    }
    return ids;
  }

  private isAiOutfieldTurn(): boolean {
    return this.control.automatic || (this.config.opponent === "AI" && this.turnSide === this.aiSide());
  }

  /** AI may flick now: its turn in classic mode, or anytime settled in open play. */
  private shouldRunAi(): boolean {
    if (this.config.opponent !== "AI") return false;
    if (this.phase !== "aim") return false;
    if (!this.config.turnBased) return true;
    return this.isAiOutfieldTurn();
  }

  /** Outfield flick targets only — GKs are positioned, never flicked. */
  canSelectFigure(f: FlickFigureState): boolean {
    if (this.phase !== "aim") return false;
    if (f.isGK) return false;
    if (!this.config.turnBased) {
      if (this.config.opponent === "HUMAN") return true;
      return f.side === this.humanSide();
    }
    if (f.side !== this.turnSide) return false;
    if (this.config.opponent === "AI" && f.side !== this.humanSide()) return false;
    return true;
  }

  /** Drag-to-place the keeper inside their goal area. */
  canDragGk(f: FlickFigureState): boolean {
    if (!f.isGK) return false;
    if (this.phase === "goal" || this.phase === "over" || this.phase === "kickoff") return false;
    if (this.config.opponent === "HUMAN") return true;
    return f.side === this.humanSide();
  }

  private applyFlick(fig: FlickFigureState, pullDx: number, pullDz: number): void {
    if (fig.isGK) return;
    if (!applyFlickImpulse(fig, pullDx, pullDz)) return;
    this.camera.followBall();
    this.camera.rotation=0;
    // Alternate automated open-play kicks while allowing manual flicks on either cycle.
    if (this.control.enabled && !this.config.turnBased) {
      this.turnSide = fig.side === "home" ? "away" : "home";
    }
    this.flickedFigureId = fig.id;
    this.restartBanner = null;
    this.phase = "moving";
    this.settleT = 0;
    this.selectedId = null;
    if (!this.keeperDrag) this.input.clearSelection();
  }

  /** True once the piece that was flicked has come to rest (ball may still roll). */
  private flickedFigureAtRest(): boolean {
    if (!this.flickedFigureId) return everythingSettled(this.figures, this.ball);
    const fig = this.figures.find((f) => f.id === this.flickedFigureId);
    if (!fig) return everythingSettled(this.figures, this.ball);
    return figureSpeed(fig) <= FLICK_REST_SPEED;
  }

  private applyRestart(restart: FlickRestart): void {
    this.ball.x = restart.x;
    this.ball.z = restart.z;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.y = FLICK_PITCH.playY + this.ball.radius;
    for (const f of this.figures) {
      f.vx = 0;
      f.vz = 0;
      f.leanX = 0;
      f.leanZ = 0;
      f.settled = true;
    }
    this.flickedFigureId = null;
    this.turnSide = restart.awardTo;
    this.restartBanner =
      restart.kind === "throwIn" ? "THROW-IN" : restart.kind === "corner" ? "CORNER" : "GOAL KICK";
    this.phase = "restart";
    this.restartT = 0.85;
    this.restart = restart.kind === "goalKick" ? null : restart;
    this.keeper = this.keeperDrag = null;
    if (this.restart) this.beginTurnFlash();
    this.selectedId = null;
    this.input.clearSelection();
  }

  private chooseTaker(f: FlickFigureState): void {
    if (this.taker) {
      this.taker.figure.x = this.taker.x;
      this.taker.figure.z = this.taker.z;
      this.taker.figure.facing = this.taker.facing;
    }
    this.taker = { figure: f, x: f.x, z: f.z, facing: f.facing };
    this.placeTaker(this.restart?.kind === "corner" ? Math.sign(this.ball.x)*.4 : 0, Math.sign(this.ball.z));
  }

  private placeTaker(dx: number, dz: number): void {
    const f = this.taker!.figure;
    const gap = (f.radius + this.ball.radius - .001) / Math.hypot(dx,dz);
    f.x = this.ball.x + dx*gap;
    f.z = this.ball.z + dz*gap;
    f.facing = Math.atan2(-dx,-dz);
  }

  // Pull from any free space after selecting, so even the far corners are
  // playable on a short screen. Keep the contact normal aligned to the aim.
  private restartPull(dx: number, dz: number): { x: number; z: number } {
    const corner = this.restart?.kind === "corner";
    const length = Math.hypot(dx,dz);
    const x = corner ? Math.sign(this.ball.x)*Math.max(.08*length,Math.abs(dx)) : dx;
    const z = Math.sign(this.ball.z)*Math.max(.08*length,Math.abs(dz));
    const scale = length / (Math.hypot(x,z) || 1);
    return { x:x*scale, z:z*scale };
  }

  private takeRestart(dx: number, dz: number): void {
    const f = this.taker!.figure;
    this.applyFlick(f,dx,dz);
    if (this.phase !== "moving") return;
    this.placeTaker(dx,dz);
    collideFigureBall(f,this.ball);
    this.lastTouchSide = f.side;
    this.restart = this.taker = this.restartDrag = null;
  }

  private updateRestart(dt: number, poll: ReturnType<FlickInput["poll"]>): void {
    this.restartT -= dt;
    if (!this.restart) {
      if (this.restartT <= 0) {
        this.restartBanner = null;
        this.enterAim();
      }
      return;
    }
    const eligible = (f: FlickFigureState) => !f.isGK && f.side === this.turnSide;
    if (this.isAiOutfieldTurn()) {
      if (!this.taker) {
        const distance = (f: FlickFigureState) => Math.hypot(f.x-this.ball.x,f.z-this.ball.z);
        this.chooseTaker(this.figures.filter(eligible).sort((a,b)=>distance(a)-distance(b))[0]!);
      }
      if (this.restartT <= 0) {
        const corner = this.restart.kind === "corner";
        const direction = this.turnSide === "home" ? 1 : -1;
        this.takeRestart(corner ? Math.sign(this.ball.x)*.65 : -direction*1.05,Math.sign(this.ball.z)*(corner ? 2.5 : 1.35));
      }
      return;
    }
    if (poll.cancelled) this.restartDrag = null;
    else if (poll.press) {
      const f = pickFigureAt(this.figures,poll.press.x,poll.press.z,eligible,1);
      if (f && f !== this.taker?.figure) {
        this.chooseTaker(f);
        this.restartDrag = null;
      } else if (this.taker) this.restartDrag = poll.press;
    }
    if (this.restartDrag && !poll.active) {
      const pull = this.restartPull(poll.dragX-this.restartDrag.x,poll.dragZ-this.restartDrag.z);
      this.restartDrag = null;
      this.takeRestart(pull.x,pull.z);
    }
  }

  private updateKeeper(dt:number, poll: ReturnType<FlickInput["poll"]>): void {
    if (poll.cancelled) {
      this.keeper = this.keeperDrag = null;
      return;
    }
    if (poll.press) {
      const hit=poll.press;
      this.keeperTarget = null;
      this.keeper=pickFigureAt(this.figures,hit.x,hit.z,f=>this.canDragGk(f),1);
      this.keeperDrag=this.keeper ? {startZ:this.keeper.z,pointerZ:hit.z} : null;
    }
    if (!this.keeper) return;
    const axes=this.input.gkMoveAxes();
    const move=THREE.MathUtils.clamp(axes.z-axes.x,-1,1);
    if (move) this.keeperTarget = null;
    if (this.keeperDrag) {
      const drag=poll.dragZ-this.keeperDrag.pointerZ;
      if (Math.abs(drag)>.02 || this.keeperTarget !== null) {
        this.keeperTarget = keeperSwing(this.keeper.side,this.keeperDrag.startZ+drag).z;
      }
      if (!poll.active) this.keeperDrag=null;
    }
    const target = this.keeperTarget ?? this.keeper.z + move*20*dt;
    const next=this.keeper.z+THREE.MathUtils.clamp(target-this.keeper.z,-32*dt,32*dt);
    Object.assign(this.keeper,keeperSwing(this.keeper.side,next));
  }

  private advanceTurn(): void {
    this.turnSide = this.turnSide === "home" ? "away" : "home";
    this.enterAim();
  }

  /** Award a goal as soon as the ball is over the line (do not wait for settle). */
  private tryRegisterGoal(): boolean {
    if (this.phase === "goal" || this.phase === "over" || this.phase === "kickoff") return false;
    const scored = checkFlickGoal(this.ball, FLICK_PITCH);
    if (!scored) return false;
    if (scored === "home") this.homeScore += 1;
    else this.awayScore += 1;
    this.lastScorer = scored;
    // Pin the ball in the net so it cannot wander and skip the reset.
    const hl = FLICK_PITCH.length / 2;
    this.ball.vx = 0;
    this.ball.vz = 0;
    for (const f of this.figures) {
      f.vx = 0;
      f.vz = 0;
      f.settled = true;
    }
    if (scored === "home") this.ball.x = Math.max(this.ball.x, hl + this.ball.radius + 0.15);
    else this.ball.x = Math.min(this.ball.x, -hl - this.ball.radius - 0.15);
    this.camera.followBall();
    this.phase = "goal";
    this.keeper = this.keeperDrag = null;
    this.goalT = 1.2;
    this.selectedId = null;
    this.input.clearSelection();
    if (this.homeScore >= this.config.firstTo) this.winner = "home";
    else if (this.awayScore >= this.config.firstTo) this.winner = "away";
    return true;
  }

  private afterSettle(): void {
    if (this.tryRegisterGoal()) return;
    const out = checkFlickOutOfPlay(this.ball, this.lastTouchSide, FLICK_PITCH);
    if (out) {
      this.applyRestart(out);
      return;
    }
    this.flickedFigureId = null;

    // Open play: no turns — reopen aim so human and AI can both contest the next flick.
    if (!this.config.turnBased) {
      this.enterAim();
      return;
    }

    this.advanceTurn();
  }

  private onGoalDone(): void {
    if (this.winner) {
      this.phase = "over";
      return;
    }
    // Conceding side always restarts (including after an own goal).
    const scorer: FlickSide =
      this.lastScorer ?? (this.ball.x > 0 ? "home" : "away");
    const conceded: FlickSide = scorer === "home" ? "away" : "home";
    // Respawn formation for clean restart.
    const fresh = this.kickoff;
    for (let i = 0; i < this.figures.length; i++) {
      const src = fresh[i];
      const dst = this.figures[i];
      if (!src || !dst) continue;
      dst.x = src.x;
      dst.z = src.z;
      dst.vx = 0;
      dst.vz = 0;
      dst.leanX = 0;
      dst.leanZ = 0;
      dst.facing = src.facing;
      dst.settled = true;
    }
    this.lastScorer = null;
    this.beginKickoff(conceded);
  }

  private updateSimulationControl(dt: number, poll: ReturnType<FlickInput["poll"]>): void {
    const restart = !!this.restart && this.turnSide === this.humanSide();
    // Let a spectator claim the next legal flick while the other side is moving.
    // The usual selection rules still decide when the counter can actually strike.
    const hit = poll.press && this.phase !== "goal" && this.phase !== "over" &&
      pickFigureAt(this.figures,poll.press.x,poll.press.z,f=>f.side===this.humanSide(),1);
    const axes = this.input.gkMoveAxes();
    const playing = !!(hit || this.selectedId || this.keeperDrag || this.restartDrag ||
      (restart && this.taker && poll.press) || (this.keeper && (axes.x || axes.z)));
    const automatic = this.control.automatic;
    this.control.update(dt,playing);
    if (automatic !== this.control.automatic) {
      if (this.control.automatic) this.keeper = null;
      if (this.phase === "aim" && this.turnSide === this.humanSide()) this.ai.resetThink();
    }
  }

  update(dt: number): { pauseRequested: boolean } {
    if (this.disposed) return { pauseRequested: false };
    const poll = this.input.poll();
    if (poll.pause) return { pauseRequested: true };
    if (this.paused) return { pauseRequested: false };

    if (this.control.enabled) this.updateSimulationControl(dt,poll);
    if (poll.rotation) this.camera.rotate(poll.rotation);
    if (poll.zoom) this.camera.adjustZoom(poll.zoom);
    if (poll.cycleView) this.camera.cycleView();

    if (this.phase === "aim" || this.phase === "moving" || this.phase === "settle") {
      this.updateKeeper(dt,poll);
    }

    if (this.phase === "kickoff") {
      this.kickoffT -= dt;
      if (this.kickoffT <= 0) this.enterAim();
    } else if (this.phase === "restart") {
      this.updateRestart(dt,poll);
    } else if (this.phase === "goal") {
      this.goalT -= dt;
      if (this.goalT <= 0) this.onGoalDone();
    } else if (this.phase === "aim") {
      // Keep the world alive while the ball rolls — next side may already flick.
      if (!everythingSettled(this.figures, this.ball)) {
        this.stepLiveWorld(dt);
      }
      if (this.phase === "aim") {
        this.updateAim(dt, poll);
      }
    } else if (this.phase === "moving" || this.phase === "settle") {
      this.stepLiveWorld(dt);
      // stepLiveWorld may have already switched to goal / restart.
      if (this.phase !== "moving" && this.phase !== "settle") {
        // Goal / out-of-play already handled inside stepLiveWorld.
      } else if (this.flickedFigureAtRest()) {
        // Opposition has completed their flick — hand off even if the ball still rolls.
        this.settleT += dt;
        this.phase = "settle";
        if (this.settleT >= FLICK_SETTLE_HOLD) this.afterSettle();
      } else {
        this.settleT = 0;
        this.phase = "moving";
      }
    }

    if (this.turnFlashT > 0) {
      this.turnFlashT = Math.max(0, this.turnFlashT - dt);
      this.turnFlashPhase += dt;
    }

    this.syncVisual();
    this.camera.update(FLICK_PITCH, this.ball.x, this.ball.z);
    this.camera.camera.updateMatrixWorld();
    this.stadium.update(dt, this.camera.camera.position, this.camera.view === "BIRD", this.camera.view === "BIRD");
    this.hud.updatePitch(this.figures,this.ball,this.players,this.taker?.figure.id ?? this.keeper?.id ?? this.selectedId ?? this.flickedFigureId);
    this.hud.update({
      home: this.homeScore,
      away: this.awayScore,
      firstTo: this.config.firstTo,
      opponent: this.config.opponent,
      difficulty: this.config.difficulty,
      view: this.camera.view,
      turn: this.turnLabel(),
      turnBased: this.config.turnBased,
      winner: this.winner,

      banner:
        this.phase === "goal"
          ? "GOAL!"
          : this.phase === "restart"
            ? this.restart && !this.isAiOutfieldTurn()
              ? this.restartBanner + (this.taker ? " · PULL BACK TO FLICK" : " · SELECT A COUNTER")
              : this.restartBanner
            : null,
    });

    return { pauseRequested: false };
  }

  /** Physics + last-touch + goal / out-of-play detection for a live tick. */
  private stepLiveWorld(dt: number): void {
    const struck = stepFlickWorld(this.figures, this.ball, dt, FLICK_PITCH, this.config.walls);
    if (struck) this.lastTouchSide = struck;
    if (this.tryRegisterGoal()) return;
    const out = checkFlickOutOfPlay(this.ball, this.lastTouchSide, FLICK_PITCH);
    if (out) this.applyRestart(out);
  }

  private turnLabel(): string {
    if (!this.config.turnBased) return "OPEN PLAY";
    return this.turnSide.toUpperCase();
  }

  private updateAim(dt: number, poll: ReturnType<FlickInput["poll"]>): void {
    if (poll.cancelled) {
      this.selectedId=null;
      this.input.clearSelection();
    } else if (poll.press && !this.keeper) {
      const hit=poll.press;
      const fig=pickFigureAt(this.figures,hit.x,hit.z,f=>this.canSelectFigure(f),FLICK_PITCH.figureRadius*.45);
      if (fig) {
        this.pullStart=hit;
        this.selectedId=fig.id;
        this.input.setSelectedFigure(fig.id);
      }
    }

    // A selected keeper never delays an AI kick, including while being dragged.
    if (this.shouldRunAi()) {
      if (this.selectedId) this.ai.resetThink();
      else {
        const decision=this.ai.update(dt,this.figures,this.ball,this.control.automatic ? this.turnSide : this.aiSide());
        if (decision) {
          const fig=this.figures.find(f=>f.id===decision.figureId);
          if (fig) this.applyFlick(fig,decision.pullDx,decision.pullDz);
        }
      }
    }
    if (!poll.active && this.selectedId && this.pullStart) {
      const fig=this.figures.find(f=>f.id===this.selectedId);
      if (fig) this.applyFlick(fig,poll.dragX-this.pullStart.x,poll.dragZ-this.pullStart.z);
      this.selectedId=null;
      this.input.clearSelection();
    }
  }

  private syncVisual(): void {
    let aim: { fromX: number; fromZ: number; toX: number; toZ: number } | null = null;
    const raw = this.input.getAim();
    if (this.phase === "aim" && this.selectedId && raw.active) {
      const fig = this.figures.find((f) => f.id === this.selectedId);
      // Aim line only for outfield flicks — GK drag is a place, not a pull-back.
      if (fig && !fig.isGK) {
        const pullDx = raw.dragX - (this.pullStart?.x ?? fig.x);
        const pullDz = raw.dragZ - (this.pullStart?.z ?? fig.z);
        aim = {
          fromX: fig.x,
          fromZ: fig.z,
          toX: fig.x - pullDx,
          toZ: fig.z - pullDz,
        };
      }
    }
    if (this.restartDrag && raw.active) {
      const pull = this.restartPull(raw.dragX-this.restartDrag.x,raw.dragZ-this.restartDrag.z);
      aim = { fromX:this.ball.x, fromZ:this.ball.z, toX:this.ball.x-pull.x, toZ:this.ball.z-pull.z };
    }
    const flashIds = this.turnFlashT > 0 ? this.flashableFigureIds() : null;
    this.visual.sync(
      this.figures,
      this.ball,
      this.taker?.figure.id ?? this.keeper?.id ?? this.selectedId,
      this.config.guide ? aim : null,
      flashIds && flashIds.size
        ? { ids: flashIds, phase: this.turnFlashPhase }
        : null,
    );
  }

  setAspect(aspect: number): void {
    this.camera.setAspect(aspect);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.input.dispose();
    this.hud.dispose();
    this.visual.dispose();
    this.stadium.dispose();
  }
}
