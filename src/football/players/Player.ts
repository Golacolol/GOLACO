import { Stride } from "./Stride";
import type { ShirtPrint } from "./ShirtPrint";
import { kickTechnique, type KickPreparation, type StrikeSetup } from "./KickTechnique";
import { movementStyle } from "./MovementStyle";
import * as THREE from "three";
import type { PlayerAttributes, PositionCode } from "../../data/schema";
import { PLAYER_HEIGHT, PLAYER_RADIUS, HALF_LENGTH } from "../constants";
import { PlayerEnergy } from "./PlayerEnergy";
import type { Gait } from "./PlayerAnimation";

export type Side = "home" | "away";

export class Player {
  readonly id: string;
  readonly teamId?: string;
  readonly name: string;
  readonly displayName: string;
  readonly shirtNumber: number;
  readonly shirtPrint?: ShirtPrint;
  readonly position: PositionCode;
  slot: string;
  readonly side: Side;
  /** World +X attack sign for this player (negated after half-time end swap). */
  attackSign: number;
  readonly isGK: boolean;
  readonly attrs: PlayerAttributes;
  readonly overall: number;
  readonly technique: ReturnType<typeof kickTechnique>;
  readonly style: ReturnType<typeof movementStyle>;
  readonly energy: PlayerEnergy;
  /** Small inertial adjustment at equal ratings, independent of cosmetic edits. */
  readonly inertia: number;
  driveLean = 0;
  brakeLoad = 0;
  /** Residual weight over the support foot in pitch coordinates, magnitude ≤ 1. */
  carryX = 0;
  carryZ = 0;
  readonly appearance: {
    skinTone: number;
    hairStyle: string;
    hairVolume: number;
    headScale: number;
    beard?: string;
    bodyModel?: "male" | "female";
    hairColor: string;
    heightScale: number;
    bodyType: string;
    /** Continuous XZ girth from weight/BMI when available. */
    bodyWidth?: number;
    portraitAsset: string | null;
    fullBodyAsset: string | null;
    modelId: string | null;
    sleeveStyle: "short" | "long";
    bootStyle: string;
  };

