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
import { ballThreatensGoal, clampGkPosition, FLICK_PITCH } from "./FlickPitch";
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
import { FlickVisual } from "./FlickVisual";

export type FlickMatchPhase = "kickoff" | "aim" | "moving" | "settle" | "goal" | "over" | "restart";

/**
 * Who may flick right now.
 * - outfieldTurn: active side's outfield (and GK in hotseat)
 * - gkWindow: human GK while AI outfield turn when ball threatens human goal
 */
export type FlickControlMode = "outfield" | "gkWindow";

export class FlickMatch {
  readonly config: FlickMatchConfig;
  readonly camera: FlickCamera;
  readonly figures: FlickFigureState[];
  readonly ball: FlickBallState;
  readonly visual: FlickVisual;
  readonly input: FlickInput;
  readonly ai: FlickAI;
  readonly hud: FlickHUD;
  readonly stadium: Stadium;
  readonly env: ReturnType<typeof resolveEnvironment>;

  homeScore = 0;
  awayScore = 0;
  phase: FlickMatchPhase = "kickoff";
  /** Side about to take (or taking) the outfield flick. */
  turnSide: FlickSide = "home";
  controlMode: FlickControlMode = "outfield";
  winner: "home" | "away" | null = null;
  private stopped = false;
  get paused(): boolean { return this.stopped; }
  set paused(value: boolean) {
    this.stopped = value;
    this.input.reset();
    this.pointerWasDown = false;
    this.selectedId = null;
    this.restartDrag = null;
  }

  private settleT = 0;
  private kickoffT = 0.6;
  private goalT = 0;
  private selectedId: string | null = null;
  private pointerWasDown = false;
  private pullStart: {x:number; z:number} | null = null;
  /** What the last completed flick was — drives turn advance vs GK window. */
  private lastFlickKind: "outfield" | "gk" | null = null;
  /** After AI outfield settle with threat: wait for human GK before advancing turn. */
  private pendingGkAfterAi = false;
  /** True when the flick in flight came from the post-AI GK window. */
  private flickedGkFromWindow = false;
  /** Seconds left to flick GK before the window auto-skips. */
  private gkWindowT = 0;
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