  x = 0;
  z = 0;
  y = 0;
  vx = 0;
  vz = 0;
  facing = 0;
  prevX = 0;
  prevY = 0;
  prevZ = 0;
  prevFacing = 0;
  anchorX = 0;
  anchorZ = 0;
  desiredX = 0;
  desiredZ = 0;
  sprinting = false;
  boosting = false;
  jockeying = false;
  hasBall = false;
  celebrating = false;
  disappointment = 0;
  restartGesture?: import("./RestartGesture").RestartGesture;
  shotReaction?: import("./ShotReaction").ShotReaction;
  celebrationKind: "salute" | "chest" | "retrieve" | "arms" | "slide" | "jump" | "team" | "point" | "knee" | "ears" | "sky" | "punch" | "bow" | "cheer" | "none" = "none";
  celebrationPoseTime = 0;
  celebrationSlot = -1;
  windUp = 0;
  passWindUp = 0;
  strikeKind: "pass" | "loft" | "shot" = "shot";
  strikeEffort = 1;
  kickTimer = 0;
  kickDuration = 0;
  /** Only authored strikes trigger the swing. Cooldowns also use kickTimer. */
  strikeSetup?: StrikeSetup;
  kickPreparation?: KickPreparation;
  strike(duration: number, kind: Player["strikeKind"] = "shot", effort = 1, setup?: StrikeSetup): void {
    this.kickPreparation = undefined;
    this.strikeSetup = setup;
    if (setup) this.kickSwingRight = setup.right;
    this.strikeKind = kind;
    this.strikeEffort = effort;
    this.kickDuration = duration;
    this.kickTimer = duration;
  }
  /** Which foot swings on the current kick pose (true = right). */
  kickSwingRight = true;
  plant?: import("./Footwork").Plant;
  receiveStep?: ReturnType<typeof import("./Footwork").receivingStep> & {
    duration: number;
    checkedSupport?: boolean;
    planted?: boolean;
    exit?: { x:number; z:number; lead:number; side:number };
  };
  bodyRead?: import("../ball/BodyControl").BodyRead & { since: number };
  bodyTouch?: import("../ball/BodyControl").BodyTouch;
  firstTouchTimer = 0;
  /** Brief window where dribble magnet is off after a poke / heavy touch. */
  ballControlLockout = 0;
  touchTimer = 0.3;
  runningTouch = false;
  dribbleFoot = 1;
  wingMove?: import("../ai/WingPlay").WingMove;
  skillMove?: import("./SkillMove").SkillMove;
  skillStick?: {x:number;z:number};
  skillCooldown = 0;
  closeExit = 0;
  /** Local boot target for the impulse, independent of render frame rate. */
  touchAge = Infinity;
  touchForward = 0;
  touchAcross = 0;
  turnLean = 0;
  readonly preferredFoot?: "L" | "R";
  switchTarget?: {x:number;z:number};
  pocket?: import("../ai/Midfield").Pocket;
  reception: import("../ai/PlayerPerception").Reception | null = null;
  tackleCooldown = 0;
  blockRecoil = false;
  pokeTimer = 0;
  pokeDuration = .32;
  pokeAcross = 0;
  pokeForward = 0;
  pokeStyle?: ReturnType<typeof import("./DefensiveFootwork").standingTackle>;
  slideReadiness = .7;
  slideRecoveryScale = 1;
  contactLean = 0;
  contactPitch = 0; // Signed fore/aft impulse, independent of lateral shoulder roll.
  slideExitPhase = 1; // How far the boot extended before the tackle resolved.
  challenge: import("./Duel").Challenge | null = null;
  stumble = 0;
  stumbleDuration = .48;
  stumbleWeight = 0;
  stumblePeak = 0;
  catchPhase = .36;
  balanceStep?: {foot:number;x:number;z:number;load:number};
  stumbleSide = 1;
  pressPose?: import("./Duel").PressPose;
  reachTime = 0;
  reachSide = 1;
  duelCooldown = 0;
  fallTime = 0;
  foulReaction?: {kind:"fall"|"check"|"appeal", age:number, side:number};
  get prone(): boolean {
    return this.fallTime > 0 || this.foulReaction?.kind==="fall" || (this.celebrating && this.celebrationKind === "chest" &&
      this.celebrationPoseTime > 0 && this.celebrationPoseTime < 2.1);
  }
  /** Signed pressure on the local right shoulder while protecting the ball. */
  shieldSide = 0;
  shieldTime = 0;
  shieldCooldown = 0;
  reflexBlock?: { remaining:number; side:number; height:number };
  /** Weight transferred towards a second ball, signed along pitch Z. */
  recoveryLean = 0;
  keeperReset = 0;
  saveAction: "palm" | "punch" | "doublePunch" | "foot" = "palm";
  saveSide = 1;
  cornerRally?: { elapsed: number; target: Player | undefined; flank: number };
  slideStartDistance = 0;
  slideFoot = 1;
  slideStyle: "straight" | "sweep" | "stretch" = "straight";
  // Direction of a trip over an opponent’s extended leg. Zero for the tackler.
  tripSide = 0;
  /** After a header — blocks chain-heading the same flight / immediate re-headers. */
  headerCooldown = 0;
  jumpRecovery = 0;
  headerFollow = 0;
  headerKind?: import("../ball/AerialContest").HeaderKind;
  landing?: {lead:number; duration:number; strain:number};
  headerLoad = 0;
  headerLeap?: {lead:number; spring:number; peak:number};
  spillStep?: {side:number; load:number};
  boxContact?: import("./BoxDuel").BoxContact;
  headerBrace = 0; // signed shoulder pressure in local coordinates
  aerialFinish?: import("../ball/AerialFinish").FinishPose;
  headerTurn = 0;
  /** Active slide challenge toward the ball. */
  sliding = false;
  slideTimer = 0;
  /** Duration when the current slide started (for pose progress). */
  slideDuration = 0;
  /** Grounded recovery after a mistimed / missed slide. */
  slideRecoverTimer = 0;
  /** Max recover time when recovery started (for get-up pose). */
  slideRecoverMax = 0;
  slideDirX = 0;
  slideDirZ = 1;
  /** Bookings this match (2 → red / second yellow). */
  yellowCards = 0;
  /** Sent off (red card) — out of the match. */
  sentOff = false;
  /** Overhead throw-in release pose. */
  throwTimer = 0;
  throwCollection?: {bend:number; raise:number};
  throwPreparing = false;
  throwSwing = 0; // -1 behind the head, +1 at release
  /** Goalkeeper dive / stretch save pose. */
  diveTimer = 0;
  keeperReadTime = 0;
  // Snapshot before steering can erase a wrong-footed start.
  shotStance?: {vz:number; turn:number; strain:number; set:number; ready:number; screen:number; shooter:string|null};
  keeperPreparation?: { attacker:string; ready:number };
  keeperSet = 0;
  keeperSpread = 0;
  keeperLoad = 0; // signed local push-off foot
  crossReadAge = 0;
  claimJump?: import("../ai/KeeperCross").ClaimJump;
  sweepRead?: { runnerId:string; age:number; committed:boolean };
  keeperAlert = 0;
  // Retain the quality of the plant throughout the dive.
  divePush = 1;
  kneeLaunch?: { roll:number; crouch:number };
  /** Height in metres of the shot at the gloves, for animation only. */
  saveHeight = 1.05;
  getUpTimer = 0;
  getUpDuration = 0;
  get keeperGrounded(): boolean { return this.isGK && (this.diveTimer > 0 || this.getUpTimer > 0); }
  lookYaw = 0;
  signal = 0;
  /** Duration when the current dive started. */
  diveDuration = 0;
  /** Aerial challenge / header jump pose. */
  jumpTimer = 0;
  /** Duration when the current jump started. */
  jumpDuration = 0;
  /** Lateral dive lean: -1 toward -Z, +1 toward +Z. */
  diveDirZ = 0;
  /** GK releasing the ball from the hands (throw / roll), not a foot kick. */
  keeperAtFeet = false;
  keeperCarry?: import("./KeeperCarry").KeeperCarry;
  smothering = false;
  handThrow = false;
  distribution?: import("../ai/KeeperDistribution").KeeperRelease;
  counterRunnerId?: string;
  handRelease = false;
  followPass: {x:number; z:number; remaining:number} | null = null;
  giveAndGoTimer = 0;
  supportRun: import("../ai/OffBallRuns").SupportRun | null = null;
  runScan = 0;
  trackedRunnerId: string | null = null;
  runnerMemory = 0;
  runnerMotion?: {vx:number;vz:number};
  lineCall?: import("../ai/BackLine").LineCall;
  runTargetX = 0;
  runTargetZ = 0;
  gait: Gait = "IDLE";
  readonly stride = new Stride();
  stridePhase = 0;
  mesh: THREE.Group | null = null;

  constructor(init: {
    teamId?: string;
    id: string;
    name: string;
    displayName: string;
    shirtNumber: number;
    shirtPrint?: ShirtPrint;
    position: PositionCode;
    slot: string;
    side: Side;
    weightKg?: number;
    preferredFoot?: "left" | "right" | "L" | "R";
    attrs: PlayerAttributes;
    overall: number;
    appearance?: {
      skinTone?: number;
      hairStyle?: string;
      hairVolume?: number;
      headScale?: number;
      beard?: string;
      bodyModel?: "male" | "female";
      hairColor?: string;
      heightScale?: number;
      bodyType?: string;
      bodyWidth?: number;
      portraitAsset?: string | null;
      fullBodyAsset?: string | null;
      modelId?: string | null;
      sleeveStyle?: "short" | "long";
      bootStyle?: string;
    };
  }) {
    this.id = init.id;
    const kg = init.weightKg;
    this.inertia = kg && Number.isFinite(kg) ? Math.max(-1,Math.min(1,(kg-76)/22)) : 0;
    this.teamId = init.teamId;
    this.name = init.name;
    this.displayName = init.displayName;
    this.shirtNumber = init.shirtNumber;
    this.shirtPrint = init.shirtPrint;
    this.position = init.position;
    this.slot = init.slot;
    this.side = init.side;
    this.attackSign = init.side === "home" ? 1 : -1;
    this.isGK = init.slot === "GK" || init.position === "GK";
    this.preferredFoot = init.preferredFoot === "left" ? "L" : init.preferredFoot === "right" ? "R" : init.preferredFoot;
    this.kickSwingRight = this.preferredFoot !== "L";
    this.technique = kickTechnique(init.attrs);
    this.attrs = init.attrs;
    this.overall = init.overall;
    this.energy = new PlayerEnergy(init.attrs.stamina, init.attrs.balance, init.attrs.composure);
    this.appearance = {
      skinTone: init.appearance?.skinTone ?? 0.55,
      beard: init.appearance?.beard,
      bodyModel: init.appearance?.bodyModel ?? "male",
      hairStyle: init.appearance?.hairStyle ?? "short",
      hairVolume: init.appearance?.hairVolume ?? 1,
      headScale: init.appearance?.headScale ?? 1,
      hairColor: init.appearance?.hairColor ?? "#1a140f",
      heightScale: init.appearance?.heightScale ?? 1,
      bodyType: init.appearance?.bodyType ?? "standard",
      bodyWidth: init.appearance?.bodyWidth,
      portraitAsset: init.appearance?.portraitAsset ?? null,
      fullBodyAsset: init.appearance?.fullBodyAsset ?? null,
      modelId: init.appearance?.modelId ?? null,
      sleeveStyle: init.appearance?.sleeveStyle ?? "short",
      bootStyle: init.appearance?.bootStyle ?? "",
    };
    this.style = movementStyle(this.attrs, this.appearance.heightScale, this.isGK);
  }

  get radius(): number {
    return PLAYER_RADIUS;
  }

  get height(): number {
    return PLAYER_HEIGHT * this.appearance.heightScale;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  distTo(x: number, z: number): number {
    return Math.hypot(this.x - x, this.z - z);
  }

  /** Own goal line X for the current half. */
  ownGoalX(): number {
    return -this.attackSign * HALF_LENGTH;
  }

  /** Opponent goal line X for the current half. */
  oppGoalX(): number {
    return this.attackSign * HALF_LENGTH;
  }
}