  constructor(
    private scene: THREE.Scene,
    aspect: number,
    uiParent: HTMLElement,
    config: Partial<FlickMatchConfig> | undefined,
    world: FlickWorldContext,
  ) {
    this.config = normalizeFlickConfig({
      ...config,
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

  /** Bind pointer to the game canvas (call once after construct when canvas is known). */
  attachCanvas(canvas: HTMLCanvasElement): void {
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
    this.kickoffT = 0.55;
    this.turnSide = nextTurn;
    this.controlMode = "outfield";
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
    this.input.clearSelection();
    // GK window is turn-based only — open play lets the human flick GK anytime.
    if (this.config.turnBased && this.pendingGkAfterAi) {
      this.controlMode = "gkWindow";
      this.gkWindowT = 7;
      this.ai.resetThink();
      this.turnFlashT = 0;
      return;
    }
    this.pendingGkAfterAi = false;
    this.controlMode = "outfield";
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
    if (this.phase !== "aim" || this.controlMode === "gkWindow") return ids;
    for (const f of this.figures) {
      if (this.canSelectFigure(f)) ids.add(f.id);
    }
    return ids;
  }

  private isAiOutfieldTurn(): boolean {
    return this.config.opponent === "AI" && this.turnSide === this.aiSide();
  }

  /** AI may flick now: its turn in classic mode, or anytime settled in open play. */
  private shouldRunAi(): boolean {
    if (this.config.opponent !== "AI") return false;
    if (this.phase !== "aim") return false;
    if (this.controlMode === "gkWindow") return false;
    if (!this.config.turnBased) return true;
    return this.turnSide === this.aiSide();
  }

  /** Outfield flick targets only — GKs are positioned, never flicked. */
  canSelectFigure(f: FlickFigureState): boolean {
    if (this.phase !== "aim") return false;
    if (f.isGK) return false;
    if (this.controlMode === "gkWindow") return false;
    if (!this.config.turnBased) {
      if (this.config.opponent === "HUMAN") return true;
      return f.side === this.humanSide();
    }
    if (f.side !== this.turnSide) return false;
    if (this.isAiOutfieldTurn()) return false;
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
    this.flickedGkFromWindow = this.controlMode === "gkWindow";
    this.lastFlickKind = this.flickedGkFromWindow ? "gk" : "outfield";
    this.flickedFigureId = fig.id;
    this.restartBanner = null;
    if (this.controlMode === "gkWindow") this.pendingGkAfterAi = false;
    this.phase = "moving";
    this.settleT = 0;
    this.selectedId = null;
    this.input.clearSelection();
    this.controlMode = "outfield";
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
    this.pendingGkAfterAi = false;
    this.flickedGkFromWindow = false;
    this.turnSide = restart.awardTo;
    this.controlMode = "outfield";
    this.restartBanner =
      restart.kind === "throwIn" ? "THROW-IN" : restart.kind === "corner" ? "CORNER" : "GOAL KICK";
    this.phase = "restart";
    this.restartT = 0.85;
    this.restart = restart.kind === "goalKick" ? null : restart;
    this.pointerWasDown = false;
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

  /**
   * Keepers do not flick — slide them in the box with WASD/arrows, or drag.
   * Called every frame during live play so the human can save while the AI attacks.
   */
  private updateGkControl(dt: number): void {
    for (const f of this.figures) {
      if (!f.isGK) continue;
      f.vx = 0;
      f.vz = 0;
      f.settled = true;
      const pinned = clampGkPosition(f.x, f.z, f.side, FLICK_PITCH);
      f.x = pinned.x;
      f.z = pinned.z;
    }

    // Drag place: follow pointer while a GK is selected.
    const aim = this.input.getAim();
    if (this.selectedId && aim.active) {
      const fig = this.figures.find((f) => f.id === this.selectedId);
      if (fig?.isGK && this.canDragGk(fig)) {
        const placed = clampGkPosition(aim.dragX, aim.dragZ, fig.side, FLICK_PITCH);
        fig.x = placed.x;
        fig.z = placed.z;
        return;
      }
    }

    const axes = this.input.gkMoveAxes();
    if (axes.x === 0 && axes.z === 0) return;
    const speed = 16;
    const selectedGk = this.selectedId
      ? this.figures.find((f) => f.id === this.selectedId && f.isGK)
      : null;
    for (const f of this.figures) {
      if (!f.isGK || !this.canDragGk(f)) continue;
      // Hotseat: keys drive the selected keeper, otherwise home.
      if (this.config.opponent === "HUMAN") {
        if (selectedGk ? f.id !== selectedGk.id : f.side !== "home") continue;
      }
      // Away defends +X: "forward" (W) steps toward midfield (−X).
      const dx = (f.side === "home" ? axes.x : -axes.x) * speed * dt;
      const dz = axes.z * speed * dt;
      const next = clampGkPosition(f.x + dx, f.z + dz, f.side, FLICK_PITCH);
      f.x = next.x;
      f.z = next.z;
    }
  }

  private advanceTurn(): void {
    this.turnSide = this.turnSide === "home" ? "away" : "home";
    this.pendingGkAfterAi = false;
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
    this.phase = "goal";
    this.goalT = 1.2;
    this.pendingGkAfterAi = false;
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
      this.flickedGkFromWindow = false;
      this.pendingGkAfterAi = false;
      this.enterAim();
      return;
    }

    // AI just flicked outfield → optional human GK window, then human's turn.
    if (this.lastFlickKind === "outfield" && this.config.opponent === "AI" && this.turnSide === this.aiSide()) {
      if (ballThreatensGoal(this.ball.x, this.ball.z, this.humanSide(), FLICK_PITCH)) {
        this.pendingGkAfterAi = true;
        this.enterAim();
        return;
      }
      this.advanceTurn();
      return;
    }

    // Human finished GK save after AI attack → now human outfield turn.
    if (this.flickedGkFromWindow && this.config.opponent === "AI") {
      this.flickedGkFromWindow = false;
      this.turnSide = this.humanSide();
      this.pendingGkAfterAi = false;
      this.enterAim();
      return;
    }
    this.flickedGkFromWindow = false;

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
    const fresh = kickoffFormation(FLICK_PITCH);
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

  update(dt: number): { pauseRequested: boolean } {
    if (this.disposed) return { pauseRequested: false };
    const poll = this.input.poll();
    if (poll.pause) return { pauseRequested: true };
    if (this.paused) return { pauseRequested: false };

    if (poll.zoom) this.camera.adjustZoom(poll.zoom);
    if (poll.cycleView) this.camera.cycleView();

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
        this.updateGkControl(dt);
        this.updateAim(dt, poll);
      }
    } else if (this.phase === "moving" || this.phase === "settle") {
      this.stepLiveWorld(dt);
      this.updateGkControl(dt);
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
    this.stadium.update(dt, this.camera.camera.position);
    this.hud.update({
      home: this.homeScore,
      away: this.awayScore,
      firstTo: this.config.firstTo,
      opponent: this.config.opponent,
      difficulty: this.config.difficulty,
      view: this.camera.view,
      turn: this.turnLabel(),
      turnBased: this.config.turnBased,
      gkWindow: this.controlMode === "gkWindow" && this.phase === "aim",
      winner: this.winner,
      hints: this.config.hints,
      banner:
        this.phase === "goal"
          ? "GOAL!"
          : this.phase === "restart"
            ? this.restart && !this.isAiOutfieldTurn()
              ? this.restartBanner + (this.taker ? " · PULL BACK TO FLICK" : " · SELECT A COUNTER")
              : this.restartBanner
            : this.controlMode === "gkWindow" && this.phase === "aim"
              ? "YOUR GK — POSITION TO SAVE"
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
    if (this.controlMode === "gkWindow") return `${this.humanSide().toUpperCase()} GK`;
    return this.turnSide.toUpperCase();
  }

  private updateAim(dt: number, poll: ReturnType<FlickInput["poll"]>): void {
    const aim = this.input.getAim();
    const down = aim.active;
    const selected = this.selectedId
      ? this.figures.find((f) => f.id === this.selectedId) ?? null
      : null;
    const draggingGk = !!(selected?.isGK);

    // GK window: position the keeper (keys/drag), then auto-advance — no flick.
    if (this.controlMode === "gkWindow") {
      this.ai.resetThink();
      this.gkWindowT -= dt;
      this.handleGkOrOutfieldPick(down);
      if (!down && this.pointerWasDown && draggingGk) {
        this.selectedId = null;
        this.input.clearSelection();
      }
      this.pointerWasDown = down;
      if (this.gkWindowT <= 0) {
        this.pendingGkAfterAi = false;
        this.turnSide = this.humanSide();
        this.enterAim();
      }
      return;
    }

    // Classic turn-based: AI exclusively owns outfield flicks on its turn (GK still movable).
    if (this.config.turnBased && this.isAiOutfieldTurn()) {
      this.handleGkOrOutfieldPick(down);
      if (!down && this.pointerWasDown && draggingGk) {
        this.selectedId = null;
        this.input.clearSelection();
      }
      this.pointerWasDown = down;
      if (draggingGk) return;
      const decision = this.ai.update(dt, this.figures, this.ball, this.aiSide());
      if (decision) {
        const fig = this.figures.find((f) => f.id === decision.figureId);
        if (fig && !fig.isGK) this.applyFlick(fig, decision.pullDx, decision.pullDz);
      }
      return;
    }

    // Use the initial contact even if a quick flick finished between frames.
    this.handleGkOrOutfieldPick(down,poll.press);

    // Open play: AI reacts on its difficulty timer while the human can also aim.
    if (!this.config.turnBased && this.shouldRunAi() && !this.selectedId) {
      const decision = this.ai.update(dt, this.figures, this.ball, this.aiSide());
      if (decision) {
        const fig = this.figures.find((f) => f.id === decision.figureId);
        if (fig && !fig.isGK) {
          this.applyFlick(fig, decision.pullDx, decision.pullDz);
          this.pointerWasDown = false;
          return;
        }
      }
    } else if (!this.config.turnBased && this.shouldRunAi() && this.selectedId) {
      this.ai.resetThink();
    }

    if (poll.cancelled) {
      this.selectedId = null;
      this.input.clearSelection();
      if (!this.config.turnBased && this.shouldRunAi()) this.ai.resetThink();
    }

    // Release: flick outfield, or finish GK place.
    if (!down && (this.pointerWasDown || poll.press) && this.selectedId) {
      const fig = this.figures.find((f) => f.id === this.selectedId);
      if (fig?.isGK) {
        this.selectedId = null;
        this.input.clearSelection();
      } else if (fig) {
        const pullDx = aim.dragX - (this.pullStart?.x ?? fig.x);
        const pullDz = aim.dragZ - (this.pullStart?.z ?? fig.z);
        this.applyFlick(fig, pullDx, pullDz);
        this.selectedId = null;
        this.input.clearSelection();
      }
    }

    this.pointerWasDown = down;
  }

  private handleGkOrOutfieldPick(down: boolean, press?: {x:number; z:number} | null): void {
    if (!press && (!down || this.pointerWasDown)) return;
    const aim = this.input.getAim();
    const hit = press ?? { x: aim.dragX, z: aim.dragZ };
    const pad = FLICK_PITCH.figureRadius * 0.45;
    const gk = pickFigureAt(this.figures, hit.x, hit.z, (f) => this.canDragGk(f), pad);
    if (gk) {
      this.selectedId = gk.id;
      this.input.setSelectedFigure(gk.id);
      return;
    }
    if (this.controlMode === "gkWindow") return;
    const fig = pickFigureAt(this.figures, hit.x, hit.z, (f) => this.canSelectFigure(f), pad);
    if (fig) {
      this.pullStart = hit;
      this.selectedId = fig.id;
      this.input.setSelectedFigure(fig.id);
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
      this.taker?.figure.id ?? this.selectedId,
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
