import { advanceCarry, carryBall } from "./players/KeeperCarry";
import { freeKickFlight, freeKickSpin, FREE_KICK_SPIN_LIMIT } from "./ball/FreeKickFlight";
import { preferredTaker } from "../data/setPieceTakers";
import { CoopPair } from "./controls/CoopPair";
import { opposite, type LocalOptions } from "./controls/LocalPlayers";
import { bylineTarget, centralRelease, shoulderRelease, penetrationTarget, descendingContact, flightContact, redirectChance, redirectPace, redirectReach } from "./ai/ChanceCreation";
import { placedCurl, driveWindow, shootingWindow, finishHeight, finishChoice, finishingPoise, reboundFinish, sellFinish } from "./ai/Finishing";
import { matchdaySquad } from "../data/MatchdaySquads";
import { centralCutback, deepReset, flankOutlet, wideCarry, wideRelease, crossingWindow, takeOn, wingExit, wingZone } from "./ai/WingPlay";
import { diagonalAim, switchOption } from "./ai/SwitchPlay";
import { buildUpDelay, centralMidfielder, midfieldDwell } from "./ai/Midfield";
import { pressExit } from "./ai/BuildUp";
import { reactToExit } from "./players/RestartGesture";
import { advanceReaction, openAlternative, react } from "./players/ShotReaction";
import { regroupTime, breakAim, counterOutlet, distributionBall, distributionRead, releaseQuality, releaseTime, throwRange, type ReleaseKind } from "./ai/KeeperDistribution";
import { claimBallHeight } from "./ai/KeeperCross";
import { betterBoxPass } from "./ai/BoxDecision";
import { boxMeeting, boxTargetScore, crossDelivery } from "./ai/BoxMovement";
import { wantsShield } from "./players/Shield";
import { advanceSkill, startSkill } from "./players/SkillMove";
import { bodyReadSince, bodyTurn, cushionPass, dropToFeet, readBodyPass, receiveBodyDrop, type BodyTouch } from "./ball/BodyControl";
import { meetsSwing, finishImpulse, overheadSpace, planFinish, plantTravel } from "./ball/AerialFinish";
import { guideFirstTouch, receivingPressure, receivingStep } from "./players/Footwork";
import { updateBoxDuels } from "./players/BoxDuel";
import { chasePull, manualPull, stagger, tickDuel, updatePressPoses } from "./players/Duel";
import { kickingRight, prepareKick, strikeSetup } from "./players/KickTechnique";
import { OpeningCrests } from "./pitch/OpeningCrests";
import { SIMULATION_IDLE_SECONDS } from "./SimulationControl";
import { UserReceive, firstTimeAccuracy } from "./controls/UserReceive";
import { chooseSpecialFinish, finesseProfile, creativeFinish, penaltyScatter, timedStrike, strikeHeight, firstTimeContact } from "./ball/TimedStrike";
import { SHOT_PEAK, SHOT_CANCEL, SHOT_LIMIT, shotPower } from "./controls/ShotCharge";
import { stepEndLine } from "./stadium/EndLine";
import { planBallReturn, stepBallReturn, type BallReturn } from "./stadium/CrowdReturn";
import { updateAttention } from "./players/OffBallMotion";
import { ContactShadows } from "./players/ContactShadows";
import { finishPressure, roundKeeper } from "./ai/KeeperDuel";
import { boxCarry, breakaway, exposedFinish, tapInAvailable } from "./ai/BoxCarry";
import { reactionDelay, scanReception } from "./ai/PlayerPerception";
import * as THREE from "three";
import type { GameDatabase, SquadPlayer } from "../core/Database";
import type { EventBus } from "../core/EventBus";
import { hexColor, clamp, lerp, lerpAngle, normalize2, rotate2, stat01 } from "../core/math";
import type { FixtureRecord, KitChoice, TeamKit } from "../data/schema";
import type { MiTeamSave } from "../core/SaveManager";
import { DEFAULT_MARKER_SCALE, MITEAM_TEAM_ID } from "../core/SaveManager";
import { positionsForSlot } from "./miteam/MiTeamPool";
import { resolveMiTeamPlayerKit } from "./miteam/MiTeam";
import { teammateCelebration, celebrateAI, slideCelebration, retrieveGoalBall, celebrationSpot, celebrationStaysPut, clearCelebration, concedeReaction, type CelebrationRoutine } from "./ai/CelebrationAI";
import {
  updateGoalkeeper,
  decideKeeperDistribution,
  keeperHandReleaseVector,
  keeperOutletAimPoint,
  isFullBackOutlet,
  keeperPassDelivery,
  KEEPER_DISTRIBUTE_MAX,
  chooseGoalKickLongTarget,
  chooseKeeperOutlet,
  goalKickAimPoint,
  longGoalKick,
} from "./ai/GoalkeeperAI";
import {
  choosePassTarget,
  quickPassTarget,
  interceptCandidate,
  interceptionReach,
  isBackwardPass,
  passingLaneQuality,
  regainOutlet,
  safePassDestination,
  throughBallAim, throughWindow,
} from "./ai/PassingAI";
import { tickStillPossession } from "./ai/StillPossession";
import { updateTeamAI } from "./ai/TeamAI";
import { goalThreat } from "./ai/GoalCover";
import { looseBallRead } from "./players/LooseBallRead";
import { clearanceContact, rescueWindow, shotBlock } from "./players/EmergencyDefence";
import { watchBall, challengeStep, pokeTiming, slideLine } from "./players/DefensiveFootwork";
import { containTarget, nearestPressTargets, pressTarget, jockeyTarget } from "./ai/DefensiveAI";
import {
  boxFinishDeadline,
  clearChanceOpportunity,
  decideAttack,
  inOpponentPenaltyArea,
  isStriker,
  isWideAttacker,
  type AttackDecision,
} from "./ai/AttackingDecision";
import { matchPlan, isPlayStyleId, resolvePlayStyle, type PlayStyleId, type PlayStyleProfile } from "./ai/PlayStyle";
import { decisionTelemetry } from "./ai/DecisionTelemetry";
import { decideFreeKick, FREE_KICK_POLICY, routineFreeKick } from "./ai/FreeKickDecision";
import { kickOffPositions, AI_CELEBRATION_SECONDS, chooseKickOffReceiver, KICK_OFF_PASS_DELAY, USER_CELEBRATION_MAX } from "./ai/KickOff";
import { extraPass, Partnerships, planCombination, canReturn, combinationOutlet, combinationLead, RUN_WINDOW, releaseDelay, type Combination } from "./ai/CombinationPlay";
import { receiveStance, planReceiveRun, receiveIsAerialOwned } from "./ai/ReceiveModel";
import {
  applySetPieceShape,
  releaseMarks,
  chooseSetPieceScript,
  chooseCorner,
  type CornerRoutine,
  type SetPieceContext,
  type SetPieceKind,
} from "./ai/SetPieceAI";
import { Ball, recordRestartTouch } from "./ball/Ball";
import { clampBallSoft, motionCopy, headerKick, hitGoalFrame, inGoal, kickBall, outOfPitch, stepBall, stepScoredBall, shapeFlight } from "./ball/BallPhysics";
import {
  aiAftertouchStrengthMul,
  aiCurveSide,
  openAftertouch,
  stepAftertouch,
  type AftertouchState,
} from "./ball/Aftertouch";
import { stepDribble } from "./ball/DribbleModel";
import { resolveGroundDuel, tryDefenderDisturbance } from "./ball/GroundContest";
import {
  PossessionActor,
  settleFirstTouch,
  strengthKickScale,
} from "./ball/PossessionActor";
import { ricochetOffDefender } from "./ball/ShotContest";
import {
  type HeaderKind,
  anticipateHeader,
  canMeetAerial,
  aerialContestScore,
  headerKickVector,
  headerLeverage,
  isAerialBall,
  pickAerialFlickTarget,
  resolveAerialDuel,
  shouldHeaderContest,
} from "./ball/AerialContest";
import { aerialDeliveryVector, computePassError, holdPowerCurve, passKickVector, type PassType } from "./ball/PassModel";
import {
  bodyAlignment,
  facingKickFloor,
  firstTouchKickScale,
  idealPassHold01,
  kickCommitReady,
  receiveApproachAlignment,
} from "./ball/BodyMechanics";
import {
  applyFacingHints,
  idleBallFacingHint,
  receiveFacingHint,
  FACING_PRIORITY,
  turnFacingToward,
} from "./players/FacingControl";
import { ballSpeed, isLegalStationary, isOutOfWorld, predictLanding } from "./ball/StuckBall";
import { aimOnGoal, aiShotAimIntent, computeShot, finishAim } from "./ball/ShotModel";
import { MatchCamera, isBirdView, isPlayerView, nextTrack, nextView, supportsViewZoom, viewLabel } from "./camera/MatchCamera";
import {
  BALL_GRAVITY,
  BALL_RADIUS,
  GOAL_HEIGHT,
  GOAL_WIDTH,
  HALF_LENGTH,
  HALF_TIME_PAUSE,
  HALF_WIDTH,
  PENALTY_AREA_LENGTH,
  SPEED_BURST_SHOT_MUL,
} from "./constants";
import { InputIntent, takesOverSimulation } from "./controls/InputIntent";
import { MatchFigures } from "./MatchFigures";
import { FootballState } from "./FootballState";
import { defendGoalX, scorerForWorldGoal } from "./pitch/PitchEnds";
import { inPenaltyArea } from "./pitch/PitchZones";
import {
  isRestartState,
  planFoulRestart,
  planOffsideFreeKick,
  planRestart,
  AUTO_RESTART_SECONDS,
  restartDue,
  restartLabel,
  type RestartPlan,
} from "./Restarts";
import { offsideDepthM, offsideLineX, offsideRetreatTarget, playersOffsideAtPass } from "./rules/Offside";
import { teamMatchPhase, type MatchPhase } from "./ai/MatchBrain";
import { createGoalEvent, type GoalEvent } from "./GoalEvent";
import { defaultSpotKick, resolveSpotKick, type SpotKickPlacement } from "./practice/SpotKick";
import { MatchClock } from "./MatchClock";
import {
  clampInboundZ,
  TOUCHLINE_SAFE_MARGIN,
  attackingThrowTarget,
  throwInKickVector,
  throwInLanding,
  throwInMaxDistance,
  throwInReceiveSpot,
} from "./ThrowIn";
import {
  isSubstitutionWindow,
  subAnnounceDone,
  type PendingSubstitution,
  type SubAnnouncement,
} from "./Substitution";
import { lateMatchEffort, staminaMatchDrainScale } from "./players/PlayerEnergy";
import { controlPlayer } from "./players/PlayerController";
import { autoSelectPlayer, selectLivePlayer, cyclePlayer, selectSetPieceTaker } from "./players/PlayerSelection";
import { applyStudioFigure, disposeStudioFigure, updateFigureDetail } from "../ui/StudioFootballer";
import { createPlayerVisual, poseGroundMarkers, portraitStackIndex, setBodyVisible, setControlledMarker, setMarkerMeter, setHudMarker, setPassTargetMarker, setPortraitDecal } from "./players/PlayerVisual";
import { poseKeeperCatch } from "./players/KeeperMotion";
import { renderSupport } from "./players/StudioMotion";
import { updateFootballAnimation } from "./players/FootballMotion";
import { computePressure } from "./players/PressureModel";
import {
  approachFromBehind,
  buildTackleContext,
  isDefensiveSlideRole,
  isThroughOnGoal,
  resolveLooseBallSlide,
  resolveTackle,
  shouldAiSlideTackle,
  slideAimDir,
  slideTimingQuality,
  slideContactQuality,
  SLIDE_COMMIT_RANGE,
  SLIDE_CONTACT,
  SLIDE_DURATION,
  SLIDE_MIN_ENERGY,
  SLIDE_RECOVER_EARLY,
  SLIDE_RECOVER_MISS,
  SLIDE_SPEED,
  SLIDE_STAMINA_COST,
  tacklingStat,
  TACKLE_COOLDOWN,
  type TackleOutcome,
} from "./players/TackleModel";
import { movePlayer, separatePlayers, applyPitchBounds, settleContact } from "./players/PlayerMovement";
import { advanceKeeperPose, keeperUpright, bootExtension, headerElevation } from "./players/PoseMotion";
import type { Player } from "./players/Player";
import { Stadium } from "./stadium/Stadium";
import { MatchOfficials, type OfficialsPhase } from "./stadium/MatchOfficials";
import { goalCrowdLevels } from "./stadium/Crowd";
import { Team } from "./teams/Team";
import { getFormation } from "./teams/Formation";
import { resolveMatchKits } from "./teams/KitClash";
import { hudFocusPlayers } from "./ui/HudFocus";
import { opponentTuning, type MatchLevel, tuningFor, type GameplayTuning } from "./gameplay/GameplayTuning";
import {
  applyWeatherToTuning,
  lightingFromStadiumPreset,
  resolveEnvironment,
  type EnvironmentPreset,
  type TimeOfDay,
  type WeatherChoice,
} from "./environment/Environment";

export interface MatchOptions {
  headless?: boolean;
  fixture: FixtureRecord;
  preferredPlayerId?: string;
  userSide: "home" | "away";
  autoplay: boolean;
  matchLevel?: MatchLevel;
  invertShotY?: boolean;
  gameplayMode?: "REAL" | "ARCADE";
  timeOfDay?: TimeOfDay;
  weather?: WeatherChoice;
  graphicsPreset?: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
  teamControl?: boolean;
  ringEnergy?: boolean;
  ringPower?: boolean;
  selectionColor?: string;
  selectionColorP2?: string;
  homeRingColor?: string;
  awayRingColor?: string;
  homeHudRing?: boolean;
  awayHudRing?: boolean;
  homeAllRings?: boolean;
  awayAllRings?: boolean;
  homeShowPortraits?: boolean;
  awayShowPortraits?: boolean;
  homePortraitOpacity?: number;
  awayPortraitOpacity?: number;
  homePortraitScale?: number;
  awayPortraitScale?: number;
  homePortraitUpright?: boolean;
  awayPortraitUpright?: boolean;
  homeHidePlayers?: boolean;
  awayHidePlayers?: boolean;
  groundCounters?: boolean;
  ballGoldRing?: boolean;
  /** Highlight intended pass receiver while aiming. Default off. */
  showPassTargetHighlight?: boolean;
  /** Prematch Kit Select for the home club. */
  homeKitChoice?: KitChoice;
  /** Prematch Kit Select for the away club. */
  awayKitChoice?: KitChoice;
  /** When MiTeam is unmodified, players wear origin club kits. */
  miteam?: MiTeamSave | null;
}

export class Match {
  state: FootballState = FootballState.PRE_MATCH;
  home: Team;
  away: Team;
  ball = new Ball();
  clock: MatchClock;
  camera: MatchCamera;
  private readonly headless:boolean;
  private readonly venueId:string;
  stadium!: Stadium;
  private openingCrests?: OpeningCrests;
  officials!: MatchOfficials;
  homeScore = 0;
  awayScore = 0;
  controlled: Player;
  preferredPlayerId: string;
  teamControl = false;
  userSide: "home" | "away";
  possessing: Player | null = null;
  pressingId: string | null = null;
  /** Per-side sticky presser for TeamAI hysteresis. */
  homePressingId: string | null = null;
  awayPressingId: string | null = null;
  lastGoal: GoalEvent | null = null;
  goals: GoalEvent[] = [];
  kickOffTime: string;
  practice: "none" | "spot" = "none";
  spotKick: SpotKickPlacement | null = null;
  practiceResult = "";
  readonly startedInSimulation: boolean;
  autoplay: boolean;
  shotTarget: { x: number; y: number } | null = null;
  passTargetId: string | null = null;
  longPassLanding: { x: number; z: number; cross?: boolean; fromZ?:number } | null = null;
  passVector: { x: number; z: number } | null = null;
  shootCharge = 0;
  private passCharge = 0;
  private passFeedback: { player: Player; power: number; until: number } | null = null;

  get receiveShotPower(): number {
    const kick = this.userReceive?.kick;
    return kick?.shootHeld ? shotPower(kick.shootHold) : 0;
  }

  passMeterFor(player: Player): number {
    const run = this.userReceive;
    if (run?.receiver === player && run.kick?.passHeld)
      return clamp(holdPowerCurve(run.kick.passHold, 1.1), .12, 1);
    if (this.possessing) return this.possessing === player ? this.passCharge : 0;
    const last = this.passFeedback;
    return last?.player === player && last.until > this.time ? last.power : 0;
  }
  celebrationTime = 0;
  kickoffSide: "home" | "away" = "home";
  private readonly openingSide: "home" | "away" = "home";
  /** True in the second half after teams have swapped pitch ends. */
  endsFlipped = false;
  time = 0;
  scene: THREE.Scene;
  invertShotY: boolean;
  ballState: "owned" | "loose" | "restart" = "restart";
  possessionTime = 0;
  pressure = 0;
  currentTacklerId: string | null = null;
  cameraToast = "";
  cameraToastT = 0;
  showPassDebug = false;
  ringEnergy = true;
  ringPower = true;
  selectionColor = "";
  selectionColorP2 = "";
  homeRingColor = "";
  awayRingColor = "";
  homeHudRing = false;
  awayHudRing = false;
  homeAllRings = false;
  awayAllRings = false;
  homeShowPortraits = true;
  awayShowPortraits = true;
  homePortraitOpacity = 0.85;
  awayPortraitOpacity = 0.85;
  homePortraitScale = DEFAULT_MARKER_SCALE;
  awayPortraitScale = DEFAULT_MARKER_SCALE;
  homePortraitUpright = false;
  awayPortraitUpright = false;
  homeHidePlayers = false;
  awayHidePlayers = false;
  groundCounters = false;
  ballGoldRing = false;
  showPassTargetHighlight = false;
  tuning: GameplayTuning;
  private readonly opponentAI: GameplayTuning;
  private readonly decisionDelay: number;

  private tuningForSide(side: Player["side"]): GameplayTuning {
    return this.duel || this.autoplay || side === this.userSide ? this.tuning : this.opponentAI;
  }
  env: EnvironmentPreset;
  lastDecision: AttackDecision | null = null;
  gameplayMode: "REAL" | "ARCADE" = "REAL";
  homePlayStyle: PlayStyleProfile | null = null;
  awayPlayStyle: PlayStyleProfile | null = null;
  readonly figures = new MatchFigures();
  stats = {
    passes: 0,
    shortPasses: 0,
    longPasses: 0,
    /** Side-to-side switches with little forward progress (width > 16m, ahead < 10m). */
    crossFieldPasses: 0,
    tackles: 0,
    successfulTackles: 0,
    turnovers: 0,
    possessionChanges: 0,
    looseBalls: 0,
    stuckRecoveries: 0,
    completedPasses: 0,
    throughBalls: 0,
    crosses: 0,
    shots: 0,
    longShots: 0,
    openPlayFinishes: { drive:0, place:0, snap:0, lift:0, normal:0 },
    familiarRuns: 0,
    offsides: 0,
    possessionDurations: [] as number[],
    /** Team-side possession spells (survives teammate-to-teammate passes; ends on turnover / long loose). */
    teamPossessionDurations: [] as number[],
    /** Sum of progressive pass distances (metres ahead of passer). */
    progressivePassDistance: 0,
    progressivePasses: 0,
    passDistanceSum: 0,
    /** Accumulated open-play seconds spent in each MatchBrain phase. */
    phaseSeconds: {
      defend: 0,
      loose: 0,
      transition: 0,
      build: 0,
      attack: 0,
      chance: 0,
    } as Record<MatchPhase, number>,
    /** Samples of ST→offside-line gap (metres onside = positive) during attack/chance. */
    stOffsideGapSamples: [] as number[],
    /** Approximate apex heights (m) from kick loft — fidelity gates. */
    passApexSamples: [] as number[],
    shotApexSamples: [] as number[],
    /** Outfield width (maxZ − minZ) samples while a side possesses. */
    teamWidthSamples: [] as number[],
  };
  debug = {
    fps: 0,
    inputX: 0,
    inputZ: 0,
    stuckTimer: 0,
    ballSpeed: 0,
  };
  private assistCandidate: string | null = null;
  private sceneRoot = new THREE.Group();
  private shadows = new ContactShadows();
  private shotMarker: THREE.Mesh;
  private readonly slideTimed = new Map<string, boolean>();
  /** Brief window after a claim where the carrier can settle — no poke / remagnet scrum. */
  private possessionSecureT = 0;
  private regainFrom: Player | null = null;
  /** One resolving ball action per tick (kick / collect / header / tackle). */
  private readonly ballActor = new PossessionActor();
  /** Seconds since possession last changed side (or became owned from loose). */
  private possessionChangeAge = 99;
  private transitionOwner: Player["side"] | null = null;
  private turnoverAge = Infinity;
  /** Open-play clock for the current team-side possession spell. */
  private teamPossessionSpellT = 0;
  private teamPossessionLooseT = 0;
  private looseAge = Infinity;
  private blockedShot?: {id:string; time:number};
  private looseTouch?: string | null;
  private lastPossessingSide: "home" | "away" | null = null;
  /** Post-kick curve window — stick bends flight without resetting the kick. */
  private aftertouch: AftertouchState | null = null;
  private lastBallX = 0;
  private lastBallZ = 0;
  private stuckTimer = 0;
  /** Seconds a 3+ player slow-ball cling cluster has been active. */
  private ballClusterTimer = 0;
  private incomingAerial = false;
  private incomingShot = false;
  private shotStartedAt = 0;
  private attempt?: { shooter:Player; penalty:boolean; parried?:boolean; alternative?:Player };
  private holdUntil = 0;
  private catches = 0;
  private carryStyle = 0;
  private startShot(shooter: Player, penalty=false): void {
    this.attempt={shooter,penalty,alternative:this.shotKind==="open"
      ? openAlternative(shooter,this.teamOf(shooter).players,this.opponentsOf(shooter),shooter.oppGoalX()) : undefined};
    this.figures.shot(shooter.side);
    this.shotStartedAt = this.time;
    this.incomingShot = true;
  }
  private finishAttempt(saved:boolean, deadBall=false):void {
    const attempt=this.attempt;
    this.attempt=undefined;
    if(!attempt || this.time-this.shotStartedAt>4) return;
    const {shooter,penalty,alternative}=attempt;
    if(this.practice==="spot") this.practiceResult=saved ? "Saved" : "Off target";
    react(shooter,penalty ? "penalty" : saved ? "saved" : "wide",this.ball.z);
    if(alternative && deadBall) react(alternative,"ignored",shooter.z);
  }

  private shotKind: GoalEvent["shotType"] = "open";
  private passDebugLine: THREE.Line;
  private landMarker: THREE.Mesh;
  private aiAct = 0;
  private throughRunner: Player | null = null;
  private pendingPassFrom: string | null = null;
  private readonly partnerships = new Partnerships();
  private combination: Combination | null = null;
  private lastPassFrom: string | null = null;
  private recentPassIds: string[] = [];
  private idleHoldT = 0;
  private pressingWithPass = false;
  replaysEnabled = false;
  broadcastEnabled = false;
  manualSwap = false;
  private automaticChanges = true;
  get autoSubs() { return this.automaticChanges; }
  set autoSubs(enabled:boolean) {
    this.automaticChanges=enabled;
    if (!enabled) this.cancelAutoSubs();
  }
  private cancelAutoSubs() {
    if (this.pendingSubs.some(s=>s.automatic && s.side===this.userSide)) {
      this.pendingSubs=this.pendingSubs.filter(s=>!s.automatic || s.side!==this.userSide);
    }
  }
  private nextAutoSwap = 0;
  userOwnRuns = false;
  private userReceive?: UserReceive;
  private contactKick?: InputIntent;
  private consumedHold?: "pass" | "shoot";
  private queuedKick: { id: string; remaining: number; input: InputIntent } | null = null;
  private quickStrike: InputIntent | null = null;
  private wallHold = 0;
  private cornerPlan?: CornerRoutine;
  private lastCorner: Partial<Record<"home"|"away",CornerRoutine>> = {};
  private restartMarks: SetPieceContext["marks"];
  private restartElapsed = 0;
  private restartSpot: { x: number; z: number } | null = null;
  /**
   * Post-kick set-piece linger (corners): keep box shape + contest the flight
   * instead of immediately running open-play push-out.
   */
  private setPieceDelivery: (SetPieceContext & { t: number }) | null = null;
  /**
   * Pre-kick ceremony: stands throw-back, GK walk-collect-place for goal kicks,
   * corner taker collect-carry-place, free-kick feed/collect/place.
   * While set, the restart clock does not auto-take.
   */
  private restartPrep: {
    kind: "goal_kick" | "stands_return" | "corner" | "free_kick";
    phase: "return" | "feed" | "collect" | "carry" | "place";
    plan: RestartPlan;
    exitX: number;
    exitZ: number;
    exitY: number;
    retrieval?: BallReturn;
    clearedBoards?: boolean;
    pickX: number;
    pickZ: number;
    t: number;
    takerId?: string;
    feederId?: string;
  } | null = null;
  /** After a throw-in, the thrower may not touch until another player does. */
  private throwInOpen = false;
  private throwInTakerId: string | null = null;
  private cornerFollowThrough: { player: Player; x: number; z: number; t: number } | null = null;
  /** Delay stepping the thrower onto the pitch so the throw pose reads. */
  private throwWindup?: { taker:Player; input:InputIntent; elapsed:number };
  private pendingThrowStepIn: { playerId: string; x: number; z: number; t: number } | null = null;
  private periodWhistleGrace = 0;
  private finalAttack: Player["side"] | null = null;
  private injuryAnnounced = false;
  private pendingSubs: PendingSubstitution[] = [];
  /** Active substitution HUD cards (home top-left, away top-right). */
  subAnnouncements: SubAnnouncement[] = [];
  private stateBeforePause: FootballState | null = null;
  private aiSubThinkT = 0;
  /** Teammates who were offside when the current open-play pass was struck. */
  private indirectRestart = false;
  private indirectTaker: string | null = null;
  private offsidePassIds = new Set<string>();
  private halfTimeT = 0;
  get halfTimeLeft(): number {
    return this.halfTimeT;
  }
  switchMode: import("./players/PlayerSelection").SwitchMode = "nearest";
  private switchLock = 0;

  get controllingKeeper(): boolean {
    return !this.autoplay && this.state === FootballState.PLAYING && this.controlled.isGK;
  }

  private charging: Player | null = null;
  private cancelledShot = false;
  private feintBy: Player | null = null;
  shotFading = false;
  private celebrationLeader: Player | null = null;
  private celebrationElapsed = 0;
  private celebrationSteered = false;
  private manualCelebration = false;

  get userCelebration() {
    return this.state === FootballState.GOAL_CELEBRATION && this.celebrationLeader?.side === this.userSide;
  }
  private celebrationRoutine: CelebrationRoutine = "corner";
  private spotResetT = 0;
  private spotGoal = false;

  private db: GameDatabase;
  private miteam: MiTeamSave | null;

  constructor(
    scene: THREE.Scene,
    camera: MatchCamera,
    db: GameDatabase,
    options: MatchOptions,
    private events: EventBus,
  ) {
    this.headless=!!options.headless;
    this.venueId=options.fixture.venueId;
    this.scene = scene;
    this.camera = camera;
    this.db = db;
    this.miteam = options.miteam ?? null;
    this.userSide = options.userSide;
    this.startedInSimulation = options.autoplay;
    this.autoplay = options.autoplay;
    this.invertShotY = options.invertShotY ?? false;
    const fixture = options.fixture;
    this.kickOffTime = fixture.time || "15:00";
    this.gameplayMode = options.gameplayMode ?? fixture.gameplayModeDefault ?? "REAL";
    const time = options.timeOfDay ?? fixture.timeOfDay ?? lightingFromStadiumPreset(db.getStadium(fixture.venueId).lightingPreset);
    const weather = options.weather ?? fixture.weather ?? "MILD";
    this.env = resolveEnvironment(time, weather);
    this.tuning = applyWeatherToTuning(tuningFor(this.gameplayMode), this.env);
    const level = options.matchLevel ?? "NORMAL";
    this.opponentAI = opponentTuning(this.tuning, level);
    this.decisionDelay = level === "EASY" ? 1.45 : level === "HARD" ? .75 : 1;
    const homeTeam = db.getTeam(fixture.homeTeamId);
    const awayTeam = db.getTeam(fixture.awayTeamId);
    const homeLine = db.getLineup(fixture.homeLineupId, fixture.homeTeamId);
    const awayLine = db.getLineup(fixture.awayLineupId, fixture.awayTeamId);
    const homeSquad = db.getStartingSquad(homeLine);
    const awaySquad = db.getStartingSquad(awayLine);
    const kits = resolveMatchKits(homeTeam, awayTeam, {
      homeChoice: options.homeKitChoice,
      awayChoice: options.awayKitChoice,
    });
    this.home = new Team(homeTeam, homeLine, "home", homeSquad, matchdaySquad(fixture, "home", db.getSquad(fixture.homeTeamId), homeSquad), kits.home);
    this.away = new Team(awayTeam, awayLine, "away", awaySquad, matchdaySquad(fixture, "away", db.getSquad(fixture.awayTeamId), awaySquad), kits.away);
    this.homePlayStyle = resolvePlayStyle(homeTeam, this.home.players, homeLine.playStyle ?? null);
    this.awayPlayStyle = resolvePlayStyle(awayTeam, this.away.players, awayLine.playStyle ?? null);
    this.clock = new MatchClock(fixture.durationSeconds);
    const stadium = db.getStadium(fixture.venueId);
    if (!this.headless) {
      this.stadium = new Stadium(scene, stadium, db.advertising, homeTeam.primaryColor, awayTeam.primaryColor, this.env, {
        home: kits.home,
        away: kits.away,
      },{home:this.home,away:this.away});
      this.stadium.applyEnvironment(this.env, options.graphicsPreset ?? "HIGH");
    }
    this.ball.setContrast(this.env.highContrastBall);
    this.preferredPlayerId = this.userTeam().players.find(p => p.id === options.preferredPlayerId)?.id
      ?? this.userTeam().players.find(p => !p.isGK)!.id;
    this.teamControl = options.autoplay || (options.teamControl ?? false);
    this.ringEnergy = options.ringEnergy ?? true;
    this.ringPower = options.ringPower ?? true;
    this.selectionColor = options.selectionColor ?? "";
    this.selectionColorP2 = options.selectionColorP2 ?? "";
    this.homeRingColor = options.homeRingColor ?? "";
    this.awayRingColor = options.awayRingColor ?? "";
    this.homeHudRing = options.homeHudRing ?? false;
    this.awayHudRing = options.awayHudRing ?? false;
    this.homeAllRings = options.homeAllRings ?? false;
    this.awayAllRings = options.awayAllRings ?? false;
    this.homeShowPortraits = options.homeShowPortraits ?? true;
    this.awayShowPortraits = options.awayShowPortraits ?? true;
    this.homePortraitOpacity = options.homePortraitOpacity ?? 0.85;
    this.awayPortraitOpacity = options.awayPortraitOpacity ?? 0.85;
    this.homePortraitScale = options.homePortraitScale ?? DEFAULT_MARKER_SCALE;
    this.awayPortraitScale = options.awayPortraitScale ?? DEFAULT_MARKER_SCALE;
    this.homePortraitUpright = options.homePortraitUpright ?? false;
    this.awayPortraitUpright = options.awayPortraitUpright ?? false;
    this.homeHidePlayers = options.homeHidePlayers ?? false;
    this.awayHidePlayers = options.awayHidePlayers ?? false;
    this.groundCounters = options.groundCounters ?? false;
    this.ballGoldRing = options.ballGoldRing ?? false;
    this.showPassTargetHighlight = options.showPassTargetHighlight ?? false;
    this.controlled = this.userTeam().players.find(p => p.id === this.preferredPlayerId)!;
    this.scene.add(this.sceneRoot);
    this.sceneRoot.add(this.ball.mesh,this.shadows.mesh);
    this.sceneRoot.add(this.ball.goldRing);
    if (!this.headless) {
      this.spawnPlayers(homeSquad, awaySquad);
      this.officials = new MatchOfficials();
      this.sceneRoot.add(this.officials.group);
    }
    this.shotMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.shotMarker.visible = false;
    this.sceneRoot.add(this.shotMarker);
    this.passDebugLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 1)]),
      new THREE.LineBasicMaterial({ color: 0x7dffc2 }),
    );
    this.passDebugLine.visible = false;
    this.landMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 18),
      new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    );
    this.landMarker.rotation.x = -Math.PI / 2;
    this.landMarker.visible = false;
    this.sceneRoot.add(this.passDebugLine, this.landMarker);
    this.resetKickoff(this.openingSide);
    // Mesh transforms are still at the origin until the first visual sync.
    this.sceneRoot.visible = false;
    this.events.emit("MATCH_STARTED", { fixtureId: fixture.id });
  }

  get avgPossession(): number {
    const d = this.stats.possessionDurations;
    if (!d.length) return 0;
    return d.reduce((a, b) => a + b, 0) / d.length;
  }

  get maxPossession(): number {
    return this.stats.possessionDurations.reduce((a, b) => Math.max(a, b), 0);
  }

  get passCompletion(): number {
    return this.stats.passes ? (100 * this.stats.completedPasses) / this.stats.passes : 0;
  }

  allPlayers(): Player[] {
    return [...this.home.players, ...this.away.players].filter((p) => !p.sentOff);
  }

  userTeam(): Team {
    return this.userSide === "home" ? this.home : this.away;
  }

  applyFormation(name: string): void {
    this.userTeam().applyFormation(name);
    this.cameraToast = name;
    this.cameraToastT = 2.4;
  }

  /** Apply pause-menu formation edits: substitutions, shape, slot nudges, play-style. */
  applyTacticalEdit(
    edit: {
      formation: string;
      starters: { playerId: string; slot: string; offsetX?: number; offsetZ?: number }[];
      playStyle?: PlayStyleId | "auto" | null;
    },
    side: "home" | "away" = this.userTeam().side,
  ): { rejection?: string; subsMade: number; formationChanged: boolean; subsQueued: number } {
    const team = side === "home" ? this.home : this.away;
    const formationChanged = edit.formation !== team.lineup.formation;
    const currentIds = team.players.map((p) => p.id);
    const nextIds = edit.starters.map((s) => s.playerId);
    const currentSet = new Set(currentIds);
    const nextSet = new Set(nextIds);
    const outs = team.players.filter((p) => !nextSet.has(p.id));
    const ins = nextIds
      .filter((id) => !currentSet.has(id))
      .map((id) => team.bench.find((s) => s.player.id === id))
      .filter((s): s is NonNullable<typeof s> => !!s);

    const pairs: { offId: string; onId: string }[] = [];
    const usedIn = new Set<string>();
    for (const off of outs) {
      const match = ins.find((s) => !usedIn.has(s.player.id) && (s.player.primaryPosition === "GK") === off.isGK);
      if (!match) continue;
      usedIn.add(match.player.id);
      pairs.push({ offId: off.id, onId: match.player.id });
    }

    const form = getFormation(edit.formation);
    const invalid = nextSet.size !== team.players.length || nextIds.length !== nextSet.size ||
      new Set(edit.starters.map(row=>row.slot)).size !== nextIds.length ||
      pairs.length !== outs.length || pairs.length + team.subsUsed > Team.MAX_SUBS ||
      outs.some(p=>p.sentOff) || edit.starters.some(row=>{
        const player = team.players.find(p=>p.id===row.playerId);
        const keeper = player?.isGK ?? (ins.find(sp=>sp.player.id===row.playerId)?.player.primaryPosition==="GK");
        return !form.some(slot=>slot.id===row.slot) || keeper !== (row.slot==="GK");
      });
    if (invalid) return { rejection:"Check player positions and remaining substitutions", subsMade:0,
      formationChanged:false, subsQueued:this.pendingCount(side) };

    // The board represents the complete intended XI, including any changes
    // already queued. Replace only this side's requests on a second edit.
    this.pendingSubs = this.pendingSubs.filter(sub=>sub.side!==side);
    for (const pair of pairs) this.queueSubstitution(side,pair.offId,pair.onId);
    team.lineup.formation = edit.formation;
    team.lineup.starters = team.players.map(player => {
      const id = pairs.find(pair=>pair.offId===player.id)?.onId ?? player.id;
      const row = edit.starters.find(r=>r.playerId===id)!;
      const slot = form.find(f=>f.id===row.slot)!;
      // Change the destination, never the live position of a ball carrier.
      // A substitute inherits this exact assignment at the stoppage.
      player.slot = row.slot;
      team.placeAnchor(player,slot.x+(row.offsetX??0),slot.z+(row.offsetZ??0),false);
      player.desiredX = player.anchorX;
      player.desiredZ = player.anchorZ;
      return { ...row, playerId:player.id };
    });

    if (edit.playStyle !== undefined) {
      const override =
        edit.playStyle === "auto" || edit.playStyle === null || !isPlayStyleId(edit.playStyle)
          ? null
          : edit.playStyle;
      if (override) team.lineup.playStyle = override;
      else delete team.lineup.playStyle;
      const style = resolvePlayStyle(team.record, team.players, override);
      if (team.side === "home") this.homePlayStyle = style;
      else this.awayPlayStyle = style;
    }

    const pendingBefore = this.pendingCount(team.side);
    this.tryFlushPendingSubs();
    const stillQueued = this.pendingCount(team.side);
    const subsMade = Math.max(0, pendingBefore - stillQueued);
    const bits: string[] = [];
    if (formationChanged) bits.push(edit.formation);
    if (edit.playStyle && edit.playStyle !== "auto") bits.push(String(edit.playStyle).toUpperCase());
    else if (edit.playStyle === "auto") bits.push("STYLE AUTO");
    if (subsMade) bits.push(`${subsMade} SUB${subsMade === 1 ? "" : "S"}`);
    else if (stillQueued) bits.push(`${stillQueued} SUB${stillQueued === 1 ? "" : "S"} PENDING`);
    if (!bits.length) bits.push("LINE-UP UPDATED");
    this.cameraToast = bits.join(" · ");
    this.cameraToastT = 3.2;
    return { subsMade, formationChanged, subsQueued: stillQueued };
  }

  plannedStarters(side: "home" | "away") {
    const team = side==="home" ? this.home : this.away;
    return team.lineup.starters.map(row=>({
      ...row, playerId:this.pendingSubs.find(sub=>sub.side===side && sub.offId===row.playerId)?.onId ?? row.playerId,
    }));
  }

  pendingCount(side: "home" | "away"): number {
    return this.pendingSubs.filter((s) => s.side === side).length;
  }

  subsRemaining(side: "home" | "away"): number {
    const team = side === "home" ? this.home : this.away;
    return Math.max(0, Team.MAX_SUBS - team.subsUsed - this.pendingCount(side));
  }

  queueSubstitution(side: "home" | "away", offId: string, onId: string, automatic=false): boolean {
    if (this.subsRemaining(side) <= 0) return false;
    const team = side === "home" ? this.home : this.away;
    if (team.subbedOffIds.has(onId) || team.subbedOffIds.has(offId)) return false;
    const off = team.players.find((p) => p.id === offId);
    const incoming = team.bench.find((s) => s.player.id === onId);
    if (!off || off.sentOff || !incoming) return false;
    if (off.isGK !== (incoming.player.primaryPosition === "GK")) return false;
    if (this.pendingSubs.some((s) => s.side === side && (s.offId === offId || s.onId === onId))) return false;
    this.pendingSubs.push({ side, offId, onId, automatic });
    return true;
  }

  substitute(offId: string, onId: string): boolean {
    return this.completeSubstitution(this.userSide, offId, onId);
  }

  enterPause(): void {
    if (this.state === FootballState.PAUSED) return;
    this.stateBeforePause = this.state;
    this.state = FootballState.PAUSED;
  }

  leavePause(): void {
    if (this.state !== FootballState.PAUSED) return;
    const next = this.stateBeforePause ?? FootballState.PLAYING;
    this.stateBeforePause = null;
    this.state = next === FootballState.PAUSED ? FootballState.PLAYING : next;
    this.tryFlushPendingSubs();
  }

  private canCompleteSubsNow(): boolean {
    if (this.state === FootballState.PAUSED) {
      const prior = this.stateBeforePause;
      return !!prior && this.isDeadBallState(prior);
    }
    return this.isDeadBallState(this.state);
  }

  private isDeadBallState(state: FootballState): boolean {
    return isSubstitutionWindow(state);
  }

  tryFlushPendingSubs(): void {
    if (!this.canCompleteSubsNow()) return;
    const remaining = [...this.pendingSubs];
    this.pendingSubs = [];
    for (const sub of remaining) {
      if (sub.automatic && !this.allowsSubs(sub.side)) continue;
      if (!this.completeSubstitution(sub.side, sub.offId, sub.onId)) {
        // Keep unfulfilled requests if still valid (e.g. temporary failure).
        if (!sub.automatic && this.subsRemaining(sub.side) > 0) this.pendingSubs.push(sub);
      }
    }
  }

  private completeSubstitution(side: "home" | "away", offId: string, onId: string): boolean {
    const team = side === "home" ? this.home : this.away;
    const off = team.players.find((p) => p.id === offId);
    if (!off) return false;
    if (this.possessing === off) this.makeLoose(off);
    const result = team.substitute(offId, onId);
    if (!result) return false;
    this.stadium.dugouts?.removeReserve(side,onId);
    if (off.mesh) {
      disposeStudioFigure(off.mesh);
      this.sceneRoot.remove(off.mesh);
      off.mesh = null;
    }
    const vis = this.createMatchVisual(team, result.on);
    result.on.mesh = vis.group;
    this.sceneRoot.add(vis.group);
    if (this.coop?.runner===off) this.coop.runner=result.on;
    if (this.controlled === off) this.controlled = result.on;
    this.coop?.sync(this.controlled,this.userTeam().players);
    if (this.duel?.choices[off.side]===off) this.duel.choices[off.side]=result.on;
    if (this.preferredPlayerId === off.id) this.preferredPlayerId = result.on.id;
    this.pushSubAnnouncement(side, result.off, result.on);
    this.events.emit("SUBSTITUTION", { outId: result.off.id, inId: result.on.id });
    return true;
  }

  private pushSubAnnouncement(side: "home" | "away", off: Player, on: Player): void {
    const team = side === "home" ? this.home : this.away;
    this.subAnnouncements.push({
      side,
      offName: off.displayName,
      offNumber: off.shirtNumber,
      onName: on.displayName,
      onNumber: on.shirtNumber,
      offPortrait: off.appearance.portraitAsset,
      onPortrait: on.appearance.portraitAsset,
      teamColor: team.kit.shirt,
      age: 0,
    });
  }

  private tickSubAnnouncements(dt: number): void {
    const activeHome = this.subAnnouncements.find((a) => a.side === "home");
    const activeAway = this.subAnnouncements.find((a) => a.side === "away");
    if (activeHome) activeHome.age += dt;
    if (activeAway) activeAway.age += dt;
    this.subAnnouncements = this.subAnnouncements.filter((a) => !subAnnounceDone(a.age));
  }

  private thinkAiSubstitutions(dt: number): void {
    this.aiSubThinkT -= dt;
    if (this.aiSubThinkT > 0) return;
    this.aiSubThinkT = 3.2;
    if (this.practice !== "none" || this.state === FootballState.FULL_TIME) return;
    const prog = this.clock.duration > 0 ? this.clock.elapsed / this.clock.duration : 0;
    // Real-ish windows: ~30–40′, half-time, ~55–70′, late (~75′+). Avoid early spam.
    const inWindow =
      (prog >= 0.34 && prog < 0.46) ||
      (prog >= 0.5 && prog < 0.58) ||
      (prog >= 0.62 && prog < 0.78) ||
      prog >= 0.84;
    if (!inWindow) return;

    for (const team of [this.home, this.away]) {
      if (!this.allowsSubs(team.side)) continue;
      const remaining = this.subsRemaining(team.side);
      if (remaining <= 0) continue;
      // Spread 3–5 changes over the match — don't dump the lot in one stoppage.
      const used = team.subsUsed + this.pendingCount(team.side);
      const targetByProg =
        prog < 0.5 ? 1 : prog < 0.65 ? 2 : prog < 0.82 ? 3 + (prog > 0.72 ? 1 : 0) : Math.min(5, 4 + (remaining > 0 ? 1 : 0));
      if (used >= targetByProg) continue;
      if (this.pendingCount(team.side) >= 2) continue;

      const pendingOff = new Set(this.pendingSubs.filter((s) => s.side === team.side).map((s) => s.offId));
      const energyFloor = prog < .5 ? .42 : prog < .62 ? .56 : prog < .84 ? .68 : .78;
      const tired = team.players
        .filter((p) => !p.isGK && !p.sentOff && !pendingOff.has(p.id) && p.energy.value < energyFloor)
        .sort((a, b) => a.energy.value - b.energy.value);

      const scoreDiff =
        team.side === "home" ? this.homeScore - this.awayScore : this.awayScore - this.homeScore;
      // Trailing late: freshen an attacker even if energy is only middling.
      let tacticalOff: (typeof team.players)[number] | null = null;
      if (scoreDiff < 0 && prog > 0.62) {
        const attackers = team.players
          .filter(
            (p) =>
              !p.isGK &&
              !p.sentOff && !pendingOff.has(p.id) &&
              (p.slot.includes("ST") ||
                p.slot.includes("W") ||
                p.slot.includes("AM") ||
                p.slot === "CAM" ||
                p.slot.includes("CM")),
          )
          .sort((a, b) => a.energy.value - b.energy.value);
        tacticalOff = attackers[0] ?? null;
      }

      if (tacticalOff && tacticalOff.energy.value < .72 && !tired.includes(tacticalOff)) tired.push(tacticalOff);
      const reserved = new Set(this.pendingSubs.filter(s=>s.side===team.side).map(s=>s.onId));
      const available = team.bench.filter(s=>s.player.primaryPosition!=="GK" && !reserved.has(s.player.id));
      // Try the next tired player if the bench cannot cover this position.
      const lines = [["CB","LB","RB","LWB","RWB"],["DM","CM","AM","LM","RM"],["LW","RW","ST"]];
      for (const off of tired) {
        const roles = positionsForSlot(off.slot);
        const line = lines.find(group=>group.includes(roles[0]));
        const fit = (s:typeof available[number]) => {
          const role=s.player.primaryPosition;
          if (role===roles[0]) return 30;
          if (s.player.secondaryPositions?.includes(roles[0])) return 22;
          if (roles.includes(role)) return 18;
          return line?.includes(role) ? 10 : 0;
        };
        const pick=available.filter(s=>fit(s)>0).sort((a,b)=>fit(b)+b.overall-fit(a)-a.overall)[0];
        if (pick && this.queueSubstitution(team.side,off.id,pick.player.id,true)) break;
      }
    }
  }

  private kitForPlayer(team: Team, player: Player): TeamKit {
    const fallback = player.isGK ? team.record.goalkeeperKit : team.kit;
    if (team.record.id !== MITEAM_TEAM_ID) return fallback;
    return resolveMiTeamPlayerKit(this.db, this.miteam, player.id, player.isGK, fallback);
  }

  // The lab seeds gameplay after construction. Keep Three.js UUIDs on the
  // original stream, even when a substitute needs uncached geometry mid-match.
  private readonly visualRandom = Math.random;

  private createMatchVisual(team: Team, player: Player) {
    const kit = this.kitForPlayer(team, player);
    const gameplayRandom = Math.random;
    try {
      Math.random = this.visualRandom;
      const visual = createPlayerVisual(player, kit, player.isGK);
      applyStudioFigure(visual, player.displayName || player.name, kit, true, player.shirtPrint);
      return visual;
    } finally {
      Math.random = gameplayRandom;
    }
  }

  private spawnPlayers(homeSquad: SquadPlayer[], awaySquad: SquadPlayer[]): void {
    void homeSquad;
    void awaySquad;
    for (const p of this.home.players) {
      const vis = this.createMatchVisual(this.home, p);
      p.mesh = vis.group;
      this.sceneRoot.add(vis.group);
    }
    for (const p of this.away.players) {
      const vis = this.createMatchVisual(this.away, p);
      p.mesh = vis.group;
      this.sceneRoot.add(vis.group);
    }
  }

  showOpeningCrests(): void {
    if (this.openingCrests) return;
    this.openingCrests = new OpeningCrests(this.home.record, this.away.record, this.home.gk().ownGoalX());
    this.stadium.group.add(this.openingCrests.group);
  }

  startPlay(): void {
    this.transitionOwner=null;
    this.turnoverAge=Infinity;
    this.state = FootballState.KICK_OFF;
    this.syncVisuals(0);
    this.clock.running = true;
    this.events.emit("KICKOFF", { kickingTeam: this.kickoffSide });
  }

  private watchIdle = 0;

  /** Called only for watched fixtures, never for normal play or the attract demo. */
  updateWatchControl(dt: number, input: InputIntent): void {
    if (this.autoplay) {
      if (!takesOverSimulation(input)) return;
      this.watchIdle = 0;
      this.autoplay = false;
      this.suggestion = null;
      if (this.controlled.side !== this.userSide || this.controlled.sentOff) {
        this.controlled = autoSelectPlayer(this.userTeam().players, this.userSide, this.ball.x, this.ball.z);
      }
      if ((this.state === FootballState.KICK_OFF || isRestartState(this.state)) && this.possessing?.side === this.userSide) {
        this.controlled = this.possessing;
      } else if (this.state === FootballState.AUTOPLAY || this.state === FootballState.PLAYING) {
        if (this.possessing?.side === this.userSide) this.controlled = this.possessing;
        else this.followTeamControl(true);
      }
      if (this.state === FootballState.AUTOPLAY) this.state = FootballState.PLAYING;
      return;
    }
    if (input.anyGameplay || input.quickPass || input.shoot || input.pass || input.shootHeld || input.passHeld ||
        input.chip || input.through || input.shouldersHeld) {
      this.watchIdle = 0;
      return;
    }
    this.watchIdle += dt;
    if (this.watchIdle < SIMULATION_IDLE_SECONDS - 1e-8) return;
    this.releaseManualControl();
    this.autoplay = true;
    if (this.state === FootballState.PLAYING) this.state = FootballState.AUTOPLAY;
  }

  selectUserSide(side: "home" | "away"): void {
    if (this.coop || this.duel || side === this.userSide || this.practice === "spot") return;
    this.releaseManualControl();
    this.userSide = side;
    if (!this.autoSubs) this.cancelAutoSubs();
    this.watchIdle = this.nextAutoSwap = 0;
    this.suggestion = null;
    this.controlled = this.possessing?.side === side ? this.possessing :
      autoSelectPlayer(this.allPlayers(), side, this.ball.x, this.ball.z);
    if (!this.possessing) this.followTeamControl(true);
    this.preferredPlayerId = this.controlled.id;
    this.events.emit("PLAYER_SELECTED", { playerId: this.controlled.id });
  }

  private releaseManualControl(): void {
    // Preserve live passes and restarts while releasing manual overrides.
    this.userReceive = this.contactKick = this.consumedHold = undefined;
    this.queuedKick = null;
    this.pressingWithPass = this.cancelledShot = this.shotFading = false;
    this.shootCharge = this.passCharge = this.switchLock = 0;
    if (this.charging) this.charging.windUp = 0;
    this.charging = this.feintBy = this.shotTarget = null;
    this.clearAftertouch();
    if (this.userCelebration) {
      this.manualCelebration = this.celebrationSteered = false;
      const remaining = AI_CELEBRATION_SECONDS * this.tuning.celebrationDurationMultiplier - this.celebrationElapsed;
      this.celebrationTime = Math.min(this.celebrationTime, Math.max(0,remaining));
    }
  }

  // Both teams share one ball and one physics step. The side in possession
  // owns the existing kick/receive pipeline, the other drives its defender.
  private duel?: {
    first: LocalOptions;
    choices: Record<Player["side"], Player>;
    locks: Record<Player["side"], number>;
    pressing: Record<Player["side"], boolean>;
    p1: Pick<Match,"manualSwap"|"switchMode"|"userOwnRuns"|"autoSubs">;
    inputs: Record<Player["side"],InputIntent>;
  };
  coop?: CoopPair;
  private cooperative?: {
    options:LocalOptions;
    p1: Pick<Match,"manualSwap"|"switchMode"|"userOwnRuns"|"autoSubs">;
    support:InputIntent;
  };
  get firstSide() { return this.coop ? this.userSide : this.duel?.first.firstSide; }
  get secondControlled() {
    return this.duel?.choices[opposite(this.userSide)];
  }

  enableLocal(options:LocalOptions, p1:Pick<Match,"manualSwap"|"switchMode"|"userOwnRuns"|"autoSubs">) {
    if (this.autoplay || this.practice==="spot") return;
    this.teamControl=true;
    if (options.coop) {
      this.selectUserSide(options.firstSide);
      this.coop=new CoopPair();
      this.cooperative={options,p1,support:new InputIntent()};
      this.autoSubs=p1.autoSubs;
      this.coop.sync(this.controlled,this.userTeam().players);
      return;
    }
    this.duel={
      first:options, p1, locks:{home:0,away:0}, pressing:{home:false,away:false},
      choices:{home:autoSelectPlayer(this.home.players,"home",this.ball.x,this.ball.z),
               away:autoSelectPlayer(this.away.players,"away",this.ball.x,this.ball.z)},
      inputs:{home:new InputIntent(),away:new InputIntent()},
    };
    this.useBallSide(this.kickoffSide);
  }

  private allowsSubs(side:Player["side"]) {
    return this.duel ? (side===this.firstSide ? this.duel.p1.autoSubs : this.duel.first.secondSubs)
      : side!==this.userSide || this.autoSubs;
  }

  private useBallSide(side:Player["side"]) {
    const d=this.duel!;
    if (this.userSide!==side) {
      d.choices[this.userSide]=this.controlled;
      this.releaseManualControl();
      this.userSide=side;
      this.controlled=d.choices[side];
      this.nextAutoSwap=0;
    }
    if (this.possessing?.side===side) this.controlled=this.possessing;
    if (!this.controlled || this.controlled.sentOff || this.controlled.side!==side)
      this.controlled=autoSelectPlayer(this[side].players,side,this.ball.x,this.ball.z);
    const first=side===d.first.firstSide;
    this.manualSwap=first ? d.p1.manualSwap : d.first.secondManual;
    this.switchMode=first ? d.p1.switchMode : d.first.secondSwitch;
    this.userOwnRuns=first ? d.p1.userOwnRuns : d.first.secondRuns;
    this.pressingWithPass=d.pressing[side];
    d.pressing[side]=false;
  }

  updateCoop(dt:number,p1:InputIntent,p2:InputIntent) {
    const pair=this.coop!, state=this.cooperative!;
    const team=this.userTeam().players;
    const ticks=Math.round(dt*60);
    const n=ticks>=2 && ticks<=3 && Math.abs(dt*60-ticks)<1e-7 ? ticks : 1;
    const inputs=[p1,p2].map(input=>Object.assign(new InputIntent(),input));
    for (let i=0;i<n;i++) {
      pair.sync(this.controlled,team);
      const lead=inputs[Number(pair.p2Leads)];
      state.support=inputs[Number(!pair.p2Leads)];
      this.manualSwap=pair.p2Leads ? state.options.secondManual : state.p1.manualSwap;
      this.userOwnRuns=pair.p2Leads ? state.options.secondRuns : state.p1.userOwnRuns;
      this.switchMode=pair.p2Leads ? state.options.secondSwitch : state.p1.switchMode;
      const shared=Object.assign(new InputIntent(),lead,{
        cycleView:lead.cycleView || state.support.cycleView,cycleTrack:lead.cycleTrack || state.support.cycleTrack,
        keeperCharge:lead.keeperCharge || state.support.keeperCharge,
      });
      this.tickFootball(dt/n,shared);
      pair.sync(this.controlled,team);
      if (this.state===FootballState.FULL_TIME) break;
      if (i+1<n) for (const input of inputs) {
        const {keeperCharge,throughHeld,shouldersHeld}=input;
        input.resetEdges();
        Object.assign(input,{keeperCharge,throughHeld,shouldersHeld});
      }
    }
  }

  private moveSupport(dt:number, skip:Set<string>) {
    const pair=this.coop!, state=this.cooperative!, input=state.support;
    pair.switchRunner(this.userTeam().players,this.controlled,this.ball,input,
      pair.p2Leads ? state.p1.switchMode : state.options.secondSwitch);
    const p=pair.runner;
    if (!p || p===this.controlled) return;
    skip.add(p.id);
    if (p.sliding || p.slideRecoverTimer>0 || p.prone || p.isGK) return;
    const defending=(this.possessing?.side ?? this.ball.lastTouchSide)!==this.userSide;
    if (defending && (input.tackle || input.shoot)) this.beginSlideChallenge(p,true);
    if (p.sliding) return;
    if (defending && input.passHeld) this.driveUserPress(p,dt,this.moveExtras());
    else this.controlUserPlayer(p,input,dt,this.moveExtras());
  }

  updateVersus(dt:number, home:InputIntent, away:InputIntent) {
    const d=this.duel!;
    const ticks=Math.round(dt*60);
    const n=ticks>=2 && ticks<=3 && Math.abs(dt*60-ticks)<1e-7 ? ticks : 1;
    const held=(input:InputIntent)=>{
      const copy=Object.assign(new InputIntent(),input);
      copy.resetEdges();
      copy.keeperCharge=input.keeperCharge;
      copy.throughHeld=input.throughHeld;
      copy.shouldersHeld=input.shouldersHeld;
      return copy;
    };
    for (let i=0;i<n;i++) {
      d.inputs=i===0 ? {home,away} : {home:held(home),away:held(away)};
      const side=this.state===FootballState.GOAL_CELEBRATION ? this.celebrationLeader?.side :
        this.state===FootballState.KICK_OFF ? this.kickoffSide : this.restartSide ?? this.ball.lastTouchSide;
      this.useBallSide(side ?? this.userSide);
      const input=d.inputs[this.userSide];
      const rival=d.inputs[opposite(this.userSide)];
      const shared=Object.assign(new InputIntent(),input,{
        cycleView:input.cycleView || rival.cycleView, cycleTrack:input.cycleTrack || rival.cycleTrack,
        zoomDelta:input.zoomDelta+rival.zoomDelta,zoomIn:input.zoomIn || rival.zoomIn,zoomOut:input.zoomOut || rival.zoomOut,
      });
      this.tickFootball(dt/n,shared);
      d.choices[this.userSide]=this.controlled;
      d.pressing[this.userSide]=this.pressingWithPass;
      if (this.state===FootballState.FULL_TIME) break;
    }
  }

  private defensiveContact() {
    const b = this.ball;
    // A rising, playable ball can still be blocked by the near defender.
    if (this.possessing || b.y <= 2.35) return;
    return descendingContact(b, 2, this.tuning.ballFrictionMultiplier, this.env.windZ);
  }

  private moveDefender(dt:number) {
    const d=this.duel!;
    const side=opposite(this.userSide);
    const input=d.inputs[side];
    const first=side===this.firstSide;
    const team=this[side].players.filter(p=>!p.sentOff);
    let p=d.choices[side];
    if (p.sentOff || p.isGK || !team.includes(p)) p=autoSelectPlayer(team,side,this.ball.x,this.ball.z);
    if (input.switchPlayer) {
      p=cyclePlayer(team,side,p,this.ball.x,this.ball.z,input.switchDirection,first?d.p1.switchMode:d.first.secondSwitch);
      d.locks[side]=this.time+1.35;
    } else if (!(first?d.p1.manualSwap:d.first.secondManual) && this.time>=d.locks[side]) {
      const pick=selectLivePlayer(team,p,this.ball,this.possessing,this.incomingAerial || this.ball.y>1.25, this.defensiveContact());
      if (pick!==p) d.locks[side]=this.time+.55;
      p=pick;
    }
    d.choices[side]=p;
    d.pressing[side]=input.passHeld;
    if (p.sliding || p.slideRecoverTimer>0 || p.prone || p.isGK) return;
    if (input.pull && this.possessing && manualPull(p,this.possessing)) {
      this.startFall(this.possessing);
      return;
    }
    if (input.tackle || input.shoot) this.beginSlideChallenge(p,true);
    if (p.sliding || p.slideRecoverTimer>0) return;
    if (input.passHeld) this.driveUserPress(p,dt,this.moveExtras());
    else this.controlUserPlayer(p,input,dt,this.moveExtras());
  }

  update(dt: number, intent: InputIntent, skipInterval=false): void {
    // GameLoop feeds 60 Hz ticks. Batch the same ticks for lower-rate
    // simulation callers, leaving explicit clock skips (half time) intact.
    const ticks=Math.round(dt*60);
    if (ticks<2 || ticks>3 || Math.abs(dt*60-ticks)>1e-7) {
      this.tickFootball(dt,intent);
      return;
    }
    const held=Object.assign(new InputIntent(),intent);
    held.resetEdges();
    held.keeperCharge=intent.keeperCharge;
    held.throughHeld=intent.throughHeld;
    held.shouldersHeld=intent.shouldersHeld;
    this.tickFootball(1/60,intent);
    for (let i=1;i<ticks;i++) {
      // A lab fixture can reach the whistle halfway through a frame.
      // Apply the same interval skip as the outer loop before playing on.
      if (skipInterval && this.state===FootballState.HALF_TIME) this.tickFootball(30,held);
      if (this.state===FootballState.FULL_TIME) break;
      this.tickFootball(1/60,held);
    }
  }

  private tickFootball(dt:number,intent:InputIntent):void {
    const active = this.state !== FootballState.PAUSED && this.state !== FootballState.PRE_MATCH &&
      this.state !== FootballState.FULL_TIME && this.state !== FootballState.HALF_TIME;
    const players = active ? this.allPlayers() : [];
    const urgent = lateMatchEffort(this.clock.elapsed,this.clock.duration,this.homeScore-this.awayScore);
    const live = this.state === FootballState.PLAYING || this.state === FootballState.AUTOPLAY;
    for (const p of players) {
      if (p.restartGesture) {
        p.restartGesture.age += dt;
        if (p.restartGesture.age >= 1.55 || p.hasBall || p.sentOff || p.throwCollection || p.throwTimer ||
          (this.state !== FootballState.CORNER && this.state !== FootballState.THROW_IN && this.state !== FootballState.GOAL_KICK))
          p.restartGesture = undefined;
      }
      if(p.shotReaction){
        if(!live && this.state!==FootballState.CORNER && this.state!==FootballState.GOAL_KICK) p.shotReaction=undefined;
        else advanceReaction(p,dt);
      }
      const reaction=p.foulReaction;
      if (reaction) {
        reaction.age+=dt;
        const duration=reaction.kind==="fall" ? 1.42 : reaction.kind==="appeal" ? 1.65 : .74;
        if (reaction.age>=duration || (this.state!==FootballState.FREE_KICK && this.state!==FootballState.PENALTY) || p.sentOff || p.hasBall) p.foulReaction=undefined;
        else if (reaction.kind==="fall") {
          // Carry the last step into the landing, then stop on the grass.
          const damp=Math.exp(-8*dt);
          p.x+=p.vx*(1-damp)/8;
          p.z+=p.vz*(1-damp)/8;
          p.vx*=damp;
          p.vz*=damp;
          applyPitchBounds(p);
        }
      }
      p.energy.beginStep(this.clock.duration,urgent);
      tickDuel(p,dt,live);
      if (!live && this.state!==FootballState.CORNER && this.state!==FootballState.FREE_KICK) p.boxContact=undefined;
    }
    if(active) updatePressPoses(players,live ? this.possessing : null,dt);
    this.stepMatch(dt,intent);
    for (const p of players) p.energy.endStep(dt);
  }

  private stepMatch(dt: number, intent: InputIntent): void {
    this.snapshotPoses();
    this.time += dt;
    if (this.state !== FootballState.PAUSED) {
      for (const keeper of [this.home.gk(),this.away.gk()]) advanceKeeperPose(keeper,dt,this.ball);
    }
    if (this.fall && this.state !== FootballState.PAUSED) {
      const {player,offender,x,z} = this.fall;
      player.fallTime += dt;
      // Let the runner land before the restart moves players into position.
      for (const p of this.allPlayers()) {
        const drag = p===player ? 5 : 9;
        const coast = (1-Math.exp(-drag*dt))/drag;
        p.x += p.vx*coast;
        p.z += p.vz*coast;
        p.vx *= Math.exp(-drag*dt);
        p.vz *= Math.exp(-drag*dt);
        applyPitchBounds(p);
      }
      if (player.fallTime >= .64) {
        this.fall = null;
        player.fallTime = 0;
        if (offender) this.awardTackleFoul(offender,player,"none",{x,z,alreadyFell:true});
        else this.awardTackleFoul(player,null,"yellow",{x,z,simulation:true});
      }
      this.camera.update(dt,this.ball,this.cameraFocusPlayer(),this.state);
      this.syncVisuals(dt);
      return;
    }
    // The same button presses defenders off the ball. Only charge for the carrier.
    this.passCharge = !this.autoplay && this.possessing === this.controlled &&
      intent.passHeld && !intent.shootHeld && !this.pressingWithPass
      ? this.state === FootballState.THROW_IN ? clamp(intent.passHold / 1.1, .15, 1)
        : clamp(holdPowerCurve(intent.passHold, 1.1), .12, 1)
      : 0;
    if (this.possessing || (this.passFeedback && this.time >= this.passFeedback.until)) this.passFeedback = null;
    if (this.autoplay && !this.holdsAutoplayState()) {
      this.state = FootballState.AUTOPLAY;
    }
    this.clock.update(dt, this.state);
    this.announceInjuryTime();
    this.tickSubAnnouncements(dt);
    if (!this.headless) this.thinkAiSubstitutions(dt);
    if (this.clock.halfTimeDue && this.state !== FootballState.GOAL_CELEBRATION && !isRestartState(this.state) && this.state !== FootballState.HALF_TIME) {
      if (this.canBlowPeriodWhistle(dt)) {
        this.state = FootballState.HALF_TIME;
        this.halfTimeT = HALF_TIME_PAUSE;
        this.periodWhistleGrace = 0;
        this.injuryAnnounced = false;
        this.tryFlushPendingSubs();
        this.events.emit("HALF_TIME", {});
      }
    }
    if (this.clock.fullTime && this.state !== FootballState.GOAL_CELEBRATION && !isRestartState(this.state)) {
      if (this.state !== FootballState.FULL_TIME && this.canBlowPeriodWhistle(dt)) {
        this.state = FootballState.FULL_TIME;
        this.periodWhistleGrace = 0;
        const homeWin = this.homeScore > this.awayScore;
        const draw = this.homeScore === this.awayScore;
        this.stadium?.crowd.setReaction("HOME", homeWin || draw ? "cheer" : "down", homeWin ? 1 : draw ? 0.4 : 0.2);
        this.stadium?.crowd.setReaction("AWAY", !homeWin && !draw ? "cheer" : draw ? "cheer" : "down", !homeWin && !draw ? 1 : draw ? 0.4 : 0.2);
        this.events.emit("FULL_TIME", { home: this.homeScore, away: this.awayScore });
      }
    }
    this.debug.inputX = intent.moveX;
    this.debug.inputZ = intent.moveZ;

    if (this.state === FootballState.PRE_MATCH) return;
    if (this.state === FootballState.HALF_TIME || this.state === FootballState.FULL_TIME) {
      this.walkOff(dt);
    }
    if (this.state === FootballState.HALF_TIME) {
      this.halfTimeT -= dt;
      this.camera.update(dt, this.ball, this.cameraFocusPlayer(), this.state);
      this.syncVisuals(dt);
      this.drawScoreboard();
      if (this.halfTimeT <= 0) this.beginSecondHalf();
      return;
    }
    if (this.state === FootballState.FULL_TIME) {
      this.camera.update(dt, this.ball, this.cameraFocusPlayer(), this.state);
      this.syncVisuals(dt);
      return;
    }
    if (this.practice === "spot" && this.spotResetT > 0 && this.spotGoal) {
      this.advanceGoalBall(dt);
      this.tickSpotKick(dt);
      this.camera.update(dt, this.ball, this.cameraFocusPlayer(), this.state);
      this.syncVisuals(dt);
      return;
    }
    if (this.state === FootballState.GOAL_CELEBRATION) {
      this.advanceGoalBall(dt);
      this.updateCelebration(dt, intent);
      // Let the net impact read before the overhead camera pans to the scorer.
      const holdNet = isBirdView(this.camera.viewMode) && this.celebrationElapsed < .28;
      this.camera.update(dt, this.ball, holdNet ? null : this.celebrationLeader ?? this.cameraFocusPlayer(),
        this.state, { manualCelebration: this.manualCelebration });
      this.syncVisuals(dt);
      this.drawScoreboard();
      return;
    }

    if (this.state === FootballState.KICK_OFF && intent.skip) {
      // Never abandon kick-off without a pass — that left the ball for the opponent.
      intent.skip = false;
    }

    if (intent.cycleView) {
      this.camera.setViewMode(nextView(this.camera.viewMode));
      this.toast(`VIEW: ${viewLabel(this.camera.viewMode)}`);
    }
    if (intent.cycleTrack) {
      this.camera.trackMode = nextTrack(this.camera.trackMode);
      this.toast(`CAMERA: ${this.camera.trackMode}`);
    }
    // +/- zoom on CLOSE / MEDIUM / WIDE (and the close bird's-eye).
    if (supportsViewZoom(this.camera.viewMode)) {
      if (intent.zoomDelta) this.camera.adjustZoom(intent.zoomDelta);
      if (intent.zoomIn) this.camera.adjustZoom(dt * 1.15);
      if (intent.zoomOut) this.camera.adjustZoom(-dt * 1.15);
    }
    this.cameraToastT = Math.max(0, this.cameraToastT - dt);

    // Practise the same placement, aim and strike used in a match.
    if (isRestartState(this.state) && (this.practice !== "spot" || this.state===FootballState.FREE_KICK)) {
      this.stepRestart(dt, intent);
      if (this.state===FootballState.CORNER || this.state===FootballState.FREE_KICK) {
        const players=this.allPlayers();
        const excluded=new Set<string>();
        for (const [id,mark] of this.restartMarks ?? []) if (mark.wall) excluded.add(id);
        if (this.restartPrep?.takerId) excluded.add(this.restartPrep.takerId);
        if (this.restartPrep?.feederId) excluded.add(this.restartPrep.feederId);
        if (this.possessing) excluded.add(this.possessing.id);
        updateBoxDuels(players,this.ball,dt,true,excluded);
        // Only separate the paired shoulders, leaving the wall and taker planted.
        for (const p of players) if (p.side==="home" && p.boxContact) {
          const rival=this.playerById(p.boxContact.rivalId);
          if (!rival) continue;
          separatePlayers([p,rival]);
          applyPitchBounds(p);
          applyPitchBounds(rival);
        }
      }
      this.camera.update(dt, this.ball, this.cameraFocusPlayer(), this.state, { freeKickTaker: this.userFreeKickTaker });
      this.syncVisuals(dt);
      this.drawScoreboard();
      this.debug.ballSpeed = ballSpeed(this.ball);
      return;
    }

    this.ballActor.beginFrame();
    if (this.consumedHold) {
      // A hold that already produced a strike must not kick again on release.
      const shot = this.consumedHold === "shoot";
      if (!(shot ? intent.shootHeld : intent.passHeld)) this.consumedHold = undefined;
      intent = Object.assign(new InputIntent(), intent, shot
        ? { shoot: false, shootPressed: false, shootHeld: false, shootHold: 0 }
        : { pass: false, passHeld: false, passHold: 0, quickPass: 0, loftedPass: false, through: false, throughHeld: false });
    }
    this.pressure = this.possessing ? computePressure(this.possessing, this.opponentsOf(this.possessing)).value : 0;
    if(this.possessing && !this.possessing.isGK && (this.state===FootballState.PLAYING ||
        this.state===FootballState.AUTOPLAY)){
      const p=this.possessing;
      const manual=!this.autoplay && p===this.controlled;
      let marker:Player|undefined;
      if(!manual && p.skillCooldown<=0 && p.attrs.dribbling>=76 && p.x*p.attackSign>=-HALF_LENGTH/3 && !wingZone(p)){
        let gap=2.66;
        for(const d of this.opponentsOf(p)){
          const distance=d.distTo(p.x,p.z);
          if(!d.sentOff && !d.isGK && !d.sliding && !d.prone && distance<gap){
            marker=d;
            gap=distance;
          }
        }
      }
      if (manual && intent.jockey && !intent.attemptDive && !intent.shootHeld && !intent.passHeld &&
          (!p.skillStick || Math.abs(p.skillStick.z)<.45 || p.skillStick.z*intent.moveZ<0)) {
        const keeper=p.side==="home"?this.away.gk():this.home.gk();
        // Holding Close on the approach should leave the next lateral input
        // free, rather than spending the skill cooldown on a straight stepover.
        if (Math.abs(intent.moveZ)<.45 && intent.moveX*p.attackSign>.3 &&
            (keeper.x-p.x)*p.attackSign>0 && p.distTo(keeper.x,keeper.z)<8)
          p.skillStick={x:intent.moveX,z:intent.moveZ};
        else roundKeeper(p,this.ball,keeper,this.opponentsOf(p),this.pressure,intent);
      }
      if (manual && p.wingMove) {
        p.wingMove=undefined;
        if (p.skillMove?.automatic) p.skillMove=undefined;
        p.touchTimer=0;
      }
      if (manual && p.skillMove?.roundSide && p.skillMove.automatic) {
        p.skillMove=undefined;
        p.touchTimer=0;
      }
      // A neutral Close press under shoulder pressure sets the stance.
      // Keep the stick history so holding the button never repeats a trick.
      const protect=manual && intent.jockey && Math.hypot(intent.moveX,intent.moveZ)<.25 &&
        wantsShield(p,this.opponentsOf(p));
      if(protect) p.skillStick={x:0,z:0};
      advanceSkill(p,this.ball,dt,this.pressure,manual?intent:undefined,marker,marker ? this.opponentsOf(p) : undefined);
    }
    this.switchLock = Math.max(0, this.switchLock - dt);
    {
      // Ignore null flicker (take→loose→take) so phase is not stuck on "transition".
      const side = this.possessing?.side ?? null;
      if (this.possessing && (this.state === FootballState.PLAYING || this.state === FootballState.AUTOPLAY)) {
        this.figures.sample(this.possessing, this.ball.x, this.ball.z, dt);
      }
      if (side != null && side !== this.lastPossessingSide) {
        if (this.lastPossessingSide != null && this.teamPossessionSpellT > 0.35) {
          this.stats.teamPossessionDurations.push(this.teamPossessionSpellT);
        }
        this.possessionChangeAge = 0;
        this.lastPossessingSide = side;
        this.teamPossessionSpellT = 0;
        this.teamPossessionLooseT = 0;
      } else {
        this.possessionChangeAge += dt;
        if (side != null) {
          this.lastPossessingSide = side;
          this.teamPossessionSpellT += dt;
          this.teamPossessionLooseT = 0;
        } else if (this.lastPossessingSide != null) {
          // Brief in-flight / 50-50 stays the same spell; extended loose ends it.
          this.teamPossessionLooseT += dt;
          this.teamPossessionSpellT += dt;
          if (this.teamPossessionLooseT > 2.2) {
            if (this.teamPossessionSpellT > 0.35) {
              this.stats.teamPossessionDurations.push(this.teamPossessionSpellT);
            }
            this.teamPossessionSpellT = 0;
            this.teamPossessionLooseT = 0;
            this.lastPossessingSide = null;
          }
        }
      }
    }
    if (intent.pull && !this.autoplay && this.state === FootballState.PLAYING && this.possessing &&
        this.controlled.side === this.userSide && manualPull(this.controlled,this.possessing)) {
      this.startFall(this.possessing);
      return;
    }
    if (intent.attemptDive && !this.autoplay && this.state === FootballState.PLAYING &&
        this.possessing === this.controlled && this.controlled.side === this.userSide &&
        !this.controlled.isGK && !this.controlled.sliding && !this.controlled.slideRecoverTimer) {
      this.startFall(this.controlled);
      return;
    }
    // Resolve a grounded touch before automatic switching can move the command to a teammate.
    if (!this.autoplay && this.state === FootballState.PLAYING && !intent.switchPlayer &&
        this.tryGroundClearance(this.controlled, intent)) {
      intent = new InputIntent();
    }
    // Swap uses the ball position before auto-selection or movement changes the current player.
    // The gamepad's left shoulder doubles as a back pass while carrying the ball.
    if (!((this.duel || this.coop) && this.possessing===this.controlled) && intent.switchPlayer && !(intent.quickPass && this.possessing === this.controlled) &&
        !this.autoplay && this.state === FootballState.PLAYING) {
      if (intent.quickPass) intent = Object.assign(new InputIntent(), intent, { quickPass: 0 });
      this.controlled = cyclePlayer(this.allPlayers().filter(p=>p!==this.coop?.runner), this.userSide, this.controlled, this.ball.x, this.ball.z,
        intent.switchDirection, this.switchMode);
      this.switchLock = this.teamControl ? 1.35 : 0;
      this.events.emit("PLAYER_SELECTED", { playerId: this.controlled.id });
    }
    if (intent.switchPlayer || intent.tackle || this.autoplay || this.possessing ||
        this.state !== FootballState.PLAYING || !this.passTargetId ||
        this.ball.lastTouchSide !== this.userSide || this.ball.lastTouchId !== this.pendingPassFrom) {
      this.userReceive = undefined;
    }
    const manualKeeper = this.controllingKeeper;
    if (!manualKeeper && this.teamControl && !this.autoplay && this.switchLock <= 0) {
      this.followTeamControl();
    }
    const receive = this.userReceive;
    if (receive && receive.receiver === this.controlled) {
      receive.sample(intent, this.time);
      if (receive.kick && receive.handedOff) {
        receive.handedOff = false;
        receive.awayTime = 0;
        this.passTargetId = receive.receiver.id;
      }
      if (receive.manual) this.leavePass(receive, intent, dt);
    }
    const skip = new Set<string>();
    const moveEx = this.moveExtras();
    const kickOff = this.state === FootballState.KICK_OFF;
    const userHasBall = !!this.possessing && this.possessing.side === this.userSide;
    const userPressing = !kickOff && !this.autoplay && !userHasBall && (this.possessing || this.ball.lastTouchSide !== this.userSide) && (intent.passHeld || intent.secondaryPressHeld);
    // Releasing pressure after winning possession must not kick the ball away.
    if (intent.passHeld && userPressing) this.pressingWithPass = true;
    if (!intent.passHeld && this.pressingWithPass) {
      this.pressingWithPass = false;
      intent = Object.assign(new InputIntent(), intent, { pass: false, passHold: 0 });
    }
    const pressRanked = userPressing
      ? nearestPressTargets(
          (this.userSide === "home" ? this.home.players : this.away.players).filter((p) => !p.sentOff),
          this.ball,
          2,
        )
      : [];
    const primaryPresser = !manualKeeper && intent.passHeld && !userHasBall && !this.autoplay ? ((this.manualSwap || this.switchLock > 0 || this.teamControl) && !this.controlled.isGK
      ? this.controlled : pressRanked[0] ?? null) : null;
    const secondaryPresser =
      intent.secondaryPressHeld && !userHasBall && !this.autoplay
        ? pressRanked.find((p) => p.id !== primaryPresser?.id) ?? (!intent.passHeld ? pressRanked[0] ?? null : null)
        : null;

    const offsideControlled = !this.possessing && this.offsidePassIds.has(this.controlled.id);
    if (!this.autoplay) {
      // Goalkeeper footwork and save contacts share a single movement step below.
      if (manualKeeper || this.controlled.keeperGrounded || this.controlled.sliding || this.controlled.slideRecoverTimer > 0) {
        skip.add(this.controlled.id);
      } else if (this.attempt?.penalty && this.attempt.shooter===this.controlled && !this.possessing &&
                 Math.hypot(intent.moveX,intent.moveZ)<.12 && !primaryPresser) {
        // An idle stick lets the taker follow up. Directional input always takes priority.
      } else if (offsideControlled) {
        skip.add(this.controlled.id);
      } else if (!this.possessing && this.passTargetId === this.controlled.id &&
                 (receive ? !receive.manual : !this.userOwnRuns) &&
                 !primaryPresser) {
        // Let receive steering meet the ball until contact, leaving the stick free for aim.
      } else if (primaryPresser) {
        this.controlled = primaryPresser;
        this.driveUserPress(primaryPresser, dt, moveEx);
        skip.add(primaryPresser.id);
      } else {
        skip.add(this.controlled.id);
        const held = kickOff;
        if (held) {
          const mx = intent.moveX;
          const mz = intent.moveZ;
          const sp = intent.sprint;
          const bo = intent.boost;
          intent.moveX = 0;
          intent.moveZ = 0;
          intent.sprint = false;
          intent.boost = false;
          if (!this.controlled.sliding && this.controlled.slideRecoverTimer <= 0) {
            controlPlayer(this.controlled, intent, dt, this.pressure, moveEx);
          }
          intent.moveX = mx;
          intent.moveZ = mz;
          intent.sprint = sp;
          intent.boost = bo;
        } else if (!this.controlled.sliding && this.controlled.slideRecoverTimer <= 0) {
          this.controlUserPlayer(this.controlled, intent, dt, moveEx);
        }
      }
    }

    if (intent.quickPass && !this.autoplay && this.possessing === this.controlled && !this.controlled.isGK) {
      // Resolve shoulders before the switch and tackle handlers. Keep the
      // original controller sample intact for other fixed steps.
      intent = Object.assign(new InputIntent(), intent, {
        switchPlayer: false, tackle: false, pass: true, passHold: intent.loftedPass ? intent.passHold : .32,
      });
    }
    if (this.possessing) this.possessionTime += dt;
    else this.possessionTime = 0;
    for (const p of this.allPlayers()) {
      p.pokeTimer = Math.max(0, p.pokeTimer - dt);
      p.shieldCooldown = Math.max(0,p.shieldCooldown-dt);
      if (!p.hasBall) p.shieldSide = p.shieldTime = 0;
      settleContact(p,dt);
      p.kickTimer = Math.max(0, p.kickTimer - dt);
      if (!p.kickTimer) { p.kickDuration = 0; p.strikeSetup = undefined; }
      p.throwTimer = Math.max(0, p.throwTimer - dt);
      if (p.id!==this.passTargetId) p.bodyRead=undefined;
      if (p.aerialFinish) {
        const pose=p.aerialFinish;
        const age=pose.time+pose.preparation;
        const travel=plantTravel(age+dt)-plantTravel(age);
        p.x+=(pose.runX??0)*travel;
        p.z+=(pose.runZ??0)*travel;
        applyPitchBounds(p);
        pose.time+=dt;
        if (pose.time>=pose.recovery) p.aerialFinish=undefined;
      }
      p.spillStep=undefined;
      p.headerLoad=0;
      p.headerBrace*=Math.exp(-dt*9);
      // Save the actual leading knee and landing load before clearing the leap.
      if (p.jumpTimer>0 && p.jumpTimer<=dt && p.headerLeap) {
        const {lead,spring}=p.headerLeap;
        p.landing={lead,duration:Math.max(.001,p.jumpRecovery-p.jumpTimer),
          strain:clamp(1-spring+.5*Math.abs(p.headerBrace)+.45*(p.boxContact?.strain??0),0,1)};
      }
      p.jumpTimer = Math.max(0, p.jumpTimer - dt);
      if (!p.jumpTimer) p.headerLeap=undefined;
      p.jumpRecovery = Math.max(0,p.jumpRecovery-dt);
      if (!p.jumpRecovery) p.landing=undefined;
      p.headerFollow = Math.max(0,p.headerFollow-dt);
      p.headerCooldown = Math.max(0, p.headerCooldown - dt);
      // Tick first-touch for everyone — only decaying on the owner left off-ball
      // players stuck on the receive/idle clip, so they slid with frozen legs.
      p.firstTouchTimer = Math.max(0, p.firstTouchTimer - dt);
      if (!p.firstTouchTimer) p.receiveStep = undefined;
      p.ballControlLockout = Math.max(0, p.ballControlLockout - dt);
      if (p.kickTimer <= 0) p.handRelease = false;
    }
    // Time the reaction from the touch itself, independent of who is chasing.
    if (this.possessing || this.incomingShot || this.incomingAerial || this.passTargetId || this.longPassLanding || kickOff) {
      this.looseTouch=undefined;
      this.looseAge=Infinity;
    } else {
      this.looseAge=this.looseTouch===this.ball.lastTouchId ? this.looseAge+dt : 0;
      this.looseTouch=this.ball.lastTouchId;
    }
    if (this.coop && !kickOff) {
      this.coop.sync(this.controlled,this.userTeam().players);
      this.moveSupport(dt,skip);
    }
    if (this.duel && !kickOff) {
      this.moveDefender(dt);
      if (this.fall) return;
    }
    this.updatePossession(intent);
    if (this.duel && this.possessing && this.possessing.side!==this.userSide) {
      // A winning tackle cannot also release a shot with the other controller.
      this.useBallSide(this.possessing.side);
      intent=new InputIntent();
    }
    if (this.coop && this.controlled===this.coop.runner) {
      // A runner winning the ball never inherits the other seat's held kick.
      this.releaseManualControl();
      this.coop.sync(this.controlled,this.userTeam().players);
      intent=new InputIntent();
      this.pressingWithPass=this.cooperative!.support.passHeld;
    }
    const contact = this.contactKick;
    this.contactKick = undefined;
    if (isRestartState(this.state) && this.practice !== "spot") return;
    if (this.resolveAdvantage()) return;
    if (!manualKeeper && this.teamControl && !this.autoplay && this.switchLock <= 0 && !primaryPresser) {
      this.followTeamControl();
    }
    if (contact && this.possessing === this.controlled) {
      intent = contact;
      this.queuedKick = null;
    }
    intent = this.readShotButton(intent);
    this.handleActions(this.bufferKick(intent, dt), dt);
    const carrier=this.possessing;
    if (carrier) {
      const shot=carrier.windUp>0;
      if (!this.autoplay && carrier===this.controlled && !carrier.isGK && !kickOff &&
          !carrier.kickTimer && !carrier.bodyTouch && !carrier.skillMove && (shot || this.passCharge>0)) {
        const dir=shot ? {x:carrier.oppGoalX()-carrier.x,z:(this.shotTarget?.x ?? 0)-carrier.z}
          : this.aimDir(intent,carrier);
        // While standing, open the hips towards the intended delivery.
        // A moving carrier has already turned with the stick this tick.
        if (carrier.speed<.72 && Math.hypot(intent.moveX,intent.moveZ)<.08)
          applyFacingHints(carrier,[{dirX:dir.x,dirZ:dir.z,priority:FACING_PRIORITY.KICK}],dt);
        prepareKick(carrier,this.ball,dir.x,dir.z,shot,dt);
      } else carrier.kickPreparation=undefined;
    }
    if (!kickOff) this.handleTackles(intent);
    this.updateSlides(dt);
    if (!this.incomingShot) this.handleInterceptions();
    this.tickSetPieceDelivery(dt);

    const homePoss = this.possessing?.side ?? null;
    // Sample after tackles and interceptions. A pass or brief loose spell
    // keeps the original clock, while a restart starts with no previous side.
    this.turnoverAge+=dt;
    if (homePoss) {
      if (this.transitionOwner && homePoss!==this.transitionOwner) this.turnoverAge=0;
      if (this.possessing?.isGK || kickOff) this.turnoverAge=Infinity;
      this.transitionOwner=homePoss;
    } else if (this.teamPossessionLooseT>2.2 || !this.lastPossessingSide) {
      this.transitionOwner=null;
      this.turnoverAge=Infinity;
    }
    const homeSkip = this.userSide === "home" ? new Set(skip) : new Set<string>();
    const awaySkip = this.userSide === "away" ? new Set(skip) : new Set<string>();
    const follow = this.cornerFollowThrough;
    const defender = this.secondControlled;
    const defence = defender && this.duel?.inputs[defender.side];
    if (defender) (defender.side==="home" ? homeSkip : awaySkip).add(defender.id);
    if (follow) (follow.player.side === "home" ? homeSkip : awaySkip).add(follow.player.id);
    if (this.wallHold > 0) {
      this.wallHold -= dt;
      const shooter = this.playerById(this.ball.lastTouchId ?? "");
      if (shooter && this.incomingShot) {
        const sideSkip = shooter.side === "home" ? awaySkip : homeSkip;
        for (const p of this.opponentsOf(shooter)) {
          const mark = this.restartMarks?.get(p.id);
          if (mark?.wall && p.distTo(mark.x,mark.z)<.8) sideSkip.add(p.id);
        }
      }
    }
    const activeDelivery = this.hasLiveDelivery();
    if (!this.possessing && !activeDelivery && this.looseTouch!==this.ball.lastTouchId) {
      // A tackle or failed trap can release the ball after the contest.
      this.looseTouch=this.ball.lastTouchId;
      this.looseAge=0;
    }
    // Both sides race the live corner in TeamAI. Steering the named
    // receiver here as well would move them twice and bypass a nearer runner.
    if (this.setPieceDelivery?.kind!=="CORNER") {
      if (activeDelivery && !(this.passTargetId && this.playerById(this.passTargetId)?.isGK)) this.guideReceivers(dt, homeSkip, awaySkip);
      this.steerPassReceiver(dt, homeSkip, awaySkip, intent);
      this.collectReceiverSkip(homeSkip, awaySkip);
    }
    this.collectOffsideSkip(homeSkip, awaySkip);
    const taker=this.attempt?.penalty ? this.attempt.shooter : undefined;
    if(taker && !this.possessing && !taker.prone && !taker.sliding && this.time-this.shotStartedAt<2 &&
       (this.incomingShot || this.ball.parriedBy)){
      const skipSide=taker.side==="home" ? homeSkip : awaySkip;
      if(!skipSide.has(taker.id)){
        // Follow the strike, then attack a real spill without predicting the save.
        const b=this.ball, spill=!!b.parriedBy;
        const x=spill ? b.x+.15*b.vx : taker.oppGoalX()-5*taker.attackSign;
        const z=spill ? b.z+.15*b.vz : b.z;
        movePlayer(taker,dt,x-taker.x,z-taker.z,spill,false,this.moveExtras());
        skipSide.add(taker.id);
      }
    }
    this.collectThrowInTakerSkip(homeSkip, awaySkip);
    this.steerThrowInTaker(dt);
    const userSide = this.userSide;
    // Choose after skip lists are final so the keeper and the player under
    // the thumb stay available. Only send help against a live ball carrier.
    const doublePress = intent.doublePressHeld && !this.autoplay && !kickOff &&
      this.possessing && !this.possessing.isGK && this.possessing.side !== userSide;
    const unavailable = userSide === "home" ? homeSkip : awaySkip;
    const forceClosers = doublePress
      ? nearestPressTargets((userSide === "home" ? this.home : this.away).players.filter(p =>
          !unavailable.has(p.id) && p !== this.controlled && !p.sentOff && !p.sliding && p.slideRecoverTimer <= 0
        ), this.ball, 2)
      : [primaryPresser, secondaryPresser].filter((p): p is Player => !!p);
    // A stationary carrier invites pressure, never an automatic transfer.
    const idle = tickStillPossession({
      holder: this.possessing,
      opponents: this.possessing ? this.opponentsOf(this.possessing) : [],
      dt, prevStill: this.idleHoldT,
      playing: this.state===FootballState.PLAYING || this.state===FootballState.AUTOPLAY,
    });
    this.idleHoldT=idle.stillTime;
    const idlePress=idle.presser && (this.autoplay || idle.presser.side!==userSide) ? idle.presser : null;
    const help=defender && (defence?.doublePressHeld || defence?.secondaryPressHeld)
      ? nearestPressTargets(this[defender.side].players.filter(p=>p!==defender && !p.sentOff && !p.isGK),this.ball,defence.doublePressHeld?2:1)
      : undefined;
    const homePress=this.duel && defender?.side==="home" ? help : idlePress?.side==="home" ? [idlePress] : userSide==="home" ? forceClosers : undefined;
    const awayPress=this.duel && defender?.side==="away" ? help : idlePress?.side==="away" ? [idlePress] : userSide==="away" ? forceClosers : undefined;
    // Recompute after handleActions — kick-off pass sets PLAYING mid-frame; a stale
    // kickOff flag was zeroing every outfielder on the opening kick.
    const aiKickOff = this.state === FootballState.KICK_OFF;
    const homeAI = updateTeamAI(this.allPlayers(), "home", this.ball, homePoss, dt, homeSkip, {
      tuning: this.tuningForSide("home"),
      grip: this.env.playerGripMultiplier,
      kickOff: aiKickOff, possessionTime:this.possessionTime, looseAge:this.looseAge, activeDelivery, incomingShot: this.incomingShot, windZ: this.env.windZ,
      receiverId: !this.incomingShot ? this.passTargetId : null,
      fromZ:this.longPassLanding?.fromZ,
      offsideAtRelease: this.offsidePassIds,
      combination: this.combination,
      keeperHold: !!this.possessing?.isGK,
      setPiece: this.activeSetPieceContext(),
      forceClosers: homePress,
      autoClosers: !this.duel && userSide !== "home" || this.autoplay,
      aggressivePress: !!homePress?.length,
      possessionChangeAge: this.possessionChangeAge,
      turnoverAge: this.turnoverAge,
      scoreDiff: this.homeScore - this.awayScore,
      minute01: clamp(this.clock.elapsed / Math.max(1, this.clock.duration), 0, 1),
      drainMul: this.tuning.staminaDrainMultiplier,
      matchDrainScale: staminaMatchDrainScale(this.clock.duration),
      playStyle: this.currentPlan("home"),
      previousPressingId: this.homePressingId,
    });
    const awayAI = updateTeamAI(this.allPlayers(), "away", this.ball, homePoss, dt, awaySkip, {
      tuning: this.tuningForSide("away"),
      grip: this.env.playerGripMultiplier,
      kickOff: aiKickOff, possessionTime:this.possessionTime, looseAge:this.looseAge, activeDelivery, incomingShot: this.incomingShot, windZ: this.env.windZ,
      receiverId: !this.incomingShot ? this.passTargetId : null,
      fromZ:this.longPassLanding?.fromZ,
      offsideAtRelease: this.offsidePassIds,
      combination: this.combination,
      keeperHold: !!this.possessing?.isGK,
      setPiece: this.activeSetPieceContext(),
      forceClosers: awayPress,
      autoClosers: !this.duel && userSide !== "away" || this.autoplay,
      aggressivePress: !!awayPress?.length,
      possessionChangeAge: this.possessionChangeAge,
      turnoverAge: this.turnoverAge,
      scoreDiff: this.awayScore - this.homeScore,
      minute01: clamp(this.clock.elapsed / Math.max(1, this.clock.duration), 0, 1),
      drainMul: this.tuning.staminaDrainMultiplier,
      matchDrainScale: staminaMatchDrainScale(this.clock.duration),
      playStyle: this.currentPlan("away"),
      previousPressingId: this.awayPressingId,
    });
    this.sampleFidelityMetrics(dt, homePoss);
    this.homePressingId = homeAI.pressingId;
    this.awayPressingId = awayAI.pressingId;
    this.pressingId =
      primaryPresser?.id ??
      secondaryPresser?.id ??
      (this.possessing?.side === "home" ? awayAI : homeAI).pressingId;
    this.steerOffsideRetreat(dt);
    if (!aiKickOff) this.maybeAiTackle();
    const gkOpts = this.keeperSetPieceOpts();
    const boxTraffic = (side: "home" | "away") =>
      this.allPlayers().filter(
        (p) => p.side !== side && !p.isGK && p.distTo(this.ball.x, this.ball.z) < 4.2,
      ).length;
    const exposed = (keeper: Player) => {
      const carrier = this.possessing;
      if (!carrier || carrier.side === keeper.side || carrier.isGK) return false;
      const depth = (carrier.x-keeper.ownGoalX())*keeper.attackSign;
      if (depth>25 || Math.abs(carrier.z)>11) return false;
      return !this.teamOf(keeper).players.some(p => {
        if (p.isGK || p.sentOff || p.sliding || p.slideRecoverTimer>0) return false;
        const ahead = (carrier.x-p.x)*keeper.attackSign;
        const lane = carrier.z*(1-ahead/Math.max(1,depth));
        // A chasing defender or one behind the keeper cannot screen the shot.
        const goalSide = (p.x-keeper.x)*keeper.attackSign;
        return ahead > .35 && goalSide > 0 && Math.abs(p.z-lane) < 1.85;
      });
    };
    // A deliberate return is controlled with the boots, never gathered by hand.
    const back = this.passTargetId ? this.playerById(this.passTargetId) : null;
    const receivingKeeper = back?.isGK && this.ball.lastTouchSide === back.side && !this.possessing ? back : null;
    if (receivingKeeper && !receivingKeeper.keeperGrounded && this.ball.y < .75 &&
        receivingKeeper.distTo(this.ball.x,this.ball.z)<1.15 && this.ballActor.tryClaim("collect",receivingKeeper.id)) {
      this.takePossession(receivingKeeper);
      receivingKeeper.keeperAtFeet = receivingKeeper.hasBall;
      if (receivingKeeper.hasBall && !this.autoplay && receivingKeeper.side===this.userSide) this.controlled = receivingKeeper;
    }
    // Rush is an emergency override, independent of which player is selected.
    const charge = intent.keeperCharge && !kickOff && !this.autoplay && !userHasBall;
    const steering = manualKeeper && !charge
      ? { x: intent.moveX, z: intent.moveZ, sprint: intent.sprint, grip: this.env.playerGripMultiplier }
      : undefined;
    const liveCross=!!this.longPassLanding?.cross && this.incomingAerial &&
      !this.incomingShot && this.ball.bounceAge===Infinity && (this.ball.vy>0 || this.ball.y>.65);
    const sweepPass = activeDelivery && this.throughRunner && this.throughRunner.id===this.passTargetId &&
      !this.offsidePassIds.has(this.throughRunner.id) && !this.setPieceDelivery
      ? {runnerId:this.throughRunner.id, friction:this.tuning.ballFrictionMultiplier, windZ:this.env.windZ}
      : undefined;
    // A ricochet is still a save opportunity for the defending keeper.
    // Keep the loose-ball contest and the real last touch for restarts.
    const deflected=this.blockedShot && this.liveRebound() && !this.possessing
      ? this.ball.lastTouchSide : null;
    const threatened=deflected ? this[deflected].gk() : undefined;
    const redirect=threatened && goalThreat(this.ball,threatened.ownGoalX(),threatened.attackSign);
    const homeSave = receivingKeeper === this.home.gk() ? null : updateGoalkeeper(this.home.gk(), this.ball, dt, this.tuning.keeperReactionMultiplier, {
      ...gkOpts.home,
      sweepPass:this.ball.lastTouchSide==="away" ? sweepPass : undefined,
      defenders:this.home.players,
      friction:this.tuning.ballFrictionMultiplier, windZ:this.env.windZ,
      cross:liveCross && this.ball.lastTouchSide==="away",
      manualCharge: defender?.side==="home" ? !!defence?.keeperCharge : charge && this.userSide === "home",
      steering: this.userSide === "home" ? steering : undefined,
      opponents: this.away.players,
      exposed: exposed(this.home.gk()),
      corner: this.setPieceDelivery?.kind==="CORNER" && this.setPieceDelivery.takingSide==="away",
      traffic: boxTraffic("home"),
      incomingShot: this.incomingShot || (!!redirect && deflected==="home"),
      diveReachMul: this.tuning.keeperDiveReachMultiplier,
      holdBiasMul: this.tuning.keeperHoldBiasMultiplier,
    });
    const awaySave = receivingKeeper === this.away.gk() ? null : updateGoalkeeper(this.away.gk(), this.ball, dt, this.tuning.keeperReactionMultiplier, {
      ...gkOpts.away,
      sweepPass:this.ball.lastTouchSide==="home" ? sweepPass : undefined,
      defenders:this.away.players,
      friction:this.tuning.ballFrictionMultiplier, windZ:this.env.windZ,
      cross:liveCross && this.ball.lastTouchSide==="home",
      manualCharge: defender?.side==="away" ? !!defence?.keeperCharge : charge && this.userSide === "away",
      steering: this.userSide === "away" ? steering : undefined,
      opponents: this.home.players,
      exposed: exposed(this.away.gk()),
      corner: this.setPieceDelivery?.kind==="CORNER" && this.setPieceDelivery.takingSide==="home",
      traffic: boxTraffic("away"),
      incomingShot: this.incomingShot || (!!redirect && deflected==="away"),
      diveReachMul: this.tuning.keeperDiveReachMultiplier,
      holdBiasMul: this.tuning.keeperHoldBiasMultiplier,
    });
    if (homeSave === "hold" && this.possessing !== this.home.gk()) {
      const wasShot = this.incomingShot;
      if (wasShot) this.figures.resolve("away", "home");
      this.takePossession(this.home.gk(), false, true);
      this.faceKeeperToPlay(this.home.gk());
      this.incomingShot = false;
      if (wasShot) {
        this.events.emit("SAVE", { keeperId: this.home.gk().id });
        this.toast("SAVE");
        this.stadium?.crowd.setReaction("HOME", "cheer", 0.78);
        this.stadium?.crowd.setReaction("AWAY", "down", 0.35);
      }
    }
    if (awaySave === "hold" && this.possessing !== this.away.gk()) {
      const wasShot = this.incomingShot;
      if (wasShot) this.figures.resolve("home", "away");
      this.takePossession(this.away.gk(), false, true);
      this.faceKeeperToPlay(this.away.gk());
      this.incomingShot = false;
      if (wasShot) {
        this.events.emit("SAVE", { keeperId: this.away.gk().id });
        this.toast("SAVE");
        this.stadium?.crowd.setReaction("AWAY", "cheer", 0.78);
        this.stadium?.crowd.setReaction("HOME", "down", 0.35);
      }
    }
    if (homeSave === "clear" || awaySave === "clear") {
      this.releaseDelivery();
      this.clearOffsidePhase();
      this.assistCandidate=null;
    }
    if (homeSave === "parry" || awaySave === "parry") {
      if (this.incomingShot) {
        if (homeSave === "parry") this.figures.resolve("away", "home");
        else this.figures.resolve("home", "away");
      }
      if (this.incomingShot && this.attempt) this.attempt.parried=true;
      if (this.incomingShot) this.events.emit("SAVE", {
        keeperId: (homeSave==="parry" ? this.home : this.away).gk().id,
      });
      this.releaseDelivery();
      this.toast("SAVE");
      this.stadium?.crowd.setReaction(homeSave === "parry" ? "HOME" : "AWAY", "cheer", 0.72);
      this.stadium?.crowd.setReaction(homeSave === "parry" ? "AWAY" : "HOME", "down", 0.28);
    }
    const liveDuel = this.state === FootballState.PLAYING || this.state === FootballState.AUTOPLAY;
    if (liveDuel && this.possessing && !this.advantage) {
      chasePull(this.possessing,this.opponentsOf(this.possessing),Math.random,this.autoplay ? undefined : defender ?? this.controlled);
    }
    const bodies=this.allPlayers();
    if (liveDuel && !this.possessing && !this.incomingShot &&
        (this.setPieceDelivery || this.longPassLanding?.cross || (this.incomingAerial && this.ball.y>1.2))) {
      updateBoxDuels(bodies,this.ball,dt);
    } else {
      for (const p of bodies) p.boxContact=undefined;
    }
    separatePlayers(bodies,liveDuel);
    const challenge = this.possessing?.challenge;
    if (liveDuel && this.possessing && challenge && challenge.kind !== "shoulder") {
      // Judge the spot at contact, before separation or recovery moves the carrier.
      // As for slides, a live ball alone is not an advantage over a penalty.
      if (inPenaltyArea(challenge.x,challenge.z,challenge.defender.side,this.endsFlipped)) {
        this.awardTackleFoul(challenge.defender,this.possessing,"none",challenge);
        return;
      }
      // Outside the box recall the first offence if the marker wins it back.
      if (!this.advantage) {
        this.advantage = {victim:this.possessing,offender:challenge.defender,side:this.possessing.side,x:challenge.x,z:challenge.z,until:this.time+1.25};
        this.toast("ADVANTAGE");
      }
    }
    for (const p of this.allPlayers()) applyPitchBounds(p);
    this.advanceCornerStride(dt);
    if (this.pendingThrowStepIn) {
      const wait = this.pendingThrowStepIn;
      const step = this.playerById(wait.playerId);
      wait.t -= dt;
      if (step) {
        const u = clamp((.32-wait.t)/.32,0,1);
        step.x = wait.x;
        step.z = lerp(wait.z, Math.sign(wait.z)*(HALF_WIDTH-.56),u*u);
        step.vx = step.vz = 0;
        step.facing = Math.atan2(0,-Math.sign(wait.z));
      }
      if (wait.t <= 0) this.pendingThrowStepIn = null;
    }

    this.possessionSecureT = Math.max(0, this.possessionSecureT - dt);

    this.applyAftertouchWindow(intent, dt);

    // Close defenders poke the ball — change speed/direction without sticky steal.
    // Skip while the new carrier is still settling (stops centre dual-fight flip-flops).
    // Dash / top-speed carries open the window earlier and raise poke strength.
    if (
      this.possessing &&
      !this.possessing.isGK &&
      this.possessionSecureT <= 0 &&
      this.state !== FootballState.KICK_OFF &&
      !isRestartState(this.state) &&
      !this.ballActor.resolved
    ) {
      const dash =
        this.possessing.sprinting && this.possessing.speed > 6.0
          ? clamp((this.possessing.speed - 5.5) / 4.5, 0, 1)
          : 0;
      // GroundContest checks the line to the ball separately for each defender.
      // The shoulder blocking one marker cannot protect an exposed second side.
      const support=this.cooperative?.support;
      const challenger = this.coop && (support?.standingTackle || support?.passHeld) && this.possessing?.side!==this.userSide
        ? this.coop.runner : defender && (defence?.standingTackle || defence?.passHeld) ? defender : intent.standingTackle && primaryPresser ? primaryPresser : idlePress;
      const challenge = challenger && challenger.side !== this.possessing.side &&
        challenger.distTo(this.ball.x, this.ball.z) < 1.85 ? challenger : null;
      const secureNeed = challenge || this.charging === this.possessing ? .2 : dash > .35 ? .45 : .78;
      if (this.possessionTime > secureNeed) {
        const disturb = tryDefenderDisturbance(
          this.ball,
          this.possessing,
          challenge ? [challenge] : this.opponentsOf(this.possessing),
          this.tuning.defenderDisturbMultiplier * (challenge ? 2.2 : this.charging === this.possessing ? 1.4 : .32 + dash * 1.15),
          Math.random,
          dt,
        );
        if (disturb !== "none" && this.ballActor.tryClaim("disturb", this.possessing.id)) {
          if (disturb === "loose") {
            this.figures[this.possessing.side === "home" ? "away" : "home"].tackles++;
            this.makeLoose(this.possessing);
          } else {
            // Long enough that the magnet cannot snap the ball straight back into the ring.
            this.possessing.ballControlLockout = Math.max(this.possessing.ballControlLockout, 0.48);
            this.possessing.firstTouchTimer = Math.max(this.possessing.firstTouchTimer, 0.22);
          }
        }
      }
    }
    // Break 3+ player cling clusters around a slow ball (jitter / "everyone stuck to the ball").
    this.breakBallCluster(dt);
    for (const p of this.allPlayers()) p.stride.advance(p,dt);

    if (this.state === FootballState.KICK_OFF && this.possessing) {
      this.ball.x = 0;
      this.ball.z = 0;
      this.ball.y = BALL_RADIUS;
      this.ball.vx = 0;
      this.ball.vz = 0;
      this.ball.vy = 0;
    } else if (this.possessing?.isGK) {
      const gk = this.possessing;
      // Ball cradled in the hands at chest height (not dribbled at the feet).
      const fx = Math.sin(gk.facing);
      const fz = Math.cos(gk.facing);
      const upright = keeperUpright(gk);
      const reach = .32 + (gk.smothering ? .91 * (1-upright) : 0);
      this.ball.x = gk.x + fx * reach;
      this.ball.z = gk.z + fz * reach + (gk.smothering ? 0 : gk.diveDirZ * .91 * (1-upright));
      this.ball.y = gk.keeperAtFeet ? BALL_RADIUS : gk.claimJump?.caught ? claimBallHeight(gk) : .27 + .81 * upright;
      if (gk.distribution) this.positionKeeperRelease(gk);
      else if(gk.keeperCarry) carryBall(gk,this.ball,BALL_RADIUS);
      this.ball.vx = 0;
      this.ball.vz = 0;
      this.ball.vy = 0;
      this.ball.ownerId = gk.id;
    } else if (this.possessing?.bodyTouch) {
      const p=this.possessing, touch=p.bodyTouch!;
      const landed=dropToFeet(this.ball,touch,dt);
      if (landed) {
        p.bodyTouch=undefined;
        p.receiveStep=receiveBodyDrop(p,this.ball,touch,this.pressure);
        if (p.receiveStep) {
          p.dribbleFoot=-p.receiveStep.foot;
          // The ball has already lost its incoming speed on the chest or thigh.
          p.touchTimer=p.firstTouchTimer+.025;
        }
      }
      if (p.distTo(this.ball.x,this.ball.z)>1.55+.4*touch.quality || (landed && !p.receiveStep)) {
        p.ballControlLockout=.2;
        this.makeLoose(p);
      }
    } else if (
      this.possessing &&
      this.possessing.firstTouchTimer <= 0 &&
      this.possessing.ballControlLockout <= 0
    ) {
      const touch = stepDribble(this.ball, this.possessing, {
        opponents: this.opponentsOf(this.possessing),
        pressure: this.pressure,
        dt,
        magnetMul: this.tuning.dribbleMagnetMultiplier,
        turnLooseMul: this.tuning.turnLooseMultiplier,
      });
      if (touch === "loose") this.makeLoose(this.possessing);
    } else if (
      this.possessing &&
      this.possessing.firstTouchTimer > 0 &&
      this.possessing.ballControlLockout <= 0 &&
      !this.possessing.isGK
    ) {
      // Soft settle still keeps the ball underfoot so a first touch can become a carry.
      const manual = !this.autoplay && this.controlled === this.possessing;
      const carrier = this.possessing;
      const step = carrier.receiveStep;
      // Pressure can switch shoulders while the receiver opens up.
      // Keep the original contact boot and let the exit respond progressively.
      if (step) step.marker=receivingPressure(carrier,this.opponentsOf(carrier));
      const plan = carrier.reception;
      const steer = manual && Math.hypot(intent.moveX,intent.moveZ) > .2;
      const soft = stepDribble(this.ball, carrier, {
        receive: step ? guideFirstTouch(carrier,step,dt,manual ? intent : undefined,this.opponentsOf(carrier))
          : plan && steer ? {...normalize2(intent.moveX,intent.moveZ),lead:plan.lead} : plan,
        pressure: this.pressure,
        dt,
        magnetMul: this.tuning.dribbleMagnetMultiplier * 0.85,
        turnLooseMul: this.tuning.turnLooseMultiplier * 0.7,
      });
      if (soft === "loose") {
        if (this.possessing.distTo(this.ball.x, this.ball.z) > 2.75) {
          this.makeLoose(this.possessing);
        } else {
          this.ball.vx *= 0.4;
          this.ball.vz *= 0.4;
        }
      }
    } else {
      const { x, y, z } = this.ball;
      stepBall(this.ball, dt, this.tuning.ballFrictionMultiplier, this.env.windZ);
      if (this.incomingShot) this.handleInterceptions();
      if (hitGoalFrame(this.ball, x, y, z, dt)) {
        this.events.emit("NEAR_MISS", {});
        this.releaseDelivery();
        this.toast("WOODWORK");
      }
      clampBallSoft(this.ball);
      if (this.possessing && this.possessing.ballControlLockout > 0) {
        // Still owned on paper, but ball flies free — lose if it runs away.
        if (
          !this.possessing.isGK &&
          this.possessing.distTo(this.ball.x, this.ball.z) > 2.65
        ) {
          this.makeLoose(this.possessing);
        }
      }
    }
    // Ground receivers already turned once in steerPassReceiver.
    for (const p of this.allPlayers()) {
      if (p.isGK || p.sliding || p.slideRecoverTimer > 0 || p.kickTimer > 0 || p.kickPreparation || aiKickOff) continue;
      if (!this.possessing && this.passTargetId === p.id &&
          !receiveIsAerialOwned(this.ball, this.incomingAerial)) continue;
      const slow = p.speed < 1.35;
      const receiving = !this.possessing && this.passTargetId === p.id && p.distTo(this.ball.x, this.ball.z) < 2.4;
      const hint = receiving && slow ? receiveFacingHint(this.ball.vx, this.ball.vz)
        : slow ? idleBallFacingHint(p, this.ball.x, this.ball.z) : null;
      if (hint) applyFacingHints(p, [hint], dt);
    }
    this.recoverStuckBall(dt);
    this.checkRestarts();
    if (this.practice === "spot") this.tickSpotKick(dt);
    this.assertSingleOwner();
    this.camera.update(dt, this.ball, this.cameraFocusPlayer(), this.state, { carrier: this.possessing, landing: this.longPassLanding, freeKickTaker: this.userFreeKickTaker });
    this.syncVisuals(dt,true);
    this.drawScoreboard();
    this.updateShotMarker(intent);
    this.updatePassDebug();
    this.debug.ballSpeed = ballSpeed(this.ball);
  }

  private spectatorFocus: Player | null = null;

  private cameraFocusPlayer(): Player | null {
    // The highlighted outfielder may be at midfield. Track the actual ball
    // through a watched goal kick and its flight, preserving first-person view.
    if (this.autoplay && !isPlayerView(this.camera.viewMode) &&
        (this.state === FootballState.GOAL_KICK ||
          (!this.possessing && this.pendingPassFrom && this.pendingPassFrom === this.ball.lastTouchId &&
            this.playerById(this.pendingPassFrom)?.isGK))) return null;
    if (!isPlayerView(this.camera.viewMode) || !this.autoplay) {
      this.spectatorFocus=null;
      return this.controlled;
    }
    if (this.possessing) return this.spectatorFocus=this.possessing;
    const previous = this.spectatorFocus;
    const players = this.allPlayers();
    const valid = previous && !previous.sentOff && players.includes(previous);
    // Keep the shooter's view through a shot. On a pass, hand over once to
    // the intended receiver as the ball travels past the midpoint.
    if (valid && this.incomingShot) return previous;
    const receiver = this.passTargetId && players.find(p=>p.id===this.passTargetId && !p.sentOff);
    const gap = (p:Player)=>p.distTo(this.ball.x,this.ball.z);
    if (receiver) {
      if (valid && gap(previous)<=gap(receiver)+1.5) return previous;
      return this.spectatorFocus=receiver;
    }
    let best = valid ? previous : this.controlled;
    let distance = best.sentOff ? Infinity : gap(best);
    for (const p of players) {
      if (p.sentOff) continue;
      const d=gap(p);
      if (d<distance) { best=p; distance=d; }
    }
    if (valid && gap(previous)<distance+3) return previous;
    return this.spectatorFocus=best;
  }

  private playerById(id: string): Player | null {
    return this.allPlayers().find((p) => p.id === id) ?? null;
  }

  /** Leave a pass for one onside teammate without switching the user's player. */
  private leavePass(run: UserReceive, input: InputIntent, dt: number) {
    if (run.handedOff || run.kick || this.offsidePassIds.has(run.receiver.id)) return;
    const p = run.receiver;
    const meet = receiveIsAerialOwned(this.ball, this.incomingAerial)
      ? predictLanding(this.ball) : planReceiveRun(p, this.ball, { through: p === this.throughRunner, frictionMul: this.tuning.ballFrictionMultiplier });
    const distance = p.distTo(meet.x, meet.z);
    const away = (p.x - meet.x) * input.moveX + (p.z - meet.z) * input.moveZ;
    run.awayTime = away > .25 * distance ? run.awayTime + dt : 0;
    if (run.awayTime < .12 || distance < 1.2) return;
    const next = this.teamOf(p).players.filter(mate => mate !== p && !mate.isGK &&
      !mate.sentOff && !mate.sliding && !mate.celebrating && mate.slideRecoverTimer <= 0 &&
      mate.id !== this.pendingPassFrom && !this.offsidePassIds.has(mate.id) &&
      mate.distTo(meet.x, meet.z) < 16)
      .sort((a,b) => a.distTo(meet.x, meet.z) - b.distTo(meet.x, meet.z))[0];
    if (!next) return;
    run.handedOff = true;
    this.passTargetId = next.id;
    this.combination = null;
    this.queuedKick = null;
  }

  /** Commit before the ball arrives. Other players can still intercept it. */
  private tryAerialFinish(intent?:InputIntent):boolean {
    const ball=this.ball;
    if (this.incomingShot || !ball.lastTouchId || !ball.lastTouchSide ||
        (ball.y<.3 && ball.bounceAge>.17 && ball.vy>=0)) return false;
    const team=ball.lastTouchSide==="home" ? this.home : this.away;
    const commandFor=(p:Player) => {
      if (this.autoplay || p!==this.controlled) return undefined;
      if (this.userReceive?.receiver===p) return this.userReceive.contact(this.time);
      if (intent && (intent.shoot || intent.shootHeld || intent.shootPressed)) return intent;
    };
    let striker=team.players.find(p=>p.aerialFinish && !p.aerialFinish.resolved);
    if (!striker) {
      if ((!this.incomingAerial && ball.y<.5 && ball.bounceAge>.17) ||
          (ball.y<.3 && ball.bounceAge>.17) || ball.y>5 || Math.abs(ball.x)<HALF_LENGTH-34) return false;
      const candidates=team.players.filter(p=>p.id!==ball.lastTouchId && !this.offsidePassIds.has(p.id) &&
        p.distTo(ball.x,ball.z)<9 && (!this.passTargetId || p.id===this.passTargetId ||
          this.setPieceDelivery || p.distTo(ball.x,ball.z)<1.2));
      candidates.sort((a,b)=>a.distTo(ball.x,ball.z)-b.distTo(ball.x,ball.z));
      for (const p of candidates) {
        const manual=!this.autoplay && p===this.controlled;
        const command=commandFor(p);
        if (manual && !(command?.shoot || command?.shootHeld || command?.shootPressed)) continue;
        // A deliberate Shoot hold works on keyboard and gamepad as well as touch.
        const allowOverhead=!!command && (command.creativeShot || command.shootHold>=.16);
        const aiSpecial=!manual && p.distTo(p.oppGoalX(),0)<16 && p.attrs.finishing>=72;
        const plan=planFinish(p,ball,this.allPlayers(),manual,allowOverhead,
          this.tuning.ballFrictionMultiplier,this.env.windZ,aiSpecial || !!command?.creativeShot);
        if (!plan) continue;
        const overhead=plan.kind==="overhead";
        const recovery=(overhead ? 1.12-.26*stat01(p.attrs.agility??p.attrs.pace)
          : .47-.12*stat01(p.attrs.balance??p.attrs.strength))+
          plan.setup.strain*(overhead?.26:.16);
        p.aerialFinish={kind:plan.kind,setup:plan.setup,right:plan.right,height:plan.height,time:-plan.lead,
          preparation:plan.lead,recovery,source:ball.lastTouchId,resolved:false,
          runX:p.vx,runZ:p.vz,command:command ? Object.assign(new InputIntent(),command) :
            overhead && aiSpecial ? Object.assign(new InputIntent(),{shoot:true,creativeShot:true,
              shootHold:SHOT_PEAK*(.33+.13*stat01(p.attrs.finishing)),aimX:-Math.sign(this.opponentsOf(p).find(q=>q.isGK)?.z || p.z || 1)*.7,
              independentAim:true}) : undefined};
        p.kickTimer=plan.lead+recovery;
        p.kickDuration=0;
        p.kickSwingRight=plan.right;
        p.vx=p.vz=0;
        p.plant=undefined;
        p.energy.spend(overhead?.026:.009);
        striker=p;
        break;
      }
    }
    const pose=striker?.aerialFinish;
    if (!striker || !pose || pose.time<-.008) return false;
    pose.resolved=true;
    if (pose.time>.065 || pose.source!==ball.lastTouchId || this.offsidePassIds.has(striker.id) ||
        striker.sentOff || striker.sliding || striker.slideRecoverTimer>0 ||
        !meetsSwing(striker,ball,pose) ||
        (pose.kind==="overhead" && !overheadSpace(striker,this.allPlayers()))) return false;
    const live=commandFor(striker);
    const command=live ?? pose.command;
    if ((intent && striker===this.controlled && intent.shootHold>=SHOT_CANCEL) ||
        (command && command.shootHold>=SHOT_CANCEL)) return false;
    if (command?.pass || !this.ballActor.tryClaim("kick",striker.id)) return false;
    const keeper=striker.side==="home" ? this.away.gk() : this.home.gk();
    const aim=command ? finishAim(command,this.invertShotY) :
      {x:-Math.sign(keeper.z || striker.z || 1)*2.2,y:.85};
    const pressure=computePressure(striker,this.opponentsOf(striker)).value;
    const charge=command ? clamp(command.shootHold/SHOT_PEAK,0,1) : .36+.14*stat01(striker.attrs.finishing);
    const shot=finishImpulse(striker,ball,pose,charge,aim.x,aim.y,pressure,keeper.z,command?.firstTimeAge??0);
    const power=this.tuning.shotPowerMultiplier;
    if (command && (command.shootHeld || this.userReceive?.kick?.shootHeld)) this.consumedHold="shoot";
    const provider=this.pendingPassFrom ? this.playerById(this.pendingPassFrom) : null;
    this.assistCandidate=provider && provider!==striker && provider.side===striker.side ? provider.id : null;
    if (this.assistCandidate) this.stats.completedPasses++;
    this.clearOwner();
    this.releaseDelivery();
    this.recordOffsidePhase(striker);
    this.shotTarget=null;
    this.shootCharge=0;
    this.shotKind=pose.kind;
    this.startShot(striker);
    this.incomingAerial=true;
    ball.lastTouchId=striker.id;
    ball.lastTouchSide=striker.side;
    kickBall(ball,shot.vx*power,shot.vz*power,shot.vy,{backspin:pose.kind==="half-volley"?.18:-.06});
    this.stats.shots++;
    if (striker.distTo(striker.oppGoalX(),0)>23) this.stats.longShots++;
    this.events.emit("SHOT",{playerId:striker.id,power:shot.speed*power});
    this.stadium?.crowd.setReaction(striker.side==="home"?"HOME":"AWAY","cheer",.67);
    return true;
  }

  private liveRebound() {
    const b=this.ball;
    return !!b.lastTouchId && (b.parriedBy===b.lastTouchId ||
      (this.blockedShot?.id===b.lastTouchId && this.time-this.blockedShot.time<1.2));
  }

  /** A parry or block can be redirected before a trapping touch. Keep the original
   * contact position, incoming pace and manual shot charge. */
  private tryReboundFinish(p:Player,intent?:InputIntent):boolean {
    const b=this.ball;
    if (!this.liveRebound() || b.lastTouchSide===p.side ||
        this.offsidePassIds.has(p.id) || this.incomingShot || this.passTargetId ||
        (this.state!==FootballState.PLAYING && this.state!==FootballState.AUTOPLAY)) return false;
    const manual=!this.autoplay && p.side===this.userSide;
    if (manual && (p!==this.controlled || !intent?.shoot || intent.tackle || intent.pass ||
        intent.shootHold>=SHOT_CANCEL || this.cancelledShot)) return false;
    if (this.autoplay && (intent?.quickPass || intent?.shootHeld)) return false;
    const opponents=this.opponentsOf(p);
    const keeper=opponents.find(q=>q.isGK && !q.sentOff &&
      (!b.parriedBy || (q.id===b.parriedBy && (q.keeperReset>0 || this.looseAge<1.2))));
    if (!keeper) return false;
    const pressure=computePressure(p,opponents).value;
    const opening=reboundFinish(p,b,this.looseAge,pressure,manual);
    if (!opening || !this.ballActor.tryClaim("kick",p.id)) return false;
    const kick=Object.assign(new InputIntent(),manual ? intent : undefined,{firstTimeAge:0});
    if (!manual) {
      const aim=aiShotAimIntent({shooterX:b.x,shooterZ:b.z,goalX:p.oppGoalX(),
        gkX:keeper.x,gkZ:keeper.z,gkVx:keeper.vx,gkVz:keeper.vz,keeperDown:keeper.keeperGrounded,
        blockers:opponents,facing:p.facing});
      kick.aimX=aim.aimX;
      kick.aimY=aim.aimY;
      // A keeper still on the turf cannot close an empty corner.
      // Roll the return into that opening, lifting only over the body.
      const fraction=(keeper.x-b.x)/(p.oppGoalX()-b.x || 1);
      if (keeper.keeperGrounded && fraction>0 && fraction<1 &&
          Math.abs(b.z+fraction*(aim.aimX*3.15-b.z)-keeper.z)>1.55 &&
          opening.alignment>.72) kick.aimY=-.72;
      kick.independentAim=true;
      kick.shootHold=opening.charge*SHOT_PEAK;
    }
    b.parriedBy=null;
    this.pressure=pressure;
    this.releaseDelivery();
    this.executeShot(p,kick,false,true,manual ? 1 : opening.alignment);
    return true;
  }

  private canRedirect(p:Player) {
    if (this.longPassLanding?.fromZ!==undefined) return true;
    // A square ground pass or a through ball arriving in stride. Do not
    // override manual inputs or take an aerial touch away from the runner.
    return !this.incomingAerial && !this.setPieceDelivery && p.side===this.ball.lastTouchSide &&
      p.id!==this.ball.lastTouchId && p.distTo(p.oppGoalX(),0)<16 &&
      (p===this.throughRunner || Math.abs(this.ball.vz)>3.5);
  }

  private updatePossession(intent?:InputIntent): void {
    // Retain radius > collect radius — prevents take/drop flicker (plan Phase 2).
    const retainRadius = 2.95;
    if (this.possessing && !this.possessing.isGK && this.possessing.distTo(this.ball.x, this.ball.z) > retainRadius) {
      this.makeLoose(this.possessing);
    }
    if (this.possessing) return;
    // Single ball-actor: a kick/header already claimed this frame, or ball still ripping.
    if (this.ballActor.resolved) return;
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    // A driven shot is resolved by contact and the keeper, never by the pass trap.
    if (this.incomingShot && speed >= 6) {
      // Check an attacker crossing the live shot or screening the keeper
      // immediately in front of goal. Passive runners remain free to retreat.
      for (const id of this.offsidePassIds) {
        const p = this.playerById(id);
        if (!p || p.sentOff) continue;
        const keeper = this.opponentsOf(p).find(o => o.isGK && !o.sentOff);
        const contact = this.ball.y < p.height && p.distTo(this.ball.x, this.ball.z) < .36;
        if (contact) { this.awardOffsideFoul(p); return; }
        if (!keeper || keeper.distTo(p.x,p.z) > 2 || this.ball.y > 2.3) continue;
        const dx = this.ball.x - keeper.x, dz = this.ball.z - keeper.z;
        const t = ((p.x-keeper.x)*dx + (p.z-keeper.z)*dz) / (dx*dx+dz*dz || 1);
        if (t > 0 && t < 1 && p.distTo(keeper.x + t*dx, keeper.z + t*dz) < .26) {
          this.awardOffsideFoul(p);
          return;
        }
      }
      return;
    }
    const aerial = isAerialBall(this.ball, this.incomingAerial);
    // Collect must be ≤ retain (stationary was 2.2 > drop 1.85 — caused flicker).
    const collectSpeed = aerial ? 1.85 : speed < 0.85 ? 1.55 : 1.42;
    const offsideTouch = this.offsidePlayerInReceiveRange(collectSpeed, speed);
    if (offsideTouch) {
      this.awardOffsideFoul(offsideTouch);
      return;
    }
    if (this.tryAerialFinish(intent)) return;
    // A first-time clearance needs contact, but no controlled first touch.
    if (!this.incomingShot && !this.passTargetId && this.ball.y < .94 && speed < 19 &&
        this.ball.lastTouchId && this.tryReboundClearance()) return;
    // A receiver who has already set their feet can cushion a driven pass.
    // Keep the ordinary loose-ball speed limit for everyone else.
    const receiver = this.passTargetId ? this.playerById(this.passTargetId) : null;
    // Leave attacking headers inside the scoring area and contested duels intact.
    const openLoft = receiver && receiver.distTo(receiver.oppGoalX(),0)>=14 && this.incomingAerial && !this.incomingShot &&
      !this.longPassLanding?.cross && !this.setPieceDelivery && !this.userReceive?.kick &&
      receiver.side === this.ball.lastTouchSide && receiver.id !== this.ball.lastTouchId &&
      !this.opponentsOf(receiver).some(q => !q.sentOff && q.distTo(receiver.x,receiver.z)<2);
    const contactSpeed = receiver && receiver === this.throughRunner
      ? Math.hypot(this.ball.vx - receiver.vx, this.ball.vz - receiver.vz) : speed;
    // Leave contested deliveries and explicit first-time commands to the duel/strike paths.
    if (receiver) {
      const prior=receiver.bodyRead;
      receiver.bodyRead=undefined;
      // Keep the forehead available on a reachable scoring cross. Once
      // the ball drops below the heading window a cushion is still legal.
      const attackHeader=(this.autoplay || receiver.side!==this.userSide) &&
        (this.longPassLanding?.cross || this.setPieceDelivery?.kind==="CORNER") &&
        this.incomingAerial && this.ball.y>=1.55 && receiver.headerCooldown<=.05 &&
        receiver.distTo(receiver.oppGoalX(),0)<14;
      const read=!attackHeader && !this.incomingShot && !this.userReceive?.kick && !this.offsidePassIds.has(receiver.id) &&
        this.ball.lastTouchSide===receiver.side && this.ball.lastTouchId!==receiver.id &&
        readBodyPass(receiver,this.ball,this.tuning.ballFrictionMultiplier,this.env.windZ);
      if (read && !this.opponentsOf(receiver).some(q=>!q.sentOff &&
          (q.distTo(receiver.x,receiver.z)<1.65 || q.distTo(this.ball.x,this.ball.z)<1.2))) {
        const since=bodyReadSince(prior,read,this.time);
        const manual=!this.autoplay && receiver===this.controlled;
        const lane=manual ? intent && {x:intent.moveX,z:intent.moveZ} : receiver.reception;
        if (read.lead>0) receiver.bodyRead={...read,since,turn:bodyTurn(receiver,read,lane)};
        else if (this.ballActor.tryClaim("collect",receiver.id)) {
          const pressure=computePressure(receiver,this.opponentsOf(receiver)).value;
          this.takePossession(receiver,true,false,cushionPass(receiver,this.ball,read,this.time-since,pressure,lane));
          this.incomingAerial=false;
          return;
        }
      }
    }
    // A set receiver can take pace off a driven diagonal, but not a blind
    // ball through the back of the legs or a pass outside the boot's reach.
    const cushion = openLoft && receiver && this.ball.y <= .72 && receiver.jumpTimer<=0 &&
      !receiver.prone && receiver.getUpTimer<=0 && receiver.slideRecoverTimer<=0 &&
      receiver.distTo(this.ball.x,this.ball.z)<.94 &&
      receiveApproachAlignment(receiver.facing,this.ball.vx,this.ball.vz)>.72 &&
      Math.hypot(this.ball.vx-receiver.vx,this.ball.vz-receiver.vz) <
        13 + 5*stat01(receiver.attrs.control) + 2*stat01(receiver.attrs.balance??receiver.attrs.strength);
    const firstTimeBall=receiver && this.canRedirect(receiver) && !this.incomingShot &&
      !this.setPieceDelivery && this.ball.lastTouchSide===receiver.side &&
      (this.autoplay || receiver.side!==this.userSide) && this.ball.y<=.67 &&
      (this.state===FootballState.PLAYING || this.state===FootballState.AUTOPLAY);
    const prepared = receiver && !receiver.isGK && !receiver.sentOff && !receiver.sliding &&
      !this.incomingShot && receiver.kickTimer<=0 && receiver.ballControlLockout<=0 &&
      this.ball.y<1.05 && receiver.distTo(this.ball.x,this.ball.z)<1.1 &&
      (cushion || contactSpeed < (this.userReceive?.kick && this.ball.y <= .85 ? 18 : 10.2 + 5*stat01(receiver.attrs.control)));
    // A low cross is playable before it slows enough to trap. The normal
    // contest still gives an intervening defender first refusal.
    let serviceWinner:Player|null|undefined;
    if (firstTimeBall && receiver && !this.offsidePassIds.has(receiver.id) &&
        receiver.distTo(this.ball.x,this.ball.z)<1.08 && !this.ball.ownerId) {
      const rivals=this.opponentsOf(receiver);
      const post=redirectChance(receiver,this.ball,rivals);
      if (post!==undefined && (serviceWinner=this.contestForBall())===receiver &&
          this.ballActor.tryClaim("kick",receiver.id)) {
        const kick=Object.assign(new InputIntent(),{firstTimeAge:0,independentAim:true,
          aimX:post/3.15,aimY:-.58,shootHold:SHOT_PEAK*clamp(
            .32+.012*receiver.distTo(receiver.oppGoalX(),0)-.005*contactSpeed,.25,SHOT_LIMIT)});
        this.pressure=computePressure(receiver,rivals).value;
        this.stats.completedPasses++;
        this.figures.resolve();
        this.releaseDelivery();
        this.executeShot(receiver,kick,false,true);
        return;
      }
    }
    const tooFastToTrap = this.ballActor.ballBusy(this.ball, this.ball.ownerId) && !prepared;
    if (aerial && !this.incomingShot && this.ball.y>1.55) {
      for (const p of this.allPlayers()) {
        if (openLoft && p === receiver) continue;
        if (!p.bodyRead && !this.offsidePassIds.has(p.id) && !(this.throwInOpen && this.throwInTakerId===p.id))
          anticipateHeader(p,this.ball);
      }
    }
    const headerWindow = aerial && this.incomingAerial && !this.incomingShot &&
      this.ball.vy < 0 && this.ball.y >= 1.35 && this.ball.y <= 2.65;
    // A fast spill can be struck even when it cannot be trapped. Resolve
    // the contest once so a failed attempt does not reroll the duel.
    const spill=!aerial && this.liveRebound() &&
      !this.incomingShot && !this.passTargetId && this.ball.y<=.68 && speed<15;
    const winner=spill ? this.contestForBall() : null;
    if (winner && this.tryReboundFinish(winner,intent)) return;
    if (tooFastToTrap && !headerWindow) return;
    const holdForControl = openLoft && this.ball.y >= 1.35 && receiver.jumpTimer <= 0;
    const challengers = this.aerialChallengers(holdForControl ? receiver : null);
    if (tooFastToTrap && !challengers.length) return;
    const duel =
      aerial && challengers.length
        ? resolveAerialDuel(
            challengers,
            this.ball,
            Math.random,
            this.tuning.headerContestUpsetMultiplier,
            this.tuning.headerTimingMultiplier,
          )
        : null;
    const contest = aerial ? duel?.winner : spill ? winner : serviceWinner===undefined ? this.contestForBall() : serviceWinner;
    if (!contest) return;
    if (!aerial || speed < 22 + (contest.attrs.jumping ?? contest.attrs.heading ?? 50) * .06) {
      const wasAerial = aerial || this.incomingAerial;
      const contested = !!duel?.contested || this.opponentsOf(contest).some(o =>
        !o.sentOff && !o.sliding && !o.slideRecoverTimer && o.distTo(contest.x,contest.z)<1.35);
      if (
        wasAerial &&
        !contest.isGK &&
        ((this.ball.y>=1.45 && this.userReceive?.receiver===contest && !!this.userReceive.kick &&
          !this.autoplay && this.controlled===contest && contest.id===this.passTargetId) || shouldHeaderContest({
          ballY: this.ball.y,
          ballVy: this.ball.vy,
          ballSpeed: speed,
          contested,
          heading: stat01(contest.attrs.heading ?? contest.attrs.finishing),
          control: stat01(contest.attrs.control),
          incomingAerial: this.incomingAerial,
          headerCooldown: contest.headerCooldown,
        })) &&
        this.ballActor.tryClaim("header", contest.id) &&
        this.tryAerialRedirect(contest, contested, duel?.opponent)
      ) {
        this.setPieceDelivery = null;
        this.incomingAerial = !!this.passTargetId;
        return;
      }
      if (tooFastToTrap || (speed>10.2 && contest!==receiver)) return;
      if (!this.ballActor.tryClaim(contest.isGK ? "gk_claim" : "collect", contest.id)) return;
      const looseStep = !wasAerial && !receiver && !this.longPassLanding && !this.incomingShot &&
        !!this.ball.lastTouchId && this.ball.y<=.72 && speed>.85;
      const atFeet = contest === receiver && this.ball.y <= .72 && !this.incomingShot;
      this.takePossession(contest, wasAerial && !atFeet,false,undefined,looseStep,intent);
      this.incomingAerial = false;
    }
  }

  private tryReboundClearance(): boolean {
    const b = this.ball;
    const last = this.playerById(b.lastTouchId ?? "");
    if (!last || Math.abs(b.z)>15) return false;
    // Also clear loose opposition touches inside the six-yard area. Never
    // override a planned delivery or an uncontested keeper distribution.
    const parry = last.isGK && last.keeperReset > 0;
    const blocked = !last.isGK && this.liveRebound();
    const keeper = parry || blocked ? this.teamOf(last).gk() : (last.side==="home" ? this.away : this.home).gk();
    if (Math.abs(b.x-keeper.ownGoalX()) > (parry || blocked ? 16 : 5.5) ||
        (!parry && (last.isGK || this.longPassLanding || this.incomingAerial || this.passTargetId || Math.abs(b.z)>9))) return false;
    const threats = this.opponentsOf(keeper).filter(p => !p.sentOff && !p.isGK &&
      !this.offsidePassIds.has(p.id) && p.distTo(b.x,b.z) < 4.6);
    const emergency=Math.abs(b.x-keeper.ownGoalX())<=5.5 && !!goalThreat(b,keeper.ownGoalX(),keeper.attackSign);
    if (!threats.length && !emergency) return false;
    const defender = this.allPlayers().filter(p => p.side === keeper.side && !p.isGK && !p.sentOff &&
      !p.prone && !p.getUpTimer && !p.pokeTimer && !p.jumpTimer &&
      !p.sliding && p.slideRecoverTimer <= 0 && p.kickTimer <= 0 && p.ballControlLockout <= 0 &&
      (this.autoplay || p !== this.controlled) &&
      p.distTo(b.x,b.z)<1.1)
      .map(p=>{
        const gap=p.distTo(b.x,b.z);
        const read=looseBallRead(p,b,this.looseAge);
        const step=challengeStep(p,b);
        // A planted boot can jab a close spill. Reaching further requires
        // sight of the ball and time to turn onto the supporting leg.
        const extension=clamp((this.looseAge-.04)/(.23-.1*step.skill),0,1);
        const reach=.42+extension*(.03+.24*stat01(p.attrs.defending)+.21*step.ready+.2*read.ready);
        return {p,gap,reach,delay:read.delay,cost:gap+.25*step.strain+.32*read.delay};
      })
      .filter(c=>c.gap<=c.reach && (c.delay<=0 || c.gap<.42))
      .sort((a,c)=>a.cost-c.cost)[0]?.p;
    if (!defender || threats.some(p => p.distTo(b.x,b.z) + .12 < defender.distTo(b.x,b.z)) ||
        !this.ballActor.tryClaim("kick",defender.id)) return false;
    const pressure = 1-Math.min(4.6,...threats.map(p=>p.distTo(b.x,b.z)))/4.6;
    this.clearWide(defender,pressure);
    return true;
  }

  private clearWide(defender:Player,pressure:number): void {
    const b=this.ball;
    const wide = Math.sign(b.z || b.vz || defender.z || 1);
    this.releaseDelivery();
    this.recordOffsidePhase(defender);
    // If the nearest flank is blocked, lift the clearance up the channel.
    // Both paths take the ball away from the goal and never across its face.
    const lane = (forward:number,out:number) => passingLaneQuality(defender,
      b.x+defender.attackSign*forward,b.z+wide*out,this.opponentsOf(defender),.4);
    const flank = lane(6,10);
    const channel = flank < .45 && lane(12,4)>flank+.2;
    const {setup,quality} = clearanceContact(defender,b,defender.attackSign*(channel?12:6),
      wide*(channel?4:10),pressure);
    defender.strike(.33*setup.recovery,"loft",.62+.38*quality,setup);
    defender.ballControlLockout = .18;
    kickBall(b,defender.attackSign*(channel ? 16.2+9*quality : 5+12*quality),
      wide*(channel ? 5+4*quality : 16.2+6*quality), (flank<.45 ? 5 : 3)+5*quality);
    b.lastTouchId = defender.id;
    b.lastTouchSide = defender.side;
    b.parriedBy=null;
    b.reboundOwnerId=null;
    this.assistCandidate = this.lastPassFrom = null;
    this.recentPassIds = [];
  }

  /** Players currently able to challenge an aerial ball. */
  private aerialChallengers(waiting: Player | null = null): Player[] {
    if (!isAerialBall(this.ball, this.incomingAerial)) return [];
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vz);
    const near: Player[] = [];
    for (const p of this.allPlayers()) {
      if (p === waiting || p.kickTimer > 0 || p.sentOff || p.isGK) continue;
      if (this.offsidePassIds.has(p.id)) continue;
      if (this.throwInOpen && this.throwInTakerId && p.id === this.throwInTakerId) continue;
      if (!p.bodyRead && canMeetAerial(p,this.ball,ballSpeed)) near.push(p);
    }
    return near;
  }

  private contestForBall(): Player | null {
    const aerial = isAerialBall(this.ball, this.incomingAerial);
    const spill = !aerial && !this.passTargetId && !this.longPassLanding && !this.incomingShot &&
      !this.incomingAerial && !!this.ball.lastTouchId;
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vz);
    const freshSpill = spill && this.looseAge<1.2 && this.liveRebound();
    const near: Player[] = [];
    for (const p of this.allPlayers()) {
      if (p.bodyRead || p.sentOff || p.kickTimer > 0 || p.sliding || p.slideRecoverTimer > .18 || p.isGK) continue;
      if (this.offsidePassIds.has(p.id)) continue;
      // Throw-in taker must not reclaim until someone else has touched the ball.
      if (this.throwInOpen && this.throwInTakerId && p.id === this.throwInTakerId) continue;
      const runningOn = p === this.throughRunner && p.id === this.passTargetId;
      // Let the ball pass the trailing foot before collecting or striking.
      if (runningOn && (this.ball.x - p.x) * p.attackSign < .12 &&
          (this.ball.vx - p.vx) * p.attackSign > 1 && this.ball.y <= .85) continue;
      if (aerial) {
        if (!p.bodyRead && canMeetAerial(p,this.ball,ballSpeed)) near.push(p);
      } else {
        // Filter before ranking so an unreachable winner cannot veto a valid pickup.
        if (p.ballControlLockout > 0 || p.prone || p.getUpTimer>0) continue;
        if (spill && (ballSpeed>.85 || freshSpill)) {
          const d=p.distTo(this.ball.x,this.ball.z);
          if (d>=1.2 || d>=looseBallRead(p,this.ball,this.looseAge).reach) continue;
        }
        const height = p.height || 1.82;
        const designated = p.id === this.passTargetId;
        // The ground contest must not grant a second, longer reach on a moving pass.
        if (this.passTargetId && this.ball.lastTouchSide!==p.side && ballSpeed>=6 &&
            p.distTo(this.ball.x,this.ball.z)>=interceptionReach(p,this.ball,ballSpeed)) continue;
        const meetService=designated && this.canRedirect(p) &&
          (this.autoplay || p.side!==this.userSide) && this.ball.y<=.67 && ballSpeed>3 &&
          (this.ball.x-p.x)*this.ball.vx+(this.ball.z-p.z)*this.ball.vz<0;
        const meetSpill=freshSpill && p.side!==this.ball.lastTouchSide &&
          (this.autoplay || p.side!==this.userSide) && this.ball.y<=.68 && ballSpeed>2 &&
          p.distTo(p.oppGoalX(),0)<11 && (this.ball.x-p.x)*(this.ball.vx-p.vx)+
          (this.ball.z-p.z)*(this.ball.vz-p.vz)<0;
        const reach = meetService || meetSpill ? redirectReach(p)
          : designated && this.userReceive?.kick && this.ball.y <= .85
          ? 1.08 : (ballSpeed < .85 ? 1.55 : 1.42) *
          (designated ? 1.28 : .94 + Math.min(.14, (height - 1.7) * .35));
        const trapPace=(designated ? 13.5 : 10) + p.attrs.control*.06;
        // A prepared redirect only needs a deflection. The normal trap
        // limit still applies if there is no shot or the lane is blocked.
        const pace=meetService && ballSpeed>=trapPace && ballSpeed<=redirectPace(p) &&
          redirectChance(p,this.ball,this.opponentsOf(p))!==undefined ? redirectPace(p) : trapPace;
        if (p.distTo(this.ball.x, this.ball.z) < reach &&
            (runningOn ? Math.hypot(this.ball.vx - p.vx, this.ball.vz - p.vz) : ballSpeed) <= pace &&
            this.ball.y < Math.min(1.72, .55 + height * .55)) near.push(p);
      }
    }
    if (near.length === 0) return null;
    if (aerial) {
      if (near.length === 1) return near[0]!;
      near.sort(
        (a, b) =>
          aerialContestScore(b, this.ball.x, this.ball.z, this.ball) -
          aerialContestScore(a, this.ball.x, this.ball.z, this.ball),
      );
      return near[0]!;
    }
    const duel = resolveGroundDuel(near, this.ball, Math.random, this.tuning.groundContestUpsetMultiplier, {
      // Prefer the side that just played the ball so passes aren't instantly flipped.
      favorSide: this.ball.lastTouchSide === "home" || this.ball.lastTouchSide === "away" ? this.ball.lastTouchSide : null,
      looseAge: spill ? this.looseAge : undefined,
      favorBonus: this.passTargetId || this.longPassLanding ? 0.55 : 0,
      // GK / restart outlets (often LB/RB) must win the claim vs rushing attackers.
      favorPlayerId: this.passTargetId,
      favorPlayerBonus: this.passTargetId ? 1.55 : 0,
    });
    if (!duel) return null;
    // Only the beaten challenger needs time to regain balance.
    if (duel.loser) duel.loser.ballControlLockout = Math.max(duel.loser.ballControlLockout, .18);
    return duel.winner;
  }

  /**
   * Contested aerials: attackers flick / nod on; defenders clear.
   * Returns true when the ball was redirected without taking possession.
   */
  private tryAerialRedirect(winner: Player, contested = false, opponent?:Player): boolean {
    if (winner.isGK || this.ball.y < 1.28) return false;
    const head = stat01(winner.attrs.heading ?? winner.attrs.finishing);
    const distGoal = winner.distTo(winner.oppGoalX(), 0);
    const ownHalf = (winner.x - winner.ownGoalX()) * winner.attackSign < HALF_LENGTH;
    const duel = contested;
    const run = this.userReceive;
    const command = !this.autoplay && winner===this.controlled && run?.receiver===winner &&
      winner.id===this.passTargetId ? run.contact(this.time) : undefined;
    // Redirect from the current stance, without restarting the jump clock.
    const redirect = (kind: HeaderKind, x:number, z:number) => {
      if (opponent) {
        winner.headerBrace=headerLeverage(winner,opponent,this.ball).brace;
        opponent.headerBrace=headerLeverage(opponent,winner,this.ball).brace;
      }
      const kick = headerKickVector(winner,kind,x,z,this.ball,duel);
      if (command) {
        if (run?.kick?.shootHeld) this.consumedHold="shoot";
        else if (run?.kick?.passHeld) this.consumedHold="pass";
        const alignment=bodyAlignment(winner.facing,x-winner.x,z-winner.z);
        const accuracy=firstTimeAccuracy(command.firstTimeAge,alignment);
        kick.error+=3*(1-accuracy);
        if (command.shoot) {
          const charge=clamp(command.shootHold/SHOT_PEAK,0,1);
          kick.power*=.78+.44*charge;
          kick.lift+=Math.max(0,charge-.5)*5;
          kick.error+=Math.max(0,charge-.5)*6;
        }
      }
      winner.headerKind = kind;
      winner.headerTurn = kick.turn;
      winner.headerFollow = .24;
      return kick;
    };

    if (command?.pass) {
      const dir=this.aimDir(command,winner);
      const flick=command.through || command.passHold>.55 || command.loftedPass;
      const target=choosePassTarget(winner,this.teamOf(winner).players,this.opponentsOf(winner),
        this.ball,dir.x,dir.z,"short",{preferOpen:true});
      const distance=flick ? 14 : 8;
      const mate=target && winner.distTo(target.x,target.z)<distance*1.6 ? target : null;
      const kick=redirect(flick ? "flick" : "nod",mate?.x ?? winner.x+distance*dir.x,
        mate?.z ?? winner.z+distance*dir.z);
      this.recordOffsidePhase(winner);
      headerKick(this.ball,kick.vx,kick.vz,{power:kick.power,lift:kick.lift,scatter:kick.error});
      if (this.pendingPassFrom && this.pendingPassFrom!==winner.id) this.stats.completedPasses++;
      this.clearOwner();
      this.clearAftertouch();
      this.stats.passes++;
      this.figures[winner.side].passes++;
      this.pendingPassFrom=winner.id;
      this.assistCandidate=winner.id;
      this.passTargetId=mate?.id ?? null;
      this.ball.lastTouchId=winner.id;
      this.ball.lastTouchSide=winner.side;
      winner.headerCooldown=1.45;
      winner.kickTimer=.28;
      return true;
    }
    if (command?.shoot || (!ownHalf && distGoal < 14 && Math.abs(winner.z) < 11 && (head > 0.48 || duel))) {
      const goalX = winner.oppGoalX();
      const keeper=this.opponentsOf(winner).find(o=>o.isGK && !o.sentOff);
      const service=(this.longPassLanding?.cross || this.setPieceDelivery?.kind==="CORNER") &&
        keeper && (this.autoplay || winner.side!==this.userSide);
      // A well timed header can redirect the pace of the cross across
      // a moving keeper. A rushed contact favours a larger target.
      const read=stat01(winner.attrs.composure)*head;
      const projected=keeper ? keeper.z+(.09+.19*read)*keeper.vz : 0;
      const square=bodyAlignment(winner.facing,goalX-winner.x,-winner.z);
      const strain=service && !command ? clamp(.45*(1-square)+.32*Number(contested)+
        .25*clamp((distGoal-6)/8,0,1)+.2*(1-read),0,1) : 0;
      const aimZ = command ? finishAim(command,this.invertShotY).x : service
        ? -Math.sign(Math.abs(projected)>.4 ? projected : winner.z || 1)*(1.45+head+.48*read)*(1-.32*strain)
        : clamp(winner.z * 0.35 + (Math.random() - 0.5) * (2.8 - head * 1.6), -GOAL_WIDTH / 2 + 0.4, GOAL_WIDTH / 2 - 0.4);
      const kick = redirect("goal", goalX, aimZ);
      this.recordOffsidePhase(winner);
      headerKick(this.ball, kick.vx, kick.vz, {
        power: kick.power * (0.9 + head * 0.2)*(1-.16*strain),
        lift: kick.lift,
        scatter: (1 - head) * 2.2 + .8*strain + kick.error*(service && !command && !contested ? 1-.28*read : 1),
      });
      this.clearOwner();
      winner.headerCooldown = Math.max(winner.headerCooldown, 1.65);
      winner.kickTimer = 0.3;
      this.ball.lastTouchId = winner.id;
      this.ball.lastTouchSide = winner.side;
      // The header ends the delivery. Keep the provider for goal attribution,
      // and never let the crosser steer the redirected ball.
      const provider = this.pendingPassFrom ? this.playerById(this.pendingPassFrom) : null;
      this.assistCandidate = provider?.side === winner.side && provider !== winner ? provider.id : null;
      if (this.assistCandidate) this.stats.completedPasses += 1;
      this.pendingPassFrom = null;
      this.clearAftertouch();
      this.shotKind = "header";
      this.startShot(winner);
      this.incomingAerial = true;
      this.ballState = "loose";
      this.stats.shots += 1;
      this.events.emit("SHOT", { playerId: winner.id, power: kick.power });
      return true;
    }

    // Attacking flick-on toward a runner ahead of the ball.
    if (!ownHalf || distGoal < 40) {
      const flick = pickAerialFlickTarget(winner, this.teamOf(winner).players, this.ball.x, this.ball.z);
      if (flick && (duel || head > 0.48 || this.incomingAerial) && distGoal > 8) {
        const kick = redirect("flick", flick.x, flick.z * 0.55 + this.ball.z * 0.45);
        this.recordOffsidePhase(winner);
        headerKick(this.ball, kick.vx, kick.vz, {
          power: kick.power * (0.85 + head * 0.25),
          lift: kick.lift,
          scatter: (1 - head) * 2.6 + kick.error,
        });
        this.clearOwner();
        winner.headerCooldown = Math.max(winner.headerCooldown, 1.55);
        winner.kickTimer = 0.3;
        this.ball.lastTouchId = winner.id;
        this.ball.lastTouchSide = winner.side;
        this.figures[winner.side].passes++;
        this.pendingPassFrom = winner.id;
        this.assistCandidate = winner.id;
        this.passTargetId = flick.id;
        this.longPassLanding = { x: flick.x, z: flick.z };
        this.incomingAerial = true;
        this.ballState = "loose";
        return true;
      }
      // Soft nod into space when no flick runner — keep the ball alive aerially.
      if (duel || this.incomingAerial) {
        const nodX = winner.x + winner.attackSign * (6 + head * 4);
        const nodZ = winner.z * 0.6;
        const kick = redirect("nod", nodX, nodZ);
        this.recordOffsidePhase(winner);
        headerKick(this.ball, kick.vx, kick.vz, {
          power: kick.power,
          lift: kick.lift,
          scatter: (1 - head) * 2.0 + kick.error,
        });
        this.clearOwner();
        this.releaseDelivery();
        winner.headerCooldown = Math.max(winner.headerCooldown, 1.45);
        winner.kickTimer = 0.28;
        this.ball.lastTouchId = winner.id;
        this.ball.lastTouchSide = winner.side;
        this.figures[winner.side].passes++;
        this.pendingPassFrom = winner.id;
        this.ballState = "loose";
        return true;
      }
    }

    // A free defender meeting their own keeper's outlet can cushion it
    // at first contact, including a high bounce escaping towards touch.
    if (!duel && ownHalf && winner.id===this.passTargetId &&
        this.ball.lastTouchId===this.teamOf(winner).gk().id) {
      const inside=-clamp(winner.z/20,-1,1);
      const kick=redirect("nod",winner.x+winner.attackSign,winner.z+inside);
      headerKick(this.ball,winner.attackSign,inside,{
        power:1.4+1.5*(1-head),lift:-1.2,scatter:kick.error*.12,
      });
      winner.headerCooldown=.65;
      this.ball.lastTouchId=winner.id;
      this.ball.lastTouchSide=winner.side;
      this.longPassLanding=null;
      return true;
    }
    // Defensive headed clearance when contested / high in our half.
    if (ownHalf && (duel || this.ball.y > 1.7) && !isStriker(winner)) {
      const away = winner.attackSign;
      const side = Math.sign(this.ball.z || (Math.random() - 0.5)) || 1;
      const aimX = winner.x + away * (18 + head * 10);
      const aimZ = winner.z + side * (8 + Math.random() * 6);
      const kick = redirect("clear", aimX, aimZ);
      this.recordOffsidePhase(winner);
      headerKick(this.ball, kick.vx, kick.vz, {
        power: kick.power,
        lift: kick.lift,
        scatter: (1 - head) * 2.4 + kick.error,
      });
      this.clearOwner();
      this.releaseDelivery();
      winner.headerCooldown = Math.max(winner.headerCooldown, 1.55);
      winner.kickTimer = 0.34;
      this.ball.lastTouchId = winner.id;
      this.ball.lastTouchSide = winner.side;
      this.pendingPassFrom = null;
      this.ballState = "loose";
      return true;
    }
    return false;
  }

  private clearOwner(): void {
    this.ball.reboundOwnerId = null;
    if (this.possessing) {
      this.possessing.wingMove=undefined;
      this.possessing.skillMove=undefined;
      this.possessing.skillStick=undefined;
      this.possessing.skillCooldown=0;
      this.possessing.runningTouch = false;
      this.possessing.kickPreparation=undefined;
      this.possessing.challenge = null;
    }
    this.regainFrom = null;
    this.combination = null;
    this.feintBy = null;
    if (this.possessing && this.possessionTime > 0.05) this.stats.possessionDurations.push(this.possessionTime);
    if (this.charging) {
      this.charging.windUp = this.shootCharge = 0;
      this.cancelledShot = true;
      this.charging = null;
      this.shotTarget = null;
    }
    if (this.possessing) {
      this.possessing.hasBall = this.possessing.keeperAtFeet = false;
      this.possessing.distribution=undefined;
      this.possessing.keeperCarry=undefined;
      this.possessing.counterRunnerId=undefined;
    }
    for (const p of this.allPlayers()) {
      p.hasBall = false;
      p.bodyRead=p.bodyTouch=undefined;
      p.receiveStep = undefined;
      p.reception = null;
      p.pocket = undefined;
      p.switchTarget = undefined;
    }
    this.possessing = null;
    this.ball.ownerId = null;
    this.ballState = "loose";
    this.userReceive = undefined;
    this.throughRunner = null;
    // Drop stale flight parking so TeamAI can chase the live ball again.
    this.longPassLanding = null;
    this.passTargetId = null;
  }

  private clearAftertouch(): void {
    this.aftertouch = null;
  }

  /** Stick bends a live kick mid-flight — never resets the base kick velocity. */
  private applyAftertouchWindow(intent: InputIntent, dt: number): void {
    if (!this.aftertouch) return;
    if (this.possessing || this.ball.ownerId) {
      this.clearAftertouch();
      return;
    }
    if (isRestartState(this.state) && this.practice !== "spot") {
      this.clearAftertouch();
      return;
    }
    // Prefer aim stick; fall back to move (same as SWOS joystick after release).
    const stickX = Math.abs(intent.aimX) + Math.abs(intent.aimY) > 0.14 ? intent.aimX : intent.moveX;
    const stickZ = Math.abs(intent.aimX) + Math.abs(intent.aimY) > 0.14 ? intent.aimY : intent.moveZ;
    const state = this.aftertouch;
    // Steering the receiver must not bend the incoming pass away from them.
    const ignore = (state.rightStickOnly || this.userReceive?.manual) && !intent.independentAim;
    const result = stepAftertouch(this.ball, state, ignore ? 0 : stickX, ignore ? 0 : stickZ, dt);
    this.aftertouch = result.state;
  }

  private makeLoose(from?: Player): void {
    if (from) from.hasBall = false;
    this.clearOwner();
    this.stats.looseBalls += 1;
    this.longPassLanding = null;
  }

  private takePossession(player: Player, aerial = false, caught = false, body?: BodyTouch, looseStep=false, intent?: InputIntent): void {
    this.blockedShot=undefined;
    if(player.isGK && caught){
      if(this.incomingShot || this.attempt?.parried) this.finishAttempt(true);
      const diff=this.homeScore-this.awayScore;
      // Use the instant of the catch to vary short matches without consuming
      // a random draw from the shot or passing simulation.
      this.catches++;
      this.carryStyle=(this.catches+Math.floor(this.clock.elapsed))%3;
      this.holdUntil=regroupTime(player,this.teamOf(player).players,HALF_LENGTH,player.side==="home"?diff:-diff,
        this.clock.elapsed/this.clock.duration,(this.catches*.61803398875+this.clock.elapsed*.137)%1);
    } else this.holdUntil=0;
    const parried=this.attempt?.parried && player.side!==this.attempt.shooter.side;
    const saveBy=this.ball.parriedBy && this.playerById(this.ball.parriedBy);
    const wonRebound=saveBy && saveBy.side!==player.side && !player.isGK && !caught;
    this.ball.parriedBy = null;
    player.runningTouch = false;
    this.incomingShot = false;
    const fromThrow = this.throwInOpen;
    const intendedReceiver = this.passTargetId===player.id;
    const fromId = this.pendingPassFrom;
    const from = fromId ? this.playerById(fromId) : null;
    if (this.throwInOpen && this.throwInTakerId && player.id === this.throwInTakerId) {
      this.awardThrowInRetouchFoul(player);
      return;
    }
    if (this.throwInOpen && player.id !== this.throwInTakerId) {
      this.throwInOpen = false;
      this.throwInTakerId = null;
    }
    // Any touch by a player flagged offside at the pass is interference.
    if (this.offsidePassIds.has(player.id)) {
      this.awardOffsideFoul(player);
      return;
    }
    if (this.offsidePassIds.size) this.clearOffsidePhase();
    const prev = this.possessing;
    const lastCarrier = prev ?? this.playerById(this.ball.lastTouchId ?? "");
    if ((prev && prev.side !== player.side) || (from && from.side !== player.side) || caught) {
      this.lastPassFrom = null;
      this.recentPassIds = [];
      this.assistCandidate = null;
    }
    const groundPass = from && from !== player && from.side === player.side &&
      !aerial && !caught && this.ball.y <= .72 && !player.isGK;
    const prepared = (groundPass || body) && player.id === this.passTargetId ? player.reception : null;
    const run = this.userReceive;
    const firstTime = run?.receiver === player && run.kick && !caught && !this.autoplay &&
      player === this.controlled && player.id === this.passTargetId && from?.side === player.side &&
      this.ball.y <= .85 && player.distTo(this.ball.x, this.ball.z) <= 1.1 && player.kickTimer <= 0 &&
      this.state === FootballState.PLAYING ? run.contact(this.time) : undefined;
    const pressure = computePressure(player, this.opponentsOf(player)).value;
    const lane = !this.autoplay && player===this.controlled && intent
      ? {x:intent.moveX,z:intent.moveZ} : prepared;
    const live = this.state === FootballState.PLAYING || this.state === FootballState.AUTOPLAY;
    const step = !firstTime && !body && (looseStep || (groundPass && live))
      ? receivingStep(player, this.ball, pressure, lane, undefined, receivingPressure(player,this.opponentsOf(player))) : undefined;
    const play = this.combination;
    this.idleHoldT = 0;
    this.clearOwner();
    this.clearAftertouch();
    this.indirectTaker = null;
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    const style = (player.side === "home" ? this.homePlayStyle : this.awayPlayStyle) ?? undefined;
    const approach = receiveApproachAlignment(player.facing, this.ball.vx, this.ball.vz);
    // A first-time kick uses the live contact point and hips, before any trap or dribble.
    if (body) {
      player.bodyTouch=body;
      player.firstTouchTimer=body.duration+.12+.19*(1-body.quality);
      player.dribbleFoot=body.right ? -1 : 1;
      player.touchTimer=0;
      this.ball.spinX=this.ball.spinY=0;
    } else if (firstTime) {
      player.firstTouchTimer = 0;
      this.contactKick = firstTime;
      this.pressure = pressure;
      if (run?.kick?.shootHeld) this.consumedHold = "shoot";
      else if (run?.kick?.passHeld) this.consumedHold = "pass";
    } else if (!caught && !isRestartState(this.state) && (speed > 2.2 || aerial || this.ball.y > 0.72 || pressure > 0.42)) {
      const touch = settleFirstTouch(this.ball, {
        control: player.attrs.control,
        strength: player.attrs.strength,
        pressure,
        energy: player.energy.value,
        aerial: aerial || this.ball.y > 1.4,
        errorMul: this.tuningForSide(player.side).firstTouchErrorMultiplier,
        facing: player.facing,
        approachAlignment: Math.max(approach,step?.stride ?? 0),
        groundStep: step,
        receivePatience: style?.receivePatience,
      });
      player.firstTouchTimer = touch.firstTouchTimer;
      if (touch.lost) {
        this.releaseDelivery();
        this.ball.lastTouchId = player.id;
        this.ball.lastTouchSide = player.side;
        this.ballState = "loose";
        this.stats.looseBalls += 1;
        player.ballControlLockout = Math.max(player.ballControlLockout, 0.28);
        return;
      }
    } else {
      // Soft receive still needs a short plant before the next kick.
      player.firstTouchTimer = Math.max(
        player.firstTouchTimer,
        (0.08 + (1 - stat01(player.attrs.control)) * 0.1) * (0.85 + (style?.receivePatience ?? 0.45) * 0.35),
      );
    }
    if (play && play.receiver === player && play.runner === from && !aerial && !caught) {
      play.cleanArrival = !!groundPass && !body && speed>2 && speed<17 && this.ball.y<.46 &&
        player.distTo(this.ball.x,this.ball.z)<1 && bodyAlignment(player.facing,-this.ball.vx,-this.ball.vz)>.38;
      this.combination = play;
      this.pressure = pressure;
    }
    this.aiAct = 0;
    if (step) {
      player.firstTouchTimer *= step.durationScale;
      player.receiveStep = { ...step, duration: player.firstTouchTimer };
      player.dribbleFoot = -step.foot;
      player.touchTimer = 0;
    }
    if (prepared && this.time <= prepared.nextScan + .08) {
      player.reception = prepared;
      player.touchTimer = 0;
    }
    if (lastCarrier && lastCarrier.side!==player.side && !lastCarrier.isGK && !player.isGK &&
        !isRestartState(this.state) && lastCarrier.distTo(player.x,player.z)<3.2) {
      this.regainFrom = lastCarrier;
    }
    if(parried) this.finishAttempt(true);
    this.attempt=undefined;
    this.possessing = player;
    player.touchAge = Infinity;
    player.hasBall = true;
    player.ballControlLockout = 0;
    this.ball.ownerId = player.id;
    if (wonRebound) this.ball.reboundOwnerId = player.id;
    this.ball.lastTouchId = player.id;
    this.ball.lastTouchSide = player.side;
    this.ballState = "owned";
    this.possessionTime = 0;
    // Let the first touch settle before pokes start another midfield flip-flop.
    // A heavy trap exposes the ball to a poke sooner than a clean one.
    this.possessionSecureT = body ? .12+.32*body.quality : aerial ? 1.05 : step ? .42-.28*step.impact*(1-step.skill) : .42;
    this.stats.possessionChanges += 1;
    this.passTargetId = null;
    this.longPassLanding = null;
    if (player.isGK) this.faceKeeperToPlay(player);
    if (from && from.side !== player.side && !player.isGK && !fromThrow) this.figures[player.side].interceptions++;
    this.figures.resolve();
    if (from && from.side === player.side && from.id !== player.id) {
      this.stats.completedPasses += 1;
      if (!fromThrow && !saveBy && intendedReceiver) this.partnerships.complete(from,player);
    }
    this.pendingPassFrom = null;
    // A team-mate recovering the ball must not cancel manual keeper steering.
    if (!this.autoplay && (!this.controllingKeeper || from === this.controlled) &&
        player.side === this.userSide && !player.isGK && this.state !== FootballState.KICK_OFF) {
      this.controlled = player;
    }
  }

  private passForbidIds(passer: Player): string[] {
    const ids = this.recentPassIds.filter((id) => id !== passer.id);
    // Keep stationary rebounds blocked, including both copies in recentPassIds.
    if (this.lastPassFrom && this.lastPassFrom !== passer.id && !ids.includes(this.lastPassFrom)) {
      ids.push(this.lastPassFrom);
    }
    const opponents = this.opponentsOf(passer);
    for (const mate of this.teamOf(passer).players) {
      if (mate.id === passer.id || mate.isGK) continue;
      // Only hard-block deeply offside mates — stretchers stay passable (risk → flag).
      if (offsideDepthM(mate, passer.x, opponents) > 2.8 && !ids.includes(mate.id)) ids.push(mate.id);
    }
    const play = this.combination;
    const allowed = play && play.receiver === passer && canReturn(play, opponents, this.ball.x)
      ? play.runner.id : null;
    return [...new Set(ids.filter(id => id !== allowed))];
  }

  private assertSingleOwner(): void {
    const owners = this.allPlayers().filter((p) => p.hasBall);
    if (owners.length > 1) {
      for (const p of owners) if (p.id !== this.possessing?.id) p.hasBall = false;
    }
    if (this.possessing && this.ball.ownerId && this.possessing.id !== this.ball.ownerId) {
      this.ball.ownerId = this.possessing.id;
    }
  }

  /** Keep an early button release through the receive animation. An
   * opponent touch, a player switch or a stoppage cancels the instruction. */
  private bufferKick(input: InputIntent, dt: number): InputIntent {
    const p = this.controlled;
    if (this.userReceive || this.autoplay || p.isGK || this.state !== FootballState.PLAYING ||
        (this.possessing ? this.possessing !== p : this.ball.lastTouchSide !== this.userSide) ||
        input.tackle || input.switchPlayer) {
      this.queuedKick = null;
      return input;
    }
    const released = input.pass || input.shoot || input.through || input.chip || input.cross;
    if (released && (p.hasBall || p.distTo(this.ball.x, this.ball.z) < 5)) {
      this.queuedKick = { id: p.id, remaining: Math.max(.38,p.bodyTouch ? p.firstTouchTimer+.1 : 0), input: Object.assign(new InputIntent(), input) };
    }
    const queued = this.queuedKick;
    if (!queued) return input;
    queued.remaining -= dt;
    if (queued.remaining <= 0 || queued.id !== p.id) {
      this.queuedKick = null;
      return input;
    }
    if (!p.hasBall || !kickCommitReady(p.firstTouchTimer, p.kickTimer, 0.1)) return input;
    this.queuedKick = null;
    return queued.input;
  }

  private readShotButton(input:InputIntent): InputIntent {
    const p = this.possessing;
    if (input.shootPressed || (!input.shootHeld && !input.shoot)) {
      this.cancelledShot = false;
      this.feintBy = null;
    }
    if (this.charging) {
      this.charging.windUp = 0;
      if (this.charging !== p || input.quickPass || input.pass || input.switchPlayer) {
        this.cancelledShot = true;
        this.suggestion = null;
        this.queuedKick = null;
      }
    }
    this.charging = null;
    this.shotFading = false;
    this.shootCharge = 0;
    this.shotTarget = null;
    if (!input.shootHeld && !input.shoot) return input;
    const eligible = p && !p.isGK && (this.autoplay || p === this.controlled) &&
      this.state !== FootballState.KICK_OFF;
    if (eligible && input.shootHold >= SHOT_CANCEL && !this.cancelledShot) {
      this.cancelledShot = true;
      this.queuedKick = this.suggestion = null;
      this.aiAct = 0;
      this.feintBy = p;
      if(this.state===FootballState.PLAYING)
        startSkill(p,this.ball,input.moveX,input.moveZ,this.pressure,false,"fakeShot");
      this.toast("FEINT");
    }
    if (this.cancelledShot) {
      return Object.assign(new InputIntent(),input,{shoot:false,shootHeld:false,shootPressed:false,shootHold:0});
    }
    if (!eligible) return input;
    const power = shotPower(input.shootHold);
    const sample = Object.assign(new InputIntent(),input,{shootHold:input.shoot && input.shootHold > SHOT_PEAK ? SHOT_PEAK : power*SHOT_PEAK});
    if (input.shootHeld) {
      this.charging = p;
      this.suggestion = null;
      this.queuedKick = null;
      this.shootCharge = p.windUp = power;
      this.shotFading = input.shootHold>SHOT_PEAK;
      this.shotTarget = finishAim(sample,this.invertShotY);
      p.shieldCooldown = Math.max(p.shieldCooldown,.3);
      if (input.shootHold>.2) this.possessionSecureT = 0;
    }
    return sample;
  }

  private suggestion: { carrier: Player; action: -1 | 1 | "shot"; power: number; expires: number } | null = null;

  private playSuggestion(passer: Player, intent: InputIntent): boolean {
    if ((intent.shootHeld || this.feintBy === passer) && !intent.quickPass) {
      passer.runTargetX = passer.x + passer.attackSign*1.6;
      passer.runTargetZ = passer.z;
      return true;
    }
    if (intent.shoot || intent.quickPass) {
      this.suggestion = { carrier: passer, action: intent.quickPass || "shot", power:intent.shootHold, expires: this.time + .42 };
    }
    const pending = this.suggestion;
    if (!pending) return false;
    if (pending.carrier !== passer || this.time > pending.expires) {
      this.suggestion = null;
      return false;
    }
    if (!kickCommitReady(passer.firstTouchTimer, passer.kickTimer, .1)) return true;
    this.suggestion = null;
    const kick = new InputIntent();
    if (pending.action === "shot") {
      const goalX = passer.oppGoalX();
      const long = passer.distTo(goalX, 0) > 23;
      const blockers = this.opponentsOf(passer);
      const keeper = blockers.find(p => p.isGK);
      const aim = aiShotAimIntent({ shooterX: passer.x, shooterZ: passer.z, goalX,
        gkZ: keeper?.z, gkX: keeper?.x, gkVz: keeper?.vz, blockers,
        keeperDown: keeper?.keeperGrounded, facing: passer.facing,
        longShot: long, powerBias: pending.power/SHOT_PEAK });
      kick.aimX = aim.aimX;
      kick.aimY = aim.aimY;
      kick.shootHold = pending.power;
      this.executeShot(passer, kick, long, true, aim.bodyAlignment);
      this.toast(`${passer.displayName} · SHOT`);
      return true;
    }
    kick.quickPass = pending.action;
    kick.passHold = .32;
    return this.quickPass(passer, kick);
  }

  private quickPass(passer: Player, intent: InputIntent): boolean {
    if (!intent.quickPass) return false;
    // The touch loft control doubles as a cross when aimed into the box.
    const inward = -Math.sign(passer.z)*intent.moveZ;
    const service = intent.loftedPass && intent.quickPass>0 && !passer.isGK &&
      passer.x*passer.attackSign>24 && Math.abs(passer.z)>8 && inward>.25
      ? choosePassTarget(passer,this.teamOf(passer).players,this.opponentsOf(passer),this.ball,
          intent.moveX,intent.moveZ,"cross") : null;
    const partner=this.coop && intent.quickPass===1 && passer===this.controlled && !passer.isGK &&
      this.state===FootballState.PLAYING ? this.coop.runner : undefined;
    const target = partner ?? service ?? quickPassTarget(passer, this.teamOf(passer).players, this.opponentsOf(passer),
      this.ball.x, intent.quickPass, intent.moveZ, loftRange(intent));
    if (!target && intent.loftedPass) {
      this.executePass(passer, null, intent, "long", normalize2(passer.attackSign, intent.moveZ));
      return true;
    }
    if (!target) {
      this.toast(intent.quickPass > 0 ? "NO FORWARD OPTION" : "NO BACK PASS");
      return false;
    }
    const dir = normalize2(target.x - passer.x, target.z - passer.z);
    this.passTargetId = target.id;
    this.passVector = dir;
    this.executePass(passer, target, intent, service && !partner ? "cross" : intent.loftedPass ? "long" : "short", dir);
    if (this.autoplay) this.toast(`${passer.displayName} → ${target.displayName}`);
    return true;
  }

  private handleActions(intent: InputIntent, dt: number): void {
    const passer = this.possessing;
    if (passer?.bodyTouch) return;
    if (passer && (passer.sliding || passer.slideRecoverTimer > 0)) {
      // A grounded defender under pressure can hook it away before the next challenge.
      if ((this.autoplay || passer !== this.controlled) && passer.x*passer.attackSign < 0 &&
          this.opponentsOf(passer).some(p => !p.sentOff && !p.tripSide && p.distTo(passer.x,passer.z) < 5)) {
        this.tryGroundClearance(passer, Object.assign(new InputIntent(), { shoot: true }));
      }
      return;
    }
    if (!this.autoplay || !passer || passer.isGK || this.state === FootballState.KICK_OFF) this.suggestion = null;
    else if (this.playSuggestion(passer, intent)) return;
    if (!passer) {
      this.shootCharge = 0;
      if (intent.shoot && !intent.tackle && !this.autoplay && this.ball.lastTouchSide !== this.userSide && this.controlled.side === this.userSide) {
        this.beginSlideChallenge(this.controlled, true);
      }
      return;
    }
    // Manual switching can leave an outfielder selected after a save.
    const userOnBall = !this.autoplay && passer.side === this.userSide && (passer.isGK || passer === this.controlled);
    if (passer.isGK) {
      this.shootCharge = 0;
      if (this.practice==="spot" && passer.side!==this.userSide) return;
      if (passer.keeperGrounded || passer.claimJump) {
        // Preserve upright walking time after a dive within the release budget.
        if(this.holdUntil>0) this.holdUntil=Math.min(4.55,this.holdUntil+dt);
        return;
      }
      if (passer.distribution) {
        this.advanceKeeperRelease(passer,dt);
        return;
      }
      const runner=!passer.keeperAtFeet && this.possessionTime<1.6
        ? counterOutlet(passer,this.teamOf(passer).players,this.opponentsOf(passer),this.passForbidIds(passer))
        : undefined;
      const regroup=this.possessionTime<this.holdUntil && !passer.keeperAtFeet &&
        !(runner && !passer.keeperCarry?.drop && runner.vx*passer.attackSign>2.5 && this.clock.elapsed<this.clock.duration*.76);
      passer.counterRunnerId=regroup ? undefined : runner?.id;
      if (intent.quickPass === -1 && (this.autoplay || userOnBall || passer.side === this.userSide)) {
        const aim={x:0,z:clamp(passer.z,-8,8)};
        if (passer.keeperAtFeet) this.puntKeeper(passer,aim,true);
        else this.prepareKeeperRelease(passer,"punt",aim,undefined,false,true);
        return;
      }
      if (passer.keeperAtFeet) {
        if (userOnBall && intent.loftedPass) {
          if (intent.pass) this.quickPass(passer, intent);
          return;
        }
        if ((passer.side === this.userSide && (intent.quickPass === 1 || intent.pass)) || this.possessionTime > 1.8) {
          const outlet = quickPassTarget(passer,this.teamOf(passer).players,this.opponentsOf(passer),this.ball.x,1,0);
          if (outlet) this.executePass(passer,outlet,intent,"short",normalize2(outlet.x-passer.x,outlet.z-passer.z));
          else this.puntKeeper(passer,{x:0,z:0},true);
        }
        return;
      }
      if (userOnBall && (intent.pass || intent.through || intent.cross || intent.shoot)) {
        this.handleUserKeeperRelease(passer, intent);
        return;
      }
      if (userOnBall && this.possessionTime < KEEPER_DISTRIBUTE_MAX) return;
      if(regroup) {
        advanceCarry(passer,dt,this.holdUntil-this.possessionTime,this.carryStyle);
        return;
      }
      this.thinkKeeperDistribution(passer,runner,dt);
      return;
    }
    if (!userOnBall) {
      if (this.state === FootballState.KICK_OFF) this.thinkKickOff(passer, dt);
      else this.thinkAttack(passer, dt);
      return;
    }
    if (this.state === FootballState.KICK_OFF) {
      this.shootCharge = 0;
      if (intent.pass || intent.through || intent.cross || intent.quickPass) {
        const back = chooseKickOffReceiver(passer, this.teamOf(passer).players);
        const aimed = Math.hypot(intent.aimX, intent.aimY) > 0.2;
        const dir = aimed
          ? this.aimDir(intent, passer)
          : back
            ? normalize2(back.x - passer.x, back.z - passer.z)
            : { x: -passer.attackSign, z: 0 };
        const target = aimed
          ? choosePassTarget(
              passer,
              this.teamOf(passer).players,
              this.opponentsOf(passer),
              this.ball,
              dir.x,
              dir.z,
              "short",
              { forbidIds: this.passForbidIds(passer) },
            )
          : back;
        this.executePass(passer, target, intent, "short", dir);
        if (!this.teamControl) {
          const preferred = this.userTeam().players.find(p=>p.id===this.preferredPlayerId && !p.sentOff);
          if (preferred && preferred!==this.controlled) {
            this.controlled = preferred;
            this.userReceive = undefined;
          }
        }
      }
      return;
    }
    if (intent.shootHeld || intent.shoot) this.shotTarget = finishAim(intent, this.invertShotY);
    else this.shotTarget = null;
    this.shootCharge = intent.shootHeld || intent.shoot ? clamp(intent.shootHold / SHOT_PEAK, 0, 1) : 0;

    if (intent.quickPass && intent.pass) {
      if (!kickCommitReady(passer.firstTouchTimer, passer.kickTimer, .1)) return;
      this.quickPass(passer, intent);
      return;
    }
    const dir = this.aimDir(intent, passer);
    const passType: PassType = intent.chip
      ? "chip"
      : intent.through
        ? "through"
        : intent.cross
          ? "cross"
          : intent.passHold > 0.55
            ? "long"
            : "short";
    // A neutral short tap can play the runner in. Explicit aim always wins.
    const relay = intent.pass && passType==="short" && this.combination?.receiver===passer &&
      Math.hypot(intent.moveX,intent.moveZ,intent.aimX,intent.aimY)<=.25
      ? combinationOutlet(this.combination,this.opponentsOf(passer),this.ball.x,this.possessionTime,this.pressure,false)
      : undefined;
    const target = relay ?? choosePassTarget(
      passer,
      this.teamOf(passer).players,
      this.opponentsOf(passer),
      this.ball,
      dir.x,
      dir.z,
      passType === "chip" ? "through" : passType,
      // A deliberate human return pass is a legitimate one-two.
      { forbidIds: Math.hypot(intent.moveX, intent.moveZ, intent.aimX, intent.aimY) > 0.25
          ? [] : this.passForbidIds(passer),
        preferOpen: intent.firstTimeAge !== undefined && !intent.through,
        extraLead: throughLead(intent) },
    );
    this.passTargetId = target?.id ?? null;
    this.passVector = dir;

    // First-touch plant: no clean pass/shot until the ball settles under the foot.
    const canKick = kickCommitReady(passer.firstTouchTimer, passer.kickTimer, 0.1);
    if (!canKick && (intent.pass || intent.through || intent.cross || intent.chip || intent.shoot || intent.shootHeld)) {
      // Allow a forced mishit only deep into settle with a hard press — otherwise wait.
      if (passer.firstTouchTimer > 0.18 && !intent.shootHeld) return;
    }
    if (intent.chip || intent.through || intent.cross) {
      if (!canKick) return;
      this.executePass(passer, target, intent, passType, dir);
      return;
    }
    if (intent.pass) {
      if (!canKick) return;
      this.executePass(passer, target, intent, passType, dir);
    } else if (intent.shoot) {
      if (!canKick) return;
      this.executeShot(passer, intent, false, true);
    }
  }

  private driveUserPress(
    presser: Player,
    dt: number,
    moveEx: ReturnType<Match["moveExtras"]>,
  ): void {
    const goalX = presser.ownGoalX();
    const target = pressTarget(presser, this.ball.x, this.ball.z, goalX);
    presser.desiredX = target.x;
    presser.desiredZ = target.z;
    const dx = target.x - presser.x;
    const dz = target.z - presser.z;
    const dist = Math.hypot(dx, dz);
    const close = !!this.possessing && presser.distTo(this.ball.x,this.ball.z)<1.45;
    movePlayer(presser, dt, dx, dz, dist > 1.2, close, {
      hasBall: false,
      pressure: 0,
      ...moveEx,
      facingHints: close ? [watchBall(presser,this.ball)] : moveEx.facingHints,
      speedMul: (moveEx.speedMul ?? 1) * 1.08,
    });
  }

  private continueWingMove(p:Player,dt:number):boolean {
    const move=p.wingMove;
    if (!move) return false;
    move.remaining-=dt;
    const opponents=this.opponentsOf(p);
    const exit=wingExit(p,move);
    const covered=opponents.some(d=>!d.isGK && !d.sentOff && !d.prone &&
      d.distTo(p.x+exit.x*1.9,p.z+exit.z*1.9)<1.12);
    if (p.prone || p.stumble>0 || move.remaining<=0 || this.pressure>.82 ||
        (!p.skillMove && covered)) {
      p.wingMove=undefined;
      return false;
    }
    p.runTargetX=move.x;
    p.runTargetZ=move.z;
    if (p.skillMove) return true;
    if (move.outside && move.remaining<.78) {
      const target=crossingWindow(p,this.teamOf(p).players,opponents,this.passForbidIds(p));
      if (target) {
        const aim=boxMeeting(p,target,true);
        move.opening=aim;
        const dir=normalize2(aim.x-p.x,aim.z-p.z);
        if (bodyAlignment(p.facing,dir.x,dir.z)<.8 || !kickCommitReady(p.firstTouchTimer,p.kickTimer)) return true;
        const kick=new InputIntent();
        kick.pass=true;
        kick.passHold=idealPassHold01("cross",p.distTo(aim.x,aim.z),{
          pressure:this.pressure,composure:p.attrs.composure});
        this.executePass(p,target,kick,"cross",dir);
        return true;
      }
      move.opening=undefined;
    }
    if (p.distTo(move.x,move.z)>1) return true;
    p.wingMove=undefined;
    return false;
  }

  private currentPlan(side:Player["side"]) {
    const base=side==="home" ? this.homePlayStyle : this.awayPlayStyle;
    return base ? matchPlan(base,this.clock.elapsed/Math.max(1,this.clock.duration),
      (this.homeScore-this.awayScore)*(side==="home"?1:-1)) : undefined;
  }

  private thinkAttack(passer: Player, dt: number): void {
    // Keep the lateral touch intact across AI decision ticks. A loose ball,
    // tackle or manual takeover still interrupts it through normal play.
    if (this.continueWingMove(passer,dt)) return;
    const cut=passer.skillMove;
    if (cut?.automatic) {
      passer.runTargetX=passer.x+cut.exitX*4;
      passer.runTargetZ=passer.z+cut.exitZ*4;
      return;
    }
    const stallStyle=this.currentPlan(passer.side);
    const decision = decideAttack({
      carrier: passer,
      teammates: this.teamOf(passer).players,
      opponents: this.opponentsOf(passer),
      ball: this.ball,
      possessionTime: this.possessionTime,
      pressure: this.pressure,
      tuning: this.tuning,
      forbidIds: this.passForbidIds(passer),
      playStyle: stallStyle,
    });
    const duel = this.ball.y < .85 ? breakaway(passer, this.opponentsOf(passer), this.possessionTime) : undefined;
    if (duel) {
      decision.action = duel.carry ? "RUN" : "SHOT";
      decision.passTarget = null;
    }
    // Once a spill has been controlled, reassess before the keeper resets.
    // Keep the normal alignment, first-touch and shooting-lane checks.
    const secondChance=this.ball.reboundOwnerId===passer.id && this.possessionTime<.8;
    const readAhead=secondChance ? .22*stat01(passer.attrs.reactions??passer.attrs.composure) : 0;
    const readyShot=!duel && this.ball.y<.65 &&
      (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING) &&
      shootingWindow(passer,this.opponentsOf(passer),this.possessionTime+readAhead,this.pressure);
    if (readyShot && decision.action!=="THROUGH" && decision.action!=="CROSS") {
      decision.action="SHOT";
      decision.passTarget=null;
    }
    // Read the return on contact, before the normal carry/reassessment cadence.
    const play = this.combination;
    if (!duel && play?.receiver===passer && (this.state===FootballState.PLAYING || this.state===FootballState.AUTOPLAY) &&
        passer.x*passer.attackSign<36 &&
        (decision.action==="PASS" || decision.action==="HOLD" || decision.action==="RUN")) {
      const outlet=combinationOutlet(play,this.opponentsOf(passer),this.ball.x,this.possessionTime,this.pressure,true);
      if (outlet && (outlet===play.runner || !this.recentPassIds.includes(outlet.id))) {
        this.lastDecision={...decision,action:"PASS",passTarget:outlet,passType:"short"};
        const kick=new InputIntent();
        kick.quickPass=1;
        if (this.possessionTime===0) {
          kick.firstTimeAge=0;
          passer.firstTouchTimer=0;
        }
        this.executePass(passer,outlet,kick,"short",normalize2(outlet.x-passer.x,outlet.z-passer.z));
        return;
      }
    }
    this.lastDecision = decision;
    if (decisionTelemetry.enabled) {
      const scores = decision.scores;
      decisionTelemetry.record({
        type:
          decision.action === "SHOT" || decision.action === "LONG_SHOT"
            ? "SHOT_DECISION"
            : decision.action === "RUN" || decision.action === "HOLD"
              ? "RUN_DECISION"
              : "PASS_DECISION",
        simulationTime: this.clock.elapsed,
        playerId: passer.id,
        teamId: passer.side,
        playerPosition: passer.slot,
        playerVelocity: { x: passer.vx, z: passer.vz },
        playerFacing: passer.facing,
        currentEnergy: passer.energy.value,
        ballPosition: { x: this.ball.x, y: this.ball.y, z: this.ball.z },
        pressure: this.pressure,
        availableActions: ["PASS", "THROUGH", "LONG_PASS", "CROSS", "RUN", "SHOT", "LONG_SHOT", "HOLD"],
        actionScores: {
          pass: scores.passScore,
          run: scores.runScore,
          shot: scores.shotScore,
          longShot: scores.longShotScore,
          through: scores.throughBallScore,
          longPass: scores.longPassScore,
          cross: scores.crossScore,
          hold: scores.holdScore,
        },
        chosenAction: decision.action,
        targetPlayerId: decision.passTarget?.id ?? null,
        targetPosition: decision.passTarget
          ? { x: decision.passTarget.x, z: decision.passTarget.z }
          : { x: passer.runTargetX, z: passer.runTargetZ },
        relevantAttributes: {
          vision: passer.attrs.vision,
          passing: passer.attrs.passing,
          longPassing: passer.attrs.longPassing,
          attackingAwareness: passer.attrs.attackingAwareness ?? 0,
          pace: passer.attrs.pace,
          acceleration: passer.attrs.acceleration ?? passer.attrs.pace,
          finishing: passer.attrs.finishing,
          longShots: passer.attrs.longShots,
          shotPower: passer.attrs.shotPower,
          composure: passer.attrs.composure,
        },
      });
    }
    const attackDir = passer.attackSign;
    const goalX = passer.oppGoalX();
    const distGoal = passer.distTo(goalX, 0);
    const progress = clamp((passer.x * attackDir + HALF_LENGTH) / (HALF_LENGTH * 2), 0, 1);
    const building = progress < 0.58 && this.pressure < 0.55;
    const wide = isWideAttacker(passer);
    // Space from decideAttack; only nudge run targets when already choosing RUN.
    if (decision.action === "RUN" && isStriker(passer) && distGoal < 44) {
      passer.runTargetX = passer.x + attackDir * 11;
      passer.runTargetZ = clamp(passer.z * 0.45, -10, 10);
      if (Math.abs(goalX - passer.x) < 22) {
        passer.runTargetX = goalX - attackDir * 2.2;
        passer.runTargetZ = clamp(passer.z * 0.3, -7, 7);
      }
    } else if (
      decision.action === "RUN" &&
      wide &&
      progress > 0.55 &&
      this.pressure < 0.42 &&
      decision.scores.runScore > decision.scores.passScore + 0.1
    ) {
      // Advance with the ball, cutting inside — never drive into the corner flag.
      passer.runTargetX = passer.x + attackDir * (6 + progress * 4);
      const stretch=stallStyle?.stretchBias??.65;
      const outside=Math.abs(passer.z)>13 && this.teamOf(passer).players.some(q=>
        q!==passer && !q.sentOff && !q.isGK && Math.abs(q.z)<10 && q.x*attackDir>passer.x*attackDir-5);
      passer.runTargetZ = outside ? Math.sign(passer.z)*(13+5*stretch) : clamp(passer.z * 0.55, -12, 12);
      if (distGoal < 34 && !outside) {
        passer.runTargetX = goalX - attackDir * 12;
        passer.runTargetZ = clamp(Math.sign(passer.z || 1) * 7.5, -11, 11);
      }
    } else if (passer.giveAndGoTimer > 0.2 && decision.action === "PASS") {
      passer.runTargetX = passer.x + attackDir * (8 + progress * 6);
      passer.runTargetZ = clamp(passer.z + (decision.space.dz || 0) * 0.4, -18, 18);
    } else {
      passer.runTargetX = decision.space.x;
      passer.runTargetZ = decision.space.z;
    }
    const oppGkEarly = this.opponentsOf(passer).find((p) => p.isGK);
    const inBoxEarly =
      inOpponentPenaltyArea(passer) || (distGoal < PENALTY_AREA_LENGTH + 1.5 && Math.abs(passer.z) < 20);
    const gkCloseEarly = !!oppGkEarly && passer.distTo(oppGkEarly.x, oppGkEarly.z) < 4.6;
    // A forward receiving centrally can get a shot away before the
    // defence resets. Wide carriers retain time to find a cutback.
    const instinct=stat01(.45*passer.attrs.finishing+.35*(passer.attrs.reactions??passer.attrs.composure)
      +.2*(passer.attrs.attackingAwareness??passer.attrs.vision));
    const urgency=inBoxEarly && Math.abs(passer.z)<7 && !passer.stumble &&
      bodyAlignment(passer.facing,goalX-passer.x,-passer.z)>.75
      ? instinct*(secondChance ? .46 : .24) : 0;
    const boxDeadlineEarly = boxFinishDeadline(this.pressure, gkCloseEarly)*(1-urgency);
    // Closed-down in the box: stop lateral shuffle vs the keeper — plant / go goalward.
    if (inBoxEarly && (gkCloseEarly || this.possessionTime >= boxDeadlineEarly * 0.6)) {
      passer.runTargetX = passer.x + attackDir * (gkCloseEarly ? 1.2 : 2.4);
      passer.runTargetZ = clamp(passer.z * 0.35, -8, 8);
    }
    // A runner in behind can take the ball closer. Reassess the corridor
    // every frame so a covering defender or a rushing keeper ends the carry.
    const goalDepth = (goalX - passer.x) * attackDir;
    const serviceRun=!duel && !gkCloseEarly && (wide || isFullBackOutlet(passer)) &&
      (decision.action==="RUN" || decision.action==="HOLD") &&
      (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)
      ? wideCarry(passer,this.teamOf(passer).players,this.opponentsOf(passer),this.possessionTime,this.pressure)
      : undefined;
    const outsideRun=!duel && !readyShot && !gkCloseEarly && this.ball.y<.75 &&
      (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)
      ? bylineTarget(passer,this.teamOf(passer).players,this.opponentsOf(passer),this.possessionTime,this.pressure)
      : undefined;
    if (outsideRun) {
      passer.runTargetX=outsideRun.x;
      passer.runTargetZ=outsideRun.z;
    } else if (serviceRun) {
      passer.runTargetX=serviceRun.x;
      passer.runTargetZ=serviceRun.z;
    }
    const openRun = !outsideRun && !serviceRun && !gkCloseEarly && goalDepth <= 28
      ? boxCarry(passer, this.opponentsOf(passer), this.possessionTime) : null;
    if (openRun) {
      // Extend the steering vector beyond the next touch to avoid braking.
      passer.runTargetX = passer.x + (openRun.x - passer.x) * 1.6;
      passer.runTargetZ = passer.z + (openRun.z - passer.z) * 1.6;
    }
    // Preserve the open carry while the keeper stays home. Once the
    // angle closes, compare the shot with the receiver's next touch.
    if (goalDepth<=PENALTY_AREA_LENGTH && this.ball.y<.65 && play?.receiver!==passer &&
        (!duel || !duel.carry || duel.committed) &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)) {
      const option=betterBoxPass(passer,this.teamOf(passer).players,this.opponentsOf(passer),
        this.passForbidIds(passer),this.ball.x,this.possessionTime,this.pressure,this.ball.z);
      if(option){
        const {runner,meet}=option;
        const kick=new InputIntent();
        kick.passHold=idealPassHold01("short",passer.distTo(meet.x,meet.z),
          {pressure:this.pressure,composure:passer.attrs.composure});
        this.aiAct=0;
        this.lastDecision={...decision,action:"PASS",passTarget:runner,passType:"short"};
        this.executePass(passer,runner,kick,"short",normalize2(meet.x-passer.x,meet.z-passer.z),meet);
        return;
      }
    }
    if (duel) {
      if (!openRun || !duel.carry) {
        passer.runTargetX = goalX - attackDir;
        passer.runTargetZ = 0;
      }
      // Keep carrying unless a real tap-in is available. A keeper
      // drifting towards the near post alone must not force an early shot.
      if (duel.carry && !(duel.committed && this.teamOf(passer).players.some(q=>
          q!==passer && !q.isGK && !q.sentOff && !q.prone && !q.sliding &&
          offsideDepthM(q,this.ball.x,this.opponentsOf(passer))<=1e-6 &&
          tapInAvailable(passer,boxMeeting(passer,q,false),duel.keeper)))) return;
    }
    // Look upfield while settling a midfield pass. Use the first few
    // strides to take free ground even when planning a lateral release.
    if (Math.abs(passer.x) < HALF_LENGTH / 3 && this.pressure < .42 &&
        this.possessionTime < 2.2 && passer.firstTouchTimer < .18) {
      const defenders = this.opponentsOf(passer);
      const forward = 7 * attackDir;
      for (const offset of [0, -Math.sign(passer.z || 1) * 3.5, Math.sign(passer.z || 1) * 3.5]) {
        if (Math.abs(passer.z + offset) > HALF_WIDTH - 2) continue;
        const blocked = defenders.some(o => {
          if (o.sentOff) return false;
          const ahead = (o.x + .32 * o.vx - passer.x) * attackDir;
          return ahead > 0 && ahead < 7 &&
            Math.abs(o.z + .32 * o.vz - passer.z - offset * ahead / 7) < 2;
        });
        if (blocked) continue;
        passer.runTargetX = passer.x + forward;
        passer.runTargetZ = passer.z + offset;
        break;
      }
    }
    // An onside diagonal can close between regular decision beats.
    // The passer must have scanned, settled and seen a clear route.
    if (!duel && !readyShot && this.ball.y<.7 && !gkCloseEarly &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING) &&
        decision.action!=="SHOT" && decision.action!=="CROSS" &&
        !(play?.receiver===passer && decision.passTarget===play.runner)) {
      const team=this.teamOf(passer).players, rivals=this.opponentsOf(passer);
      const release=centralRelease(passer,team,rivals,this.ball.x,this.possessionTime,this.pressure) ??
        (this.gameplayMode==="REAL" ? shoulderRelease(passer,team,rivals,this.ball.x,this.possessionTime,this.pressure) : undefined);
      if (release) {
        const kick=new InputIntent();
        kick.through=true;
        kick.passHold=idealPassHold01("through",passer.distTo(release.x,release.z),
          {pressure:this.pressure,composure:passer.attrs.composure});
        this.aiAct=0;
        this.lastDecision={...decision,action:"THROUGH",passTarget:release.runner,passType:"through"};
        this.executePass(passer,release.runner,kick,"through",normalize2(release.x-passer.x,release.z-passer.z),release);
        return;
      }
    }
    // Compare a clear central pull-back with a speculative shot from
    // outside the goal angle. Never displace an established shot window.
    const acuteShot=Math.abs(passer.z)>goalDepth && Math.abs(passer.z)>=8;
    if (!duel && !readyShot && !gkCloseEarly && goalDepth<=16.5 && Math.abs(passer.z)>=7 &&
        this.ball.y<.65 && decision.action!=="THROUGH" && (decision.action!=="SHOT" || acuteShot) &&
        play?.receiver!==passer && (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)) {
      const runner=centralCutback(passer,this.teamOf(passer).players,this.opponentsOf(passer),
        this.passForbidIds(passer),this.possessionTime,this.pressure,this.ball);
      if (runner && offsideDepthM(runner,this.ball.x,this.opponentsOf(passer))<=1e-6) {
        const meet=boxMeeting(passer,runner,false);
        const kick=new InputIntent();
        kick.passHold=idealPassHold01("short",passer.distTo(meet.x,meet.z),
          {pressure:this.pressure,composure:passer.attrs.composure});
        this.aiAct=0;
        this.lastDecision={...decision,action:"PASS",passTarget:runner,passType:"short"};
        this.executePass(passer,runner,kick,"short",normalize2(meet.x-passer.x,meet.z-passer.z),meet);
        return;
      }
    }
    this.aiAct += dt;
    // Slower AI cadence in build-up so possession recirculates instead of forced shots.
    // Box finish window ticks faster so we don't wait a full AI beat while oscillating.
    const prepared = !!passer.reception && this.possessionTime < .4;
    const aiCadence = (readyShot && goalDepth<17) || (inBoxEarly && (gkCloseEarly || this.possessionTime >= boxDeadlineEarly))
      ? .1 : reactionDelay(passer,this.pressure,prepared) + (building ? .02 : 0);
    const delay = this.autoplay || passer.side === this.userSide ? 1 : this.decisionDelay;
    if (this.aiAct < aiCadence * delay) return;
    this.aiAct = 0;
    passer.switchTarget = undefined;
    let action = decision.action;
    let passTarget = decision.passTarget;
    // Progressive through only when it beats the carry and a runner is clearly ahead —
    // never a forced hoof through midfield after two seconds of possession.
    if (
      (action === "PASS" || action === "HOLD") &&
      this.possessionTime > 1.25 &&
      this.pressure > 0.22 &&
      decision.scores.throughBallScore >= 0.28 &&
      decision.scores.throughBallScore + 0.02 >= decision.scores.passScore &&
      decision.scores.throughBallScore >= decision.scores.runScore + 0.08
    ) {
      const thru = choosePassTarget(
        passer,
        this.teamOf(passer).players,
        this.opponentsOf(passer),
        this.ball,
        goalX - passer.x,
        0,
        "through",
        {
          forbidIds: this.passForbidIds(passer),
          style: building ? "buildup" : "attack",
          playStyle: stallStyle,
        },
      );
      if (thru && (thru.x - passer.x) * attackDir > 6 && Math.abs(thru.z - passer.z) < 14) {
        action = "THROUGH";
        passTarget = thru;
      }
    }
    // Thin safety gates only — scoring (incl. clear chances) lives in decideAttack.
    let passLike = action === "PASS" || action === "THROUGH" || action === "LONG_PASS" || action === "CROSS";
    const forbid = this.passForbidIds(passer);
    const quickReturn = this.combination?.receiver === passer && this.combination.runner === passTarget &&
      action === "PASS" && !forbid.includes(passTarget.id);
    if (!duel && !readyShot && !quickReturn && this.ball.y<.7 &&
        (action==="RUN" || action==="HOLD" || action==="PASS" || action==="LONG_SHOT") &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)) {
      const runner=penetrationTarget(passer,this.teamOf(passer).players,this.opponentsOf(passer),
        this.ball.x,this.possessionTime,this.pressure);
      if (runner) {
        const kick=new InputIntent();
        kick.through=true;
        kick.passHold=idealPassHold01("through",passer.distTo(runner.x,runner.z),
          {pressure:this.pressure,composure:passer.attrs.composure});
        const dir=normalize2(runner.x-passer.x,runner.z-passer.z);
        this.lastDecision={...decision,action:"THROUGH",passTarget:runner,passType:"through"};
        this.executePass(passer,runner,kick,"through",dir);
        return;
      }
    }
    // Once a penetrating pass has been ruled out, assess a drive
    // before automatically recycling the ball to the flank.
    const distantDrive=!duel && !quickReturn && this.ball.y<.55 &&
      (action==="RUN" || action==="HOLD" || action==="SHOT" || action==="LONG_SHOT" ||
       (action==="PASS" && passTarget && (passTarget.x-passer.x)*attackDir<6)) &&
      driveWindow(passer,this.opponentsOf(passer),this.possessionTime,this.pressure);
    if (distantDrive) {
      passLike=false;
      action="LONG_SHOT";
      passTarget=null;
    }
    if (!duel && !quickReturn && this.possessionTime>.65 && this.pressure<.68 &&
        (action==="HOLD" || action==="RUN" || (action==="PASS" && passTarget &&
          (passTarget.x-passer.x)*attackDir<7)) &&
        !(play?.receiver===passer && play.runner.giveAndGoTimer>.15 && this.possessionTime<1.15) && this.ball.y<.85 &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)) {
      const flank=flankOutlet(passer,this.teamOf(passer).players,this.opponentsOf(passer),forbid,
        stallStyle?.stretchBias??.6);
      if (flank) {
        const aim=normalize2(flank.x-passer.x,flank.z-passer.z);
        const kick=new InputIntent();
        kick.passHold=idealPassHold01("short",passer.distTo(flank.x,flank.z),{
          pressure:this.pressure,composure:passer.attrs.composure});
        this.lastDecision={...decision,action:"PASS",passTarget:flank,passType:"short"};
        this.executePass(passer,flank,kick,"short",aim);
        return;
      }
    }
    const clearChance = clearChanceOpportunity(passer, this.opponentsOf(passer));
    const byline=goalDepth<10 && Math.abs(passer.z)>6 && Math.abs(passer.z)>goalDepth;
    const option=(!duel && !quickReturn && !gkCloseEarly && (byline || Math.abs(passer.z)>=8) &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING) &&
        this.ball.y<.85 && action!=="THROUGH" &&
        (byline || Math.abs(passer.z)>13 || clearChance.quality<.4 ||
         (goalDepth<13 && Math.abs(passer.z)<10 && !clearChance.laneClear)))
      ? wideRelease(passer,this.teamOf(passer).players,this.opponentsOf(passer),forbid,
        this.possessionTime,this.pressure,stallStyle?.longBias??.4) : undefined;
    if (!quickReturn && wide && (action==="RUN" || action==="HOLD" || action==="PASS" || action==="CROSS") &&
        (this.state===FootballState.AUTOPLAY || this.state===FootballState.PLAYING)) {
      const opponents=this.opponentsOf(passer);
      // Use the crossing lane immediately when already open and set.
      const ready=option && bodyAlignment(passer.facing,option.target.x-passer.x,option.target.z-passer.z)>.81;
      const move=!ready && takeOn(passer,opponents,this.pressure,this.possessionTime);
      if (move) {
        const exit=wingExit(passer,move);
        const skill=startSkill(passer,this.ball,exit.x,exit.z,this.pressure,true);
        if (skill || (move.outside && passer.speed>5.3 && passer.kickTimer<=0 && passer.ballControlLockout<=0)) {
          passer.wingMove=move;
          if (!skill) passer.skillCooldown=2.2;
          passer.runTargetX=move.x;
          passer.runTargetZ=move.z;
          this.lastDecision={...decision,action:"RUN",passTarget:null};
          return;
        }
      }
    }
    // Keep a well-placed target for a first-time delivery. Otherwise use
    // the open flank to draw out cover instead of lofting from too deep.
    if (outsideRun && !quickReturn && action!=="THROUGH" && option?.type!=="short" &&
        (!option || option.target.x*attackDir<38) &&
        (Math.abs(passer.z)>13 || clearChance.quality<.4)) {
      this.lastDecision={...decision,action:"RUN",passTarget:null};
      return;
    }
    if (option) {
      const {target,type}=option;
      const aim=normalize2(target.x-passer.x,target.z-passer.z);
      const kick=new InputIntent();
      kick.passHold=idealPassHold01(type,passer.distTo(target.x,target.z),
        {pressure:this.pressure,composure:passer.attrs.composure});
      this.lastDecision={...decision,action:type==="short"?"PASS":"CROSS",passTarget:target,passType:type};
      this.executePass(passer,target,kick,type,aim);
      return;
    }
    if (serviceRun && !quickReturn && !option && this.ball.y<.75 &&
        (action==="RUN" || action==="HOLD")) {
      this.lastDecision={...decision,action:"RUN",passTarget:null};
      return;
    }
    if (passLike && !passTarget) action = "RUN";
    if (passLike && passTarget?.isGK) {
      passTarget = null;
      action = "RUN";
    }
    if (passLike && passTarget && forbid.includes(passTarget.id)) {
      // Find another free man instead of freezing on HOLD.
      const alt = choosePassTarget(
        passer,
        this.teamOf(passer).players,
        this.opponentsOf(passer),
        this.ball,
        0,
        0,
        "short",
        { forbidIds: forbid, style: building ? "buildup" : "attack" },
      );
      if (alt) {
        action = "PASS";
        passTarget = alt;
      } else {
        action = decision.scores.runScore >= 0.12 ? "RUN" : "HOLD";
      }
    }

    void oppGkEarly;
    const inBox = inBoxEarly;
    const gkClose = gkCloseEarly;
    const boxDeadline = boxDeadlineEarly;
    const boxMustFinish = inBox && this.possessionTime >= boxDeadline;
    const mustTakeChance = !!duel || readyShot || clearChance.quality >= 0.4 || (inBox && clearChance.close);
    // Do not force the normal dribble dwell when the player just beaten
    // can immediately challenge again. Preserve finishes and manual control.
    if (this.regainFrom && this.possessionTime<1.25 && !mustTakeChance && !boxMustFinish &&
        !passer.sliding && passer.slideRecoverTimer<=.1 && kickCommitReady(passer.firstTouchTimer,passer.kickTimer,.1) &&
        this.regainFrom.distTo(passer.x,passer.z)<3.5) {
      const outlet=regainOutlet(passer,this.regainFrom,this.teamOf(passer).players,this.opponentsOf(passer),this.ball.x);
      if (outlet) {
        const dir=normalize2(outlet.x-passer.x,outlet.z-passer.z);
        turnFacingToward(passer,dir.x,dir.z,dt,{turnMul:1.9});
        const release=new InputIntent();
        release.quickPass=dir.x*attackDir<0 ? -1 : 1;
        release.passHold=.42;
        this.executePass(passer,outlet,release,"short",dir);
        return;
      }
    }
    // First-touch plant — AI must settle before kicking (PES second-touch timing).
    // Past the box deadline / gilt-edged chance, never demote a finish back into the shuffle.
    if (
      passer.firstTouchTimer > 0.1 &&
      (passLike || action === "SHOT" || action === "LONG_SHOT") &&
      !boxMustFinish &&
      !mustTakeChance
    ) {
      action = decision.scores.runScore >= 0.08 ? "RUN" : "HOLD";
    }
    // Receive dwell — longer when there is grass to attack; shorter under pressure.
    {
      const composure = stat01(passer.attrs.composure);
      const vision = stat01(passer.attrs.vision);
      const patience = stallStyle?.receivePatience ?? 0.45;
      const openGrass = this.pressure < 0.34 && decision.space.score > 1.3 && decision.space.kind !== "back";
      const opening = action==="THROUGH" && passTarget
        ? throughWindow(passer,passTarget,this.opponentsOf(passer),this.ball.x) : 0;
      // Play into a sprint before the runner crosses the offside line.
      // Waiting for the normal receive dwell can close this window entirely.
      const moving=passTarget ? clamp((passTarget.vx*attackDir-2)/4,0,1) : 0;
      const dwell = opening>.35 ? .16+.46*(1-opening)+.16*this.pressure-.18*moving*vision : quickReturn ? releaseDelay(passer,passTarget ?? undefined,this.pressure) : openGrass
        ? clamp(1.85 + (1 - composure) * 0.3 + stat01(passer.attrs.pace) * 0.25 + patience * 0.4, 1.55, 2.65)
        : this.pressure > 0.55
          ? clamp(0.85 + (1 - composure) * 0.22 - patience * 0.02, 0.65, 1.2)
          : clamp(1.25 + (1 - composure) * 0.28 + (1 - vision) * 0.1 + patience * 0.28, 1.05, 2.05);
      const tempo = action==="PASS" && passTarget && !quickReturn
        ? midfieldDwell(passer,passTarget,this.opponentsOf(passer),dwell,this.pressure) : dwell;
      const rhythm=building && action==="PASS" && !quickReturn && passTarget
        ? buildUpDelay(passer,passTarget,this.opponentsOf(passer),tempo,this.pressure,stallStyle) : tempo;
      const urgency=progress>.6 && action==="PASS" && passTarget && !quickReturn &&
        (passTarget.x-passer.x)*attackDir>4 && passTarget.distTo(goalX,0)<19 &&
        passingLaneQuality(passer,passTarget.x,passTarget.z,this.opponentsOf(passer),.6)>.68
        ? Math.min(rhythm,.7-.34*vision+.2*this.pressure) : rhythm;
      if (passLike && this.possessionTime < urgency && !boxMustFinish && !mustTakeChance) action = "RUN";
    }
    // Marker on the ball + a cut lane = carry / shield, not a hopeful pass straight into him.
    if (
      passLike &&
      passTarget &&
      action !== "LONG_PASS" &&
      action !== "CROSS" &&
      this.possessionTime < 3.0 &&
      !boxMustFinish
    ) {
      const opps = this.opponentsOf(passer);
      const marked = opps.some((o) => !o.isGK && o.distTo(this.ball.x, this.ball.z) < 1.7);
      if (marked && passingLaneQuality(passer, passTarget.x, passTarget.z, opps) < 0.62) {
        action = decision.scores.runScore >= 0.1 ? "RUN" : "HOLD";
      }
    }
    // Stall breaker: give think time; only force a pass into a clear lane.
    const stallAt =
      (stallStyle?.id === "possession" ? 4.2 : stallStyle?.id === "routeOne" || stallStyle?.id === "direct" ? 3.1 : 3.6) /
      Math.max(0.85, stallStyle?.tempo ?? 1);
    // Box / 1v1: force an end-product before the keeper-mirroring carry deadlock.
    if ((action === "RUN" || action === "HOLD" || (action === "PASS" && mustTakeChance)) && (boxMustFinish || mustTakeChance)) {
      const cutbackOpen =
        !!passTarget &&
        !forbid.includes(passTarget.id) &&
        !passTarget.isGK &&
        passingLaneQuality(passer, passTarget.x, passTarget.z, this.opponentsOf(passer)) >= 0.55 &&
        !gkClose &&
        !mustTakeChance;
      // Keeper in the face / clear chance → shoot; only pass when a clear cutback exists.
      if (gkClose || mustTakeChance || decision.scores.shotScore + 0.02 >= decision.scores.passScore || !cutbackOpen) {
        action = "SHOT";
      } else {
        action = "PASS";
      }
      passer.runTargetX = passer.x + attackDir * 1.2;
      passer.runTargetZ = clamp(passer.z * 0.3, -7, 7);
    }
    if ((action === "RUN" || action === "HOLD") && this.possessionTime >= stallAt) {
      const style = stallStyle;
      if (passTarget && !forbid.includes(passTarget.id) && !passTarget.isGK) {
        const lane = passingLaneQuality(passer, passTarget.x, passTarget.z, this.opponentsOf(passer));
        const need = style?.id === "possession" ? 0.5 : 0.45;
        if (lane >= need) action = "PASS";
        else if (style?.id === "possession") action = "HOLD";
      } else {
        const softForbid = forbid.slice(-2);
        const direct = style?.id === "direct" || style?.id === "routeOne";
        const counterBurst = style?.id === "counter" && this.possessionChangeAge < 3.2;
        const alt =
          choosePassTarget(
            passer,
            this.teamOf(passer).players,
            this.opponentsOf(passer),
            this.ball,
            direct || counterBurst ? attackDir * 20 : 0,
            0,
            direct || counterBurst ? "through" : "short",
            { forbidIds: softForbid, style: building ? "buildup" : "attack", playStyle: style },
          ) ??
          choosePassTarget(
            passer,
            this.teamOf(passer).players,
            this.opponentsOf(passer),
            this.ball,
            0,
            0,
            "short",
            { forbidIds: softForbid, style: building ? "buildup" : "attack", playStyle: style },
          );
        if (alt && passingLaneQuality(passer, alt.x, alt.z, this.opponentsOf(passer)) >= 0.42) {
          action = direct && (alt.x - passer.x) * attackDir > 6 ? "THROUGH" : "PASS";
          passTarget = alt;
        } else if (inBox) {
          action = "SHOT";
        }
      }
    }
    // Recycle a blocked forward pass through a nearby outlet, without
    // breaking a one-two or cancelling a through ball behind the line.
    const recycle=action==="PASS" && passTarget && !quickReturn && !inBox &&
      !mustTakeChance && passer.x*attackDir>17 && passer.distTo(passTarget.x,passTarget.z)>=9 &&
      passingLaneQuality(passer,passTarget.x,passTarget.z,this.opponentsOf(passer),.32)<.55;
    if (passTarget && (action === "LONG_PASS" || action === "PASS") && !inBox &&
        (recycle || passer.distTo(passTarget.x, passTarget.z) >= 22) && stallStyle?.id !== "routeOne" &&
        stallStyle?.id !== "direct") {
      const opponents = this.opponentsOf(passer);
      let best = 0.72;
      for (const option of this.teamOf(passer).players) {
        if (option === passer || option.isGK || option.sentOff || option.sliding || forbid.includes(option.id)) continue;
        const distance = passer.distTo(option.x, option.z);
        const ahead = (option.x - passer.x) * attackDir;
        if (distance < 5 || distance > 18 || ahead < (recycle ? -8 : -4) || Math.abs(option.z - passer.z) > 15) continue;
        if (recycle && (option.prone || option.getUpTimer || offsideDepthM(option,this.ball.x,opponents)>0 ||
            passingLaneQuality(passer,option.x,option.z,opponents,.32)<.76)) continue;
        if (opponents.some(o => !o.sentOff && o.distTo(option.x, option.z) < 3)) continue;
        const lane = passingLaneQuality(passer, option.x, option.z, opponents);
        const score = lane + ahead * 0.012 - Math.abs(distance - 11) * 0.015;
        if (lane >= 0.65 && score > best) {
          best = score;
          action = "PASS";
          passTarget = option;
        }
      }
    }
    // Check for a square ball from the wing or a runner splitting the
    // centre backs before taking a speculative shot from the edge.
    let boxPass = false;
    // A late midfield arrival can also pick out the exposed side
    // of goal. Keep the off-balance and blocked-lane checks in exposedFinish.
    const arrivingMid=centralMidfielder(passer) && goalDepth<18 && !passer.bodyTouch &&
      this.pressure<.62 && bodyAlignment(passer.facing,goalX-passer.x,-passer.z)>.72;
    const visible = (duel || isStriker(passer) || arrivingMid) && this.ball.y<.85 && !quickReturn
      ? exposedFinish(passer,this.opponentsOf(passer),this.possessionTime) : undefined;
    if (action==="LONG_SHOT" && !mustTakeChance && visible===undefined && !quickReturn &&
        this.ball.y<.65 && (this.state===FootballState.PLAYING || this.state===FootballState.AUTOPLAY)) {
      const outlet=extraPass(passer,this.teamOf(passer).players,this.opponentsOf(passer),forbid,
        this.clock.elapsed/Math.max(1,this.clock.duration),(this.homeScore-this.awayScore)*(passer.side==="home"?1:-1));
      if (outlet) {
        action="PASS";
        passTarget=outlet;
        boxPass=true;
      }
    }
    // A late fallback can still select a deep return after the first scan.
    // Reconsider the carry, direct shot or a short square ball first.
    if (passTarget && (action==="PASS" || action==="CROSS" || action==="LONG_PASS") &&
        (passer.x-passTarget.x)*attackDir>4 && deepReset(passer,boxMeeting(passer,passTarget,action==="CROSS")) &&
        (clearChance.laneClear || openRun || boxMustFinish)) {
      action=openRun && !boxMustFinish && !gkClose ? "RUN" : "SHOT";
      passTarget=null;
    }
    const shooting = action === "SHOT" || action === "LONG_SHOT";
    const wideDelivery = !duel && (shooting || action === "CROSS" || boxMustFinish) &&
      goalDepth < 17 && Math.abs(passer.z) > 7 && Math.abs(passer.z) < 23;
    const split = !duel && shooting && distGoal > 14 && distGoal < 25 && !gkClose &&
      (!clearChance.laneClear || distGoal > 18);
    // A striker can still square the ball after the box shot deadline.
    // Compare actual shooting lanes, including when the keeper commits.
    // From an angle, compare a genuine open-net pass even when a sliver
    // of the far post is visible. Preserve a clear central finish.
    const square = duel ? duel.committed && (visible === undefined || Math.abs(passer.z)>5) :
      (isStriker(passer) || (shooting && inBox && !clearChance.laneClear && visible===undefined)) && !wideDelivery && distGoal<23 && distGoal>4 &&
      this.possessionTime > .38-.22*stat01(passer.attrs.vision) &&
      (!clearChance.laneClear || gkClose || Math.abs(passer.z)>3 || this.pressure>.48);
    if ((wideDelivery || split || square) && passer.firstTouchTimer < .1) {
      const opponents = this.opponentsOf(passer);
      const line = offsideLineX(opponents.filter(o => !o.sentOff), attackDir) * attackDir;
      const limit = Math.max(this.ball.x * attackDir, line);
      const free = this.teamOf(passer).players.filter(p =>
        p !== passer && !forbid.includes(p.id) && !p.isGK && !p.sentOff && !p.sliding && !p.prone && !p.getUpTimer &&
        !p.slideRecoverTimer && Math.abs(p.z)<7 && p.x*attackDir<=limit &&
        p.distTo(goalX,0)<(wideDelivery ? Math.min(17,distGoal+1) : square ? Math.min(16,distGoal+3) : Math.min(14,distGoal-4)) &&
        p.distTo(passer.x,passer.z)<21 && !opponents.some(o=>!o.sentOff && o.distTo(p.x,p.z)<1.9))
        .map(p=>{
          if (!wideDelivery && !square) return {p, score:-p.distTo(goalX,0),
            lane:passingLaneQuality(passer,p.x,p.z,opponents), space:Infinity};
          const {meet,score,space}=boxTargetScore(passer,p,opponents,false);
          if (deepReset(passer,meet)) return {p,score:0,lane:0,space};
          const lane=passingLaneQuality(passer,meet.x,meet.z,opponents,meet.time);
          if (square) {
            const chance=clearChanceOpportunity(p,opponents);
            const better= duel ? tapInAvailable(passer,meet,duel.keeper) : !clearChance.laneClear || (gkClose && chance.gkExposed) ||
              chance.quality>clearChance.quality+.1 ||
              (Math.abs(passer.z)-Math.abs(p.z)>2.5 && p.distTo(goalX,0)<distGoal);
            if (!better || !chance.laneClear || passer.distTo(p.x,p.z)<3 ||
                (this.ball.lastTouchId===p.id && this.possessionTime<.65)) {
              return {p,score:0,lane:0,space};
            }
          }
          return {p,score:score+lane,lane,space};
        })
        .filter(row=>row.lane>.61 && row.space>1.55)
        .sort((a,b)=>b.score-a.score)[0]?.p;
      if (free) {
        // Keep an intended cross unless a runner has checked back into
        // a clear cutback lane. Never turn an aerial delivery into a long
        // ground pass simply because a forward has found central space.
        const behind=(passer.x-free.x)*attackDir;
        const pullBack=wideDelivery && behind>=0 && goalDepth<11 &&
          behind<10+3*stat01(passer.attrs.vision);
        const keepCross=wideDelivery && action==="CROSS" && passTarget && !pullBack;
        if (!keepCross) {
          action=wideDelivery && !pullBack && passer.distTo(free.x,free.z)>14 ? "CROSS" : "PASS";
          passTarget=free;
        }
        boxPass = true;
      }
    }
    const takeOpening = visible!==undefined && !boxPass;
    if (takeOpening) {
      action="SHOT";
      passTarget=null;
    }
    if (!takeOpening && !boxPass && oppGkEarly && inBox && shooting && !quickReturn &&
        sellFinish(passer,this.ball,oppGkEarly,this.opponentsOf(passer),this.pressure,this.possessionTime)) {
      passer.runTargetX=passer.x+passer.skillMove!.exitX*3;
      passer.runTargetZ=passer.z+passer.skillMove!.exitZ*3;
      this.lastDecision={...decision,action:"RUN"};
      return;
    }
    if (!takeOpening && !boxPass && oppGkEarly && (shooting || action==="RUN") && inBox &&
        this.possessionTime>.18 && roundKeeper(passer,this.ball,oppGkEarly,this.opponentsOf(passer),this.pressure)) {
      action="RUN";
      passer.runTargetX=passer.x+attackDir*2;
      passer.runTargetZ=passer.z+passer.skillMove!.exitZ*4;
    }
    // A clean corridor at the edge of the area is worth one more touch.
    // Keep urgent finishes when the keeper commits or a defender closes.
    const canAdvance=openRun && distGoal>=22 && this.pressure<.32 &&
      this.possessionTime<2.4 && this.clock.elapsed<this.clock.duration*.96;
    if ((!distantDrive || canAdvance) && !duel && !takeOpening && shooting && !boxPass && openRun &&
        (!readyShot || (distGoal>15 && !gkClose && !boxMustFinish && this.pressure<.3 &&
          !clearChance.gkExposed && this.possessionTime<1.65))) action = "RUN";
    // Bypass normal receive patience only once the first touch is planted.
    const exit = progress < .35 && kickCommitReady(passer.firstTouchTimer,passer.kickTimer,.1)
      ? pressExit(passer,this.teamOf(passer).players,this.opponentsOf(passer),forbid,this.possessionTime)
      : undefined;
    if (exit) {
      passTarget = exit.target;
      action = exit.long ? "LONG_PASS" : "PASS";
    }
    // Preserve quick returns, through balls and clear chances. Re-evaluate
    // the far side after opening the hips so a late marker can cancel the kick.
    const diagonal = !exit && !boxPass && !quickReturn && !mustTakeChance &&
      (this.state===FootballState.PLAYING || this.state===FootballState.AUTOPLAY) &&
      (action==="RUN" || action==="HOLD" || action==="LONG_PASS" || action==="PASS") &&
      decision.action!=="THROUGH" && kickCommitReady(passer.firstTouchTimer,passer.kickTimer,.1)
      ? switchOption(passer,this.teamOf(passer).players,this.opponentsOf(passer),forbid,this.pressure,this.possessionTime)
      : undefined;
    if (diagonal) {
      const aim=diagonalAim(passer,diagonal);
      if (bodyAlignment(passer.facing,aim.x-passer.x,aim.z-passer.z)<.82) {
        passer.switchTarget=aim;
        return;
      }
      passTarget=diagonal;
      action="LONG_PASS";
    }
    this.lastDecision = { ...decision, action, passTarget, passType: diagonal ? "long" : exit ? (exit.long ? "long" : "short") : decision.passType };
    const gk = this.opponentsOf(passer).find((p) => p.isGK);
    const aiAim = aiShotAimIntent({
      shooterX: this.ball.x,
      shooterZ: this.ball.z,
      goalX,
      gkZ: gk?.z, gkX: gk?.x, gkVx: gk?.vx, gkVz: gk?.vz,
      keeperDown: gk?.keeperGrounded, blockers: this.opponentsOf(passer),
      longShot: action === "LONG_SHOT",
      longControl:distGoal>=22 && this.ball.y<.55
        ? stat01(passer.attrs.longShots)*(1-this.pressure)*bodyAlignment(passer.facing,goalX-passer.x,-passer.z)
        : undefined,
      directness:clamp(passer.technique.drive-passer.technique.placement,-1,1),
      powerBias: action === "LONG_SHOT" ? .68+.14*passer.technique.windup : .5,
      facing: passer.facing,
    });
    if (takeOpening) {
      aiAim.aimX=visible/3.15;
      aiAim.bodyAlignment=bodyAlignment(passer.facing,goalX-passer.x,visible-passer.z);
    }
    const fakeBase = {
      moveX: decision.space.dx,
      moveZ: decision.space.dz,
      aimX: action === "SHOT" || action === "LONG_SHOT" ? aiAim.aimX : decision.space.dx,
      aimY: action === "SHOT" || action === "LONG_SHOT" ? aiAim.aimY : 0.2,
      passHold: 0.32,
      pass: true,
      shootHold: 0,
    } as InputIntent;
    this.shootCharge = 0;
    if (action === "RUN" || action === "HOLD") return;
    if (action === "SHOT" || action === "LONG_SHOT") {
      // Pre-turn hips toward goal before the strike window.
      const goalDir = normalize2(goalX - passer.x, aiAim.aimX * 3.15 - passer.z);
      turnFacingToward(passer, goalDir.x, goalDir.z, dt, { turnMul: 1.85 });
      // Back-to-goal finishes: refuse hopeful long shots; close range still mishits.
      if (
        bodyAlignment(passer.facing, goalX - passer.x, 0) < facingKickFloor("shot") &&
        action === "LONG_SHOT"
      ) {
        action = decision.scores.runScore >= 0.1 ? "RUN" : "HOLD";
        return;
      }
      // Settled enough to shoot — box can fire earlier; long shots need a short plant.
      const minShotHold =
        action === "LONG_SHOT"
          ? distantDrive ? .44 : 1.05
          : boxMustFinish || mustTakeChance
            ? 0.18
            : inBox
              ? gkClose
                ? 0.32
                : 0.42
              : isStriker(passer)
                ? 0.48
                : 0.72;
      const settle=inBox && action==="SHOT" ? .18*(1-aiAim.bodyAlignment)+
        .12*(.7-stat01(passer.attrs.composure))+.08*passer.stumbleWeight : 0;
      if (!takeOpening && this.possessionTime < minShotHold+settle && !boxMustFinish && !mustTakeChance) {
        if (passTarget && decision.scores.passScore >= 0.28 && !deepReset(passer,passTarget)) action = "PASS";
        else {
          action = decision.scores.runScore >= 0.1 ? "RUN" : "HOLD";
          return;
        }
      } else {
        // Use a controlled instep for close finishes rather than applying
        // the power-shot spread to every striker outside twelve metres.
        const poise=stat01(.6*passer.attrs.finishing+.4*passer.attrs.composure)*aiAim.bodyAlignment;
        fakeBase.shootHold = action === "LONG_SHOT" ? 1.05 :
          distGoal<19 ? SHOT_PEAK*clamp(.36+.014*distGoal+.09*(1-poise),.4,.69) :
          isStriker(passer) ? .85 : .7;
        const special = action==="SHOT" && gk && this.ball.y<.9
          ? chooseSpecialFinish(passer,gk,this.pressure,aiAim.bodyAlignment) : null;
        if (special && (!takeOpening || special.aim*visible>0)) {
          fakeBase.creativeShot=true;
          fakeBase.shootHold=special.charge*SHOT_PEAK;
          fakeBase.aimX=special.aim;
        }
        let finish:ReturnType<typeof finishChoice>|undefined=action==="SHOT" && !fakeBase.creativeShot && gk && this.ball.y<.65
          ? finishChoice(passer,this.ball,gk,this.pressure,aiAim.bodyAlignment,fakeBase.aimX) : undefined;
        // For a settled shot against a set keeper use more of the available
        // corner. Preserve an exposed net, blocked lanes and rushed contacts.
        if (!takeOpening && gk && !gk.keeperGrounded && distGoal<21 &&
            (finish==="place" || finish==="drive" || finish==="normal") &&
            Math.abs(fakeBase.aimX)>.58 && Math.abs(gk.z)<2.7) {
          const corner=Math.sign(fakeBase.aimX);
          const quality=stat01(.6*passer.attrs.finishing+.4*passer.attrs.composure)
            *aiAim.bodyAlignment*(1-this.pressure);
          const edge=Math.max(Math.abs(fakeBase.aimX),finish==="place" ? 1.045 : 1);
          const aim=fakeBase.aimX+(corner*edge-fakeBase.aimX)*quality;
          if (passingLaneQuality(passer,goalX,aim*3.15,this.opponentsOf(passer),.3)>.52)
            fakeBase.aimX=aim;
        }
        // A prepared forward can slide the ball low beyond a moving
        // keeper instead of lifting a rushed finish into the body.
        if ((finish==="snap" || finish==="normal") && gk && !gk.keeperGrounded && distGoal<12 &&
            Math.abs(fakeBase.aimX)>.52 && poise>.48 && this.pressure<.65 &&
            (Math.abs(gk.vz)>1 || gkClose)) {
          const gap=(gk.x-this.ball.x)/(goalX-this.ball.x || 1);
          const line=this.ball.z+(fakeBase.aimX*3.15-this.ball.z)*gap;
          if (gap>0 && gap<1 && Math.abs(line-gk.z-gk.vz*.13)>.82)
            finish="place";
        }
        if (finish && finish!=="normal") {
          fakeBase.aimY=finish==="lift" ? .42 : finish==="drive" ? -.45 : finish==="place" ? -.72 : -.6;
          // Hit through an open near post before the keeper can reset.
          // Preserve chips and the deliberately exposed goal decision.
          if (!takeOpening && finish!=="lift" && gk && !gk.keeperGrounded &&
              fakeBase.aimX*this.ball.z>2 && Math.abs(fakeBase.aimX)>.65 && distGoal<15 &&
              poise>.43 && this.pressure<.62 && passer.technique.drive>0) {
            finish="drive";
            fakeBase.aimY=-.66;
          }
        }
        if (gk && finish && finish!=="lift" && finish!=="snap" && !takeOpening &&
            !(finish==="place" && !gkClose)) {
          const high=finishHeight(passer,this.ball,gk,fakeBase.aimX,this.pressure,aiAim.bodyAlignment);
          if (high!==undefined) {
            fakeBase.aimY=high;
            finish="drive";
          }
        }
        // Drive underneath the keeper from an angle. Preserve chips,
        // raised finishes over a spread keeper and a vacant goal.
        if (gk && !gk.keeperGrounded && !fakeBase.creativeShot && finish && finish!=="lift" &&
            distGoal<20 && Math.abs(passer.z)>4 && Math.abs(passer.z)>.35*goalDepth &&
            aiAim.bodyAlignment>.68 && fakeBase.aimY<.32 && Math.abs(fakeBase.aimX)>.45) {
          fakeBase.aimY=-.85;
        }
        if (action==="LONG_SHOT" && distGoal>=22 && aiAim.bodyAlignment>.65) {
          const control=stat01(passer.attrs.longShots)*aiAim.bodyAlignment*(1-this.pressure);
          // Leave a margin inside the upright for distance and spin.
          if (!takeOpening) fakeBase.aimX*=1-.28*control;
        }
        this.executeShot(passer, fakeBase, action === "LONG_SHOT", !!fakeBase.creativeShot, aiAim.bodyAlignment,finish);
        return;
      }
    }
    // The defence may have stepped up while the AI was shaping the pass.
    if (action==="THROUGH" && passTarget && offsideDepthM(passTarget,this.ball.x,this.opponentsOf(passer))>1e-6) return;
    const passType: PassType =
      action === "THROUGH" ? "through" : action === "LONG_PASS" ? "long" : action === "CROSS" ? "cross" : "short";
    const passDist = passTarget
      ? passer.distTo(passTarget.x, passTarget.z)
      : passType === "long" || passType === "cross"
        ? 28
        : 14;
    fakeBase.passHold = idealPassHold01(passType, passDist, {
      pressure: this.pressure,
      composure: passer.attrs.composure,
      tempo: stallStyle?.tempo,
    });
    const dir = passTarget
      ? normalize2(passTarget.x - passer.x, passTarget.z - passer.z)
      : { x: decision.space.dx, z: decision.space.dz };
    // Pre-turn toward the pass; only refuse when still badly squared under low pressure.
    turnFacingToward(passer, dir.x, dir.z, dt, { turnMul: 1.9 });
    // Closed-down box finish: don't soft-refuse forever while still shuffling.
    if (
      bodyAlignment(passer.facing, dir.x, dir.z) < facingKickFloor("pass") &&
      this.pressure < 0.72 &&
      !(boxMustFinish && (gkClose || this.pressure > 0.5))
    ) {
      return;
    }
    if (quickReturn && this.combination?.runner === passTarget && passType === "short") fakeBase.quickPass = 1;
    if (exit && dir.x*attackDir<0) fakeBase.quickPass = -1;
    if (boxPass && action==="PASS") fakeBase.quickPass = wideDelivery || (passTarget && (passTarget.x-passer.x)*attackDir<0) ? -1 : 1;
    this.executePass(passer, passTarget, fakeBase, passType, dir);
    if (!exit && passTarget && isBackwardPass(passer, passTarget.x, passTarget.z)) {
      passer.giveAndGoTimer = Math.max(passer.giveAndGoTimer, isStriker(passer) ? 2.45 : 2.1);
      passer.runTargetX = passer.x + attackDir * (isStriker(passer) ? 12.5 : 10);
      passer.runTargetZ = clamp(passer.z * 0.6 + passTarget.z * 0.2, -16, 16);
    } else if (
      passTarget &&
      isStriker(passer) &&
      passType === "short" &&
      Math.abs((passTarget.x - passer.x) * attackDir) < 5 &&
      passer.distTo(passTarget.x, passTarget.z) < 16
    ) {
      // Lateral / drop lay-off: control → release → make the run.
      passer.giveAndGoTimer = Math.max(passer.giveAndGoTimer, 2.35);
      passer.runTargetX = passer.x + attackDir * 11.5;
      passer.runTargetZ = clamp(passer.z * 0.55 + passTarget.z * 0.15, -14, 14);
    }
  }

  private thinkKickOff(kicker: Player, dt: number): void {
    kicker.runTargetX = kicker.x;
    kicker.runTargetZ = kicker.z;
    kicker.vx = 0;
    kicker.vz = 0;
    if (this.possessionTime < KICK_OFF_PASS_DELAY) {
      void dt;
      return;
    }
    const target = chooseKickOffReceiver(kicker, this.teamOf(kicker).players);
    const dir = target
      ? normalize2(target.x - kicker.x, target.z - kicker.z)
      : { x: -kicker.attackSign, z: 0 };
    kicker.facing = Math.atan2(dir.x, dir.z);
    const dist = target ? kicker.distTo(target.x, target.z) : 12;
    // Weight the ritual pass for distance — the old fixed 0.28 hold underhit 8–16 m taps.
    const passHold = Math.min(
      1,
      idealPassHold01("short", dist, { composure: kicker.attrs.composure ?? 70, tempo: 1 }) + 0.08,
    );
    const fake = { moveX: dir.x, moveZ: dir.z, aimX: dir.x, aimY: 0, passHold, pass: true, shootHold: 0 } as InputIntent;
    this.executePass(kicker, target, fake, "short", dir);
  }

  private prepareKeeperRelease(k:Player,kind:ReleaseKind,aim:{x:number;z:number;targetId?:string},
    target?:Player,counter=false,halfway=false):void {
    k.keeperCarry=undefined;
    const yaw=Math.atan2(aim.x-k.x,aim.z-k.z)-k.facing;
    const turn=Math.abs(Math.atan2(Math.sin(yaw),Math.cos(yaw)));
    k.distribution={kind,x:aim.x,z:aim.z,targetId:target?.id ?? aim.targetId,counter,halfway,
      age:0,duration:releaseTime(k,kind,turn)};
    k.counterRunnerId=counter ? target?.id : undefined;
    k.kickSwingRight=k.preferredFoot!=="L";
    k.vx=k.vz=0;
  }

  private positionKeeperRelease(k:Player):void {
    const pose=distributionBall(k.distribution!);
    const fx=Math.sin(k.facing),fz=Math.cos(k.facing);
    const side=pose.side*(k.distribution!.kind==="punt" && !k.kickSwingRight ? -1 : 1);
    this.ball.x=k.x+pose.forward*fx+side*fz;
    this.ball.z=k.z+pose.forward*fz-side*fx;
    this.ball.y=pose.y;
  }

  private advanceKeeperRelease(k:Player,dt:number):void {
    const r=k.distribution!;
    r.age+=dt;
    const target=r.targetId ? this.playerById(r.targetId) : undefined;
    const aim=target && r.counter ? breakAim(k,target,r.kind)
      : target && r.kind!=="punt" ? keeperOutletAimPoint(target) : r;
    k.facing=lerpAngle(k.facing,Math.atan2(aim.x-k.x,aim.z-k.z),Math.min(1,dt/Math.max(dt,r.duration-r.age)));
    // Recheck the lane until the arm starts its final swing or the ball
    // drops away from the gloves. After that, a late interception is live.
    const automatic=this.autoplay || k.side!==this.userSide;
    const canCancel=r.kind==="punt" ? r.duration-r.age>.34 : r.age<.55*r.duration;
    if (canCancel && r.counter && automatic && target && (target.sentOff || target.prone || offsideDepthM(target,k.x,this.opponentsOf(k))>0 ||
        this.opponentsOf(k).some(p=>!p.sentOff && p.distTo(target.x,target.z)<2.2) ||
        passingLaneQuality(k,aim.x,aim.z,this.opponentsOf(k),.45)<.42)) {
      k.distribution=undefined;
      k.counterRunnerId=undefined;
      return;
    }
    if (r.age<r.duration) return;
    this.positionKeeperRelease(k);
    if (r.kind==="punt" || !target) this.puntKeeper(k,{x:aim.x,z:aim.z,targetId:target?.id},r.halfway);
    else this.executeKeeperHandRelease(k,target,r.kind,aim);
    if (r.counter && target && this.passTargetId===target.id) this.throughRunner=target;
  }

  /** A tap finds nearby feet. Hold for a throw or use loft/shoot for a punt. */
  private handleUserKeeperRelease(gk: Player, intent: InputIntent): void {
    const dir=this.aimDir(intent,gk);
    if (intent.loftedPass || intent.shoot || intent.through) {
      this.prepareKeeperRelease(gk,"punt",{x:gk.x+gk.attackSign*(38+Math.min(1.1,intent.passHold)*10),
        z:clamp(dir.z*22,-22,22)});
      return;
    }
    const forbid=this.passForbidIds(gk);
    const throwOut=intent.pass && intent.passHold>=.22;
    const teammates=this.teamOf(gk).players.filter(p=>!p.sentOff && (!throwOut || gk.distTo(p.x,p.z)<=30));
    const opponents=this.opponentsOf(gk);
    const target=choosePassTarget(gk,teammates,opponents,this.ball,dir.x || gk.attackSign,dir.z,
      intent.cross ? "long" : "short",{forbidIds:forbid,style:"buildup"})
      ?? chooseKeeperOutlet(gk,teammates,opponents,forbid);
    if (!target) {
      this.prepareKeeperRelease(gk,"punt",{x:gk.x+gk.attackSign*36,z:clamp(dir.z*16,-18,18)});
      return;
    }
    const delivery=throwOut ? "throw" : keeperPassDelivery(gk.distTo(target.x,target.z),this.pressure);
    this.prepareKeeperRelease(gk,delivery==="kick" ? "punt" : delivery,target,target,
      target.id===gk.counterRunnerId && target.vx*gk.attackSign>1);
  }

  private thinkKeeperDistribution(gk: Player, runner:Player|undefined,dt:number): void {
    if (!gk.keeperCarry) {
      gk.vx=gk.vz=0;
      gk.runTargetX=gk.x;
      gk.runTargetZ=gk.z;
    }
    if (runner) {
      const read=distributionRead(gk);
      const delay=.18+.55*(1-read)+this.pressure*.24*(1-stat01(gk.attrs.composure));
      if (this.possessionTime<delay) return;
      const dist=gk.distTo(runner.x,runner.z);
      const kind=dist<14 ? "roll" : dist<=throwRange(gk) ? "throw" : "punt";
      this.prepareKeeperRelease(gk,kind,runner,runner,true);
      return;
    }
    const decided=decideKeeperDistribution({
      gk,teammates:this.teamOf(gk).players,opponents:this.opponentsOf(gk),
      possessionTime:this.possessionTime,pressure:this.pressure,skipIds:this.passForbidIds(gk),
    });
    if (decided.action==="wait") {
      // When no outlet is ready, keep gaining ground until a lane opens.
      // A spontaneous wait has no fixed release time, so keep both gloves on the ball.
      if(this.possessionTime>.75) advanceCarry(gk,dt,KEEPER_DISTRIBUTE_MAX-this.possessionTime,0);
      return;
    }
    if (decided.action==="punt") this.prepareKeeperRelease(gk,"punt",decided);
    else this.prepareKeeperRelease(gk,decided.delivery==="kick" ? "punt" : decided.delivery,decided.target,decided.target);
  }

  private puntKeeper(gk: Player, decided: {x:number; z:number; targetId?:string|null}, halfway = false): void {
    if (!halfway) {
      const range = 33 + 20 * stat01(gk.attrs.gkKicking ?? gk.attrs.longPassing);
      const scale = Math.min(1, range / Math.max(1, gk.distTo(decided.x, decided.z)));
      if (scale < 1) decided = { ...decided, x:gk.x + (decided.x-gk.x)*scale, z:gk.z + (decided.z-gk.z)*scale };
    }
    const dx = decided.x - this.ball.x;
    const dz = decided.z - this.ball.z;
    gk.facing = Math.atan2(dx, dz);
    // Drop from the hands then clear — solver aims the landing; keep impulse at real punt carry.
    const kick = halfway ? passKickVector(this.ball.x,this.ball.z,decided.x,decided.z,"long")
      : longGoalKick(this.ball.x,this.ball.z,decided.x,decided.z,this.tuning.ballFrictionMultiplier,
          this.env.windZ,releaseQuality(gk,"punt"));
    this.ball.y = 0.28;
    this.recordOffsidePhase(gk);
    kickBall(this.ball,kick.vx,kick.vz,kick.vy);
    this.clearOwner();
    gk.handRelease = false;
    this.ball.lastTouchId = gk.id;
    this.ball.lastTouchSide = gk.side;
    this.ballState = "loose";
    this.incomingAerial = true;
    this.longPassLanding = { x: decided.x, z: decided.z };
    this.passTargetId = decided.targetId ?? null;
    this.stats.passes += 1;
    this.stats.longPasses += 1;
    this.figures[gk.side].passes++;
    this.pendingPassFrom = gk.id;
    this.assistCandidate=gk.id;
    gk.strike(halfway ? .75 : .64,"loft",.94);
  }

  /** Roll or throw from the hands after a claim. */
  private executeKeeperHandRelease(gk: Player, target: Player, delivery: "throw" | "roll",
    aim=keeperOutletAimPoint(target)): void {
    const releaseSkill=releaseQuality(gk,delivery);
    const impulse = keeperHandReleaseVector(
      this.ball.x,
      this.ball.z,
      aim.x,
      aim.z,
      delivery,
      releaseSkill,
    );
    this.ball.y = delivery === "throw" ? 1.68 : .25;
    this.recordOffsidePhase(gk);
    kickBall(this.ball, impulse.vx, impulse.vz, impulse.vy);
    this.incomingAerial = delivery === "throw" && impulse.vy > 2.6;
    this.clearOwner();
    gk.handThrow = delivery === "throw";
    gk.handRelease = true;
    gk.kickTimer = 0.72;
    this.ball.lastTouchId = gk.id;
    this.ball.lastTouchSide = gk.side;
    this.ballState = "loose";
    this.passTargetId = target.id;
    this.longPassLanding = { x: aim.x, z: aim.z };
    this.figures[gk.side].passes++;
    this.pendingPassFrom = gk.id;
    this.assistCandidate = gk.id;
    this.stats.passes += 1;
    // Hand distribution is a short restart — must count toward short pass mix gates.
    this.stats.shortPasses += 1;
  }

  /** Face upfield into open play (respects flipped ends). */
  private faceKeeperToPlay(gk: Player): void {
    if (gk.claimJump?.caught) return;
    gk.facing = gk.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  /**
   * User movement with jockey dual-use:
   * - off ball + light stick → contain (open-soccer stand-off)
   * - off ball + stick into the play → jockey/press shadow
   * - on ball → close-control (movePlayer / stepDribble)
   */
  private controlUserPlayer(
    player: Player,
    intent: InputIntent,
    dt: number,
    moveEx: ReturnType<Match["moveExtras"]>,
  ): void {
    if (intent.jockey && !player.hasBall && !player.isGK) {
      const goalX = player.ownGoalX();
      const stickLen = Math.hypot(intent.moveX, intent.moveZ);
      // Soft stick / hold = contain arc; commit stick toward ball = tighter jockey.
      const mark =
        stickLen < 0.28 && !intent.sprint
          ? containTarget(player, this.ball.x, this.ball.z, goalX)
          : jockeyTarget(player, this.ball.x, this.ball.z, goalX);
      const toMarkX = mark.x - player.x;
      const toMarkZ = mark.z - player.z;
      const markLen = Math.max(.85,Math.hypot(toMarkX, toMarkZ));
      const assist = stickLen > 0.12 ? 0.55 : 0.92;
      const mx = intent.moveX;
      const mz = intent.moveZ;
      intent.moveX = (toMarkX / markLen) * assist + mx * (1 - assist * 0.65);
      intent.moveZ = (toMarkZ / markLen) * assist + mz * (1 - assist * 0.65);
      controlPlayer(player, intent, dt, this.pressure, {
        ...moveEx,
        facingHints: [watchBall(player,this.ball)],
        speedMul: (moveEx.speedMul ?? 1) * (stickLen < 0.28 ? 0.82 : 1),
      });
      intent.moveX = mx;
      intent.moveZ = mz;
      return;
    }
    controlPlayer(player, intent, dt, this.pressure, moveEx);
  }

  private moveExtras(extraHints?: import("./players/FacingControl").FacingHint[]) {
    const facingHints = [...(extraHints ?? [])];
    return {
      accelMul: this.tuning.movementAccelerationMultiplier,
      speedMul: this.tuning.maxSpeedMultiplier,
      turnMul: this.tuning.turnMultiplier,
      drainMul: this.tuning.staminaDrainMultiplier,
      matchDrainScale: staminaMatchDrainScale(this.clock.duration),
      grip: this.env.playerGripMultiplier,
      facingHints,
    };
  }

  /** Prefer the foot on the same side as the kick lateral relative to hips. */
  private spinSign(player: Player) {
    return player.preferredFoot==="L" ? -1 : 1;
  }

  private preferRightKickFoot(player: Player, dirX: number, dirZ: number): boolean {
    const len = Math.hypot(dirX, dirZ) || 1;
    const fx = Math.sin(player.facing);
    const fz = Math.cos(player.facing);
    // Local +X (right) when facing +Z: (fz, -fx) wait — right = (cos, -sin) for yaw around Y with front +Z:
    const rightX = fz;
    const rightZ = -fx;
    return (dirX / len) * rightX + (dirZ / len) * rightZ >= 0;
  }

  private aimDir(intent: InputIntent, passer: Player): { x: number; z: number } {
    const attack = passer.attackSign;
    if (Math.hypot(intent.aimX, intent.aimY) > 0.16) {
      return normalize2(intent.aimX, intent.aimY);
    }
    if (Math.hypot(intent.moveX, intent.moveZ) > 0.12) {
      return normalize2(intent.moveX, intent.moveZ);
    }
    return { x: attack, z: 0 };
  }

  private executePass(passer: Player, target: Player | null, intent: InputIntent, passType: PassType, dir: { x: number; z: number }, planned?: {x:number;z:number}): void {
    const openingKick = this.state === FootballState.KICK_OFF;
    if (target?.isGK && !passer.isGK && intent.quickPass !== -1) target = null;
    const hold01 = clamp(holdPowerCurve(intent.passHold, 1.1), 0.12, 1);
    let delivery: PassType = passType;
    // Explicit chip, or through under heavy pressure → lofted chip over the closing man.
    const press = computePressure(passer, this.opponentsOf(passer)).value;
    {
      const human = !this.autoplay && passer === this.controlled;
      if (delivery === "chip") {
        /* already lofted */
      } else if (delivery === "through" && press > 0.62 && (hold01 > 0.55 || (!human && press > 0.72))) {
        delivery = "chip";
      }
    }
    let distance =
      target ? passer.distTo(target.x, target.z) : delivery === "long" || delivery === "cross" ? 28 : 14;
    const wideService=!openingKick && target!==null && !passer.isGK && !target.isGK &&
      passer.x*passer.attackSign>24 && Math.abs(passer.z)>6 && Math.abs(target.z)<13 &&
      target.x*passer.attackSign>27;
    const cross=wideService && delivery==="cross";
    const cutback=target!==null && wideService && delivery==="short" && passer.x*passer.attackSign>35 &&
      (passer.x-target.x)*passer.attackSign>=0 && Math.abs(target.z)<7 && distance<22;
    const service=cross && target ? crossDelivery(passer,target,this.opponentsOf(passer),press,
      Math.random(),!this.autoplay && passer===this.controlled) : undefined;
    const driven=service?.style==="driven";
    const meeting=service ?? (delivery==="short" ? planned : undefined) ?? (cutback && target ? boxMeeting(passer,target,false) : undefined);
    // Distance-based long: ground "shorts" beyond ~22m should loft and count as long outlets.
    if (delivery === "short" && distance >= 22) delivery = "long";
    else if (delivery === "through" && distance >= 28 && !intent.through) delivery = "long";
    // Aim into the receiver's run (desired / velocity), not static feet + oversized empty lead.
    // Full-backs are overlap-first — leading 35% into desiredX parks the ball in an empty
    // channel while the FB sprints past an underhit meet. Recycle/build goes to feet.
    const fbTarget = !!target && isFullBackOutlet(target);
    const feetFirst =
      fbTarget &&
      delivery !== "through" &&
      delivery !== "chip" &&
      (passer.isGK || (target!.x - passer.x) * passer.attackSign < 14);
    const desireW = feetFirst ? 0.08 : 0.35;
    const velW = feetFirst ? 0.1 : 0.25;
    let destX = target
      ? target.x +
        (target.desiredX !== 0 ? (target.desiredX - target.x) * desireW : target.vx * 0.45) +
        target.vx * velW
      : passer.x + dir.x * distance;
    let destZ = target
      ? target.z +
        (target.desiredZ !== 0 ? (target.desiredZ - target.z) * desireW : target.vz * 0.45) +
        target.vz * velW
      : passer.z + dir.z * distance;
    const diagonal = !openingKick && !passer.isGK && target && delivery==="long" &&
      centralMidfielder(passer) && Math.abs(target.z-passer.z)>=20 && target.z*passer.z<=0 &&
      Math.abs(target.z)>=14 && (target.x-passer.x)*passer.attackSign>=0;
    if (diagonal && target) {
      const aim=diagonalAim(passer,target);
      destX=aim.x;
      destZ=aim.z;
      distance=passer.distTo(destX,destZ);
    }
    if (openingKick && target) {
      destX = target.x;
      destZ = target.z;
      passer.facing = Math.atan2(destX - passer.x, destZ - passer.z);
    }
    if (intent.quickPass && target && !openingKick) {
      const lead = Math.min(.26, distance / 50);
      destX = target.x + target.vx * lead;
      destZ = target.z + target.vz * lead;
    }
    const play = this.combination;
    const relay = delivery==="short" && target && play?.receiver===passer && play.runner.giveAndGoTimer>.15 &&
      (play.runner===target || play.third?.player===target) && target.vx*passer.attackSign>1;
    if (relay && target && !meeting) {
      const lead=combinationLead(passer,target);
      destX=lead.x;
      destZ=lead.z;
      distance=passer.distTo(destX,destZ);
    }
    if (passer.isGK && target) {
      const aim = keeperOutletAimPoint(target);
      destX = aim.x;
      destZ = aim.z;
    }
    if ((delivery === "through" || delivery === "chip") && target) {
      const extraLead = !this.autoplay && passer === this.controlled ? throughLead(intent) : 0;
      const space = planned ?? throughBallAim(passer, target, this.opponentsOf(passer), extraLead);
      destX = space.x;
      destZ = space.z;
      if (planned) distance=passer.distTo(destX,destZ);
    }
    if (meeting) {
      destX=meeting.x;
      destZ=meeting.z;
      distance=passer.distTo(destX,destZ);
    }
    // A longer loft leads the receiver further and widens the delivery error.
    const range = openingKick ? 0 : loftRange(intent)*(cross ? .24 : 1);
    const dx=destX+dir.x*7*range-passer.x, dz=destZ+dir.z*7*range-passer.z;
    const setup=openingKick || passer.isGK ? undefined :
      strikeSetup(passer,this.ball,dx,dz,delivery,press,intent.firstTimeAge!==undefined);
    const align=bodyAlignment(passer.facing,dx,dz);
    const touchScale = firstTouchKickScale(passer.firstTouchTimer) * firstTimeAccuracy(intent.firstTimeAge, align);
    const result = computePassError({
      distance,
      pressure: press,
      bodyAlignment: align * touchScale,
      energy: passer.energy.value,
      attrs: passer.attrs,
      passType: delivery,
      hold01,
    });
    result.angleError *= this.tuningForSide(passer.side).passErrorMultiplier / Math.max(0.55, touchScale);
    result.powerError *= this.tuningForSide(passer.side).passErrorMultiplier / Math.max(0.55, touchScale);
    // Keepers distributing to wide FBs: cut aim scatter so releases don't go for a throw-in.
    if (passer.isGK) result.angleError *= 0.32;
    // Hips-off forced pass: inflate weight error so it underhits or skids wide.
    if (align < facingKickFloor("pass")) {
      result.angleError *= 1.55;
      result.powerError = result.powerError * 1.4 - 1.8;
    }
    const right=setup?.right ?? kickingRight(passer,this.ball,dx,dz);
    const cost=setup?.cost ?? 0;
    result.angleError *= 1 + 2*cost;
    result.powerError *= 1 + cost;
    // A set crosser can pick a running target. Preserve the penalty for
    // pressure, fatigue, poor alignment and stretching onto the weak side.
    if (meeting) {
      const accuracy=stat01(cross ? passer.attrs.crossing??passer.attrs.longPassing : passer.attrs.passing);
      const clean=accuracy*align*passer.energy.value*clamp(1-press-cost,0,1);
      result.angleError*=1-.42*clean;
      result.powerError*=1-.35*clean;
    }
    const offset = rotate2(dx, dz,
      result.angleError * (1 + 1.8 * range));
    destX = passer.x + offset.x;
    destZ = passer.z + offset.z;
    if (passer.isGK) destZ = clampInboundZ(destZ, TOUCHLINE_SAFE_MARGIN + 1);
    const aimed = Math.hypot(intent.moveX, intent.moveZ, intent.aimX, intent.aimY) > 0.22;
    const aiPass = this.autoplay || passer !== this.controlled || !aimed || !target;
    // Only force-remap untargeted long/cross dumps; short/through keep chosen teammates.
    const safe = safePassDestination(passer, destX, destZ, this.teamOf(passer).players, {
      forceForward: aiPass && !openingKick && (delivery === "long" || delivery === "cross") && !target,
      allowBackward: openingKick || (intent.quickPass === -1 && !!target),
    });
    destX = safe.x;
    destZ = safe.z;
    if (target?.isGK && intent.quickPass === -1) {
      destX = target.x + target.attackSign*1.25;
      destZ = target.z;
    }
    if (!this.ballActor.tryClaim("kick", passer.id)) return;
    // Enter PLAYING only after the kick is claimed — never abandon a silent kick-off.
    if (openingKick) this.state = FootballState.PLAYING;
    // A diagonal to a full-back should skip into feet. Solving for the first
    // bounce at the receiver left almost all the pace on the ball at contact.
    const wideOutlet = passer.isGK && target && isFullBackOutlet(target) &&
      delivery === "long" && distance < 46;
    const kick = service && !driven
      ? aerialDeliveryVector(this.ball.x,this.ball.z,this.ball.y<.25 ? .28 : this.ball.y,
          destX,destZ,service.time,service.height)
      : passKickVector(this.ball.x, this.ball.z, destX, destZ, driven ? "short" : delivery, !!wideOutlet, cutback || driven);
    const strengthScale = strengthKickScale(passer.attrs.strength);
    // Kick is already calibrated to stepBall — only apply small error/strength, not mode speed mul
    // (mode mul was undershooting catchable arrivals after the solver).
    const execScale = clamp(1 + result.powerError / 22, 0.9, 1.1) * clamp(strengthScale, 0.92, 1.08);
    const modeNudge = clamp(this.tuning.passSpeedMultiplier, 0.92, 1.08);
    if (this.ball.y < 0.25) this.ball.y = 0.28;
    // A balanced wall player can use the incoming pace to keep the return
    // moving. A twisting or rushed contact still takes pace off the ball.
    const cushion=relay && !meeting ? align*stat01(.55*passer.attrs.passing+.45*passer.attrs.control)*
      (1-clamp(press,0,1)) : 0;
    // The aerial solver already accounts for flight time and gravity.
    // Keep technique error but avoid shortening both pace and hang time.
    // Drive long pull-backs through the closing lane. Keep the original
    // touch on short layoffs and leave manual power under player control.
    const pullback=cutback && (this.autoplay || passer!==this.controlled) &&
      (passer.x-destX)*passer.attackSign>2;
    const pace=pullback ? 1+.2*clamp((distance-5)/8,0,1)*(1-cost) : 1;
    const weight = service && !driven ? 1+.55*(execScale-1)-.15*cost : wideOutlet ? clamp(execScale*modeNudge,.95,1.04) :
      pace*execScale*modeNudge*(1-(.32-.19*cushion)*cost);
    const loftVy = kick.vy * (wideOutlet ? 1 : service && !driven ? 1+.22*(execScale-1)-.08*cost : execScale*(1-.32*cost));
    kickBall(this.ball, kick.vx * weight, kick.vz * weight, loftVy);
    // Instant directional passes have no hold phase. Show the delivered pace briefly.
    this.passFeedback = { player: passer, until: this.time + .32,
      power: intent.quickPass && !intent.loftedPass ? clamp(Math.hypot(this.ball.vx, this.ball.vz) / 30, 0, 1) : hold01 };
    if (delivery==="cross" || delivery==="long") {
      const quality = stat01(delivery==="long" ? passer.attrs.longPassing : passer.attrs.crossing ?? passer.attrs.longPassing);
      const spin = service?.spin ?? (delivery==="cross" ? .48+.55*quality : .16+.24*quality);
      shapeFlight(this.ball,(right ? 1 : -1)*spin*(setup ? .68+.38*setup.quality : 1),Math.hypot(destX-this.ball.x,destZ-this.ball.z));
    }
    this.stats.passApexSamples.push(BALL_RADIUS + (loftVy * loftVy) / (2 * BALL_GRAVITY));
    if (this.stats.passApexSamples.length > 800) {
      this.stats.passApexSamples.splice(0, this.stats.passApexSamples.length - 800);
    }
    this.clearOwner();
    // Plant after kick — can't remagnet / second-kick instantly.
    passer.kickSwingRight = right;
    const effort=clamp(Math.hypot(this.ball.vx,this.ball.vz)/27,.16,1);
    const duration=setup ? (loftVy>3 ? .45 : .3+.11*effort)*setup.recovery : .48;
    passer.strike(duration, loftVy > 3 ? "loft" : "pass", effort,
      setup && (cross || cutback) ? {...setup,service:cross ? "cross" : "cutback",crossStyle:service?.style} : setup);
    passer.firstTouchTimer = Math.max(passer.firstTouchTimer, 0.12);
    // Release window: the ball is leaving the boot, so a marker standing on the passer cannot
    // vacuum it up in the very first frames (a lane-block still happens once it travels on).
    for (const o of this.opponentsOf(passer)) {
      if (!o.isGK && o.distTo(this.ball.x, this.ball.z) < 2.0) o.kickTimer = Math.max(o.kickTimer, 0.26);
    }
    this.assistCandidate = passer.id;
    this.ball.lastTouchId = passer.id;
    this.ball.lastTouchSide = passer.side;
    this.ballState = "loose";
    {
      const kickDir = normalize2(kick.vx, kick.vz);
      const human = !this.autoplay && passer === this.controlled;
      const lofted = delivery === "long" || (delivery === "cross" && !driven) || delivery === "chip";
      // Routine ground passes: no AI banana — curve was missing the 1.45 m collect radius.
      this.aftertouch = openAftertouch({
        kind: "pass",
        dirX: kickDir.x,
        dirZ: kickDir.z,
        technique: passer.attrs.passing * 0.5 + passer.attrs.composure * 0.3 + (passer.attrs.crossing ?? passer.attrs.longPassing) * 0.2,
        strengthMul: this.tuning.aftertouchMultiplier * (human ? 1 : lofted ? 0.32 : 0.05),
        aiSide: intent.quickPass ? 0 : human ? null : !lofted ? 0 : aiCurveSide(destZ, this.ball.z, { dirX: kickDir.x, dirZ: kickDir.z }),
      });
    }
    this.stats.passes += 1;
    if (delivery === "short") this.stats.shortPasses += 1;
    if (delivery === "long") this.stats.longPasses += 1;
    if (delivery === "through" || delivery === "chip") this.stats.throughBalls += 1;
    if (delivery === "cross") this.stats.crosses += 1;
    {
      const width = Math.abs(destZ - passer.z);
      const ahead = (destX - passer.x) * passer.attackSign;
      const dist = Math.hypot(destX - passer.x, destZ - passer.z);
      this.stats.passDistanceSum += dist;
      if (ahead >= 10) {
        this.stats.progressivePasses += 1;
        this.stats.progressivePassDistance += ahead;
      }
      if (delivery !== "cross" && width > 16 && ahead < 10) this.stats.crossFieldPasses += 1;
    }
    this.incomingAerial = delivery === "long" || (delivery === "cross" && !driven) || delivery === "chip";
    this.figures[passer.side].passes++;
    this.pendingPassFrom = passer.id;
    this.lastPassFrom = passer.id;
    this.recentPassIds.push(passer.id);
    if (target) this.recentPassIds.push(target.id);
    // Keep forbid short so build-up can recirculate without starving all outlets.
    if (this.recentPassIds.length > 3) this.recentPassIds.splice(0, this.recentPassIds.length - 3);
    const returnDist = target ? passer.distTo(target.x, target.z) : 99;
    // Avoid one-two loops between two close players — only invite a return if they spread.
    this.combination = !openingKick && !relay && delivery === "short" && target
      ? planCombination(passer, target, this.opponentsOf(passer), this.teamOf(passer).players,
          this.partnerships.anticipation(passer,target)) : null;
    if (this.combination?.anticipation) this.stats.familiarRuns++;
    passer.followPass = !openingKick && target && !target.isGK && !passer.isGK &&
      (target.x-passer.x)*passer.attackSign > 1 && delivery !== "cross"
      ? {x:passer.x, z:passer.z, remaining:2.25} : null;
    passer.giveAndGoTimer = this.combination ? RUN_WINDOW : returnDist >= 10 ? 1.55 : 0.35;
    this.longPassLanding = {x:destX,z:destZ};
    if (cross) this.longPassLanding.cross=true;
    if (cross || cutback) this.longPassLanding.fromZ=passer.z;
    this.passVector = normalize2(kick.vx, kick.vz);
    // Keep the receiver moving through a led return instead of checking back to feet.
    // Square returns still need a side-foot collection. Through-ball reception
    // waits for the ball to overtake the runner, which can miss a crossfield pass.
    const runningReturn = relay && target && !meeting &&
      (target.x-passer.x)*passer.attackSign > Math.abs(target.z-passer.z) &&
      (destX-target.x)*passer.attackSign>1;
    this.throughRunner = (passType === "through" || runningReturn) && !openingKick ? target : null;
    this.passTargetId = target?.id ?? null;
    if (openingKick) {
      this.clearOffsidePhase();
    } else {
      this.recordOffsidePhase(passer);
      // Keep passTargetId even when the target is offside — they must chase/interfere to award the flag.
    }
    if (target && !target.isGK && !this.autoplay && passer === this.controlled &&
        target.side === this.userSide && !this.offsidePassIds.has(target.id)) {
      this.controlled = target;
      this.switchLock = 0;
      this.queuedKick = null;
      const partnerRuns=this.cooperative && target===this.coop?.runner
        ? (this.coop.p2Leads ? this.cooperative.p1.userOwnRuns : this.cooperative.options.secondRuns)
        : this.userOwnRuns;
      this.userReceive = new UserReceive(target, partnerRuns);
    } else if (
      target &&
      target.side === this.userSide && (!this.controllingKeeper || passer === this.controlled) &&
      (delivery === "long" || delivery === "through" || delivery === "chip") &&
      !this.offsidePassIds.has(target.id)
    ) {
      this.controlled = target;
    }
  }

  private executeShot(
    passer: Player,
    intent: InputIntent,
    longShot = false,
    charged = false,
    alignmentHint = 1,
    finish?: ReturnType<typeof finishChoice>,
  ): void {
    const hold01 = clamp(intent.shootHold / SHOT_PEAK, 0, 1);
    const goalX = passer.oppGoalX();
    const manual = !this.autoplay && passer === this.controlled;
    // A free finish inside the six-yard box needs less force. Keep the
    // manual shot modifier and independent aim under the player's control.
    const placed = (manual ? intent.jockey :
      finish==="place" || (!finish || finish==="normal") && !longShot && passer.distTo(goalX,0) < 7 && this.pressure < .5 && intent.aimY < 0);
    const aim = manual ? finishAim(intent, this.invertShotY) : aimOnGoal(intent.aimX, intent.aimY, false);
    const distGoal = passer.distTo(goalX, 0);
    const isHeader = this.ball.y > 1.45;
    // Real hips vs goal — human and AI both gated by facing, not a flat 0.75.
    const hips = bodyAlignment(passer.facing, goalX - passer.x, aim.x - passer.z);
    const keeper=passer.side==="home" ? this.away.gk() : this.home.gk();
    const threat=isHeader ? 0 : finishPressure(passer,keeper,this.ball,hips);
    const shotPressure=this.pressure+(1-this.pressure)*threat;
    const setup=isHeader ? undefined : strikeSetup(passer,this.ball,goalX-passer.x,aim.x-passer.z,
      "shot",shotPressure,intent.firstTimeAge!==undefined,placed);
    const contact = intent.firstTimeAge !== undefined && setup ? firstTimeContact(
      setup.across, passer.preferredFoot, this.ball.y, this.ball.vy,
      (this.ball.vz*(goalX-passer.x)-this.ball.vx*(aim.x-passer.z))/Math.max(1,Math.hypot(goalX-passer.x,aim.x-passer.z)),
      setup.skill*100,setup.right) : null;
    const touchScale = firstTouchKickScale(passer.firstTouchTimer) *
      firstTimeAccuracy(intent.firstTimeAge, hips) * (contact?.control ?? 1);
    const alignment = clamp(Math.min(hips, alignmentHint) * touchScale, 0.12, 1);
    const result = computeShot({
      distance: distGoal,
      pressure: shotPressure,
      bodyAlignment: alignment,
      energy: passer.energy.value,
      attrs: passer.attrs,
      hold01,
      isHeader,
      shotKind: longShot || hold01 > 0.85 ? "long" : distGoal < 12 ? "close" : hold01 > 0.7 ? "power" : "normal",
      overcharged: false,
    });
    const driven = charged && !isHeader && !intent.independentAim && !intent.creativeShot;
    const release = charged && !isHeader ? timedStrike({
      charge:hold01, strength:passer.attrs.shotPower,
      technique:distGoal > 20 ? passer.attrs.longShots : passer.attrs.finishing,
      energy:passer.energy.value, alignment, pressure:shotPressure,
      keeperZ:this.opponentsOf(passer).find(p=>p.isGK)?.z ?? 0,
      aimZ:aim.x, aimHeight:driven ? (placed ? .48 : 1.32) : aim.y,
    }) : null;
    if (release) result.power = release.speed;
    else if (!isHeader) {
      // Give a close finish less pace than a drive from distance.
      const demand = clamp(distGoal/26,0,1);
      const strength = stat01(passer.attrs.shotPower);
      // A low instep drive uses the same swing as a rising one. Let a
      // balanced striker follow through when there is room beyond the keeper.
      const swing = longShot && !manual ? 3.6*strength*alignment :
        finish==="drive" || finish==="normal"
        ? 4*clamp((distGoal-5)/5,0,1)*alignment*(1-shotPressure)*strength
        : 1.4*intent.aimY;
      result.power = (15 + 6*strength + demand*(5 + strength*4) + swing)
        * (.86 + .14*passer.energy.value) * (1-.08*shotPressure);
    }
    result.dx *= this.tuningForSide(passer.side).shotErrorMultiplier / Math.max(0.55, touchScale);
    result.dy *= this.tuningForSide(passer.side).shotErrorMultiplier / Math.max(0.55, touchScale);
    if (setup && distGoal<18 && !longShot) {
      const poise=finishingPoise(passer,alignment,shotPressure,setup.strain);
      result.dx*=poise;
      result.dy*=poise;
    }
    if (alignment < facingKickFloor("shot")) {
      result.dx *= 1.45;
      result.dy += 0.55;
      result.power *= 0.82;
    }
    if (finish) this.stats.openPlayFinishes[finish]++;
    if (finish==="lift") result.power*=.86;
    if (finish==="drive") result.power*=1+(.065+.065*alignment*(1-shotPressure))*stat01(passer.attrs.shotPower);
    if (finish==="snap") result.power*=.94;
    if (placed && !isHeader) {
      const accuracy = .86 - .26 * stat01(passer.attrs.finishing) * alignment;
      // Keep pace on an inside-foot shot across goal from outside the
      // six-yard box. Tap-ins and manual placement retain their soft touch.
      const range=clamp((distGoal-6)/4,0,1);
      result.power *= .81 + (finish==="place" && !manual ?
        .38*range*alignment*stat01(passer.attrs.finishing)*(1-.35*shotPressure) : 0);
      result.dx *= accuracy;
      result.dy *= accuracy;
    }
    if (contact && release?.kind === "clean" && !intent.creativeShot) {
      // Redirect a square pass low, using the pace already on the ball.
      // Preserve explicit aiming and the original power window.
      result.power *= contact.control * (1 + .05*contact.redirect);
      result.dx *= (1 - .2*contact.redirect) / contact.control;
      if (!intent.independentAim) {
        result.dy += contact.volley * (.16 - .06*this.ball.vy);
        result.dy -= .32 * contact.redirect;
      }
    }
    const right = setup?.right ?? passer.kickSwingRight;
    if (setup) {
      const cost=setup.cost;
      result.power *= 1-cost;
      result.dx *= 1+2*cost;
      result.dy *= 1+cost;
    }
    const late = release && release.kind !== "clean";
    const creative = intent.creativeShot && release?.kind === "clean"
      ? creativeFinish(hold01, distGoal, aim.x, this.opponentsOf(passer).find(p=>p.isGK)?.z ?? 0, passer.z)
      : null;
    const finesse = creative && creative.lift===null && setup
      ? finesseProfile(passer.attrs,alignment,setup.strain,shotPressure,passer.energy.value,
          hold01,passer.preferredFoot,right) : null;
    if (creative) result.power = Math.min(result.power, creative.speed);
    if (finesse) {
      result.dx *= finesse.spread;
      result.dy *= finesse.spread;
      result.power *= finesse.pace;
    }
    const curl=finish==="place" && !manual && !creative && !isHeader && !late
      ? placedCurl(passer,right,aim.x,distGoal,alignment,shotPressure) : 0;
    const targetZ = late ? release.z : (creative?.z ?? aim.x) + result.dx;
    // A well set instep can punch through a clear lane from distance.
    // Preserve the manual timing window, placement and special finishes.
    const rangeStrike=distGoal>=22 && this.ball.y<.55 && !late && !placed && !creative &&
      (manual ? release && release.effort>=.8 : longShot && !release);
    const grassDrive=rangeStrike && alignment>.65 && (manual ? driven || aim.y<.55 : intent.aimY<-.5);
    if (grassDrive) {
      const quality=stat01(.6*passer.attrs.shotPower+.4*passer.attrs.longShots);
      const connection=quality*alignment*(1-shotPressure)*(release?.effort ?? 1);
      result.power*=1+(.11+(manual ? .07 : 0))*connection;
    }
    // A rising drive can clear the bar, especially off a poor plant.
    const climb=longShot && !manual && distGoal>=22 ?
      clamp((intent.aimY-.55)*2.5,0,1)*(1.05+.65*(1-alignment)+.45*shotPressure) : 0;
    const targetY = late ? release.height : release
      ? (creative?.height ?? release.height) + result.dy * (.08 + .55*release.effort)
      : aim.y + result.dy + climb + 1.42*curl;
    const dx = goalX - this.ball.x;
    const dz = targetZ - this.ball.z;
    const dist = Math.hypot(dx, dz) || 1;
    const power =
      result.power *
      this.tuning.shotPowerMultiplier *
      (passer.boosting ? SPEED_BURST_SHOT_MUL : 1) *
      (isStriker(passer) ? 1.06 : 1);
    // Account for drag and the actual release height. Close finishes can
    // stay low, and long efforts can miss high rather than being capped at the bar.
    const flightT = clamp(Math.expm1(0.014 * dist) / (0.014 * power), 0.13, 1.65);
    const aimedLift = clamp((targetY - this.ball.y) / flightT * (1 + 0.007 * dist)
      + (0.5 * BALL_GRAVITY - 0.65) * flightT, -3, isHeader ? 6.5 : 12);
    // A distant or underpowered strike may bounce before goal. Do not
    // turn it into a lob by trying to fly the entire distance.
    // A low angled strike should skim the pitch, not fly in an arc
    // that merely ends low. Retain high mishits and manual power timing.
    const skim=!curl && !creative && !late && !isHeader && this.ball.y<.42 && aim.y<=.32 &&
      targetY<.7 && distGoal<20 && Math.abs(passer.z)>4 && alignment>.62 &&
      (manual ? intent.independentAim : !!finish && finish!=="lift");
    // Ease out the close-range skim on longer diagonal AI finishes.
    // A full skim from 19 m bounces well before it reaches the keeper.
    const skimWeight=manual ? 1 : clamp((20-distGoal)/(20-PENALTY_AREA_LENGTH),0,1);
    const skimCap=1.55+.85*(1-alignment)+.55*shotPressure;
    // A low drive skips off the turf before reaching the keeper.
    const lift = grassDrive ? clamp(3.6+targetY+1.4*(1-alignment)+shotPressure,2.7,5.4) :
      skim ? aimedLift-skimWeight*Math.max(0,aimedLift-skimCap) :
      creative ? creative.lift ?? aimedLift : release?.kind === "high" ? Math.min(18, Math.max(aimedLift, targetY / flightT + .5*BALL_GRAVITY*flightT))
      : release && (driven || release.effort < .66)
        ? clamp(aimedLift, 0, Math.min(7, power * (.048 + .22*release.effort)))
        : aimedLift;
    this.clearOwner();
    this.recordOffsidePhase(passer);
    passer.kickSwingRight = right;
    const effort=release?.effort ?? clamp(power/30,.3,1);
    passer.strike(setup ? (.29+.105*effort)*setup.recovery : .36, "shot", effort,
      finesse && setup ? {...setup, finesse:true} : setup);
    passer.firstTouchTimer = Math.max(passer.firstTouchTimer, 0.1);
    this.shotTarget = null;
    this.stats.shots += 1;
    if (distGoal > 23) this.stats.longShots += 1;
    this.events.emit("SHOT", { playerId: passer.id, power });
    this.shootCharge = 0;
    this.stadium?.crowd.setReaction(passer.side === "home" ? "HOME" : "AWAY", "cheer", distGoal < 18 ? .67 : .35);
    this.stadium?.crowd.setReaction(passer.side === "home" ? "AWAY" : "HOME", "down", .18);
    this.ball.lastTouchId = passer.id;
    this.ball.lastTouchSide = passer.side;
    // Keep prior passer as assist candidate; cleared on turnover / new pass.
    if (this.assistCandidate === passer.id) this.assistCandidate = null;
    // Strike over the ball on a controlled, waist-high long drive.
    // Less backspin lets the flight drop in front of the keeper, while
    // very low efforts and leaning-back strikes retain their own arcs.
    const dip=longShot && !manual && !creative && !isHeader && distGoal>=22 &&
      intent.aimY>=-.32 && intent.aimY<.72 && alignment>.72
      ? stat01(passer.attrs.longShots)*alignment*(1-.55*shotPressure)
        *clamp(.9+.45*passer.technique.windup+.2*passer.technique.drive,.45,1.45) : 0;
    // Start a topspin drive slightly higher so it can drop past the
    // keeper. Compensate only part of the extra downward acceleration.
    const strikeLift=lift+(dip>0 && !driven ? .58*dip*Math.min(1,flightT) : 0);
    kickBall(this.ball, (dx / dist) * power, (dz / dist) * power, strikeLift,
      grassDrive ? {backspin:-.28} : driven ? {backspin: .04} : dip>0 ? {backspin:-1.18*dip} : undefined);
    this.pendingPassFrom = null;
    if (!isHeader) {
      const technique = setup?.quality ?? stat01(passer.attrs.shooting);
      const spin = grassDrive ? .09*technique : curl ? .42+.8*curl : finesse ? finesse.curl*clamp((dist-4)/8,0,1)
        : (creative ? .12 : placed ? .86 : .62)*technique*clamp((dist-6)/13,0,1);
      shapeFlight(this.ball,(right ? 1 : -1)*spin,dist);
    }
    this.shotKind = isHeader ? "header" : "open";
    this.startShot(passer);
    // Gate aerial from real loft — flat lasers with lift~1–3 must not use header/air collect.
    const apexApprox = BALL_RADIUS + (strikeLift * strikeLift) / (2 * BALL_GRAVITY);
    this.stats.shotApexSamples.push(apexApprox);
    if (this.stats.shotApexSamples.length > 200) {
      this.stats.shotApexSamples.splice(0, this.stats.shotApexSamples.length - 200);
    }
    this.incomingAerial = (longShot && !grassDrive) || isHeader || apexApprox >= 1.55;
    {
      const human = !this.autoplay && passer === this.controlled;
      const tech =
        passer.attrs.finishing * 0.35 +
        passer.attrs.shooting * 0.35 +
        passer.attrs.composure * 0.3;
      this.aftertouch = openAftertouch({
        kind: "shot",
        dirX: dx / dist,
        dirZ: dz / dist,
        technique: tech,
        strengthMul:
          this.tuning.aftertouchMultiplier *
          (human ? 1 : 0.32 * aiAftertouchStrengthMul(distGoal)),
        aiSide: human ? null : aiCurveSide(targetZ, this.ball.z, { dirX: dx / dist, dirZ: dz / dist }),
      });
      // shapeFlight already compensates for the striking boot's spin.
      // Adding a second scripted bend sent long drives beyond the post.
      if (!human && (finish==="place" || (longShot && distGoal>=22))) this.clearAftertouch();
      else if (driven || grassDrive) this.aftertouch.liftApplied = true;
      if (human && this.aftertouch && Math.hypot(intent.aimX, intent.aimY) > .15) {
        this.aftertouch.rightStickOnly = intent.independentAim;
        this.aftertouch.releaseStick = { x: intent.aimX, z: intent.aimY };
      }
    }
  }

  private handleTackles(intent: InputIntent): void {
    if (!this.autoplay && (intent.tackle || (intent.shoot && this.possessing && this.possessing.side !== this.userSide))) this.beginSlideChallenge(this.controlled, true);
  }

  private maybeAiTackle(): void {
    // A beaten presser can be behind the play. Give one covering player
    // the first chance to cut across an exposed ball near goal.
    const runner = this.possessing;
    if (runner && !runner.isGK && this.ball.y<=.72 && Math.abs(runner.z)<14 &&
        Math.abs(runner.x-runner.oppGoalX())<19 && runner.vx*runner.attackSign>1.2) {
      const defence = this.opponentsOf(runner);
      if (defence.some(p=>!p.sentOff && p.sliding && p.distTo(runner.x,runner.z)<3)) return;
      let cover: Player | undefined, best = .42;
      for (const p of defence) {
        if (p.sentOff || p.isGK || p.prone || p.getUpTimer || p.slideRecoverTimer || p.kickTimer ||
            p.tackleCooldown || p.pokeTimer || p.jumpTimer || p.energy.value<SLIDE_MIN_ENERGY+.08 ||
            (!this.autoplay && p===this.controlled) || !isThroughOnGoal(runner,p)) continue;
        const score = rescueWindow(p,runner,this.ball);
        if (score>best) { best=score; cover=p; }
      }
      if (cover) {
        this.beginSlideChallenge(cover,false,true);
        if (cover.sliding) return;
      }
    }

    // Routine challenges stay with the presser.
    if (this.possessing && this.pressingId) {
      const presser = this.playerById(this.pressingId);
      if (presser && presser.side !== this.possessing.side && !presser.isGK &&
          (this.autoplay || presser!==this.controlled)) {
        const through = isThroughOnGoal(this.possessing, presser);
        const defensiveRole = isDefensiveSlideRole(presser);
        if ((defensiveRole || through) && (!through || rescueWindow(presser,this.possessing,this.ball)>.18)) {
          const decision = shouldAiSlideTackle({
            distance: presser.distTo(this.possessing.x, this.possessing.z) / this.tuning.tackleWindowMultiplier,
            ballDistance: presser.distTo(this.ball.x, this.ball.z),
            pressure: this.pressure,
            possessionTime: this.possessionTime,
            cooldown: presser.tackleCooldown,
            recoverTimer: presser.slideRecoverTimer,
            energy: presser.energy.value,
            fromBehind: approachFromBehind(presser, this.possessing),
            throughOnGoal: through,
            commitment: through ? 1 : clamp(1-.21*presser.style.patience
              +pokeTiming(presser,this.possessing,this.ball)
              -.55*challengeStep(presser,this.ball).strain,.35,1.3),
            ballLoose: false,
            tackling: tacklingStat(presser),
            aggression: presser.attrs.aggression ?? presser.attrs.defending,
            defensiveRole,
            defending: true,
          });
          if (decision.attempt) this.beginSlideChallenge(presser, false);
        }
      }
    }

    // Loose ball: only defending-side defenders cutting out an opponent pass — never attacking retrieves.
    if (!this.possessing && !this.incomingShot) {
      const speed = Math.hypot(this.ball.vx, this.ball.vz);
      if (speed < 5.5) return;
      const lastSide = this.ball.lastTouchSide;
      if (!lastSide) return;
      const defendingSide: "home" | "away" = lastSide === "home" ? "away" : "home";
      // User-controlled side in a live match still chooses their own slides.
      if (!this.autoplay && defendingSide === this.userSide) return;
      const team = defendingSide === "home" ? this.home : this.away;
      let best: Player | null = null;
      let bestD = Infinity;
      for (const p of team.players) {
        if (p.sentOff || p.isGK || p.sliding || p.slideRecoverTimer > 0 || p.tackleCooldown > 0) continue;
        if (!isDefensiveSlideRole(p) || p.kickTimer>0 || p.ballControlLockout>0) continue;
        // A player chasing a pass already travelling away cannot slide
        // backwards into the release. Still allow a defender cutting across.
        if ((p.x-this.ball.x)*this.ball.vx + (p.z-this.ball.z)*this.ball.vz <= 0) continue;
        const d = p.distTo(this.ball.x, this.ball.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (!best) return;
      const decision = shouldAiSlideTackle({
        distance: bestD,
        ballDistance: bestD,
        pressure: 0.35,
        possessionTime: 1,
        cooldown: best.tackleCooldown,
        recoverTimer: best.slideRecoverTimer,
        energy: best.energy.value,
        fromBehind: 0,
        throughOnGoal: false,
        ballLoose: true,
        tackling: tacklingStat(best),
        aggression: best.attrs.aggression ?? best.attrs.defending,
        defensiveRole: true,
        defending: true,
        opponentPassInFlight: true,
      });
      if (decision.attempt) this.beginSlideChallenge(best, false);
    }
  }

  /** User / AI commits to a slide toward the ball (and carrier if present). */
  private beginSlideChallenge(defender: Player, timed: boolean, rescue=false): void {
    if (!timed && (defender===this.secondControlled || defender===this.coop?.runner)) return;
    if (defender.isGK || defender.sentOff || defender.sliding || defender.prone || defender.getUpTimer>0 ||
        defender.pokeTimer>0 || defender.jumpTimer>0 || this.ball.y > .72 ||
        this.possessing?.isGK || this.state === FootballState.KICK_OFF) return;
    if (defender.tackleCooldown > 0 || defender.slideRecoverTimer > 0) return;
    if (defender.energy.value < SLIDE_MIN_ENERGY) return;
    if (this.possessing && this.possessing.side === defender.side) return;

    const carrier=this.possessing;
    if (!timed && carrier && inPenaltyArea(carrier.x,carrier.z,defender.side,this.endsFlipped)) {
      // Don't dive through the carrier to reach a shielded ball. With a
      // teammate screening the shot, keep pressing on foot instead.
      if (defender.distTo(this.ball.x,this.ball.z)>defender.distTo(carrier.x,carrier.z)+.22) return;
      const dx=carrier.oppGoalX()-carrier.x, dz=-carrier.z;
      const length=Math.max(.01,Math.hypot(dx,dz));
      if (this.opponentsOf(carrier).some(p=>{
        if (p===defender || p.isGK || p.sentOff || p.sliding || p.prone || p.getUpTimer || p.slideRecoverTimer) return false;
        const x=p.x-carrier.x, z=p.z-carrier.z;
        const depth=(x*dx+z*dz)/length;
        return depth>.35 && depth<length && Math.abs(x*dz-z*dx)/length<1.45;
      })) return;
    }

    const target =
      !rescue && this.possessing && this.possessing.side !== defender.side
        ? { x: this.ball.x * 0.65 + this.possessing.x * 0.35, z: this.ball.z * 0.65 + this.possessing.z * 0.35 }
        : { x: this.ball.x, z: this.ball.z };
    const dist = defender.distTo(target.x, target.z);
    defender.tripSide = 0;
    if (dist > SLIDE_COMMIT_RANGE + 1.2) {
      // Way too early — short stumble, long recovery.
      defender.slideDuration = 0;
      defender.tackleCooldown = TACKLE_COOLDOWN * 0.7;
      defender.slideRecoverMax = SLIDE_RECOVER_EARLY * 0.55;
      defender.slideRecoverTimer = defender.slideRecoverMax;
      defender.energy.spend(SLIDE_STAMINA_COST * 0.45);
      defender.vx *= 0.35;
      defender.vz *= 0.35;
      return;
    }

    // Commit once, leading the moving ball by the estimated time to boot contact.
    const lead = clamp((dist - .85) / SLIDE_SPEED, 0, .16);
    const motion = rescue && this.possessing ? this.possessing : this.ball;
    const contact = { x: target.x + motion.vx * lead, z: target.z + motion.vz * lead };
    const stance = challengeStep(defender,contact);
    const wanted = slideAimDir(defender,contact);
    const aim = slideLine(defender,wanted,stance);
    // AI stays upright when the predicted ball path lies outside the slide.
    if (!timed && (aim.x*wanted.x+aim.z*wanted.z<0 || Math.abs(aim.x*wanted.z-aim.z*wanted.x)*dist>.65)) return;
    defender.plant = undefined;
    defender.slideReadiness = stance.ready;
    defender.slideRecoveryScale = stance.recovery;
    defender.slideStartDistance = dist;
    defender.slideFoot = stance.side;
    defender.slideStyle = rescue || dist>SLIDE_COMMIT_RANGE*.85 ? "stretch"
      : Math.abs(stance.across)>.55-.14*defender.style.hook && stance.ready>.42 ? "sweep" : "straight";
    defender.slideRecoverMax = 0;
    defender.sliding = true;
    defender.slideDuration = SLIDE_DURATION * (0.88 + stat01(tacklingStat(defender)) * 0.22);
    defender.slideTimer = defender.slideDuration;
    defender.slideDirX = aim.x;
    defender.slideDirZ = aim.z;
    defender.jockeying = false;
    defender.tackleCooldown = TACKLE_COOLDOWN;
    defender.energy.spend(SLIDE_STAMINA_COST);
    defender.vx = aim.x * SLIDE_SPEED;
    defender.vz = aim.z * SLIDE_SPEED;
    this.stats.tackles += 1;
    this.currentTacklerId = defender.id;
    this.slideTimed.set(defender.id, timed);
    if (dist > SLIDE_COMMIT_RANGE * 0.72) {
      // Early commit — shorter contact window / flagged for longer recover on miss.
      defender.slideTimer *= 0.85;
      defender.slideDuration = defender.slideTimer;
    }
  }

  private tryGroundClearance(p: Player, input: InputIntent): boolean {
    const b = this.ball;
    if (p.isGK || p.sentOff || p.sliding || p.slideRecoverTimer <= 0 || p.kickTimer > 0 ||
        (!p.slideDuration && !p.tripSide) || (this.pressingWithPass && p === this.controlled) ||
        (this.possessing && this.possessing !== p) || b.y > .55 || p.distTo(b.x,b.z) > 1.28) return false;
    const shot = input.shoot || input.shootPressed || input.shootHeld;
    if (!shot && !input.pass && !input.passHeld && !input.quickPass && !input.through && !input.cross) return false;
    // From the turf, sweep upfield or towards touch, with limited control over direction.
    const wide = Math.abs(input.moveZ) > .18 ? input.moveZ : (b.z >= 0 ? .4 : -.4);
    const angle = wide * .88 + (Math.random() - .5) * .86;
    const speed = (shot ? 15 : 11) + Math.random()*4;
    this.clearOwner();
    this.releaseDelivery();
    this.recordOffsidePhase(p);
    this.queuedKick = null;
    this.assistCandidate = this.lastPassFrom = null;
    this.recentPassIds = [];
    this.consumedHold = input.shootHeld ? "shoot" : input.passHeld ? "pass" : undefined;
    kickBall(b, p.attackSign*Math.cos(angle)*speed, Math.sin(angle)*speed, 1.5+Math.random()*2.5);
    b.lastTouchId = p.id;
    b.lastTouchSide = p.side;
    p.kickTimer = .23;
    p.kickDuration = 0;
    p.firstTouchTimer = 0;
    this.toast("CLEARANCE");
    return true;
  }

  private updateSlides(dt: number): void {
    for (const p of [...this.home.players, ...this.away.players]) {
      if (p.sentOff) continue;
      if (!p.sliding) {
        if (p.slideRecoverTimer > 0) {
          // Both team AI and human steering skip a grounded player.
          p.slideRecoverTimer = Math.max(0, p.slideRecoverTimer - dt);
          if (!p.slideRecoverTimer) p.tripSide = 0;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.vx *= Math.exp(-10 * dt);
          p.vz *= Math.exp(-10 * dt);
          p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
        }
        continue;
      }

      const step = Math.min(dt, p.slideTimer);
      p.slideTimer -= step;
      turnFacingToward(p,p.slideDirX,p.slideDirZ,step,{turnMul:3.4+p.slideReadiness});
      const progress = 1 - (p.slideTimer + step * .5) / p.slideDuration;
      const speed = SLIDE_SPEED * (1.06 - .72 * progress) * (.94 + stat01(tacklingStat(p)) * .1);
      p.vx = p.slideDirX * speed;
      p.vz = p.slideDirZ * speed;
      p.x += p.vx * step;
      p.z += p.vz * step;
      p.x = clamp(p.x, -HALF_LENGTH - 1.1, HALF_LENGTH + 1.1);
      p.z = clamp(p.z, -HALF_WIDTH - 1.1, HALF_WIDTH + 1.1);
      p.sprinting = false;
      p.boosting = false;

      const timed = this.slideTimed.get(p.id) ?? false;
      let resolved: TackleOutcome | null = null;

      const dx = this.ball.x - p.x, dz = this.ball.z - p.z;
      const ahead = dx * p.slideDirX + dz * p.slideDirZ;
      const across = Math.abs(dx * p.slideDirZ - dz * p.slideDirX);
      const extension = bootExtension(1 - p.slideTimer/p.slideDuration,p.slideReadiness);
      const reachable = this.ball.y < .62 && ahead >= -.18 && across < .48 + .23*extension &&
        Math.hypot(dx,dz) <= .54 + (SLIDE_CONTACT - .42)*extension;
      if (this.possessing && !this.possessing.isGK && this.possessing.side !== p.side) {
        const holder = this.possessing;
        const nearBody = p.distTo(holder.x, holder.z) <= .84;
        if (nearBody || reachable) {
          const ctx = buildTackleContext(p, holder, this.ball, this.pressure, timed);
          const start=slideTimingQuality(p.slideStartDistance,this.tuning.tackleWindowMultiplier);
          ctx.timingQuality=slideContactQuality(start,p.slideReadiness,extension,ahead,across);
          ctx.ballFirst = reachable && ctx.ballFirst;
          resolved = resolveTackle(ctx);
          if (!reachable && (resolved === "CLEAN_WIN" || resolved === "DEFLECTION" || resolved === "KNOCKED_LOOSE")) {
            resolved = "RETAIN";
          }
          this.applySlideOutcome(p, holder, resolved);
        }
      } else if (!this.possessing && !this.incomingShot && reachable) {
        resolved = resolveLooseBallSlide(p, this.ball, timed);
        this.applySlideOutcome(p, null, resolved);
      }

      if (resolved) {
        // A whistle already cleared every tackle pose in beginRestart.
        // Do not restart a recovery timer while open-play timers are paused.
        if (isRestartState(this.state)) return;
        this.endSlide(p, resolved === "MISS" || resolved === "RETAIN");
        continue;
      }

      if (p.slideTimer <= 0) {
        // Missed — too early or mistimed.
        const early = p.distTo(this.ball.x, this.ball.z) > SLIDE_CONTACT + 0.8;
        const recover = early ? SLIDE_RECOVER_EARLY : SLIDE_RECOVER_MISS;
        p.slideRecoverMax = recover;
        p.slideRecoverTimer = recover;
        this.endSlide(p, true);
      }
    }
  }

  private endSlide(defender: Player, failed: boolean): void {
    defender.slideExitPhase=clamp(1-defender.slideTimer/Math.max(.001,defender.slideDuration),0,1);
    defender.sliding = false;
    defender.slideTimer = 0;
    defender.slideRecoverMax = defender.slideRecoverTimer;
    this.slideTimed.delete(defender.id);
    if (failed) {
      defender.vx *= 0.25;
      defender.vz *= 0.25;
      if (defender.slideRecoverTimer <= 0) {
        defender.slideRecoverMax = SLIDE_RECOVER_MISS;
        defender.slideRecoverTimer = SLIDE_RECOVER_MISS;
      } else if (defender.slideRecoverMax <= 0) {
        defender.slideRecoverMax = defender.slideRecoverTimer;
      }
    } else {
      defender.vx *= 0.55;
      defender.vz *= 0.55;
      // Successful win — short get-up, not a long prone.
      if (defender.slideRecoverTimer <= 0) {
        defender.slideRecoverMax = 0.42;
        defender.slideRecoverTimer = 0.42;
      }
    }
    defender.slideRecoverTimer = Math.min(.98, defender.slideRecoverTimer * defender.slideRecoveryScale);
    defender.slideRecoverMax = defender.slideRecoverTimer;
  }

  private applySlideOutcome(defender: Player, holder: Player | null, outcome: TackleOutcome): void {
    if (holder && (outcome === "CLEAN_WIN" || outcome === "KNOCKED_LOOSE")) {
      const dx = holder.x - defender.x, dz = holder.z - defender.z;
      const along = dx*defender.slideDirX + dz*defender.slideDirZ;
      const across = dx*defender.slideDirZ - dz*defender.slideDirX;
      const inPath = along > -.35 && along < 1.32 && holder.jumpTimer <= 0;
      // Resolve the impact relative to the runner's hips. A balanced
      // runner can step over the edge of a slow, glancing challenge.
      const side=dz*Math.sin(holder.facing)-dx*Math.cos(holder.facing);
      const balance=stat01(holder.attrs.balance??holder.attrs.strength??60)*holder.energy.value;
      const closing=clamp(((defender.vx-holder.vx)*defender.slideDirX+
        (defender.vz-holder.vz)*defender.slideDirZ)/10,0,1);
      const tripWidth=.68-.14*balance*(1-closing);
      if (inPath && Math.abs(across) < tripWidth) {
        holder.tripSide = Math.sign(side) || Math.sign(across) || defender.slideFoot;
        holder.slideDuration = 0;
        holder.slideRecoverMax = holder.slideRecoverTimer =
          .52+.12*Math.min(1,holder.speed/7)+.12*(1-balance)+.1*closing;
        const impulse=(1.25+1.45*closing)*(1-.18*balance);
        holder.vx += defender.slideDirX * impulse;
        holder.vz += defender.slideDirZ * impulse;
        holder.sprinting = holder.boosting = false;
      } else if (inPath && Math.abs(across) < .84) {
        // A brushing boot checks the stride. Ball-only contact leaves it intact.
        stagger(holder,2.8+1.4*clamp(holder.speed/7,0,1)+.6*closing,side);
      }
    }
    if (outcome === "CLEAN_WIN") {
      this.stats.successfulTackles += 1;
      this.figures[defender.side].tackles++;
      this.stats.turnovers += 1;
      if (holder) this.makeLoose(holder);
      this.takePossession(defender);
      this.ball.vx = defender.vx * 0.35;
      this.ball.vz = defender.vz * 0.35;
      this.toast("TACKLE");
      return;
    }
    if (outcome === "KNOCKED_LOOSE" || outcome === "DEFLECTION") recordRestartTouch(this.ball,defender);
    if (outcome === "KNOCKED_LOOSE") {
      this.stats.successfulTackles += 1;
      this.figures[defender.side].tackles++;
      this.stats.turnovers += 1;
      if (holder) this.makeLoose(holder);
      else this.clearOwner();
      const side = Math.random() < 0.5 ? 1 : -1;
      this.ball.vx = defender.slideDirX * (3 + Math.random() * 4) + (Math.random() - 0.5) * 3;
      this.ball.vz = defender.slideDirZ * (2 + Math.random() * 3) + side * (1 + Math.random() * 3);
      this.ball.vy = 0.55 + Math.random() * 0.5;
      this.toast("TACKLE");
      return;
    }
    if (outcome === "DEFLECTION") {
      // Partial redirect — keep some of the attacker's ball pattern, no auto-steal.
      this.stats.successfulTackles += 1;
      this.figures[defender.side].tackles++;
      const keep = 0.48;
      const impulse = 2.2 + Math.random() * 2.4;
      const side = Math.random() < 0.5 ? 1 : -1;
      this.ball.vx = this.ball.vx * keep + defender.slideDirX * impulse + (Math.random() - 0.5) * 1.6;
      this.ball.vz = this.ball.vz * keep + defender.slideDirZ * impulse * 0.7 + side * (0.8 + Math.random() * 1.8);
      this.ball.vy = Math.max(this.ball.vy, 0.25 + Math.random() * 0.35);
      if (holder) {
        holder.ballControlLockout = Math.max(holder.ballControlLockout, 0.28);
        holder.firstTouchTimer = Math.max(holder.firstTouchTimer, 0.16);
        holder.vx += defender.slideDirX * 1.1;
        holder.vz += defender.slideDirZ * 1.1;
        // Often spills fully under REAL disturbance.
        if (Math.random() < 0.55 * this.tuning.defenderDisturbMultiplier) {
          this.stats.turnovers += 1;
          this.makeLoose(holder);
        }
      } else {
        this.clearOwner();
        this.stats.turnovers += 1;
      }
      this.toast("BLOCK");
      return;
    }
    if (outcome === "RETAIN" && holder) {
      // Attacker rides the challenge — defender left on the ground briefly.
      defender.slideRecoverTimer = SLIDE_RECOVER_MISS * 0.75;
      holder.vx *= 1.05;
      holder.vz *= 1.05;
      return;
    }
    if (outcome === "FOUL" || outcome === "YELLOW_CARD" || outcome === "RED_CARD") {
      const card =
        outcome === "RED_CARD" ? "red" : outcome === "YELLOW_CARD" ? "yellow" : "none";
      if (card === "none" && holder && !this.advantage &&
          holder.vx * holder.attackSign > 2 && holder.x * holder.attackSign > 0 &&
          !inPenaltyArea(holder.x, holder.z, defender.side, this.endsFlipped)) {
        this.advantage = { victim:holder,offender:defender,side: holder.side, x: holder.x, z: holder.z, until: this.time + 1.65 };
        this.events.emit("FOUL", { playerId: defender.id, card: "none" });
        this.toast("ADVANTAGE");
        return;
      }
      this.awardTackleFoul(defender, holder, card);
      return;
    }
    // MISS
    defender.slideRecoverTimer = SLIDE_RECOVER_MISS;
  }

  private startFall(player: Player) {
    const hit = player.challenge;
    const foul = hit && hit.kind !== "shoulder" ? hit : null;
    this.fall = {player, offender:foul?.defender, x:foul?.x ?? player.x, z:foul?.z ?? player.z};
    player.fallTime = .001;
    this.clearOwner();
    this.passCharge = 0;
    this.advantage = null;
  }

  private fall: { player: Player; offender?: Player; x:number; z:number } | null = null;
  private advantage: { victim:Player; offender:Player; side: "home" | "away"; x: number; z: number; until: number } | null = null;

  private resolveAdvantage(): boolean {
    const foul = this.advantage;
    if (!foul) return false;
    if (this.incomingShot || this.time > foul.until ||
        (this.possessing?.side === foul.side && (this.ball.x - foul.x) * this.possessing.attackSign > 6)) {
      this.advantage = null;
    } else if (this.possessing && this.possessing.side !== foul.side) {
      this.clock.addFoulTime(1.6);
      this.clearOwner();
      this.beginRestart(planFoulRestart(foul.side, foul.x, foul.z, this.endsFlipped));
      // A runner who played on has already stayed upright.
      this.reactToWhistle(foul.offender,foul.victim,false,false);
      this.toast("ADVANTAGE LOST");
      return true;
    }
    return false;
  }

  private awardTackleFoul(offender: Player, victim: Player | null, card: "none" | "yellow" | "red",
      spot?: {x:number; z:number; simulation?:boolean; alreadyFell?:boolean}): void {
    const foulX = spot?.x ?? victim?.x ?? offender.x;
    const foulZ = spot?.z ?? victim?.z ?? offender.z;
    const impact=victim ? Math.hypot(victim.vx-offender.vx,victim.vz-offender.vz) : 0;
    const heavy=offender.sliding || card!=="none" || impact>5;
    let resolved: "none" | "yellow" | "red" = card;
    if (card === "yellow" && offender.yellowCards >= 1) resolved = "red";
    this.clock.addFoulTime(resolved === "red" ? 2.4 : resolved === "yellow" ? 2 : 1.6);
    this.clearOffsidePhase();
    this.clearOwner();
    this.pendingPassFrom = null;
    this.passTargetId = null;
    this.longPassLanding = null;
    offender.sliding = false;
    offender.slideTimer = 0;
    this.slideTimed.delete(offender.id);
    this.events.emit("FOUL", { playerId: offender.id, card: resolved });
    if (resolved === "red") {
      this.dismissPlayer(offender);
      this.events.emit("RED_CARD", { playerId: offender.id });
      this.toast(card === "yellow" ? "SECOND YELLOW" : "RED CARD");
    } else if (resolved === "yellow") {
      offender.yellowCards += 1;
      this.toast(spot?.simulation ? "DIVING · YELLOW CARD" : "YELLOW CARD");
    } else {
      this.toast("FOUL");
    }
    const awarding: "home" | "away" = offender.side === "home" ? "away" : "home";
    this.beginRestart(spot?.simulation ? planOffsideFreeKick(awarding,foulX,foulZ)
      : planFoulRestart(awarding, foulX, foulZ, this.endsFlipped));
    // React after restart setup clears the tackle poses. An attempted dive
    // already played the fall and must not trigger another at the whistle.
    if (!victim || spot?.simulation) return;
    this.reactToWhistle(offender,victim,heavy && !spot?.alreadyFell,resolved==="yellow" || impact<4);
  }

  private reactToWhistle(offender:Player,victim:Player,heavy:boolean,disputed:boolean) {
    const side=Math.sign((offender.x-victim.x)*Math.cos(victim.facing)-
      (offender.z-victim.z)*Math.sin(victim.facing)) || 1;
    if (!victim.isGK && !victim.sentOff && victim!==this.possessing) {
      const down=heavy && this.state===FootballState.FREE_KICK;
      victim.foulReaction={kind:down ? "fall" : "check",age:0,side};
      if(down) victim.sprinting=victim.boosting=false;
    }
    if (!offender.sentOff && !offender.isGK && (disputed || offender.attrs.composure<70)) {
      offender.foulReaction={kind:"appeal",age:0,side:-side};
    }
  }

  private dismissPlayer(player: Player): void {
    player.sentOff = true;
    player.sliding = false;
    player.hasBall = false;
    player.vx = 0;
    player.vz = 0;
    if (player.mesh) {
      this.sceneRoot.remove(player.mesh);
      player.mesh = null;
    }
    if (this.possessing === player) this.makeLoose(player);
    if (this.controlled === player) {
      this.controlled = autoSelectPlayer(this.allPlayers(), this.userSide, this.ball.x, this.ball.z);
    }
    if (this.preferredPlayerId === player.id) this.preferredPlayerId = this.controlled.id;
    if (this.pressingId === player.id) this.pressingId = null;
    if (this.homePressingId === player.id) this.homePressingId = null;
    if (this.awayPressingId === player.id) this.awayPressingId = null;
  }

  private handleInterceptions(): void {
    if (this.possessing || !this.ball.lastTouchId) return;
    const passer = this.playerById(this.ball.lastTouchId);
    if (!passer) return;
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    if (speed < 6) {
      this.incomingShot = false;
      return;
    }
    if (this.incomingShot) {
      // Test the actual segment flown since the previous frame. Nearby
      // defenders behind the shooter cannot block or trap the shot.
      const dx = this.ball.x - this.ball.prevX, dz = this.ball.z - this.ball.prevZ;
      const length2 = dx * dx + dz * dz;
      if (length2 < 1e-8 || length2 > 5) return;
      let blocker: Player | null = null, earliest = Infinity;
      let contact: ReturnType<typeof shotBlock>;
      for (const p of this.opponentsOf(passer)) {
        if (p.isGK || p.sentOff) continue;
        const t = ((p.x - this.ball.prevX) * dx + (p.z - this.ball.prevZ) * dz) / length2;
        if (t < 0 || t >= earliest) continue;
        const at = Math.min(t, 1);
        const height = lerp(this.ball.prevY, this.ball.y, at);
        if (height > (p.sliding ? 0.55 : (p.height || 1.82) + headerElevation(p))) continue;
        const hit = shotBlock(p,{x:this.ball.prevX+dx*at,z:this.ball.prevZ+dz*at},
          height,this.ball.vx,this.ball.vz,this.time-this.shotStartedAt);
        if (!hit) continue;
        earliest = t;
        blocker = p;
        contact = hit;
      }
      if (blocker && contact) {
        const at = Math.min(earliest,1);
        this.ball.x = this.ball.prevX+dx*at;
        this.ball.z = this.ball.prevZ+dz*at;
        this.ball.y = lerp(this.ball.prevY,this.ball.y,at);
        // Only a defender who has read a low shot and got a boot behind
        // it can steer it away. Late contacts still ricochet in open play.
        const depth=(this.ball.x-blocker.ownGoalX())*blocker.attackSign;
        if (depth>=0 && depth<2.4 && contact.extend && contact.solidity>.54 &&
            speed<13+7*contact.step.ready && blocker.ballControlLockout<=0 &&
            (this.autoplay || blocker!==this.controlled) &&
            goalThreat(this.ball,blocker.ownGoalX(),blocker.attackSign) &&
            this.ballActor.tryClaim("kick",blocker.id)) {
          this.clearWide(blocker,.8);
          this.stats.turnovers+=1;
          return;
        }
        if (contact.extend || contact.recoil) {
          const step = contact.step;
          blocker.pokeStyle=undefined;
          blocker.pokeDuration=blocker.pokeTimer=.26*step.recovery;
          blocker.blockRecoil=contact.recoil;
          blocker.pokeAcross=contact.recoil ? 0 : step.across;
          blocker.pokeForward=step.forward;
          blocker.kickSwingRight=step.side>0;
        }
        ricochetOffDefender(this.ball, blocker, passer.side, { power: speed, solidity:contact.solidity });
        blocker.ballControlLockout=Math.max(blocker.ballControlLockout,.14);
        this.ball.lastTouchId = blocker.id;
        this.ball.lastTouchSide = blocker.side;
        this.releaseDelivery();
        this.blockedShot={id:blocker.id,time:this.time};
        this.looseTouch=blocker.id;
        this.looseAge=0;
        this.stats.turnovers += 1;
      }
      return;
    }
    // Loose rebounds are resolved by the same ground contest for both sides.
    if (!this.passTargetId && !this.longPassLanding && !this.incomingAerial) return;
    if (this.incomingAerial && this.ball.y >= 1.35) return;
    const thief = interceptCandidate(this.ball,this.opponentsOf(passer));
    if (!thief || (this.throwInOpen && this.throwInTakerId===thief.id)) return;
    if (this.ball.y<.75) {
      const step=challengeStep(thief,this.ball);
      thief.blockRecoil=false;
      thief.pokeStyle=undefined;
      thief.pokeDuration=thief.pokeTimer=.21*step.recovery;
      thief.pokeAcross=step.across;
      thief.pokeForward=step.forward;
      thief.kickSwingRight=step.side>0;
    }
    this.takePossession(thief, this.ball.y > 1.2);
    this.stats.turnovers += 1;
  }

  private collectReceiverSkip(homeSkip: Set<string>, awaySkip: Set<string>): void {
    if (this.possessing) return;
    // Always pull the designated receiver out of TeamAI — steerPassReceiver /
    // guideReceivers own that single run. Skipping this on fast balls used to
    // stack TeamAI + receive steers and launch players far past natural pace.
    if (!this.passTargetId) return;
    const p = this.playerById(this.passTargetId);
    if (!p || p.isGK) return;
    (p.side === "home" ? homeSkip : awaySkip).add(p.id);
  }

  private collectThrowInTakerSkip(homeSkip: Set<string>, awaySkip: Set<string>): void {
    if (!this.throwInOpen || !this.throwInTakerId) return;
    const p = this.playerById(this.throwInTakerId);
    if (!p) return;
    (p.side === "home" ? homeSkip : awaySkip).add(p.id);
  }

  /** After a throw-in, the taker waits on the pitch for a return or holds a defensive lane — never chases the ball. */
  private steerThrowInTaker(dt: number): void {
    if (this.pendingThrowStepIn) return;
    if (!this.throwInOpen || !this.throwInTakerId) return;
    const taker = this.playerById(this.throwInTakerId);
    if (!taker || taker.sentOff || taker.sliding) return;
    const side = Math.sign(taker.z || this.ball.z || 1) || 1;
    const wait = {
      x: clamp(taker.x - taker.attackSign * 1.8, -HALF_LENGTH + 3, HALF_LENGTH - 3),
      z: side * (HALF_WIDTH - 5.2),
    };
    // Prefer dropping into a cover lane near their anchor when defending shape matters.
    if (taker.slot.includes("CB") || taker.slot.includes("DM") || taker.slot === "LB" || taker.slot === "RB") {
      wait.x = clamp(taker.anchorX * 0.65 + wait.x * 0.35, -HALF_LENGTH + 4, HALF_LENGTH - 4);
      wait.z = clamp(taker.anchorZ * 0.55 + wait.z * 0.45, -HALF_WIDTH + 3.5, HALF_WIDTH - 3.5);
    }
    taker.desiredX = wait.x;
    taker.desiredZ = wait.z;
    const dx = wait.x - taker.x;
    const dz = wait.z - taker.z;
    if (Math.hypot(dx, dz) > 0.7) {
      movePlayer(taker, dt, dx, dz, false, false, this.moveExtras());
    } else {
      movePlayer(taker, dt, 0, 0, false, false, this.moveExtras());
    }
  }

  private collectOffsideSkip(homeSkip: Set<string>, awaySkip: Set<string>): void {
    for (const id of this.offsidePassIds) {
      const p = this.playerById(id);
      if (!p) continue;
      (p.side === "home" ? homeSkip : awaySkip).add(id);
    }
  }

  private recordOffsidePhase(passer: Player): void {
    this.indirectTaker = null;
    this.offsidePassIds = new Set(playersOffsideAtPass(passer, this.teamOf(passer).players,
      this.opponentsOf(passer), this.ball.x));
  }

  private clearOffsidePhase(): void {
    this.offsidePassIds.clear();
  }

  private offsidePlayerInReceiveRange(collectSpeed: number, speed: number): Player | null {
    if (!this.offsidePassIds.size) return null;
    const aerial = this.ball.y > 1.35 || this.incomingAerial;
    // Prefer the designated receiver so through balls into stretchers actually flag.
    const ordered = [
      ...(this.passTargetId && this.offsidePassIds.has(this.passTargetId) ? [this.passTargetId] : []),
      ...[...this.offsidePassIds].filter((id) => id !== this.passTargetId),
    ];
    for (const id of ordered) {
      const p = this.playerById(id);
      if (!p || p.sentOff || p.kickTimer > 0) continue;
      const heightM = p.height || 1.82;
      const yCap = aerial ? Math.min(3.4, 1.55 + heightM * 0.85) : Math.min(1.85, 0.55 + heightM * 0.62);
      const designated = id === this.passTargetId;
      const reach = aerial
        ? collectSpeed * (designated ? 1.45 : 1.22)
        : collectSpeed * (designated ? 1.35 : 1.08) * (0.94 + Math.min(0.14, (heightM - 1.7) * 0.35));
      const speedCap = aerial
        ? 16 + (p.attrs.jumping ?? p.attrs.heading ?? 50) * 0.05
        : 12 + p.attrs.control * 0.08;
      const distance = p.distTo(this.ball.x, this.ball.z);
      if (distance > reach || this.ball.y >= yCap) continue;
      const playing = distance < (aerial ? .48 : .58);
      const challenging = distance < 1.15 && this.opponentsOf(p).some(o =>
        !o.sentOff && o.distTo(this.ball.x,this.ball.z) < 1.3 && o.distTo(p.x,p.z) < 1.5);
      if (playing || (challenging && (designated || speed < speedCap))) return p;
    }
    return null;
  }

  /** Lab / fidelity: phase time shares + ST–offside-line gap while attacking. */
  private sampleFidelityMetrics(dt: number, possessingSide: "home" | "away" | null): void {
    // Autoplay uses AUTOPLAY state — still sample open-play fidelity (phases / width).
    if (
      this.state !== FootballState.PLAYING &&
      this.state !== FootballState.KICK_OFF &&
      this.state !== FootballState.AUTOPLAY
    ) {
      return;
    }
    const lastSide = this.ball.lastTouchSide as "home" | "away" | null;
    const side = possessingSide ?? lastSide;
    if (!side) {
      this.stats.phaseSeconds.loose += dt;
      return;
    }
    // In-flight after a pass still belongs to the touching side's build/attack —
    // only true free scrambles (no recent touch side / contested 50-50) are "loose".
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    const scramble =
      possessingSide == null &&
      (lastSide == null ||
        (speed < 1.2 &&
          this.home.players.some((p) => !p.isGK && p.distTo(this.ball.x, this.ball.z) < 2.4) &&
          this.away.players.some((p) => !p.isGK && p.distTo(this.ball.x, this.ball.z) < 2.4)));
    if (scramble) {
      this.stats.phaseSeconds.loose += dt;
      return;
    }
    const ownedForPhase = possessingSide ?? lastSide;
    const team = side === "home" ? this.home : this.away;
    const opp = side === "home" ? this.away : this.home;
    const attackSign = team.players[0]?.attackSign ?? (side === "home" ? 1 : -1);
    const phase = teamMatchPhase(side, this.ball, ownedForPhase, attackSign, {
      transitionAge: this.possessionChangeAge,
      distGoal: Math.hypot(defendGoalX(side === "home" ? "away" : "home", this.endsFlipped) - this.ball.x, this.ball.z),
    });
    this.stats.phaseSeconds[phase] += dt;
    if (phase === "attack" || phase === "chance" || phase === "build") {
      const strikers = team.players.filter((p) => !p.isGK && !p.sentOff && isStriker(p));
      if (strikers.length) {
        const line = offsideLineX(opp.players, attackSign);
        let sum = 0;
        for (const st of strikers) sum += (line - st.x) * attackSign;
        this.stats.stOffsideGapSamples.push(sum / strikers.length);
        if (this.stats.stOffsideGapSamples.length > 2400) {
          this.stats.stOffsideGapSamples.splice(0, this.stats.stOffsideGapSamples.length - 2400);
        }
      }
      const outfield = team.players.filter((p) => !p.isGK && !p.sentOff);
      if (outfield.length >= 2) {
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of outfield) {
          minZ = Math.min(minZ, p.z);
          maxZ = Math.max(maxZ, p.z);
        }
        this.stats.teamWidthSamples.push(maxZ - minZ);
        if (this.stats.teamWidthSamples.length > 1200) {
          this.stats.teamWidthSamples.splice(0, this.stats.teamWidthSamples.length - 1200);
        }
      }
    }
  }

  private awardOffsideFoul(offender: Player): void {
    const defendingSide = offender.side === "home" ? "away" : "home";
    const foulX = offender.x;
    const foulZ = offender.z;
    this.stats.offsides += 1;
    this.figures[offender.side].offsides++;
    this.clock.addFoulTime(1.35);
    this.clearOffsidePhase();
    this.clearOwner();
    this.pendingPassFrom = null;
    this.passTargetId = null;
    this.longPassLanding = null;
    this.events.emit("FOUL", { playerId: offender.id });
    this.beginRestart(planOffsideFreeKick(defendingSide, foulX, foulZ));
    this.toast("OFFSIDE");
  }

  private awardThrowInRetouchFoul(offender: Player): void {
    this.clock.addFoulTime(1.45);
    this.throwInOpen = false;
    this.throwInTakerId = null;
    this.pendingPassFrom = null;
    this.passTargetId = null;
    this.longPassLanding = null;
    this.clearOwner();
    const awarding: "home" | "away" = offender.side === "home" ? "away" : "home";
    this.events.emit("FOUL", { playerId: offender.id });
    this.beginRestart(planOffsideFreeKick(awarding, offender.x, offender.z));
    this.toast("ILLEGAL THROW");
  }

  private automatedAttackingThrow(taker:Player):boolean {
    return this.gameplayMode==="REAL" && (this.autoplay || taker!==this.controlled) &&
      taker.x*taker.attackSign>HALF_LENGTH-26;
  }

  private selectThrowInTarget(intent: InputIntent, taker: Player): Player | null {
    if (this.automatedAttackingThrow(taker)) {
      const option=attackingThrowTarget(taker,this.teamOf(taker).players,this.opponentsOf(taker));
      if (option) return option;
    }
    const dir = this.aimDir(intent, taker);
    const inward = -Math.sign(this.ball.z || 1);
    const maxR = throwInMaxDistance(taker.attrs.strength);
    const hold01 = clamp(intent.passHold / 1.1, 0.15, 1);
    const passType: PassType = hold01 > 0.58 || maxR > HALF_WIDTH * 0.78 ? "long" : "short";
    return choosePassTarget(
      taker,
      this.teamOf(taker).players,
      this.opponentsOf(taker),
      this.ball,
      dir.x || taker.attackSign * 0.35,
      inward || dir.z,
      passType,
      { style: "buildup" },
    );
  }

  private steerThrowInReceiver(dt: number, taker: Player, target: Player): void {
    if (this.automatedAttackingThrow(taker)) {
      const land=throwInLanding(taker.x,Math.sign(taker.z)*(HALF_WIDTH-.02),target.x,target.z,taker.attrs.strength,1,taker.attackSign);
      target.desiredX=land.x;
      target.desiredZ=land.z;
      movePlayer(target,dt,land.x-target.x,land.z-target.z,target.distTo(land.x,land.z)>3,false,this.moveExtras());
      return;
    }
    const spot = throwInReceiveSpot(this.ball.x, this.ball.z, taker.attackSign);
    // Strong throwers can call a teammate deeper toward the box.
    const maxR = throwInMaxDistance(taker.attrs.strength);
    const deep = maxR > HALF_WIDTH * 0.72;
    const x = deep ? lerp(spot.x, taker.oppGoalX() - taker.attackSign * 14, 0.22) : spot.x;
    const z = clampInboundZ(spot.z, TOUCHLINE_SAFE_MARGIN);
    target.desiredX = x;
    target.desiredZ = z;
    movePlayer(target, dt, x - target.x, z - target.z, true, false, this.moveExtras());
  }

  private announceInjuryTime(): void {
    if (!this.clock.regulationElapsed || this.injuryAnnounced) return;
    if (this.state === FootballState.HALF_TIME || this.state === FootballState.FULL_TIME) return;
    this.injuryAnnounced = true;
    this.toast(`+${this.clock.injuryBoard} ADDED`);
  }

  /** Let one attacking phase finish after the added-time deadline. */
  private canBlowPeriodWhistle(dt: number): boolean {
    const b=this.ball, owner=this.possessing;
    const side=owner?.side ?? this.finalAttack ?? b.lastTouchSide;
    const finish=()=>{
      this.finalAttack=null;
      this.periodWhistleGrace=0;
      return true;
    };
    if (this.state===FootballState.KICK_OFF || outOfPitch(b) || owner?.isGK || !side ||
        (this.finalAttack && this.finalAttack!==side)) return finish();

    const dir=this[side].gk().attackSign;
    const depth=b.x*dir;
    const advance=(owner?.vx ?? b.vx)*dir;
    const target=this.passTargetId ? this.playerById(this.passTargetId) : null;
    const forwardPass=target && target.side===side && target.x*dir>HALF_LENGTH/3 && advance>1;
    const breakaway=depth>0 && advance>3 && depth+advance*1.6>HALF_LENGTH/3;
    const finalThird=depth>=HALF_LENGTH/3;
    // A block or parry is still live. A clearance moving away from the
    // box ends the phase once the immediate rebound is out of reach.
    const cleared=!owner && b.lastTouchSide!==side && advance< -3 && depth<HALF_LENGTH-18;
    const danger=finalThird || breakaway || forwardPass ||
      (!!this.finalAttack && depth>HALF_LENGTH/3-3 && advance>=0);
    this.periodWhistleGrace+=dt;
    if (!this.incomingShot && (!danger || cleared || this.periodWhistleGrace>=28)) return finish();
    this.finalAttack=side;
    return false;
  }

  private releaseDelivery(): void {
    this.blockedShot=undefined;
    this.throughRunner = null;
    this.userReceive = undefined;
    this.clearAftertouch();
    this.passTargetId = null;
    this.pendingPassFrom = null;
    this.longPassLanding = null;
    this.incomingShot = this.incomingAerial = false;
    this.setPieceDelivery = null;
  }

  private hasLiveDelivery(): boolean {
    if (this.possessing) return false;
    if (this.incomingShot) return true;
    if (!this.passTargetId && !this.longPassLanding && !this.incomingAerial) return false;
    // A stranded pass is open to either team. Preserve the original offside snapshot.
    if (this.ball.y < .55 && this.ball.vy < .35 && !this.setPieceDelivery) {
      const b=this.ball;
      const speed=Math.hypot(b.vx,b.vz);
      const receiver=this.passTargetId ? this.playerById(this.passTargetId) : null;
      const gap=receiver ? receiver.distTo(b.x,b.z) : Infinity;
      const past=receiver && (b.x-receiver.x)*b.vx+(b.z-receiver.z)*b.vz>1.6*speed;
      // A through runner is meant to chase a lead. A missed square ball
      // or a cross past its landing point is open for the next player.
      const mark=this.longPassLanding;
      const missed=mark && (b.x-mark.x)*b.vx+(b.z-mark.z)*b.vz>1.4*speed;
      // A teammate within a stride of a dying pass can take responsibility
      // before the original target gets there. Respect deliberate lead balls.
      const stranded=receiver && !receiver.isGK && gap>4 && speed<5.5 && !this.throughRunner &&
        !this.userReceive?.kick && this.teamOf(receiver).players.some(q=>q!==receiver && !q.isGK &&
          q.id!==b.lastTouchId && !q.sentOff && !q.prone && !q.sliding && !q.getUpTimer &&
          !q.slideRecoverTimer && !q.kickTimer && !q.ballControlLockout && !this.offsidePassIds.has(q.id) &&
          q.distTo(b.x,b.z)<2.4);
      if (stranded || (speed<3 && gap>3) || (receiver && (receiver.sentOff || receiver.prone || receiver.sliding)) ||
          (!this.throughRunner && !this.userReceive?.kick && gap>1.8 &&
            (missed || (!mark && past) || (!receiver && speed<6)))) {
        this.releaseDelivery();
        return false;
      }
    }
    return true;
  }

  private guideReceivers(dt: number, homeSkip: Set<string>, awaySkip: Set<string>): void {
    if (this.possessing || this.incomingShot) return;
    // Prefer live bounce prediction so underhit GK / lofted services still get chased —
    // longPassLanding alone left outlets parked on a marker the ball never reached.
    const ballSpd = Math.hypot(this.ball.vx, this.ball.vz);
    const settled = this.ball.y < 0.7 && ballSpd < 4.5;
    // Once the loft settles, drop the aerial flag so ground receive steering resumes.
    if (this.incomingAerial && this.ball.y < 0.55 && this.ball.vy <= 0.35 && ballSpd < 6) {
      this.incomingAerial = false;
    }
    const predicted = this.ball.y > 0.7 ? predictLanding(this.ball) : null;
    const marker = this.longPassLanding;
    let landing = this.setPieceDelivery?.kind === "CORNER" && marker ? marker : predicted ?? marker;
    // Meet the descending cross before the first bounce. A missed header
    // releases the runner to chase the live ball, including underhit balls.
    const crossing=marker && (marker.cross || this.setPieceDelivery?.kind==="CORNER") && this.incomingAerial && this.ball.bounceAge===Infinity && (this.ball.vy>0 || this.ball.y>1.35);
    if (crossing) {
      const runner=this.passTargetId && this.playerById(this.passTargetId);
      landing=runner ? flightContact(this.ball,runner,this.tuning.ballFrictionMultiplier,this.env.windZ) ?? marker : marker;
    }
    // Dying / underhit services: chase the live ball, not a stale ahead marker (FB leave-ball).
    if (settled || (!predicted && ballSpd < 5.5 && this.ball.y < 1.05)) {
      landing = { x: this.ball.x, z: this.ball.z };
    }
    if (!landing) return;
    const passer = this.playerById(this.ball.lastTouchId ?? "");
    if (!passer) return;
    if (this.userReceive?.manual && !this.userReceive.handedOff) return;
    // Follow the same drag, spin and wind as the live ball. Aim just ahead
    // of the bounce so a pass can meet the receiving boot before it skips on.
    const loft = !!this.passTargetId && this.incomingAerial && !marker?.cross &&
      !this.setPieceDelivery && !this.throughRunner;
    if ((loft && this.ball.y>.7) || (passer.isGK && this.passTargetId && this.incomingAerial && this.ball.y>3)) {
      const flight=motionCopy(this.ball);
      for (let i=0;i<120 && flight.y>BALL_RADIUS;i++)
        stepBall(flight,1/40,this.tuning.ballFrictionMultiplier,this.env.windZ);
      const speed=Math.hypot(flight.vx,flight.vz);
      const offset=loft && speed>1 ? .45/speed : 0;
      landing={x:flight.x-flight.vx*offset,z:flight.z-flight.vz*offset};
    }
    const cornerDelivery = this.setPieceDelivery?.kind === "CORNER";
    // Only the designated target (or a single nearest support) chases the flight —
    // stops two teammates swarming the same bounce. Corners allow a few more contestants.
    const skip = passer.side === "home" ? homeSkip : awaySkip;
    const candidates = this.teamOf(passer).players
      .filter((p) => !skip.has(p.id) && !p.sentOff && !p.isGK && p.id !== passer.id && !this.offsidePassIds.has(p.id))
      .map((p) => ({ p, d: p.distTo(landing.x, landing.z) }))
      // Always keep the designated outlet — GK kicks often land 20–40 m from release,
      // and the old 16 m gate left them frozen (skipped by TeamAI, never steered).
      .filter((row) => row.d < (cornerDelivery ? 22 : 16) || row.p.id === this.passTargetId)
      .sort((a, b) => a.d - b.d);
    const primary =
      (this.passTargetId ? candidates.find((c) => c.p.id === this.passTargetId) : null) ?? candidates[0];
    if (!primary) return;
    primary.p.desiredX = landing.x;
    primary.p.desiredZ = landing.z;
    // Ground designated receives are owned by steerPassReceiver — never double-integrate.
    const groundOwned =
      !!this.passTargetId &&
      primary.p.id === this.passTargetId &&
      !receiveIsAerialOwned(this.ball, this.incomingAerial, !!this.longPassLanding);
    if (!groundOwned) {
      skip.add(primary.p.id);
      const moveEx = this.moveExtras();
      const designated = !!this.passTargetId && primary.p.id === this.passTargetId;
      const checkingIn = this.ball.y>3 && designated && passer.isGK && this.incomingAerial && Math.abs(primary.p.z)>23 && primary.d>3 && primary.p.z*(landing.z-primary.p.z)<0;
      const braking = loft && designated && primary.d < 3 && this.ball.y > .85;
      const sprint = !braking && (designated || primary.d > 6 || settled || ballSpd < 3.5);
      movePlayer(primary.p, dt, landing.x - primary.p.x, landing.z - primary.p.z, sprint, false, {
        ...moveEx,
        facingHints:braking || (crossing && primary.d<2.4) ? [watchBall(primary.p,this.ball)] : undefined,
        speedMul: (moveEx.speedMul ?? 1) * (designated || settled ? 1.02 : 0.94) *
          (braking ? clamp(primary.d/2.3,.06,1) : crossing ? clamp(primary.d/1.65,.15,1) : 1),
        accelMul: (moveEx.accelMul ?? 1) * (checkingIn ? 1.65 + .35*stat01(primary.p.attrs.agility ?? primary.p.attrs.pace) : designated || settled ? 1.12 : 0.88),
      });
    }
    // Second runner holds a far-post / secondary pocket — not the same spot.
    const secondary = candidates.find((c) => c.p.id !== primary.p.id);
    if (secondary && (this.ball.y > 1.2 || this.incomingAerial || cornerDelivery)) {
      skip.add(secondary.p.id);
      const farZ = crossing ? (landing.z>0 ? -4.8 : 4.8) : landing.z + Math.sign(secondary.p.anchorZ - landing.z || 1) * 6.5;
      secondary.p.desiredX = landing.x - passer.attackSign * 2.5;
      secondary.p.desiredZ = clamp(farZ, -HALF_WIDTH + 3, HALF_WIDTH - 3);
      const moveEx = this.moveExtras();
      movePlayer(
        secondary.p,
        dt,
        secondary.p.desiredX - secondary.p.x,
        secondary.p.desiredZ - secondary.p.z,
        secondary.d > 10,
        false,
        {
          ...moveEx,
          speedMul: (moveEx.speedMul ?? 1) * 0.92,
          accelMul: (moveEx.accelMul ?? 1) * 0.88,
        },
      );
    }
  }

  private steerPassReceiver(dt: number, homeSkip: Set<string>, awaySkip: Set<string>, intent?: InputIntent): void {
    if (this.possessing || !this.passTargetId) return;
    // Aerial / lofted: guideReceivers owns the landing run (onside only — see below).
    const offsideTarget = this.offsidePassIds.has(this.passTargetId);
    if (!offsideTarget && receiveIsAerialOwned(this.ball, this.incomingAerial, !!this.longPassLanding)) return;
    const target = this.playerById(this.passTargetId);
    if (!target || target.kickTimer > 0 || homeSkip.has(target.id) || awaySkip.has(target.id)) return;
    const moveEx = this.moveExtras();
    // Offside designated receiver still chases so interference can award the flag.
    const through = target === this.throughRunner && !offsideTarget;
    const plan = planReceiveRun(target, this.ball, {
      through,
      frictionMul: this.tuning.ballFrictionMultiplier,
      speedMul: (moveEx.speedMul ?? 1) * (offsideTarget ? 1.08 : 1),
    });
    if (!offsideTarget && !target.isGK && (!target.reception || this.time >= target.reception.nextScan)) {
      target.reception = scanReception(target,this.opponentsOf(target),this.time,
        !through && centralMidfielder(target) ? this.ball : undefined);
    }
    const stance = !through && !offsideTarget && receiveStance(target, this.ball, plan, this.opponentsOf(target));
    const kick = this.userReceive?.receiver === target ? this.userReceive.kick : undefined;
    if (stance && !kick && intent && !this.autoplay && target===this.controlled &&
        Math.hypot(intent.moveX,intent.moveZ)>.2) {
      // Open the chosen shoulder without turning away from the incoming pass.
      const incoming=normalize2(-this.ball.vx,-this.ball.vz);
      const turn=clamp(incoming.x*intent.moveZ-incoming.z*intent.moveX,-1,1);
      stance.dirX=incoming.x-incoming.z*turn;
      stance.dirZ=incoming.z+incoming.x*turn;
    }
    // Let the normal turn rate open the hips in the final steps. A late
    // command cannot instantly rotate a player who is facing the passer.
    const prepare = kick && target.distTo(this.ball.x, this.ball.z) <
      1.1 + .46 * Math.hypot(this.ball.vx, this.ball.vz);
    const openBody=this.canRedirect(target) && (this.autoplay || target.side!==this.userSide) &&
      target.distTo(target.oppGoalX(),0)<18 && target.distTo(this.ball.x,this.ball.z)<6;
    const aim = openBody ? {x:target.oppGoalX()-target.x,z:-target.z-.3*this.ball.vz} : prepare && kick ? kick.shoot
      ? { x: target.oppGoalX() - target.x, z: finishAim(kick, this.invertShotY).x - target.z }
      : this.aimDir(kick, target) : null;
    target.desiredX = plan.x;
    target.desiredZ = plan.z;
    movePlayer(target, dt, plan.x - target.x, plan.z - target.z, plan.sprint || offsideTarget, false, {
      ...moveEx,
      facingHints: aim ? [{ dirX: aim.x, dirZ: aim.z, priority: FACING_PRIORITY.KICK }]
        : stance ? [{ ...stance, priority: FACING_PRIORITY.RECEIVE }] : undefined,
      speedMul: plan.speedMul,
      accelMul: (moveEx.accelMul ?? 1) * plan.accelMul,
    });
  }

  private steerOffsideRetreat(dt: number): void {
    if (!this.offsidePassIds.size || this.possessing) return;
    // Non-target offsides drop softly onside; the pass target keeps chasing (steerPassReceiver).
    for (const id of this.offsidePassIds) {
      if (id === this.passTargetId) continue;
      const p = this.playerById(id);
      if (!p) continue;
      const t = offsideRetreatTarget(p, this.opponentsOf(p));
      p.desiredX = lerp(p.x, t.x, 0.28);
      p.desiredZ = lerp(p.z, t.z, 0.22);
      movePlayer(p, dt, p.desiredX - p.x, p.desiredZ - p.z, false, false, this.moveExtras());
    }
  }

  /**
   * When 3+ outfielders crowd a slow ball for >1.55s, force a clean break —
   * ownership stays (or goes to the nearest) and the others are pushed out of the ring.
   */
  private breakBallCluster(dt: number): void {
    if (this.state !== FootballState.PLAYING && this.state !== FootballState.AUTOPLAY) {
      this.ballClusterTimer = 0;
      return;
    }
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    if (speed > 2.8 || this.ball.y > 1.1) {
      this.ballClusterTimer = 0;
      return;
    }
    const near = this.allPlayers().filter(
      (p) => !p.isGK && !p.sentOff && !p.celebrating && p.distTo(this.ball.x, this.ball.z) < 2.35,
    );
    if (near.length < 3) {
      this.ballClusterTimer = 0;
      return;
    }
    this.ballClusterTimer += dt;
    if (this.ballClusterTimer < 1.55) return;
    this.ballClusterTimer = 0;
    const owner = this.possessing;
    const keeper =
      owner ?? [...near].sort((a, b) => a.distTo(this.ball.x, this.ball.z) - b.distTo(this.ball.x, this.ball.z))[0]!;
    for (const p of near) {
      if (p.id === keeper.id) continue;
      const away = normalize2(p.x - this.ball.x, p.z - this.ball.z);
      p.x += away.x * 1.85;
      p.z += away.z * 1.85;
      p.vx *= 0.35;
      p.vz *= 0.35;
      p.desiredX = p.x + away.x * 3.5;
      p.desiredZ = p.z + away.z * 3.5;
      p.kickTimer = Math.max(p.kickTimer, 0.35);
    }
    if (owner) {
      owner.ballControlLockout = 0;
      this.ball.vx *= 0.4;
      this.ball.vz *= 0.4;
    } else if (!keeper.isGK) {
      this.takePossession(keeper);
    }
  }

  private recoverStuckBall(dt: number): void {
    const moved = Math.hypot(this.ball.x - this.lastBallX, this.ball.z - this.lastBallZ);
    this.lastBallX = this.ball.x;
    this.lastBallZ = this.ball.z;
    const slow = ballSpeed(this.ball) < 0.18 && moved < 0.08;
    if (isLegalStationary(this.state, !!this.possessing) || !slow) {
      this.stuckTimer = 0;
      this.debug.stuckTimer = 0;
      return;
    }
    this.stuckTimer += dt;
    this.debug.stuckTimer = this.stuckTimer;
    if (isOutOfWorld(this.ball)) {
      this.ball.x = clamp(this.ball.x, -HALF_LENGTH + 2, HALF_LENGTH - 2);
      this.ball.z = clamp(this.ball.z, -HALF_WIDTH + 2, HALF_WIDTH - 2);
      this.ball.y = BALL_RADIUS;
      this.ball.vx = 0;
      this.ball.vz = 0;
    }
    if (this.stuckTimer < 3.4) return;
    const homeBefore = this.homeScore;
    const awayBefore = this.awayScore;
    this.stuckTimer = 0;
    this.stats.stuckRecoveries += 1;
    const chaseSide = this.ball.lastTouchSide === "home" ? "away" : "home";
    const nearest = autoSelectPlayer(this.allPlayers(), chaseSide, this.ball.x, this.ball.z);
    this.ball.x += (Math.random() - 0.5) * 1.2;
    this.ball.z += (Math.random() - 0.5) * 1.2;
    this.makeLoose();
    // Hand the ball to the nearest contesting player so play never stalls forever.
    if (nearest && !nearest.isGK) {
      nearest.x = this.ball.x;
      nearest.z = this.ball.z;
      this.takePossession(nearest);
    }
    this.homeScore = homeBefore;
    this.awayScore = awayBefore;
  }

  /** Top-of-screen callouts — set pieces only (no SAVE / TACKLE / FOUL spam). */
  private static readonly TOAST_ALLOWED = new Set([
    "THROW-IN",
    "CORNER",
    "GOAL KICK",
    "PENALTY",
    "FREE KICK",
    "CORNER · SPACE TO SKIP",
    "GOAL KICK · SPACE TO SKIP",
    "FREE KICK · X TO SHOOT",
    "BALL RETURNED",
    "OFFSIDE",
  ]);

  private toast(text: string): void {
    if (!Match.TOAST_ALLOWED.has(text)) return;
    this.cameraToast = text;
    this.cameraToastT = 1.4;
  }

  private checkRestarts(): void {
    if (this.practice === "spot") {
      if (inGoal(this.ball, "away")) {
        this.registerGoal(scorerForWorldGoal("away", this.endsFlipped));
        return;
      }
      if (inGoal(this.ball, "home")) {
        this.registerGoal(scorerForWorldGoal("home", this.endsFlipped));
        return;
      }
      if (outOfPitch(this.ball) && this.spotResetT<=0) {
        this.finishAttempt(!!this.attempt?.parried,true);
        this.spotResetT=this.spotKick?.kind==="PENALTY" ? 1.95 : 1.45;
      }
      return;
    }
    if (this.indirectTaker && this.ball.restartTouchId !== this.indirectTaker) this.indirectTaker = null;
    if (this.indirectTaker && (inGoal(this.ball,"away") || inGoal(this.ball,"home"))) {
      const exit = this.ball.x > 0 ? "away-line" : "home-line";
      this.beginRestart(planRestart(exit, this.ball.restartSide, this.ball.x, this.ball.z, this.endsFlipped));
      return;
    }
    if (inGoal(this.ball, "away")) {
      this.registerGoal(scorerForWorldGoal("away", this.endsFlipped));
      return;
    }
    if (inGoal(this.ball, "home")) {
      this.registerGoal(scorerForWorldGoal("home", this.endsFlipped));
      return;
    }
    const out = outOfPitch(this.ball);
    if (!out) return;
    if (this.incomingShot && Math.abs(this.ball.x)>=HALF_LENGTH &&
        Math.hypot(Math.max(0,Math.abs(this.ball.z)-GOAL_WIDTH/2),Math.max(0,this.ball.y-GOAL_HEIGHT))<1.65) {
      this.events.emit("NEAR_MISS", {});
    }
    // A dead ball ends the final attack. Leave it out for the whistle
    // rather than starting a throw-in or goal-kick retrieval sequence.
    if (this.clock.halfTimeDue || this.clock.fullTime) return;
    this.beginRestart(planRestart(out, this.ball.restartSide, this.ball.x, this.ball.z, this.endsFlipped));
  }

  private beginRestart(plan: RestartPlan): void {
    if(plan.type==="CORNER" || plan.type==="GOAL_KICK") this.finishAttempt(!!this.attempt?.parried,true);
    this.attempt=undefined;
    this.figures.resolve();
    this.transitionOwner=null;
    this.turnoverAge=Infinity;
    this.advantage = null;
    this.suggestion = null;
    this.queuedKick = null;
    this.incomingShot = false;
    this.clearOffsidePhase();
    this.setPieceDelivery = null;
    // A deflection can send the delivery out before the kicker is back
    // inside the lines. Finish the stride during the next ball retrieval.
    if (plan.type !== "THROW_IN" && plan.type !== "GOAL_KICK" && plan.type !== "CORNER") {
      this.cornerFollowThrough = null;
    }
    this.throwWindup = undefined;
    this.pendingThrowStepIn = null;
    this.throwInOpen = false;
    this.throwInTakerId = null;
    this.quickStrike = null;
    this.wallHold = 0;
    this.indirectRestart = !!plan.indirect;
    this.indirectTaker = null;
    this.state = plan.type;
    this.events.emit("REFEREE_WHISTLE", { reason: "restart" });
    this.tryFlushPendingSubs();
    this.restartElapsed = 0;
    this.restartSpot = { x: plan.ballX, z: plan.ballZ };
    this.ballState = "restart";

    if (plan.type === "CORNER" && this.ball.parriedBy === this.ball.restartTouchId) {
      const defence = plan.takingSide === "home" ? this.away : this.home;
      const keeper = defence.gk();
      if (keeper.id === this.ball.parriedBy) {
        const flank = Math.sign(plan.ballZ) || 1;
        // Direct the teammate covering the far side of the six-yard box.
        const targetX = keeper.ownGoalX() + keeper.attackSign * 6;
        const target = defence.players.filter(p => !p.sentOff && !p.isGK)
          .sort((a,b) => a.distTo(targetX,-flank*4) - b.distTo(targetX,-flank*4))[0];
        keeper.cornerRally = { elapsed: 0, target, flank };
      }
    }
    this.ball.parriedBy = null;

    const exitX = this.ball.x;
    const exitZ = this.ball.z;
    const exitY = Math.max(BALL_RADIUS, this.ball.y);
    const deepStands =
      Math.abs(exitZ) > HALF_WIDTH + 1.85 ||
      Math.abs(exitX) > HALF_LENGTH + 1.85 ||
      exitY > 3.4;

    // Open-play timers stop on every restart, including penalties.
    // Clear tackle poses while letting diving keepers finish their recovery.
    this.slideTimed.clear();
    for (const p of this.allPlayers()) {
      p.sliding = false;
      p.tripSide = 0;
      p.aerialFinish = undefined;
      p.landing=p.headerKind=undefined;
      p.contactPitch=p.contactLean=0;
      p.headerFollow = p.jumpRecovery = 0;
      p.headerLoad=p.headerBrace=0;
      p.boxContact=undefined;
      p.headerLeap=undefined;
      p.claimJump=undefined;
      p.crossReadAge=0;
      p.restartGesture=undefined;
      p.throwCollection=undefined;
      p.slideTimer = p.slideRecoverTimer = p.throwTimer = p.jumpTimer = p.y = 0;
      p.carryX = p.carryZ = 0;
      p.kickTimer = p.kickDuration = p.pokeTimer = 0;
    }
    if (plan.type === "GOAL_KICK" || plan.type === "CORNER" || plan.type === "THROW_IN") {
      const goalKick = plan.type === "GOAL_KICK";
      const corner = plan.type === "CORNER";
      const end = goalKick || corner;
      const sign = Math.sign(exitX || plan.ballX || 1);
      // Estimate where the taker can receive an end-line return.
      const travel = clamp(8 / Math.max(5,Math.abs(this.ball.vx)),.25,.95);
      const projectedZ = exitZ + this.ball.vz * travel;
      const flank = Math.sign(plan.ballZ || exitZ || 1);
      // Return around the posts, never through the net. For a corner, meet
      // the player partway to the flag rather than demanding a 35m throw.
      const pickX = end ? sign*(HALF_LENGTH-1.7) : plan.ballX;
      const pickZ = goalKick ? flank * clamp(Math.abs(exitZ)*.56,6.2,16)
        : corner ? flank * clamp(Math.abs(projectedZ)+12,12,HALF_WIDTH-2) : flank * (HALF_WIDTH + .43);
      const taker = goalKick ? (plan.takingSide === "home" ? this.home.gk() : this.away.gk()) :
        autoSelectPlayer(this.allPlayers(),plan.takingSide,plan.ballX,plan.ballZ);
      const lastId = this.ball.restartTouchId;
      this.clearOwner();
      reactToExit(this.allPlayers(),plan,taker,exitX,exitZ,lastId);
      this.restartPrep = {
        kind: goalKick ? "goal_kick" : corner ? "corner" : "stands_return",
        phase:"return", plan, exitX, exitY, exitZ, pickX, pickZ, t:0, takerId:taker.id,
      };
      this.arrangeSetPiece(plan.type,plan.takingSide,plan.ballX,plan.ballZ,taker.id,true);
      if (!this.autoplay && taker.side === this.userSide && !goalKick) this.controlled = taker;
      this.toast(restartLabel(plan.type) + " · SPACE TO SKIP");
      this.snapshotPoses();
      return;
    }

    if (plan.type === "FREE_KICK") {
      const taker = this.freeKickTaker(plan);
      const spotDist = Math.hypot(this.ball.x - plan.ballX, this.ball.z - plan.ballZ);
      const feeder =
        this.allPlayers()
          .filter(
            (p) =>
              p.side === plan.takingSide &&
              p.id !== taker.id &&
              !p.isGK &&
              !p.sentOff &&
              p.distTo(this.ball.x, this.ball.z) < 16,
          )
          .sort((a, b) => a.distTo(this.ball.x, this.ball.z) - b.distTo(this.ball.x, this.ball.z))[0] ?? null;
      const canFeed = !!feeder && !deepStands && spotDist > 5 && spotDist < 32 && feeder.distTo(this.ball.x, this.ball.z) < 12;
      this.clearOwner();
      this.ball.vx = 0;
      this.ball.vz = 0;
      this.ball.vy = 0;
      this.ball.ownerId = null;
      this.restartPrep = {
        kind: "free_kick",
        phase: deepStands ? "return" : canFeed ? "feed" : "collect",
        plan,
        exitX: this.ball.x,
        exitZ: this.ball.z,
        exitY: Math.max(BALL_RADIUS, this.ball.y),
        pickX: plan.ballX,
        pickZ: plan.ballZ,
        t: 0,
        takerId: taker.id,
        feederId: canFeed ? feeder!.id : undefined,
      };
      this.arrangeSetPiece(plan.type, plan.takingSide, plan.ballX, plan.ballZ, taker.id, true);
      if (!this.autoplay && taker.side === this.userSide) this.controlled = taker;
      this.toast("FREE KICK");
      this.snapshotPoses();
      return;
    }

    this.placeRestartReady(plan);
  }

  private nominatedTaker(plan: RestartPlan, role: "penalty" | "freeKick"): Player | undefined {
    const team = plan.takingSide === "home" ? this.home : this.away;
    const id = this.db.setPiecesByTeam?.[team.record.id]?.[role];
    const key = preferredTaker(team.record.id, role, id, candidate =>
      team.players.some(p => p.id === candidate && !p.sentOff && !p.isGK && !p.celebrating));
    return key ? team.players.find(p => p.id === key) : undefined;
  }

  private freeKickTaker(plan: RestartPlan): Player {
    const {takingSide,ballX,ballZ} = plan;
    const players = this.allPlayers();
    const eligible = players.filter(p=>p.side===takingSide && !p.isGK && !p.sentOff && !p.celebrating);
    const distance = (p:Player) => p.distTo(ballX,ballZ);
    if (eligible.length && routineFreeKick(eligible[0].oppGoalX(),ballX,ballZ)) {
      return eligible.sort((a,b)=>distance(a)-distance(b))[0];
    }
    if (!plan.indirect && eligible.length && Math.abs(ballZ) <= FREE_KICK_POLICY.centralZ &&
        Math.hypot(eligible[0].oppGoalX() - ballX, ballZ) <= FREE_KICK_POLICY.shootingRangeDist) {
      const specialist = this.nominatedTaker(plan, "freeKick");
      if (specialist) return specialist;
    }
    const nearby = eligible.filter(p=>distance(p)<12);
    return selectSetPieceTaker(nearby.length ? nearby : players,takingSide,ballX,ballZ);
  }

  private get quickFreeKick(): boolean {
    if (this.state!==FootballState.FREE_KICK || !this.restartSpot || !this.restartSide) return false;
    const goal = (this.restartSide==="home" ? this.home : this.away).gk().oppGoalX();
    return routineFreeKick(goal,this.restartSpot.x,this.restartSpot.z);
  }

  /** Plant taker + ball at the restart spot (after any collect / throw-back ceremony). */
  private placeRestartReady(plan: RestartPlan): void {
    this.cornerFollowThrough = null;
    this.restartPrep?.retrieval?.source.pose(0);
    const prepared = this.restartPrep?.takerId ? this.playerById(this.restartPrep.takerId) : null;
    this.restartPrep = null;
    this.throwWindup = undefined;
    this.restartElapsed = 0;
    this.restartSpot = { x: plan.ballX, z: plan.ballZ };
    this.ball.reset(plan.ballX, plan.ballZ);
    const taker = prepared && !prepared.sentOff && prepared.side === plan.takingSide ? prepared :
      plan.type === "GOAL_KICK" ? (plan.takingSide === "home" ? this.home.gk() : this.away.gk()) :
      plan.type === "FREE_KICK" ? this.freeKickTaker(plan) :
      plan.type === "PENALTY"
        ? this.nominatedTaker(plan, "penalty") ?? selectSetPieceTaker(this.allPlayers(), plan.takingSide, plan.ballX, plan.ballZ)
        : autoSelectPlayer(this.allPlayers(), plan.takingSide, plan.ballX, plan.ballZ);
    taker.throwCollection=undefined;
    taker.jumpTimer = taker.slideTimer = taker.slideRecoverTimer = taker.kickTimer = taker.throwTimer = taker.y = 0;
    taker.sliding = false;
    if (plan.type === "CORNER" || plan.type === "FREE_KICK" || plan.type === "PENALTY") {
      this.plantRestart(taker,this.restartSpot,plan.type);
    } else if (plan.type === "GOAL_KICK") {
      taker.diveTimer = taker.getUpTimer = 0;
      const inset = -taker.attackSign * 0.85;
      taker.x = plan.ballX + inset;
      taker.z = plan.ballZ;
      taker.facing = taker.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    taker.vx = 0;
    taker.vz = 0;
    this.takePossession(taker);
    taker.firstTouchTimer = 0;
    this.ball.reset(plan.ballX,plan.ballZ);
    this.ball.ownerId = taker.id;
    this.ballState = "restart";
    if (plan.type === "THROW_IN") this.plantRestart(taker,this.restartSpot,plan.type);
    // Keep the same wall and runs through placement, even for an early strike.
    if (!prepared || (plan.type !== "FREE_KICK" && plan.type !== "THROW_IN")) {
      this.arrangeSetPiece(plan.type, plan.takingSide, plan.ballX, plan.ballZ, taker.id, false,
        prepared && plan.type==="CORNER" ? this.cornerPlan : undefined);
    }
    // Goal kicks included — user must be able to shape a long ball to the strikers.
    if (!this.autoplay && taker.side === this.userSide) this.controlled = taker;
    this.toast(plan.type === "FREE_KICK" && !this.quickFreeKick && !plan.indirect && (this.autoplay || taker.side === this.userSide)
      ? "FREE KICK · X TO SHOOT" : restartLabel(plan.type));
    this.snapshotPoses();
  }

  private stepRestartPrep(dt: number): void {
    const prep = this.restartPrep;
    if (!prep) return;
    const moveEx = this.moveExtras();
    const spot = this.restartSpot ?? { x: prep.plan.ballX, z: prep.plan.ballZ };

    if (prep.kind === "stands_return") {
      const taker = prep.takerId ? this.playerById(prep.takerId) : null;
      if (!taker) {
        this.placeRestartReady(prep.plan);
        return;
      }
      const side = Math.sign(prep.pickZ);
      const ball=this.ball;
      if (!prep.retrieval && prep.phase==="return") {
        // A throw is already awarded. Follow the dead ball even if it rolls
        // back across the paint after hitting the advertising boards.
        const result=stepEndLine(ball,dt,this.tuning.ballFrictionMultiplier,this.env.windZ);
        if (result==="cleared") {
          const source=this.returnSource(
            clamp(ball.x+.45*ball.vx,-HALF_LENGTH+3,HALF_LENGTH-3),prep.pickZ,false);
          prep.retrieval=planBallReturn(ball,source,prep.pickX,prep.pickZ);
          ball.vx=ball.vy=ball.vz=0;
          prep.t=0;
          return;
        }
        // Meet the rolling ball ahead of its path. Braking to a precise
        // point behind it otherwise leaves the taker trailing a slow roll.
        const speed=Math.hypot(ball.vx,ball.vz);
        const lead=Math.min(.26,.8/Math.max(1,speed));
        const pickup={x:ball.x+lead*ball.vx,z:ball.z+lead*ball.vz-side*.43,facing:Math.atan2(0,side)};
        this.approachRestart(taker,pickup,dt,7.4);
        const gap=taker.distTo(ball.x,ball.z);
        if (gap>.76 || ball.y>.38 || speed>5.8 || Math.abs(ball.vy)>2) return;

        taker.vx=taker.vz=ball.vx=ball.vy=ball.vz=0;
        prep.exitX=ball.x;
        prep.exitY=ball.y;
        prep.exitZ=ball.z;
        prep.phase="collect";
        prep.t=0;
      }
      const relay=prep.retrieval;
      if (!relay) {
        prep.t+=dt;
        const pose=taker.throwCollection ??= {bend:0,raise:0};
        if (prep.phase==="collect") {
          const lift=THREE.MathUtils.smoothstep(prep.t,.17,.43);
          pose.bend=THREE.MathUtils.smoothstep(prep.t,0,.17)*(1-lift);
          const gather=THREE.MathUtils.smoothstep(prep.t,0,.17);
          const pickupAngle=Math.atan2(prep.exitX-taker.x,prep.exitZ-taker.z);
          taker.facing=lerpAngle(taker.facing,pickupAngle,1-Math.exp(-16*dt));
          ball.x=lerp(prep.exitX,taker.x+.38*Math.sin(taker.facing),gather);
          ball.z=lerp(prep.exitZ,taker.z+.38*Math.cos(taker.facing),gather);
          ball.y=lerp(prep.exitY,taker.height*.61,lift);
          if (lift<1) return;
          prep.phase="carry";
          prep.t=0;
        }
        if (prep.phase==="carry") {
          const dest={x:prep.pickX,z:prep.pickZ,facing:Math.atan2(0,-side)};
          if (this.approachRestart(taker,dest,dt,5.2)===1) {
            prep.phase="place";
            prep.t=0;
            taker.vx=taker.vz=0;
          }
        }
        if (prep.phase==="place") {
          taker.facing=lerpAngle(taker.facing,Math.atan2(0,-side),1-Math.exp(-14*dt));
          pose.raise=THREE.MathUtils.smoothstep(prep.t,0,.36);
        }
        const reach=.38-.25*pose.raise+.17*Math.sin(Math.PI*pose.raise);
        ball.x=taker.x+reach*Math.sin(taker.facing);
        ball.z=taker.z+reach*Math.cos(taker.facing);
        ball.y=lerp(taker.height*.61,taker.height+.13,pose.raise);
        if (pose.raise===1) this.placeRestartReady(prep.plan);
        return;
      }
      const outward = Math.atan2(relay.source.x - prep.pickX, relay.source.z - prep.pickZ);
      prep.t += dt;
      if (prep.phase === "return") {
        // Run beyond the soft pitch boundary and face the fan before the catch.
        this.approachRestart(taker, {x:prep.pickX,z:prep.pickZ,facing:outward}, dt, 7.4);
        const gap = taker.distTo(prep.pickX,prep.pickZ);
        if (gap > 1.4) prep.t = Math.min(prep.t,relay.release);
        if (prep.t >= relay.release + relay.flight - .27) {
          taker.throwSwing = 0;
          taker.throwPreparing = true;
          taker.throwTimer = .18;
        }
        if (!stepBallReturn(this.ball,relay,prep.t,prep.pickX,prep.pickZ+side*.13,taker.height+.13)) return;
        prep.phase = "place";
        prep.t = 0;
      }
      // Turn back to the pitch with the ball above both hands.
      const u = clamp(prep.t/.55,0,1);
      taker.vx = taker.vz = 0;
      taker.facing = lerpAngle(outward, Math.atan2(0,-side), u*u*(3-2*u));
      this.ball.x = taker.x + .13*Math.sin(taker.facing);
      this.ball.z = taker.z + .13*Math.cos(taker.facing);
      this.ball.y = taker.height + .13;
      if (u >= 1) this.placeRestartReady(prep.plan);
      return;
    }

    if (prep.phase === "return") {
      prep.t += dt;
      if (!prep.retrieval && (prep.kind==="corner" || prep.kind==="goal_kick")) {
        const ball = this.ball;
        const taker = prep.takerId ? this.playerById(prep.takerId) : null;
        const friction = this.tuning.ballFrictionMultiplier;
        if (prep.clearedBoards) stepBall(ball,dt,friction,this.env.windZ);
        const result = prep.clearedBoards ? "cleared" : stepEndLine(ball,dt,friction,this.env.windZ);
        if (result==="cleared") {
          prep.clearedBoards = true;
          const source = this.returnSource(prep.exitX,ball.z,true);
          const remaining = Math.abs(source.x)-Math.abs(ball.x);
          if (remaining > Math.max(.45,Math.abs(ball.vx)*.09) &&
              Math.abs(ball.vx)>.25 && prep.t<3) return;
          prep.retrieval = planBallReturn(ball,source,prep.pickX,prep.pickZ);
          prep.retrieval.arrival = .12;
          prep.retrieval.release = .88;
          prep.t = 0;
          return;
        }
        if (taker && !taker.keeperGrounded) {
          const gap = taker.distTo(ball.x,ball.z);
          if (gap>1.15) movePlayer(taker,dt,ball.x-taker.x,ball.z-taker.z,gap>8,false,moveEx);
          if (gap < 1.35 && ball.y<.6 && Math.hypot(ball.vx,ball.vz)<5) {
            ball.vx = ball.vz = ball.vy = 0;
            prep.phase = "collect";
            prep.t = 0;
            return;
          }
        }
        if (result==="stopped") {
          prep.phase = "collect";
          prep.t = 0;
        }
        return;
      }
      if (prep.retrieval) {
        const taker = prep.takerId ? this.playerById(prep.takerId) : null;
        if (taker && !taker.keeperGrounded && !taker.slideRecoverTimer) {
          const distance = taker.distTo(prep.pickX,prep.pickZ);
          if (distance > 1.3) {
            movePlayer(taker,dt,prep.pickX-taker.x,prep.pickZ-taker.z,distance>10,false,moveEx);
          } else {
            taker.vx = taker.vz = 0;
            turnFacingToward(taker,this.ball.x-taker.x,this.ball.z-taker.z,dt);
          }
        }
        if (!stepBallReturn(this.ball,prep.retrieval,prep.t,prep.pickX,prep.pickZ)) return;
        prep.retrieval = undefined;
        prep.phase = "collect";
        prep.t = 0;
        return;
      }
      // A team-mate rolls the ball back. The taker must still collect and set it.
      const travel = prep.feederId ? Math.hypot(prep.exitX-prep.pickX,prep.exitZ-prep.pickZ)/12 : 1.15;
      const u = clamp(prep.t/Math.max(.45,travel),0,1);
      const ease = u*u*(3-2*u);
      this.ball.x = lerp(prep.exitX,prep.pickX,ease);
      this.ball.z = lerp(prep.exitZ,prep.pickZ,ease);
      this.ball.y = lerp(prep.exitY,BALL_RADIUS,ease) + Math.sin(ease*Math.PI)*(prep.feederId ? .08 : 3.1);
      this.ball.vx = this.ball.vy = this.ball.vz = 0;
      if (u >= 1) {
        const feeder = prep.feederId ? this.playerById(prep.feederId) : null;
        if (feeder) feeder.kickTimer = 0;
        prep.phase = "collect";
        prep.feederId = undefined;
        prep.t = 0;
      }
      return;
    }

    if (prep.kind === "free_kick") {
      this.stepFreeKickPrep(dt, prep as Extract<typeof prep, { kind: "free_kick" }>, spot);
      return;
    }

    if (prep.kind === "corner") {
      this.stepCornerPrep(dt, prep as Extract<typeof prep, { kind: "corner" }>, moveEx, spot);
      return;
    }

    const gk =
      prep.plan.takingSide === "home" ? this.home.gk() : this.away.gk();

    if (prep.phase === "collect") {
      prep.t += dt;
      const tx = this.ball.x - gk.x;
      const tz = this.ball.z - gk.z;
      movePlayer(gk, dt, tx, tz, true, false, moveEx);
      gk.facing = Math.atan2(tx, tz);
      if (gk.distTo(this.ball.x, this.ball.z) < 1.35 || (prep.t > .3 && gk.distTo(this.ball.x,this.ball.z)<2.55)) {
        this.takePossession(gk);
        gk.firstTouchTimer = 0;
        this.faceKeeperToPlay(gk);
        prep.phase = "carry";
        prep.t = 0;
      }
      return;
    }

    if (prep.phase === "carry") {
      prep.t += dt;
      if (this.possessing !== gk) this.takePossession(gk);
      const inset = -gk.attackSign * 0.85;
      const destX = spot.x + inset;
      const destZ = spot.z;
      const arrived=this.approachRestart(gk,{x:destX,z:destZ,facing:gk.attackSign*Math.PI/2},dt,3.6);
      gk.sprinting=false;
      // Cradle while walking to the six-yard spot.
      const fx = Math.sin(gk.facing);
      const fz = Math.cos(gk.facing);
      const upright = keeperUpright(gk);
      const reach = .32 + (gk.smothering ? .91 * (1-upright) : 0);
      this.ball.x = gk.x + fx * reach;
      this.ball.z = gk.z + fz * reach + (gk.smothering ? 0 : gk.diveDirZ * .91 * (1-upright));
      this.ball.y = .27 + .81 * upright;
      this.ball.vx = 0;
      this.ball.vz = 0;
      this.ball.vy = 0;
      this.ball.ownerId = gk.id;
      if (arrived>=1) {
        gk.x = destX;
        gk.z = destZ;
        gk.vx = 0;
        gk.vz = 0;
        gk.facing = gk.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        prep.phase = "place";
        prep.t = 0;
      }
      return;
    }

    // place — set the ball down for the goal kick
    prep.t += dt;
    const placeU = clamp(prep.t / 0.55, 0, 1);
    const inset = -gk.attackSign * 0.85;
    gk.x = spot.x + inset;
    gk.z = spot.z;
    gk.vx = 0;
    gk.vz = 0;
    gk.facing = gk.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.ball.x = spot.x;
    this.ball.z = spot.z;
    this.ball.y = lerp(1.08, BALL_RADIUS, placeU);
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.vy = 0;
    this.ball.ownerId = gk.id;
    if (placeU < 1) return;
    this.ball.y = BALL_RADIUS;
    if (this.possessing !== gk) this.takePossession(gk);
    gk.firstTouchTimer = 0;
    this.restartPrep = null;
    this.restartElapsed = 0;
    this.toast("GOAL KICK");
  }

  /** Aiming must never send a stationary taker through open-play boundary clamping. */
  private plantRestart(p: Player, spot: {x:number;z:number}, kind: SetPieceKind): void {
    p.vx = p.vz = p.y = 0;
    if (kind === "THROW_IN") {
      const side = Math.sign(spot.z || 1);
      p.x = spot.x;
      p.z = side*(HALF_WIDTH+.43);
      p.facing = Math.atan2(0,-side);
      p.throwSwing = 0;
      p.throwPreparing = true;
      p.throwTimer = .18;
      this.ball.x = p.x;
      this.ball.z = p.z - side*.13;
      this.ball.y = p.height + .13;
      this.ball.vx = this.ball.vy = this.ball.vz = 0;
    } else if (kind === "CORNER") {
      Object.assign(p,this.cornerPlantPose(p,spot));
    } else {
      const angle = Math.atan2(p.oppGoalX()-spot.x,-spot.z);
      p.x = spot.x - .91*Math.sin(angle);
      p.z = spot.z - .91*Math.cos(angle);
      p.facing = angle;
    }
    p.desiredX = p.x;
    p.desiredZ = p.z;
  }

  // Dead-ball approaches can cross the soft boundary used in open play.
  private approachRestart(taker: Player, plant: {x:number;z:number;facing:number}, dt:number, maxSpeed:number): number {
    const dx = plant.x - taker.x;
    const dz = plant.z - taker.z;
    const distance = Math.hypot(dx,dz);
    const speed = Math.min(taker.speed + 6*dt, maxSpeed, Math.sqrt(10*distance));
    const fraction = distance > 0 ? Math.min(1, speed*dt/distance) : 1;
    taker.desiredX = plant.x;
    taker.desiredZ = plant.z;
    taker.vx = dx*fraction/Math.max(dt,.0001);
    taker.vz = dz*fraction/Math.max(dt,.0001);
    taker.x += dx*fraction;
    taker.z += dz*fraction;
    const turn = clamp(1-distance/1.7,0,1);
    const heading = lerpAngle(Math.atan2(dx,dz),plant.facing,turn);
    taker.facing = lerpAngle(taker.facing,heading,1-Math.exp(-12*dt));
    return fraction;
  }

  /** Corner plant: just outside the flag, facing into the box. */
  private cornerPlantPose(taker: Player, spot: { x: number; z: number }): { x: number; z: number; facing: number } {
    const takingDir = taker.side === "home" ? (this.endsFlipped ? -1 : 1) : this.endsFlipped ? 1 : -1;
    const zSign = Math.sign(spot.z || 1) || 1;
    const xSign = Math.sign(spot.x || takingDir) || 1;
    const x = spot.x + xSign * 0.21;
    const z = zSign * (HALF_WIDTH + .43);
    const boxX = takingDir * (HALF_LENGTH - 11);
    const aimZ = zSign * 4.5;
    return { x, z, facing: Math.atan2(boxX - x, aimZ - z) };
  }

  /**
   * Corner ceremony: taker collects the loose ball (or the stands return),
   * walks it to the arc, and places it — same beat as a goal-kick collect.
   */
  private stepCornerPrep(
    dt: number,
    prep: {
      kind: "corner";
      phase: "return" | "feed" | "collect" | "carry" | "place";
      plan: RestartPlan;
      exitX: number;
      exitZ: number;
      exitY: number;
      pickX: number;
      pickZ: number;
      t: number;
      takerId?: string;
    },
    moveEx: ReturnType<Match["moveExtras"]>,
    spot: { x: number; z: number },
  ): void {
    const taker = prep.takerId ? this.playerById(prep.takerId) : null;
    if (!taker) {
      this.placeRestartReady(prep.plan);
      return;
    }

    if (prep.phase === "collect") {
      prep.t += dt;
      const dx = this.ball.x - taker.x;
      const dz = this.ball.z - taker.z;
      movePlayer(taker, dt, dx, dz, true, false, moveEx);
      taker.facing = Math.atan2(dx, dz);
      if (taker.distTo(this.ball.x, this.ball.z) >= (prep.t>.3 ? 2.55 : 1.35)) return;
      this.takePossession(taker);
      taker.firstTouchTimer = 0;
      prep.phase = "carry";
      prep.t = 0;
      return;
    }

    if (prep.phase === "carry") {
      prep.t += dt;
      if (this.possessing !== taker) this.takePossession(taker);
      const plant = this.cornerPlantPose(taker, spot);
      const fraction = this.approachRestart(taker, plant, dt, 4.8);
      const carry = 1-Math.exp(-14*dt);
      this.ball.x = lerp(this.ball.x,taker.x + Math.sin(taker.facing)*.35,carry);
      this.ball.z = lerp(this.ball.z,taker.z + Math.cos(taker.facing)*.35,carry);
      this.ball.y = lerp(this.ball.y,.22,carry);
      this.ball.vx = this.ball.vz = this.ball.vy = 0;
      this.ball.ownerId = taker.id;
      if (fraction >= 1) {
        taker.vx = taker.vz = 0;
        prep.phase = "place";
        prep.t = 0;
      }
      return;
    }

    const remaining = Math.max(.0001,.48-prep.t);
    prep.t += dt;
    const placeU = clamp(prep.t / .48, 0, 1);
    const plant = this.cornerPlantPose(taker, spot);
    const step = Math.min(1,dt/remaining);
    taker.facing = lerpAngle(taker.facing,plant.facing,step);
    this.ball.x = lerp(this.ball.x,spot.x,step);
    this.ball.z = lerp(this.ball.z,spot.z,step);
    this.ball.y = lerp(this.ball.y,BALL_RADIUS,step);
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.vy = 0;
    this.ball.ownerId = taker.id;
    if (placeU < 1) return;
    this.ball.y = BALL_RADIUS;
    this.placeRestartReady(prep.plan);
  }

  /**
   * Free-kick ceremony: teammate feeds the ball to the spot, or the taker
   * collects it and places it ready to strike.
   */
  private stepFreeKickPrep(
    dt: number,
    prep: {
      kind: "free_kick";
      phase: "return" | "feed" | "collect" | "carry" | "place";
      plan: RestartPlan;
      exitX: number;
      exitZ: number;
      exitY: number;
      pickX: number;
      pickZ: number;
      t: number;
      takerId?: string;
      feederId?: string;
    },
    spot: { x: number; z: number },
  ): void {
    const taker = prep.takerId ? this.playerById(prep.takerId) : null;
    if (!taker) {
      this.placeRestartReady(prep.plan);
      return;
    }

    // Other players can organise while the fouled taker regains his feet.
    if (taker.foulReaction?.kind==="fall") return;
    if (prep.phase === "feed") {
      prep.t += dt;
      const feeder = prep.feederId ? this.playerById(prep.feederId) : null;
      if (!feeder || feeder.foulReaction?.kind==="fall") {
        prep.phase = "collect";
        prep.t = 0;
        return;
      }
      const dx = this.ball.x - feeder.x;
      const dz = this.ball.z - feeder.z;
      const dist = Math.hypot(dx, dz);
      if (dist > .8) {
        this.approachRestart(feeder,{x:this.ball.x,z:this.ball.z,facing:Math.atan2(dx,dz)},dt,7.2);
        return;
      }
      // Kick / roll the ball into the foul spot for the taker.
      prep.phase = "return";
      prep.t = 0;
      prep.exitX = this.ball.x;
      prep.exitZ = this.ball.z;
      prep.exitY = Math.max(BALL_RADIUS, this.ball.y);
      prep.pickX = spot.x;
      prep.pickZ = spot.z;
      feeder.vx = 0;
      feeder.vz = 0;
      feeder.kickTimer = 0.35;
      feeder.facing = Math.atan2(spot.x - feeder.x, spot.z - feeder.z);
      this.toast("FREE KICK");
      return;
    }

    const angle = Math.atan2(taker.oppGoalX()-spot.x,-spot.z);
    const destX = spot.x - .91*Math.sin(angle);
    const destZ = spot.z - .91*Math.cos(angle);
    const ballAtSpot = Math.hypot(this.ball.x-spot.x,this.ball.z-spot.z)<.45;
    if (prep.phase === "collect" || prep.phase === "carry") {
      const fetching = prep.phase === "collect" && !ballAtSpot;
      const dx = (fetching ? this.ball.x : destX)-taker.x;
      const dz = (fetching ? this.ball.z : destZ)-taker.z;
      const gap = Math.hypot(dx,dz);
      if (gap > (fetching ? .72 : .01)) {
        this.approachRestart(taker, {
          x:taker.x+dx, z:taker.z+dz, facing:fetching ? Math.atan2(dx,dz) : angle,
        },dt,prep.phase === "carry" ? 4.8 : 7.2);
        if (prep.phase === "carry") {
          const carry = 1-Math.exp(-14*dt);
          this.ball.x = lerp(this.ball.x,taker.x+.35*Math.sin(taker.facing),carry);
          this.ball.z = lerp(this.ball.z,taker.z+.35*Math.cos(taker.facing),carry);
          this.ball.y = lerp(this.ball.y,.78,carry);
        } else {
          this.ball.y = Math.max(BALL_RADIUS,this.ball.y-dt*4);
        }
        return;
      }
      taker.vx = taker.vz = 0;
      if (fetching) {
        this.takePossession(taker);
        taker.firstTouchTimer = 0;
        prep.phase = "carry";
        return;
      }
      prep.exitX = this.ball.x;
      prep.exitZ = this.ball.z;
      prep.exitY = this.ball.y;
      if (!this.quickFreeKick && !prep.plan.indirect && (this.autoplay || taker.side === this.userSide)) {
        this.toast("FREE KICK · X TO SHOOT");
      }
      prep.phase = "place";
      prep.t = 0;
    }

    prep.t += dt;
    const u = clamp(prep.t/(this.quickFreeKick ? .16 : .48),0,1);
    turnFacingToward(taker,spot.x-taker.x,spot.z-taker.z,dt);
    this.ball.x = lerp(prep.exitX,spot.x,u);
    this.ball.z = lerp(prep.exitZ,spot.z,u);
    this.ball.y = lerp(prep.exitY,BALL_RADIUS,u);
    if (u >= 1) this.placeRestartReady(prep.plan);
  }

  private get userFreeKickTaker() {
    if (this.state !== FootballState.FREE_KICK || this.autoplay || this.restartSide !== this.userSide || this.quickFreeKick) return null;
    const prep = this.restartPrep;
    if (prep) return prep.phase === "place" && prep.takerId ? this.playerById(prep.takerId) : null;
    return this.possessing;
  }

  get restartSide(): Player["side"] | undefined {
    return this.restartPrep?.plan.takingSide ?? this.possessing?.side;
  }

  // Consume Space until release even if it arrives after the keeper has
  // placed the ball. A fresh press in open play can take control as usual.
  get canSkipCollection(): boolean {
    return this.collectingEndBall || (this.autoplay && this.state === FootballState.GOAL_KICK);
  }

  get collectingEndBall(): boolean {
    return this.restartPrep?.kind === "goal_kick" || this.restartPrep?.kind === "corner" || this.restartPrep?.kind === "stands_return";
  }

  private advanceCornerStride(dt: number): void {
    const follow = this.cornerFollowThrough;
    if (follow) {
      const p = follow.player;
      const u = clamp((follow.t += dt)/.42,0,1);
      const stride = u*u*(3-2*u);
      const dx = -Math.sign(follow.x)*.65, dz = -Math.sign(follow.z)*1.16;
      p.x = follow.x + dx*stride;
      p.z = follow.z + dz*stride;
      p.vx = dx*6*u*(1-u)/.42;
      p.vz = dz*6*u*(1-u)/.42;
      if (u >= 1) this.cornerFollowThrough = null;
    }
  }

  private stepRestart(dt: number, intent: InputIntent): void {
    // Screen right points towards negative Z when shooting towards the left goal.
    if (this.userFreeKickTaker?.attackSign === -1)
      intent = Object.assign(new InputIntent(), intent, { aimX: -intent.aimX });
    if (this.restartPrep) {
      if (intent.skipCollection && this.collectingEndBall) {
        this.placeRestartReady(this.restartPrep.plan);
        return;
      }
      const quick = this.restartPrep.kind === "free_kick" && this.restartPrep.phase === "place" &&
        !this.indirectRestart && (this.autoplay || this.restartPrep.plan.takingSide === this.userSide);
      if (quick && intent.shoot && intent.shootHold < SHOT_CANCEL) {
        this.quickStrike = Object.assign(new InputIntent(),intent);
      }
      if (this.cornerFollowThrough) {
        if (this.cornerFollowThrough.player.id === this.restartPrep.takerId) this.cornerFollowThrough = null;
        else this.advanceCornerStride(dt);
      }
      this.stepRestartPrep(dt);
      if (!this.restartPrep && this.quickStrike) {
        const strike = this.quickStrike;
        this.quickStrike = null;
        const shot = this.readShotButton(strike);
        if (shot.shoot) this.executeRestart(shot);
        return;
      }
      const prep = this.restartPrep;
      const skip = new Set<string>();
      const takerSide = prep?.plan.takingSide ?? this.possessing?.side ?? "home";
      const gk =
        takerSide === "home" ? this.home.gk() : this.away.gk();
      if (this.cornerFollowThrough) skip.add(this.cornerFollowThrough.player.id);
      if (prep?.kind === "goal_kick") skip.add(gk.id);
      if (prep?.takerId) skip.add(prep.takerId);
      if (prep?.kind === "free_kick") {
        for(const p of this.allPlayers()) if(p.foulReaction?.kind==="fall") skip.add(p.id);
        if (prep.feederId) skip.add(prep.feederId);
      }
      if (this.possessing) skip.add(this.possessing.id);
      const spot = this.restartSpot ?? { x: this.ball.x, z: this.ball.z };
      const piece = {
        kind: this.state as SetPieceKind,
        takingSide: takerSide,
        ballX: spot.x,
        ballZ: spot.z,
        marks: this.restartMarks, setupTime: this.time,
        takerId: prep?.takerId ?? this.possessing?.id ?? gk.id,
        endsFlipped: this.endsFlipped,
      };
      updateTeamAI(this.allPlayers(), "home", this.ball, takerSide, dt, skip, {
        tuning: this.tuning,
        grip: this.env.playerGripMultiplier,
        setPiece: piece,
        drainMul: this.tuning.staminaDrainMultiplier,
        matchDrainScale: staminaMatchDrainScale(this.clock.duration),
      });
      updateTeamAI(this.allPlayers(), "away", this.ball, takerSide, dt, skip, {
        tuning: this.tuning,
        grip: this.env.playerGripMultiplier,
        setPiece: piece,
        drainMul: this.tuning.staminaDrainMultiplier,
        matchDrainScale: staminaMatchDrainScale(this.clock.duration),
      });
      return;
    }

    this.restartElapsed += dt;
    const taker = this.possessing;
    if (this.throwWindup) {
      if (this.state!==FootballState.THROW_IN || taker!==this.throwWindup.taker) this.throwWindup=undefined;
      else intent=this.throwWindup.input;
    }
    const watchShot = this.autoplay && this.state === FootballState.FREE_KICK && !this.indirectRestart;
    if (watchShot || (!this.autoplay && taker === this.controlled &&
        (this.state === FootballState.FREE_KICK || this.state === FootballState.PENALTY))) {
      const expired = intent.shoot && intent.shootHold>=SHOT_CANCEL;
      intent = this.readShotButton(intent);
      if (expired || this.feintBy === taker) { this.restartElapsed = 0; return; }
    }
    const skip = new Set<string>();
    const goalKick = this.state === FootballState.GOAL_KICK;
    const freeKick = this.state === FootballState.FREE_KICK || this.state === FootballState.PENALTY;
    const corner = this.state === FootballState.CORNER;
    const spot = this.restartSpot;
    if (taker) {
      skip.add(taker.id);
      const userTake = !this.autoplay && taker === this.controlled;
      if (goalKick && spot) {
        const inset = -taker.attackSign * 0.85;
        taker.x = spot.x + inset;
        taker.z = spot.z;
        taker.vx = 0;
        taker.vz = 0;
        if (userTake) {
          const dir = this.aimDir(intent, taker);
          if (Math.hypot(dir.x, dir.z) > 0.12) taker.facing = Math.atan2(dir.x, dir.z);
        } else {
          taker.facing = taker.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
        this.ball.reset(spot.x, spot.z);
        this.ball.ownerId = taker.id;
      } else if (spot && (corner || freeKick || this.state === FootballState.THROW_IN)) {
        this.ball.reset(spot.x,spot.z);
        this.ball.ownerId = taker.id;
        this.plantRestart(taker,spot,this.state as SetPieceKind);
      }
    }
    if (this.duel && this.state===FootballState.PENALTY && taker) {
      const side=opposite(taker.side);
      const keeper=this[side].gk();
      this.duel.choices[side]=keeper;
      keeper.z=clamp(keeper.z+this.duel.inputs[side].moveZ*5*dt,-3.3,3.3);
      skip.add(keeper.id);
    }
    for(const p of this.allPlayers()) if(p.foulReaction?.kind==="fall") skip.add(p.id);
    const restSkip = new Set(skip);
    let throwTarget: Player | null = null;
    if (this.state === FootballState.THROW_IN && taker) {
      throwTarget = this.selectThrowInTarget(intent, taker);
      this.passTargetId = throwTarget?.id ?? null;
      if (throwTarget) {
        restSkip.add(throwTarget.id);
        this.steerThrowInReceiver(dt, taker, throwTarget);
      }
    }
    const auto = this.autoplay || !taker || taker !== this.controlled;
    const userKick = (watchShot && intent.shoot) ||
      (!auto && (intent.pass || intent.shoot || intent.cross || intent.through));
    const close = !taker || taker.distTo(this.ball.x, this.ball.z) < 2.2;
    const windingUp = ((!auto && intent.passHeld) || ((!auto || watchShot) && intent.shootHeld)) && this.restartElapsed < 7;
    let scheduled=AUTO_RESTART_SECONDS;
    let due = (goalKick && this.autoplay && intent.skipCollection) || restartDue(this.restartElapsed, auto) || (auto && this.quickFreeKick && this.restartElapsed >= .55);
    if (auto && taker && this.state===FootballState.FREE_KICK && !this.indirectRestart && !this.quickFreeKick) {
      // Let the wall assemble after placement, with a deadline for stuck marks.
      // Explicit input can still release the kick early.
      const forming=this.opponentsOf(taker).some(p=>{
        const mark=this.restartMarks?.get(p.id);
        return !p.sentOff && mark?.wall && p.distTo(mark.x,mark.z)>1.1;
      });
      scheduled=forming ? 4.6 : 3.25;
      due=this.restartElapsed >= scheduled;
    }
    // Manual restarts react to the visible charge, never a guessed input.
    const releaseIn=auto ? Math.max(0,scheduled-this.restartElapsed) :
      userKick || this.throwWindup ? 0 : windingUp ? Math.max(.12,.85-Math.max(intent.passHold,intent.shootHold)) : undefined;
    const piece = {
      kind: this.state as SetPieceKind,
      takingSide: taker?.side ?? "home",
      ballX: spot?.x ?? this.ball.x,
      ballZ: spot?.z ?? this.ball.z,
      marks: this.restartMarks, setupTime: this.time, releaseIn,
      takerId: taker?.id ?? null,
      endsFlipped: this.endsFlipped,
    };
    updateTeamAI(this.allPlayers(), "home", this.ball, taker?.side ?? null, dt, restSkip, {
      tuning: this.tuning,
      grip: this.env.playerGripMultiplier,
      setPiece: piece,
      drainMul: this.tuning.staminaDrainMultiplier,
      matchDrainScale: staminaMatchDrainScale(this.clock.duration),
    });
    updateTeamAI(this.allPlayers(), "away", this.ball, taker?.side ?? null, dt, restSkip, {
      tuning: this.tuning,
      grip: this.env.playerGripMultiplier,
      setPiece: piece,
      drainMul: this.tuning.staminaDrainMultiplier,
      matchDrainScale: staminaMatchDrainScale(this.clock.duration),
    });
    if (
      (this.state === FootballState.FREE_KICK || this.state === FootballState.PENALTY) &&
      !this.autoplay &&
      taker &&
      taker === this.controlled
    ) {
      if (intent.shootHeld || intent.shoot) this.shotTarget = aimOnGoal(intent.aimX, intent.aimY, this.invertShotY);
      else this.shotTarget = null;
      this.shootCharge = intent.shootHeld || intent.shoot ? clamp(intent.shootHold / SHOT_PEAK, 0, 1) : 0;
      this.updateShotMarker(intent);
    }
    const release=userKick || (this.practice!=="spot" && !windingUp && due && (close || this.restartElapsed >= 4.85));
    if (this.state===FootballState.THROW_IN && taker && (release || this.throwWindup)) {
      // Freeze the chosen input through the overhead motion. The ball remains
      // in the hands until both arms reach the forward release point.
      const wind=this.throwWindup ??= {taker,input:Object.assign(new InputIntent(),intent),elapsed:0};
      wind.elapsed+=dt;
      const draw=THREE.MathUtils.smoothstep(wind.elapsed,0,.12);
      const send=THREE.MathUtils.smoothstep(wind.elapsed,.12,.23);
      taker.throwSwing=2*send-draw;
      this.ball.z=taker.z-Math.sign(taker.z)*(.13+.32*taker.throwSwing);
      this.ball.y=taker.height+.13+.08*Math.sin(Math.PI*send)-.07*(draw-send);
      if (wind.elapsed<.23) return;
      this.throwWindup=undefined;
      this.executeRestart(wind.input);
    } else if (release) this.executeRestart(intent);
  }

  private executeRestart(intent: InputIntent): void {
    const taker = this.possessing;
    if (!taker || !isRestartState(this.state)) {
      this.resumePlay();
      return;
    }
    const kind = this.state;
    // Throw-ins, corners and goal kicks are exempt on the first delivery.
    if (kind === FootballState.FREE_KICK || kind === FootballState.PENALTY) this.recordOffsidePhase(taker);
    else this.clearOffsidePhase();
    this.indirectTaker = this.indirectRestart ? taker.id : null;
    const inward = -Math.sign(this.ball.z || 1);
    const forward = taker.attackSign;
    if (kind === FootballState.THROW_IN) {
      const dir = this.aimDir(intent, taker);
      const inwardAim = inward || dir.z;
      const maxR = throwInMaxDistance(taker.attrs.strength);
      const automaticThrow=this.automatedAttackingThrow(taker);
      const hold01 = this.autoplay || automaticThrow
        ? clamp(0.35 + stat01(taker.attrs.strength) * 0.55, 0.35, 0.95)
        : clamp(intent.passHold / 1.1, 0.15, 1);
      const passType: PassType = hold01 > 0.58 || maxR > HALF_WIDTH * 0.78 ? "long" : "short";
      const target =
        this.selectThrowInTarget(intent, taker) ??
        choosePassTarget(taker, this.teamOf(taker).players, this.opponentsOf(taker), this.ball, dir.x, inwardAim, passType, {
          style: "buildup",
        });
      const receive = throwInReceiveSpot(this.ball.x, this.ball.z, forward);
      // Blend teammate feet with inbound receive spot — never aim raw feet on the touchline.
      const aimX = target ? target.x * 0.55 + receive.x * 0.45 : taker.x + (dir.x || forward) * Math.min(14, maxR * 0.55);
      const aimZ = target
        ? clampInboundZ(target.z * 0.35 + receive.z * 0.65, TOUCHLINE_SAFE_MARGIN)
        : this.ball.z + inward * Math.min(12, maxR * 0.45);
      const land = automaticThrow
        ? throwInLanding(this.ball.x,-inward*(HALF_WIDTH-.02),target?.x ?? this.ball.x-forward*5,
            target?.z ?? aimZ,taker.attrs.strength,1,forward)
        : throwInLanding(this.ball.x, this.ball.z, aimX, aimZ, taker.attrs.strength, hold01);
      const landZ = clampInboundZ(land.z, TOUCHLINE_SAFE_MARGIN);

      // Start collision checks at the line as the ball leaves the hands.
      this.ball.z = -inward*(HALF_WIDTH-.02);
      this.ball.y = taker.height + .13;
      const kick = throwInKickVector(this.ball.x, this.ball.z, land.x, landZ, taker.attrs.strength, hold01, this.ball.y);
      kickBall(this.ball, kick.vx, kick.vz, kick.vy);
      this.passTargetId = target?.id ?? null;
      this.longPassLanding = { x: land.x, z: landZ };
      this.throwInOpen = true;
      this.throwInTakerId = taker.id;
      taker.throwSwing = 0;
      taker.throwPreparing = false;
      taker.throwTimer = 0.58;
      taker.handRelease = false;
      taker.kickTimer = 0;
      // Delay stepping onto the pitch so the throw pose is visible first.
      this.pendingThrowStepIn = {
        playerId: taker.id,
        x: taker.x, z: taker.z, t: .58,
      };
      taker.vx = 0;
      taker.vz = 0;
    } else if (kind === FootballState.CORNER) {
      // Release the organising gesture on contact, before the first
      // live goalkeeper pose or flight read (also for short corners).
      const defendingKeeper=taker.side==="home" ? this.away.gk() : this.home.gk();
      defendingKeeper.cornerRally=undefined;
      defendingKeeper.crossReadAge=0;
      this.cornerFollowThrough = {player:taker,x:taker.x,z:taker.z,t:0};
      const manual = !this.autoplay && taker===this.controlled;
      const mates=this.teamOf(taker).players.filter(p=>!p.isGK && !p.sentOff && p!==taker);
      const opponents=this.opponentsOf(taker);
      const plan=manual ? undefined : this.cornerPlan ?? chooseCorner(taker.attrs.vision,this.lastCorner[taker.side]);
      const flank=Math.sign(this.ball.z || 1);
      const safe=(p:Player)=>!p.sliding && p.slideRecoverTimer<=0 &&
        !opponents.some(o=>!o.sentOff && o.distTo(p.x,p.z)<2.6) &&
        passingLaneQuality(taker,p.x,p.z,opponents,.35)>.5;
      const short = (manual ? intent.pass && !intent.loftedPass : plan==="short")
        ? mates.find(p=>p.distTo(this.ball.x,this.ball.z)<11 && (manual || safe(p))) : undefined;
      const edge = plan==="edge" ? mates.find(p=>
        p.distTo(taker.oppGoalX()-forward*18,flank*13)<3 && safe(p)) : undefined;
      const outlet=short ?? edge;
      if (outlet) {
        if (!manual) this.lastCorner[taker.side]=short ? "short" : "edge";
        const kick = passKickVector(this.ball.x,this.ball.z,outlet.x,outlet.z,"short");
        kickBall(this.ball,kick.vx,kick.vz,kick.vy);
        this.passTargetId = outlet.id;
        this.incomingAerial = false;
        this.longPassLanding = null;
        this.stats.passes++;
      } else {
        // Pick a run across the near post, centre or far post. Both teams
        // can contest the same descending ball before its first bounce.
        // If the defence closes the outlet, deliver into the box instead.
        const cross = plan && plan!=="short" && plan!=="edge" ? plan :
          (["near_post","centre","far_post"] as const)[Math.floor(Math.random()*3)];
        if (!manual) this.lastCorner[taker.side]=cross;
        const lane = cross==="near_post" ? 0 : cross==="centre" ? 1 : 2;
        // Keep a penalty-spot option against a keeper already off the line.
        // Reuse the depth roll so set-piece choices consume one random draw.
        const roll=Math.random();
        const keeperDepth=defendingKeeper.distTo(taker.oppGoalX(),0);
        const attackSix=!manual && keeperDepth<3.5 && roll<(lane===1 ? .43 : .28);
        const depth=attackSix ? [4.4,3.85,5.1][lane]+roll*2.5 : [6.5,9,8][lane]+roll*1.5;
        const tx = taker.oppGoalX() - forward * depth;
        const tz = flank * ([4,0,-4][lane] + Math.random()*2-1);
        const score = (p: Player) => p.distTo(tx,tz) - 3*stat01(p.attrs.heading ?? p.attrs.finishing)
          - 2*stat01(p.attrs.jumping ?? p.attrs.strength);
        const target = mates.sort((a,b)=>score(a)-score(b))[0];
        const quality = stat01(taker.attrs.crossing ?? taker.attrs.passing);
        const reach = Math.hypot(tx-this.ball.x,tz-this.ball.z);
        const kick = passKickVector(this.ball.x,this.ball.z,tx,tz,"cross");
        kickBall(this.ball,kick.vx,kick.vz,kick.vy);
        const driven = !manual && cross==="near_post";
        const floated = !manual && cross==="far_post";
        shapeFlight(this.ball,this.spinSign(taker)*(.65+.5*quality)*(driven ? .55 : 1),reach);
        // Correct the curved flight for head height, including drag and wind.
        const flightTime = driven ? 1.08 : floated ? 1.69 : clamp(reach/23.5,1.26,1.64);
        const height = driven ? 1.58 : 2.05;
        const frames = Math.round(flightTime*60);
        const error = 2.2 + (1-quality)*6;
        const aimX = tx + (Math.random()-.5)*error, aimZ = tz + (Math.random()-.5)*error;
        for (let i=0;i<6;i++) {
          const trial = motionCopy(this.ball);
          for(let j=0;j<frames;j++) stepBall(trial,1/60,this.tuning.ballFrictionMultiplier,this.env.windZ);
          this.ball.vx += (aimX-trial.x)*1.4/flightTime;
          this.ball.vz += (aimZ-trial.z)*1.4/flightTime;
          this.ball.vy += (height-trial.y)*1.15/flightTime;
        }
        this.stats.crosses += 1;
        this.stats.passes += 1;
        this.incomingAerial = true;
        this.longPassLanding = { x: tx, z: tz };
        this.passTargetId = target?.id ?? null;
        this.setPieceDelivery = {
          kind: "CORNER", script:cross,
          marks:releaseMarks(this.allPlayers(),this.restartMarks), deliveryAge:0,
          takingSide: taker.side,
          ballX: this.ball.x,
          ballZ: this.ball.z,
          takerId: taker.id,
          endsFlipped: this.endsFlipped,
          phase: "delivery",
          landing: { x: tx, z: tz },
          t: 3.35,
        };
      }
    } else if (kind === FootballState.FREE_KICK) {
      const userTake = !this.autoplay && taker === this.controlled;
      const fk = decideFreeKick({
        taker,
        ballX: this.ball.x,
        ballZ: this.ball.z,
        teammates: this.teamOf(taker).players,
        opponents: this.opponentsOf(taker),
      });
      if (decisionTelemetry.enabled) {
        decisionTelemetry.record({
          type: "FREE_KICK_DECISION",
          simulationTime: this.clock.elapsed,
          playerId: taker.id,
          teamId: taker.side,
          playerPosition: taker.slot,
          ballPosition: { x: this.ball.x, y: this.ball.y, z: this.ball.z },
          availableActions: ["SHOT", "CROSS", "PASS"],
          actionScores: {
            shot: fk.shotScore,
            cross: fk.crossScore,
            pass: fk.passScore,
          },
          chosenAction: intent.shoot ? "SHOT" : fk.action,
          relevantAttributes: {
            setPieces: taker.attrs.setPieces ?? taker.attrs.finishing,
            finishing: taker.attrs.finishing,
          },
          meta: { distGoal: fk.distGoal, nearBox: fk.nearBox },
        });
      }
      // Near-box SHOT must fire on auto-take — previously userTake fell through to a short pass.
      const userWantsDelivery =
        userTake && (intent.pass || intent.cross || intent.through || intent.passHold > 0.18);
      const requestedShot = (userTake || this.autoplay) && intent.shoot;
      const shouldShoot = !this.indirectRestart && (requestedShot || (fk.action === "SHOT" && !userWantsDelivery));
      if (shouldShoot) {
        this.cameraToastT = 0;
        this.executeFreeKickShot(taker, intent, !requestedShot);
        this.clearOwner();
        taker.kickSwingRight = taker.preferredFoot !== "L";
        taker.strike(.45,"shot",clamp(Math.hypot(this.ball.vx,this.ball.vz)/28,.2,1));
        // Keep the wall set until the ball reaches it, even on a dipped shot.
        this.wallHold = clamp(10/Math.max(1,Math.hypot(this.ball.vx,this.ball.vz)),.3,.55);
        this.ball.lastTouchId = taker.id;
        this.ball.lastTouchSide = taker.side;
        this.assistCandidate = null;
        this.restartSpot = null;
        this.resumePlay();
        return;
      }
      const dir = this.aimDir(intent, taker);
      const wantCross = (!userTake && fk.action === "CROSS") || intent.cross || intent.loftedPass;
      const passType: PassType = wantCross
        ? "cross"
        : intent.through
          ? "long"
          : intent.passHold > 0.55
            ? "long"
            : "short";
      let target: Player | null = null;
      if (wantCross) {
        target =
          this.teamOf(taker).players.find((p) => !p.sentOff && p !== taker && (p.slot.includes("ST") || p.slot.includes("CF"))) ??
          choosePassTarget(
            taker,
            this.teamOf(taker).players,
            this.opponentsOf(taker),
            this.ball,
            forward,
            -Math.sign(this.ball.z || 1) * 0.35,
            "cross",
          );
        const boxX = taker.oppGoalX() - taker.attackSign * 11;
        const boxZ = Math.sign(this.ball.z || 1) * 4.5;
        const tx = target ? target.x * 0.3 + boxX * 0.7 : boxX;
        const tz = target ? target.z * 0.35 + boxZ * 0.65 : boxZ;
        const kick = passKickVector(this.ball.x, this.ball.z, tx, tz, "cross");
        const setTech = stat01(taker.attrs.setPieces ?? taker.attrs.passing);
        const scatter = (1 - setTech) * 1.8;
        kickBall(
          this.ball,
          kick.vx + (Math.random() - 0.5) * scatter,
          kick.vz + (Math.random() - 0.5) * scatter,
          Math.max(kick.vy * 1.05, 4.8),
        );
        this.passTargetId = target?.id ?? null;
        this.setPieceDelivery = {
          kind: "FREE_KICK", takingSide: taker.side, takerId: taker.id, endsFlipped:this.endsFlipped,
          marks:releaseMarks(this.allPlayers(),this.restartMarks), targetId:target?.id, deliveryAge:0,
          ballX:this.ball.x, ballZ:this.ball.z, phase:"delivery", landing:{x:tx,z:tz}, t:2.4,
        };
        this.longPassLanding = { x: tx, z: tz };
        this.stats.crosses += 1;
        this.incomingAerial = true;
      } else {
        target = (!userTake && fk.action==="PASS" ? fk.layoff : undefined) ?? choosePassTarget(
          taker,
          this.teamOf(taker).players,
          this.opponentsOf(taker),
          this.ball,
          dir.x || forward,
          dir.z,
          passType,
        );
        const tx = target?.x ?? taker.x + (dir.x || forward) * (passType === "long" ? 22 : 12);
        const tz = target?.z ?? taker.z + dir.z * 8;
        const kick = passKickVector(this.ball.x, this.ball.z, tx, tz, passType);
        // setPieces improves dead-ball delivery accuracy (not open-play passing).
        const setTech = stat01(taker.attrs.setPieces ?? taker.attrs.passing);
        const scatter = (1 - setTech) * 2.4;
        kickBall(this.ball, kick.vx + (Math.random() - 0.5) * scatter, kick.vz + (Math.random() - 0.5) * scatter, kick.vy);
        this.passTargetId = target?.id ?? null;
        // Always land a receive aim — short FK passes still need steer/pickup bonuses.
        this.longPassLanding = { x: tx, z: tz };
        if (passType === "long") {
          this.stats.longPasses += 1;
          this.incomingAerial = true;
        }
      }
    } else if (kind === FootballState.PENALTY) {
      const goalX = taker.oppGoalX();
      const pen = stat01(taker.attrs.penalties ?? taker.attrs.finishing);
      const composure = stat01(taker.attrs.composure);
      // Prefer near-post / far-post aim — not a central smear across the whole goal.
      const sidePick = this.autoplay ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(this.aimDir(intent, taker).z || 1) || 1;
      const postBias = 2.55 + pen * 0.55;
      const aimScatter = penaltyScatter(pen, composure);
      const aimZ = this.autoplay
        ? sidePick * postBias + (Math.random() - 0.5) * aimScatter
        : this.aimDir(intent, taker).z * 5.2;
      const dx = goalX - this.ball.x;
      const release = !this.autoplay && taker === this.controlled && intent.shoot ? timedStrike({
        charge:intent.shootHold/SHOT_PEAK, strength:taker.attrs.shotPower, technique:pen*100,
        energy:taker.energy.value, alignment:1, pressure:1-composure,
        keeperZ:this.opponentsOf(taker).find(p=>p.isGK)?.z ?? 0,
        aimZ:clamp(aimZ,-3.24,3.24), aimHeight:1.45,
      }) : null;
      const dz = (release?.z ?? aimZ) - this.ball.z + (Math.random() - 0.5) * (1 - pen) * 1.15;
      const dist = Math.hypot(dx, dz) || 1;
      // Firm but not rocket-hot — better takers place; power alone shouldn't guarantee a parry.
      const power = release?.speed ?? (21.5 + pen * 3.2 + stat01(taker.attrs.shotPower) * 1.4 + composure * 0.8);
      const t = dist / power;
      const lift = release ? clamp((release.height-this.ball.y)/t + .5*BALL_GRAVITY*t,0,
        release.kind === "high" ? 18 : .6+6*release.effort) : 1.55 + (1 - pen) * 0.45;
      kickBall(this.ball, (dx / dist) * power, (dz / dist) * power, lift);
      this.shotTarget = null;
      this.shootCharge = 0;
      this.stats.shots += 1;
      this.shotKind = "setpiece";
      this.assistCandidate = null;
      this.startShot(taker,true);
      this.incomingAerial = false;
      // Penalties: light aftertouch only (SWOS near/penalty = low spin).
      this.aftertouch = openAftertouch({
        kind: "shot",
        dirX: dx / dist,
        dirZ: dz / dist,
        technique: (taker.attrs.penalties ?? taker.attrs.finishing) * 0.7 + taker.attrs.composure * 0.3,
        strengthMul: this.tuning.aftertouchMultiplier * 0.35,
        aiSide: this.autoplay ? aiCurveSide(aimZ, this.ball.z, { dirX: dx / dist, dirZ: dz / dist }) : null,
      });
    } else if (kind === FootballState.GOAL_KICK) {
      const dir = this.aimDir(intent, taker);
      const userTake = !this.autoplay && taker === this.controlled;
      const mates = this.teamOf(taker).players;
      const opps = this.opponentsOf(taker);
      const outlet = chooseKeeperOutlet(taker,mates,opps);
      const safeShort = outlet && !outlet.sentOff && taker.distTo(outlet.x,outlet.z)<26 &&
        passingLaneQuality(taker,outlet.x,outlet.z,opps,.5)>.7 &&
        !opps.some(p=>!p.sentOff && p.distTo(outlet.x,outlet.z)<4);
      const wantLong = userTake
        ? intent.shoot || intent.through || intent.cross || intent.loftedPass || intent.passHold > .57
        : !safeShort || Math.random()<.58;
      const sideAim = userTake ? dir.z : 0;
      const target = wantLong
        ? chooseGoalKickLongTarget(taker,mates,forward,sideAim,opps)
        : userTake ? choosePassTarget(taker,mates,opps,this.ball,dir.x || forward,dir.z,"short",{style:"buildup"})
          : outlet;
      const aim = goalKickAimPoint(taker,target,wantLong,sideAim);
      const tx = aim.x;
      const tz = clampInboundZ(aim.z, TOUCHLINE_SAFE_MARGIN + (wantLong ? 4 : 2));
      const delivery = wantLong || taker.distTo(tx,tz)>=28 ? "long" : "short";
      const kick = delivery==="long"
        ? longGoalKick(this.ball.x,this.ball.z,tx,tz,this.tuning.ballFrictionMultiplier,this.env.windZ)
        : passKickVector(this.ball.x,this.ball.z,tx,tz,"short");
      kickBall(this.ball,kick.vx,kick.vz,kick.vy);
      this.passTargetId = target?.id ?? null;
      this.longPassLanding = { x: tx, z: tz };
      if (delivery === "long") {
        this.stats.longPasses += 1;
        this.incomingAerial = true;
      } else {
        this.stats.shortPasses += 1;
        this.incomingAerial = false;
      }
      this.stats.passes += 1;
    } else {
      const target = choosePassTarget(taker, this.teamOf(taker).players, this.opponentsOf(taker), this.ball, forward, 0, "long");
      const aim = target ? keeperOutletAimPoint(target) : { x: taker.x + forward * 28, z: 0 };
      const tx = aim.x;
      const tz = clampInboundZ(aim.z, TOUCHLINE_SAFE_MARGIN + 2);
      const kick = passKickVector(this.ball.x, this.ball.z, tx, tz, "long");
      kickBall(this.ball, kick.vx, kick.vz, kick.vy);
      this.stats.longPasses += 1;
      this.incomingAerial = true;
      this.passTargetId = target?.id ?? null;
      this.longPassLanding = { x: tx, z: tz };
    }
    // clearOwner() wipes pass targeting — restore so the restart receiver can steer/collect.
    const keepPassTarget = this.passTargetId;
    const keepLanding = this.longPassLanding;
    const keepAerial = this.incomingAerial;
    this.clearOwner();
    this.passTargetId = keepPassTarget;
    this.longPassLanding = keepLanding;
    this.incomingAerial = keepAerial;
    // Throw-ins use throwTimer / arms — don't flash a foot-kick pose.
    if (kind !== FootballState.THROW_IN) {
      taker.kickSwingRight = this.preferRightKickFoot(taker,this.ball.vx,this.ball.vz);
    }
    taker.strike(kind === FootballState.THROW_IN ? 0 : 0.38,
      kind === FootballState.PENALTY ? "shot" : this.ball.vy > 3 ? "loft" : "pass",
      clamp(Math.hypot(this.ball.vx,this.ball.vz)/27,.16,1));
    this.ball.lastTouchId = taker.id;
    this.ball.lastTouchSide = taker.side;
    if (kind !== FootballState.PENALTY && kind !== FootballState.THROW_IN) this.figures[taker.side].passes++;
    this.pendingPassFrom = taker.id;
    this.assistCandidate = taker.id;
    this.restartSpot = null;
    this.resumePlay();
  }

  /** Direct free-kick shot — set-piece technique, charge power, and aim curl. */
  private executeFreeKickShot(taker: Player, intent: InputIntent, ai = false): void {
    const goalX = taker.oppGoalX();
    const setTech = stat01(taker.attrs.setPieces ?? taker.attrs.finishing);
    const hold01 = ai
      ? clamp(0.45 + setTech * 0.4 + Math.random() * 0.2, 0.35, 0.95)
      : clamp(intent.shootHold / SHOT_PEAK, 0, 1);
    const keeperZ=this.opponentsOf(taker).find(p=>p.isGK)?.z ?? 0;
    // Prefer the uncovered post. With a centred keeper, go around the
    // near-post wall towards the far corner.
    const corner=-Math.sign(Math.abs(keeperZ)>.45 ? keeperZ : this.ball.z || this.spinSign(taker));
    const aim = ai
      ? aimOnGoal(corner*(.58+.18*setTech+.18*Math.random()), .32+Math.random()*.45, false)
      : aimOnGoal(intent.aimX, intent.aimY, this.invertShotY);
    const result = computeShot({
      distance: taker.distTo(goalX, 0),
      pressure: 0.08,
      bodyAlignment: 0.88 + setTech * 0.1,
      energy: taker.energy.value,
      attrs: taker.attrs,
      hold01,
      isHeader: false,
      shotKind: hold01 > 0.78 ? "power" : "normal",
      overcharged: false,
    });
    // Dead-ball accuracy leans on setPieces more than open-play finishing.
    const errScale = (1.15 - setTech * 0.55) * this.tuning.shotErrorMultiplier;
    result.dx *= errScale * 0.72;
    result.dy *= errScale * 0.85;
    const release = ai ? null : timedStrike({
      charge:hold01, strength:taker.attrs.shotPower, technique:setTech*100,
      energy:taker.energy.value, alignment:1, pressure:.08, aimZ:aim.x, aimHeight:aim.y,
      keeperZ,
    });
    const clean = !release || release.kind === "clean";
    const creative = intent.creativeShot && release?.kind === "clean"
      ? creativeFinish(hold01, taker.distTo(goalX,0), aim.x, keeperZ, taker.z)
      : null;
    const targetZ = clean ? (creative?.z ?? aim.x) + result.dx : release.z;
    const targetY = (creative?.height ?? release?.height ?? aim.y) + (clean ? result.dy*(release?.effort ?? 1) : 0);
    const dx = goalX - this.ball.x;
    const dz = targetZ - this.ball.z;
    const dist = Math.hypot(dx, dz) || 1;
    const power = (creative && release ? Math.min(creative.speed,release.speed) : release?.speed ??
      (18.5 + hold01 * 9 + stat01(taker.attrs.shotPower) * 3.5 + setTech * 2)) * this.tuning.shotPowerMultiplier;
    // A high, well struck free kick trades pace for clearance and dip.
    // Taps, deliberate chips and mistimed releases keep their own limits.
    const shaped=clean && !creative && dist>=15 && dist<=35 && (!release || release.effort>=.75);
    const loft=shaped ? clamp((aim.y-1)/.8,0,1) : 0;
    const speed=power-loft*Math.max(0,power-(dist*1.02+1.5))*.85;
    const driven=release?.kind==="clean" && !creative && aim.y<.55;
    const maxLift=!release ? 15 : release.kind==="high" ? 18 : creative ? 12 :
      driven ? .5+2*release.effort : .5+14*release.effort**2;
    const spin=freeKickSpin(taker.attackSign,this.ball.z,release?.kind==="wide" ? targetZ : aim.x,
      setTech,this.spinSign(taker),shaped && !driven && aim.y>1,release?.kind==="wide",dist);
    const flight=freeKickFlight(dist,speed,Math.max(.12,targetY),spin,setTech,maxLift);
    const lift=creative?.lift ?? flight.lift;
    this.ball.y=.28;
    kickBall(this.ball,(dx/dist)*speed,(dz/dist)*speed,lift,
      creative?.lift != null ? undefined : {backspin:flight.topspin});
    shapeFlight(this.ball,spin,dist,FREE_KICK_SPIN_LIMIT);
    this.shotTarget = null;
    this.shootCharge = 0;
    this.stats.shots += 1;
    this.shotKind = "setpiece";
    this.assistCandidate = null;
    this.startShot(taker);
    const apexApprox = BALL_RADIUS + (lift * lift) / (2 * BALL_GRAVITY);
    this.incomingAerial = apexApprox >= 1.55;
    // Flight already includes curl and dip. Only a new manual input
    // should bend it again. Store the stick before the away-camera flip.
    this.clearAftertouch();
    if (!ai) {
      this.aftertouch = openAftertouch({
        kind:"shot", dirX:dx/dist, dirZ:dz/dist,
        technique:(taker.attrs.setPieces ?? taker.attrs.finishing)*.55+taker.attrs.shooting*.25+taker.attrs.composure*.2,
        strengthMul:this.tuning.aftertouchMultiplier*1.08,
      });
      this.aftertouch.liftApplied=true;
      this.aftertouch.rightStickOnly=intent.independentAim;
      if (Math.hypot(intent.aimX,intent.aimY)>.15) {
        const flip=!this.autoplay && taker.side===this.userSide && !this.quickFreeKick && taker.attackSign===-1;
        this.aftertouch.releaseStick={x:flip ? -intent.aimX : intent.aimX,z:intent.aimY};
      }
    }
    this.events.emit("SHOT", { playerId: taker.id, power:speed });
    this.stadium?.crowd.setReaction("HOME", "cheer", 0.42);
    this.stadium?.crowd.setReaction("AWAY", "cheer", 0.36);
  }

  private resumePlay(): void {
    for (const p of this.allPlayers()) p.restartGesture = undefined;
    this.restartElapsed = 0;
    this.restartSpot = null;
    this.restartPrep = null;
    this.ballState = "loose";
    this.state = this.autoplay ? FootballState.AUTOPLAY : FootballState.PLAYING;
    // Keep setPieceDelivery when a corner was just taken — cleared by tickSetPieceDelivery.
  }

  private holdsAutoplayState(): boolean {
    return (
      this.state === FootballState.GOAL_CELEBRATION ||
      this.state === FootballState.FULL_TIME ||
      this.state === FootballState.PRE_MATCH ||
      this.state === FootballState.PAUSED ||
      this.state === FootballState.HALF_TIME ||
      this.state === FootballState.KICK_OFF ||
      this.state === FootballState.FREE_KICK ||
      this.state === FootballState.PENALTY ||
      isRestartState(this.state)
    );
  }

  private registerGoal(team: "home" | "away"): void {
    this.attempt=undefined;
    this.advantage = null;
    this.clearOffsidePhase();
    this.setPieceDelivery = null;
    if (team === "home") this.homeScore += 1;
    else this.awayScore += 1;
    const scorer = this.playerById(this.ball.lastTouchId ?? this.controlled.id) ?? this.controlled;
    const ev = createGoalEvent({
      scoringTeam: team,
      scorerId: scorer.id,
      ownGoal: scorer.side !== team,
      period: this.clock.period,
      scorerName: scorer.displayName,
      scorerNumber: scorer.shirtNumber,
      assistId: scorer.side === team && this.assistCandidate && this.assistCandidate !== scorer.id &&
        this.playerById(this.assistCandidate)?.side === team ? this.assistCandidate : undefined,
      gameTime: this.clock.elapsed,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      shotType: this.incomingShot ? this.shotKind : "open",
      venueId: this.venueId,
    });
    this.lastGoal = ev;
    this.goals.push(ev);
    this.figures.resolve(ev.ownGoal ? undefined : team);
    if (this.practice === "spot") {
      this.clearOwner();
      this.spotGoal = true;
      this.practiceResult="Goal";
      this.spotResetT = 1.35;
      this.state = this.autoplay ? FootballState.AUTOPLAY : FootballState.PLAYING;
      return;
    }
    this.state = FootballState.GOAL_CELEBRATION;
    const userGoal = team === this.userSide && !this.autoplay;
    this.celebrationElapsed = 0;
    this.celebrationTime = userGoal ? USER_CELEBRATION_MAX : AI_CELEBRATION_SECONDS * this.tuning.celebrationDurationMultiplier;
    this.manualCelebration = this.celebrationSteered = false;
    this.kickoffSide = team === "home" ? "away" : "home";
    const scorers = team === "home" ? this.home.players : this.away.players;
    const conceders = team === "home" ? this.away.players : this.home.players;
    // An own goal still belongs to its last touch in the event log, but the
    // conceding player must never lead the other team's celebration.
    this.celebrationLeader = scorer.side === team ? scorer : scorers.filter(p => !p.isGK && !p.sentOff)
      .sort((a,b) => a.distTo(scorer.x, scorer.z) - b.distTo(scorer.x, scorer.z))[0]!;
    for (const p of this.allPlayers()) {
      p.sliding = false;
      p.aerialFinish = undefined;
      p.carryX = p.carryZ = 0;
      p.slideRecoverTimer = p.getUpTimer = p.diveTimer = p.jumpTimer = p.kickTimer = p.kickDuration = p.pokeTimer = 0;
      p.vx *= .72;
      p.vz *= .72;
    }
    const margin = team === "home" ? this.homeScore - this.awayScore : this.awayScore - this.homeScore;
    const late = this.clock.elapsed >= .75 * this.clock.duration;
    const retrieve = margin < 0 && (late || Math.random() < .5);
    this.celebrationRoutine = celebrateAI(this.celebrationLeader, scorers, Math.random, retrieve,
      this.homeScore+this.awayScore>1 ? this.celebrationRoutine : undefined);
    concedeReaction(conceders);
    for (const team of [conceders, scorers]) {
      for (const [p, target] of kickOffPositions(team, team === conceders, true)) {
        p.desiredX = target.x;
        p.desiredZ = target.z;
      }
    }
    const levels = goalCrowdLevels(team);
    this.stadium?.crowd.setReaction("HOME", team === "home" ? "cheer" : "down", levels.home);
    this.stadium?.crowd.setReaction("AWAY", team === "away" ? "cheer" : "down", levels.away);
    this.events.emit("GOAL", { scoringTeam: team, scorerId: scorer.id });
    this.events.emit("CROWD_REACT", { section: team === "home" ? "HOME" : "AWAY", intensity: 1, mood: "cheer" });
    this.clearOwner();
  }

  private advanceGoalBall(dt: number): void {
    if (this.celebrationLeader?.celebrationKind === "retrieve" && this.celebrationLeader.celebrationPoseTime > 0) return;
    stepScoredBall(this.ball,dt,hit=>{
      this.stadium?.hitNet(hit);
      if(this.practice==="spot" && this.practiceResult==="Goal")
        this.practiceResult=hit.panel==="roof" ? "Goal · Roof" : hit.panel==="side" ? "Goal · Side net" : "Goal · Back net";
    });
  }

  private gatherCelebrationPack(scorer: Player): void {
    // Rejoin even if a previous automatic pose or huddle already ended.
    const pack = this.teamOf(scorer).players
      .filter(p => p !== scorer && !p.sentOff && !p.isGK)
      .sort((a,b) => a.distTo(scorer.x, scorer.z) - b.distTo(scorer.x, scorer.z));
    pack.forEach((p,i) => {
      p.celebrating = i < 5;
      p.celebrationSlot = p.celebrating ? i : -1;
      p.celebrationPoseTime = 0;
      if (p.celebrating) p.celebrationKind = teammateCelebration(i);
    });
  }

  private updateCelebration(dt: number, intent: InputIntent): void {
    this.celebrationTime -= dt;
    this.celebrationElapsed += dt;
    const scorer = this.celebrationLeader;
    if (!scorer) { this.endCelebration(); return; }
    const user = scorer.side === this.userSide && !this.autoplay;
    const slideRequested = user && (intent.celebrateB || intent.shoot);
    const steering = user && !slideRequested && Math.hypot(intent.moveX, intent.moveZ) > .14;
    const fetching = scorer.celebrationKind === "retrieve";
    if (steering) {
      if (!this.manualCelebration || scorer.celebrationKind === "slide" || scorer.celebrationKind === "chest") {
        this.gatherCelebrationPack(scorer);
        this.controlled = scorer;
        this.manualCelebration = this.celebrationSteered = true;
      }
      scorer.celebrationKind = "arms";
    } else if (user) {
      const pose = intent.celebrateA || intent.pass ? "arms" : intent.celebrateB || intent.shoot ? "slide"
        : intent.celebrateX || intent.cross ? "jump" : intent.celebrateY || intent.through ? "team" : null;
      if (pose && (pose !== scorer.celebrationKind || (pose === "slide" && !this.celebrationSteered))) {
        scorer.celebrating = true;
        scorer.celebrationKind = pose;
        scorer.celebrationPoseTime = 0;
        this.celebrationSteered = true;
      }
    }
    if (fetching && scorer.celebrationKind !== "retrieve") {
      this.ball.y = BALL_RADIUS;
      applyPitchBounds(scorer);
    }
    const moveEx = { ...this.moveExtras(), drainMul: 0 };
    const elapsed = this.celebrationElapsed;
    const regroup = (p: Player) => {
      const conceded = p.side !== scorer.side;
      const delay = conceded ? .08 + (p.shirtNumber % 5) * .09 : .4 + (p.shirtNumber % 5) * .24;
      const keeper = p.isGK;
      const x = p.desiredX, z = p.desiredZ;
      const gap = p.distTo(x, z);
      const waiting = elapsed < delay;
      p.disappointment = conceded ? clamp((delay + 2.6 - elapsed) / 1.6, 0, 1) : 0;
      const moving = !waiting && gap > .35;
      movePlayer(p, dt, moving ? x-p.x : 0, moving ? z-p.z : 0, false, false, {
        ...moveEx, speedMul: clamp(gap / 2, .35, 1) * (keeper ? .29 : conceded ? .27 : .64),
      });
      if (!moving) {
        const look = waiting && conceded ? this.ball : { x: 0, z: 0 };
        turnFacingToward(p, look.x-p.x, look.z-p.z, dt);
      }
    };
    const stay = celebrationStaysPut(this.celebrationRoutine);
    const distance = scorer.distTo(scorer.runTargetX, scorer.runTargetZ);
    const chest = scorer.celebrationKind === "chest";
    const sliding = chest || scorer.celebrationKind === "slide";
    const arrived = scorer.celebrationPoseTime > 0 || (stay && elapsed > 1.25) ||
      this.celebrationSteered || distance < (sliding ? 4.7 : 1.3);
    const returning = !this.celebrationSteered && (this.celebrationTime < 2.6 ||
      scorer.celebrationPoseTime > 2.9 || !scorer.celebrating);
    if (scorer.celebrationKind === "retrieve") {
      retrieveGoalBall(scorer, this.ball, dt);
    } else if (returning) {
      scorer.celebrating = false;
      regroup(scorer);
    } else if (steering) {
      scorer.celebrating = true;
      scorer.celebrationPoseTime = 0;
      controlPlayer(scorer, intent, dt, 0, moveEx);
    } else if (!arrived) {
      movePlayer(scorer,dt,scorer.runTargetX-scorer.x,scorer.runTargetZ-scorer.z,true,false,moveEx);
    } else if (sliding) {
      if (scorer.celebrationPoseTime === 0) {
        this.gatherCelebrationPack(scorer);
      }
      slideCelebration(scorer,dt);
    } else {
      scorer.celebrationPoseTime += dt;
      scorer.vx = scorer.vz = 0;
      if (!this.celebrationSteered) {
        if (scorer.celebrationKind === "team") turnFacingToward(scorer,-scorer.x,-scorer.z,dt);
        else if (stay) turnFacingToward(scorer,scorer.runTargetX-scorer.x,scorer.runTargetZ-scorer.z,dt);
      }
    }
    for (const p of this.allPlayers()) {
      if (p === scorer || p.sentOff) continue;
      const finishedPose = p.celebrationPoseTime > 2 + .19 * p.celebrationSlot ||
        this.celebrationTime < 2.2 + .13 * p.celebrationSlot;
      if (!p.celebrating || returning || (!this.manualCelebration && finishedPose)) {
        p.celebrating = false;
        regroup(p);
        continue;
      }
      const copying = p.celebrationKind === "slide" || p.celebrationKind === "chest";
      if (sliding && scorer.celebrationPoseTime > 0 && p.side === scorer.side) {
        const ready = scorer.celebrationPoseTime >= .14 + .105*p.celebrationSlot &&
          p.distTo(scorer.x,scorer.z) < 8;
        if (copying || ready) {
          if (!copying) {
            p.celebrationKind = scorer.celebrationKind;
            p.celebrationPoseTime = 0;
          }
          slideCelebration(p,dt,scorer);
          continue;
        }
      } else if (copying) {
        p.celebrationKind = teammateCelebration(p.celebrationSlot);
        p.celebrationPoseTime = 0;
      }
      const following = this.manualCelebration || sliding || scorer.celebrationKind === "salute";
      const spot = celebrationSpot(scorer, p.celebrationSlot, following && scorer.speed > .5);
      const dx = spot.x - p.x, dz = spot.z - p.z;
      const gap = Math.hypot(dx,dz);
      if (gap > .38) {
        p.celebrationPoseTime = 0;
        movePlayer(p,dt,dx,dz,gap > 3,false,moveEx);
      } else {
        p.vx = p.vz = 0;
        p.celebrationPoseTime += dt;
        turnFacingToward(p,scorer.x-p.x,scorer.z-p.z,dt);
      }
    }
    separatePlayers(this.allPlayers());
    // Only skip (Enter/Space) or the safety timer ends the celebration — never arrival/still.
    if (this.celebrationTime <= 0 || intent.skip) {
      this.endCelebration();
    }
  }

  private endCelebration(): void {
    this.celebrationLeader = null;
    clearCelebration(this.allPlayers());
    this.stadium?.crowd.setReaction("HOME", "idle", 0.25);
    this.stadium?.crowd.setReaction("AWAY", "idle", 0.25);
    this.manualCelebration = this.celebrationSteered = false;
    // Apply queued subs on the kick-off restart (not mid-celebration) so the
    // change and HUD card appear when play resumes.
    this.transitionOwner=null;
    this.turnoverAge=Infinity;
    this.state = FootballState.KICK_OFF;
    this.tryFlushPendingSubs();
    this.resetKickoff(this.kickoffSide);
  }

  private resetKickoff(side: "home" | "away"): void {
    this.spectatorFocus=null;
    this.queuedKick = null;
    this.incomingShot = false;
    this.indirectRestart = false;
    this.indirectTaker = null;
    this.kickoffSide = side;
    this.clearOwner();
    this.clearOffsidePhase();
    this.clearAftertouch();
    this.slideTimed.clear();
    this.pendingPassFrom = this.lastPassFrom = this.assistCandidate = null;
    this.recentPassIds = [];
    this.aiAct = this.switchLock = this.shootCharge = 0;
    this.consumedHold = undefined;
    this.pressingWithPass = this.incomingAerial = this.throwInOpen = false;
    this.setPieceDelivery = this.advantage = null;
    this.cornerFollowThrough = null;
    this.throwWindup = undefined;
    this.pendingThrowStepIn = null;
    this.home.resetKickoff(side === "home");
    this.away.resetKickoff(side === "away");
    this.ball.reset(0, 0);
    const kickingTeam = side === "home" ? this.home : this.away;
    // The shape has already placed the eligible taker, even without a striker.
    const kicker = kickingTeam.players.find(p => !p.sentOff && !p.isGK && p.x === 0 && p.z === 0)!;
    this.ballState = "restart";
    this.takePossession(kicker);
    this.ballState = "owned";
    const preferred = this.allPlayers().find((p) => p.id === this.preferredPlayerId);
    if (side === this.userSide) this.controlled = kicker;
    else if (preferred && preferred.side === this.userSide) this.controlled = preferred;
    this.snapshotPoses();
  }

  private followTeamControl(takingOver = false): void {
    if (!this.possessing && this.userReceive?.handedOff) return;
    if (!this.possessing && this.passTargetId && this.ball.lastTouchSide === this.userSide) {
      const receiver = this.playerById(this.passTargetId);
      if (receiver && !receiver.sentOff && !receiver.isGK && receiver.side === this.userSide) {
        this.controlled = receiver;
        return;
      }
    }
    if (this.possessing && this.possessing.side === this.userSide && !this.possessing.isGK) {
      this.controlled = this.possessing;
      return;
    }
    if (!takingOver && (this.manualSwap || this.time < this.nextAutoSwap)) return;
    const available=this.userTeam().players;
    const pick = selectLivePlayer(this.coop ? available.filter(p=>p!==this.coop!.runner) : available, this.controlled, this.ball,
      this.possessing, this.incomingAerial || this.ball.y > 1.25, this.defensiveContact());
    if (pick !== this.controlled) {
      this.controlled = pick;
      this.nextAutoSwap = this.time + .55;
    }
  }

  private walkOffTime = 0;
  private tunnelExit?: THREE.Vector3;

  private walkOff(dt: number): void {
    if (!this.walkOffTime) {
      this.clearOwner();
      this.releaseDelivery();
      this.ball.vx = this.ball.vy = this.ball.vz = 0;
      this.ball.y = BALL_RADIUS;
      this.tunnelExit = this.stadium?.group.getObjectByName("Players' tunnel")
        ?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0,0,-HALF_WIDTH-5);
    }
    this.walkOffTime += dt;
    const exit = this.tunnelExit!;
    this.allPlayers().forEach((p,i) => {
      if (p.sentOff) return;
      // Stable per-player routes fan out in midfield and converge at the tunnel.
      const seed = (i+1)*37 + (p.side === "home" ? 7 : 19);
      const delay = .08 + (seed%23)*.073;
      const lane = ((seed%7)-3)*.38;
      const x = exit.x+lane-p.x, z = exit.z-p.z;
      const d = Math.hypot(x,z);
      const bend = ((seed%13)-6)*.105*clamp((d-4)/14,0,1);
      const norm = Math.hypot(1,bend);
      const dx = (x-z*bend)/norm, dz = (z+x*bend)/norm;
      const pace = (1.16+(seed%17)*.063)*(.88+.12*p.energy.value);
      const speed = this.walkOffTime < delay ? 0 : Math.min(pace,d*2);
      p.aerialFinish = undefined;
      p.kickTimer = p.jumpTimer = p.slideTimer = p.slideRecoverTimer = p.y = 0;
      p.diveTimer = p.getUpTimer = 0;
      p.sliding = p.sprinting = p.jockeying = false;
      const blend = 1-Math.exp(-dt*8);
      p.vx = lerp(p.vx,dx*speed/Math.max(.01,d),blend);
      p.vz = lerp(p.vz,dz*speed/Math.max(.01,d),blend);
      if (speed>.1) turnFacingToward(p,dx,dz,dt);
      p.x += p.vx*dt;
      p.z += p.vz*dt;
    });
    separatePlayers(this.allPlayers());
  }

  private beginSecondHalf(): void {
    this.walkOffTime = 0;
    this.clock.startSecondHalf();
    this.endsFlipped = true;
    this.home.flipEnds();
    this.away.flipEnds();
    this.injuryAnnounced = false;
    this.periodWhistleGrace = 0;
    this.finalAttack=null;
    this.throwInOpen = false;
    this.throwInTakerId = null;
    for (const p of this.allPlayers()) p.energy.restoreHalfTime();
    this.tryFlushPendingSubs();
    this.resetKickoff(this.openingSide === "home" ? "away" : "home");
    this.transitionOwner=null;
    this.turnoverAge=Infinity;
    this.state = FootballState.KICK_OFF;
    this.events.emit("KICKOFF", { kickingTeam: this.kickoffSide });
  }

  arrangeSetPiece(
    kind: SetPieceKind,
    takingSide: "home" | "away",
    ballX: number,
    ballZ: number,
    takerId?: string | null,
    soft = false,
    preparedCorner?: CornerRoutine,
  ): void {
    const taker = takerId ? this.playerById(takerId) : null;
    const vision=taker?.attrs.vision ?? 55;
    this.cornerPlan=kind==="CORNER" ? preparedCorner ?? chooseCorner(vision,this.lastCorner[takingSide]) : undefined;
    const script=kind==="FREE_KICK" ? chooseSetPieceScript(kind,ballZ,vision) : this.cornerPlan;
    this.restartMarks = applySetPieceShape(
      this.allPlayers(),
      {
        kind,
        takingSide,
        ballX,
        ballZ,
        takerId,
        endsFlipped: this.endsFlipped,
        script,
      },
      { soft },
    );
  }

  setupSpotKick(x: number, z: number): void {
    this.practice = "spot";
    this.clock.running = false;
    this.spotGoal = false;
    this.spotResetT = 0;
    // A retry can interrupt the strike, flight, save or get-up animation.
    this.releaseManualControl();
    this.releaseDelivery();
    this.clearOffsidePhase();
    for(const p of this.allPlayers()){
      p.shotReaction=undefined;
      p.kickTimer=p.kickDuration=p.windUp=p.ballControlLockout=0;
      if(!p.isGK) continue;
      p.diveTimer=p.getUpTimer=p.keeperReset=p.keeperReadTime=p.keeperLoad=p.y=0;
      p.keeperSpread=p.keeperSet=p.keeperAlert=p.recoveryLean=0;
      p.shotStance=p.claimJump=p.keeperPreparation=p.kneeLaunch=p.keeperCarry=undefined;
      p.smothering=false;
    }
    const placed = resolveSpotKick(x, z, this.userSide);
    this.spotKick = placed;
    this.restartSpot=placed.kind==="FREE_KICK" ? {x:placed.ballX,z:placed.ballZ} : null;
    this.restartElapsed=0;
    this.indirectRestart=false;
    this.restartPrep=null;
    this.wallHold=0;
    this.clearOwner();
    // Kick-off and loose-ball selection may have changed the controlled
    // player. Practise each attempt with the chosen outfield taker.
    const team=this.userTeam().players;
    const taker=team.find(p=>p.id===this.preferredPlayerId && !p.sentOff && !p.isGK)
      ?? team.find(p=>p===this.controlled && !p.sentOff && !p.isGK)
      ?? team.find(p=>!p.sentOff && !p.isGK) ?? this.controlled;
    this.controlled=taker;
    const dir = placed.goalDir;
    this.ball.reset(placed.ballX, placed.ballZ);
    taker.x = placed.ballX - dir * 1.15;
    taker.z = placed.ballZ;
    taker.vx = 0;
    taker.vz = 0;
    taker.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    if (placed.kind === "PENALTY") {
      this.state = FootballState.PENALTY;
      this.arrangeSetPiece("PENALTY", this.userSide, placed.ballX, placed.ballZ, taker.id);
      const gk = dir > 0 ? this.away.gk() : this.home.gk();
      gk.x = dir * (HALF_LENGTH - 0.55);
      gk.z = 0;
      gk.vx = 0;
      gk.vz = 0;
      gk.facing = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      this.state = FootballState.FREE_KICK;
      this.arrangeSetPiece("FREE_KICK", this.userSide, placed.ballX, placed.ballZ, taker.id);
    }
    this.takePossession(taker);
    taker.firstTouchTimer = 0;
    this.ballState = "owned";
    this.snapshotPoses();
  }

  repeatSpotKick(): void {
    const spot=this.spotKick;
    if(spot) this.setupSpotKick(spot.ballX,spot.ballZ);
    else this.resetSpotKick();
  }

  resetSpotKick(): void {
    const def = defaultSpotKick(this.userSide);
    this.setupSpotKick(def.x, def.z);
  }

  private spotHoldContext() {
    if (this.practice !== "spot" || !this.possessing || this.possessing !== this.controlled || !this.spotKick) return null;
    const kind: SetPieceKind = this.spotKick.kind === "PENALTY" ? "PENALTY" : "FREE_KICK";
    return {
      kind,
      takingSide: this.userSide,
      marks: this.restartMarks, setupTime: this.time,
      ballX: this.spotKick.ballX,
      ballZ: this.spotKick.ballZ,
      takerId: this.controlled.id,
      endsFlipped: this.endsFlipped,
    };
  }

  /** Corner delivery linger, else practice spot hold. */
  private activeSetPieceContext(): SetPieceContext | null {
    if (this.setPieceDelivery && this.setPieceDelivery.t > 0) {
      const predicted = this.setPieceDelivery.kind!=="CORNER" && this.ball.y > 0.55 ? predictLanding(this.ball) : null;
      const landing = predicted ?? this.longPassLanding ?? this.setPieceDelivery.landing;
      return {
        ...this.setPieceDelivery,
        phase: "delivery",
        landing,
      };
    }
    return this.spotHoldContext();
  }

  private tickSetPieceDelivery(dt: number): void {
    if (!this.setPieceDelivery) return;
    this.setPieceDelivery.t -= dt;
    this.setPieceDelivery.deliveryAge=(this.setPieceDelivery.deliveryAge ?? 0)+dt;
    if (this.setPieceDelivery.kind==="CORNER" && this.ball.y<.55 && this.ball.vy<=.35) {
      // Once the cross is down, let players trap or intercept with their feet.
      this.incomingAerial=false;
    }
    if (this.setPieceDelivery.landing && this.longPassLanding) {
      this.setPieceDelivery.landing = { ...this.longPassLanding };
    }
    const outOfContest =
      !!this.possessing ||
      this.setPieceDelivery.t <= 0 ||
      (Math.hypot(this.ball.vx, this.ball.vz) < 1.1 && this.ball.y < 0.35) ||
      (Math.abs(this.ball.x) < HALF_LENGTH - 28 && this.ball.x*this.ball.vx <= 0);
    if (outOfContest) this.setPieceDelivery = null;
  }

  /** Keep defending GKs on their line for spot kicks / penalties until the ball is live. */
  private keeperSetPieceOpts(): {
    home: { holdLine?: boolean; setPieceHold?: boolean } | undefined;
    away: { holdLine?: boolean; setPieceHold?: boolean } | undefined;
  } {
    const speed = Math.hypot(this.ball.vx, this.ball.vz);
    const liveShot = speed > 6.5 && !this.ball.ownerId;
    if (this.state === FootballState.PENALTY || (this.practice === "spot" && this.spotKick?.kind === "PENALTY")) {
      if (liveShot) return { home: undefined, away: undefined };
      const takeSide =
        this.practice === "spot" ? this.userSide : this.possessing?.side ?? this.userSide;
      const defSide: "home" | "away" = takeSide === "home" ? "away" : "home";
      return {
        home: defSide === "home" ? { holdLine: true } : undefined,
        away: defSide === "away" ? { holdLine: true } : undefined,
      };
    }
    if (
      this.state === FootballState.FREE_KICK ||
      (this.practice === "spot" && this.spotKick && this.spotKick.kind !== "PENALTY")
    ) {
      if (liveShot) return { home: undefined, away: undefined };
      return {
        home: { setPieceHold: true },
        away: { setPieceHold: true },
      };
    }
    return { home: undefined, away: undefined };
  }

  private officialsPhase(): OfficialsPhase {
    if (this.practice === "spot") {
      return this.spotKick?.kind === "PENALTY" ? "penalty" : "spot";
    }
    if (this.state === FootballState.PENALTY) return "penalty";
    if (this.state === FootballState.FREE_KICK) return "free_kick";
    if (this.state === FootballState.GOAL_KICK) return "goal_kick";
    if (this.state === FootballState.CORNER) return "corner";
    if (this.state === FootballState.THROW_IN) return "throw_in";
    if (this.state === FootballState.KICK_OFF) return "kick_off";
    return "open";
  }

  private tickSpotKick(dt: number): void {
    if (this.spotResetT<=0 && this.possessing?.isGK && this.possessing.side !== this.userSide)
      this.spotResetT=this.spotKick?.kind==="PENALTY" ? 1.95 : 1.45;
    if (this.spotResetT <= 0) return;
    this.spotResetT -= dt;
    if (this.spotResetT > 0) return;
    this.repeatSpotKick();
  }

  private teamOf(p: Player): Team {
    return p.side === "home" ? this.home : this.away;
  }

  private opponentsOf(p: Player): Player[] {
    return this.teamOf(p) === this.home ? this.away.players : this.home.players;
  }

  private returnSource(x:number,z:number,end:boolean) {
    if (!this.headless) return this.stadium.crowd.returnSource(x,z,end);
    // Same pitchside attendant position as an uncovered stand.
    return {x:end?Math.sign(x)*(HALF_LENGTH+5):x, y:1.74,
      z:end?z:Math.sign(z)*(HALF_WIDTH+5), pose:(_amount:number)=>{}};
  }

  // Only the room service advances the clock, AI and physics.
  renderRemote(dt:number,focus:Player,other:Player|undefined,input:InputIntent) {
    if (this.duel && other) this.duel.choices[opposite(this.userSide)]=other;
    if (input.cycleView) this.camera.setViewMode(nextView(this.camera.viewMode));
    if (supportsViewZoom(this.camera.viewMode))
      this.camera.adjustZoom(input.zoomDelta+dt*1.15*(Number(input.zoomIn)-Number(input.zoomOut)));
    this.camera.update(dt,this.ball,focus,this.state);
    this.syncVisuals(dt);
    this.poseFrame(1);
    this.drawScoreboard();
  }

  private syncVisuals(dt: number, strideAdvanced = false): void {
    if (this.headless) return;
    if (this.openingCrests?.fade(dt)) {
      this.openingCrests.dispose();
      this.openingCrests = undefined;
    }
    this.sceneRoot.visible = true;
    this.ball.syncMesh(dt);
    this.ball.setGoldRing(this.ballGoldRing);
    this.stadium.dugouts?.followPlay(-this.ball.x,-this.ball.z,
      this.state === FootballState.GOAL_CELEBRATION ? this.lastGoal?.scoringTeam ?? null : null);
    this.stadium.update(dt, this.camera.camera.position, this.camera.overhead, this.camera.overhead && this.stadium.openBirdView);
    this.officials.update(dt, this.ball.x, this.ball.z, this.officialsPhase());
    const focus = this.ringEnergy || this.homeHudRing || this.awayHudRing
      ? hudFocusPlayers(this.possessing, this.allPlayers(), this.ball.x, this.ball.z, this.userSide)
      : { home: null, away: null };
    if (!this.autoplay) focus[this.userSide] = this.controlled;
    if (this.secondControlled) focus[this.secondControlled.side]=this.secondControlled;
    const homeColor = hexColor(this.homeRingColor || this.home.record.primaryColor || this.home.kit.shirt || "#ffffff");
    const awayColor = hexColor(this.awayRingColor || this.away.record.primaryColor || this.away.kit.shirt || "#ffdd55");
    for (const p of this.allPlayers()) {
      updateAttention(p,this.ball,this.possessing,this.opponentsOf(p),this.passTargetId===p.id,this.time,dt);
      p.passWindUp = p === this.possessing && !p.isGK && this.state !== FootballState.THROW_IN ? this.passCharge : 0;
      if ((p.windUp || p.passWindUp) && !p.kickPreparation && p.hasBall && !p.kickTimer) {
        const aim = p.passWindUp ? this.passVector : null;
        p.kickSwingRight = kickingRight(p,this.ball,aim?.x ?? p.oppGoalX()-p.x,aim?.z ?? (this.shotTarget?.x ?? 0)-p.z);
      }
      if (p.cornerRally) {
        if (this.state !== FootballState.CORNER) p.cornerRally = undefined;
        else if (!p.keeperGrounded) p.cornerRally.elapsed += dt;
      }
      updateFootballAnimation(p, dt, this.time, strideAdvanced);
      // Studio locomotion already moves the pelvis over grounded boots.
      if(p.mesh) p.mesh.userData.groundedPose=p.mesh.position.y===0 && p.y!==0;
      if (p.mesh) updateFigureDetail(p.mesh, this.camera.camera.position);
      const controlled = !this.autoplay && (p === this.controlled || p===this.secondControlled || p===this.coop?.runner);
      const ringColor=this.coop && controlled ? (this.coop.seat(p)==="P1"?0x41e6ff:0xffb648) : this.duel && controlled ? (p.side===this.firstSide?0x41e6ff:0xffb648) : p.side==="home" ? homeColor : awayColor;
      const second=controlled && (this.coop ? this.coop.seat(p)==="P2" : this.duel && p.side!==this.firstSide);
      const custom=second ? this.selectionColorP2 : this.selectionColor;
      setControlledMarker(p, controlled && !p.prone, controlled && custom ? hexColor(custom) : ringColor);
      // The energy ring needs a matching outer rim on both HUD players,
      // even when only one side has enabled the additional team highlight.
      const allRings=p.side==="home" ? this.homeAllRings : this.awayAllRings;
      const highlight=allRings || (p.side==="home" ? this.homeHudRing : this.awayHudRing);
      const onHud=allRings || (p===focus[p.side] && (highlight || this.ringEnergy));
      setHudMarker(p, onHud && (!controlled || highlight) && !p.prone, ringColor, controlled);
      const shot=controlled && p===this.controlled ? (p===this.possessing ? this.shootCharge : this.receiveShotPower) : 0;
      setMarkerMeter(p,(controlled || onHud) && !p.prone,this.ringEnergy,this.ringPower,
        shot,controlled ? this.passMeterFor(p) : 0,this.shotFading || shot>SHOT_LIMIT);
      const onPassTarget =
        this.showPassTargetHighlight &&
        !!this.passTargetId &&
        p.id === this.passTargetId &&
        p !== this.controlled;
      setPassTargetMarker(p, onPassTarget && !p.prone);
      const hide = p.side === "home" ? this.homeHidePlayers : this.awayHidePlayers;
      const showPortrait =
        (p.side === "home" ? this.homeShowPortraits : this.awayShowPortraits) || hide;
      const opacity = p.side === "home" ? this.homePortraitOpacity : this.awayPortraitOpacity;
      const scale = p.side === "home" ? this.homePortraitScale : this.awayPortraitScale;
      const upright = p.side === "home" ? this.homePortraitUpright : this.awayPortraitUpright;
      let stack = portraitStackIndex(p);
      if (this.possessing?.id === p.id) stack += 400;
      if (p === this.controlled) stack += 800;
      setBodyVisible(p, !hide);
      setPortraitDecal(p, showPortrait && (!p.prone || hide), opacity ?? 0.85, upright && !this.groundCounters ? "avatar" : "under", scale ?? 1, stack, this.groundCounters);
    }
  }

  private snapshotPoses(): void {
    this.ball.prevX = this.ball.x;
    this.ball.prevY = this.ball.y;
    this.ball.prevZ = this.ball.z;
    this.camera.snapshot();
    for (const p of this.allPlayers()) {
      p.prevX = p.x;
      p.prevY = p.y;
      p.prevZ = p.z;
      p.prevFacing = p.facing;
    }
    for (const p of this.officials?.players() ?? []) {
      p.prevX = p.x;
      p.prevY = p.y;
      p.prevZ = p.z;
      p.prevFacing = p.facing;
    }
  }

  poseFrame(alpha: number): void {
    const t = clamp(alpha, 0, 1);
    this.camera.pose(t);
    this.ball.mesh.position.set(
      lerp(this.ball.prevX, this.ball.x, t),
      lerp(this.ball.prevY, this.ball.y, t) + BALL_RADIUS * (this.ball.visualScale - 1) * 0.5,
      lerp(this.ball.prevZ, this.ball.z, t),
    );
    this.ball.placeGoldRing(lerp(this.ball.prevX, this.ball.x, t), lerp(this.ball.prevZ, this.ball.z, t));
    for (const p of this.allPlayers()) {
      if (!p.mesh) continue;
      p.mesh.position.x = lerp(p.prevX, p.x, t);
      p.mesh.position.y = p.mesh.userData.groundedPose ? 0 : lerp(p.prevY, p.y, t);
      p.mesh.position.z = lerp(p.prevZ, p.z, t);
      p.mesh.rotation.y = lerpAngle(p.prevFacing, p.facing, t);
      const rig=p.mesh.userData.rig;
      if(rig && !p.mesh.userData.useSkinned) renderSupport(p,rig,t);
      // Re-apply after interpolated facing so flat/upright world orientation stays correct.
      const hide = p.side === "home" ? this.homeHidePlayers : this.awayHidePlayers;
      const showPortrait =
        (p.side === "home" ? this.homeShowPortraits : this.awayShowPortraits) || hide;
      const opacity = p.side === "home" ? this.homePortraitOpacity : this.awayPortraitOpacity;
      const scale = p.side === "home" ? this.homePortraitScale : this.awayPortraitScale;
      const upright = p.side === "home" ? this.homePortraitUpright : this.awayPortraitUpright;
      let stack = portraitStackIndex(p);
      if (this.possessing?.id === p.id) stack += 400;
      if (p === this.controlled) stack += 800;
      setPortraitDecal(p, showPortrait && (!p.prone || hide), opacity ?? 0.85, upright && !this.groundCounters ? "avatar" : "under", scale ?? 1, stack, this.groundCounters);
      if (!hide && p.isGK && p === this.possessing && p.keeperGrounded) {
        poseKeeperCatch(p,this.ball.mesh.position,BALL_RADIUS*this.ball.visualScale);
        this.ball.placeGoldRing(this.ball.mesh.position.x,this.ball.mesh.position.z);
      }
      poseGroundMarkers(p.mesh, this.camera.camera.position);
    }
    for (const p of this.officials?.players() ?? []) {
      if (!p.mesh) continue;
      p.mesh.position.x = lerp(p.prevX, p.x, t);
      p.mesh.position.y = lerp(p.prevY, p.y, t);
      p.mesh.position.z = lerp(p.prevZ, p.z, t);
      p.mesh.rotation.y = lerpAngle(p.prevFacing, p.facing, t);
    }
    this.refreshShadows();
  }

  presentationMarkers() {
    return [this.ball.goldRing, this.shotMarker, this.landMarker, this.passDebugLine];
  }

  refreshShadows() {
    this.shadows.update([...this.allPlayers().filter(p => p.side==="home" ? !this.homeHidePlayers : !this.awayHidePlayers),
      ...this.officials.players()],this.ball);
  }

  private drawScoreboard(): void {
    this.stadium?.scoreboard.draw({
      homeAbbr: this.home.record.abbreviation,
      awayAbbr: this.away.record.abbreviation,
      homeName: this.home.record.name,
      awayName: this.away.record.name,
      home: this.homeScore,
      away: this.awayScore,
      clock: this.clock.display(),
      state: this.state,
      scorer: this.state === FootballState.GOAL_CELEBRATION ? this.lastGoal?.scorerName : undefined,
      scorerNumber: this.state === FootballState.GOAL_CELEBRATION ? this.lastGoal?.scorerNumber : undefined,
      homeColor: this.home.record.primaryColor,
      awayColor: this.away.record.primaryColor,
    });
  }

  private updatePassDebug(): void {
    const show = this.showPassDebug;
    if (show && this.possessing && this.passVector) {
      this.passDebugLine.visible = true;
      const p = this.possessing;
      this.passDebugLine.geometry.setFromPoints([
        new THREE.Vector3(p.x, 0.35, p.z),
        new THREE.Vector3(p.x + this.passVector.x * 14, 0.35, p.z + this.passVector.z * 14),
      ]);
    } else {
      this.passDebugLine.visible = false;
    }
    if (show && this.longPassLanding) {
      this.landMarker.visible = true;
      this.landMarker.position.set(this.longPassLanding.x, 0.04, this.longPassLanding.z);
    } else {
      this.landMarker.visible = false;
    }
  }

  private updateShotMarker(intent: InputIntent): void {
    if (!intent.shootHeld || !this.possessing || this.cancelledShot) {
      this.shotMarker.visible = false;
      return;
    }
    const aim = isRestartState(this.state) ? aimOnGoal(intent.aimX, intent.aimY, this.invertShotY)
      : finishAim(intent, this.invertShotY);
    const goalX = this.possessing.oppGoalX();
    this.shotMarker.visible = true;
    const penalty = this.state === FootballState.PENALTY;
    const fullHeight = penalty ? 1.45 : isRestartState(this.state) || intent.independentAim
      ? aim.y : intent.jockey ? .48 : 1.32;
    const z = penalty ? clamp(this.aimDir(intent,this.possessing).z*5.2,-3.24,3.24) : aim.x;
    const creative = !penalty && intent.creativeShot && this.shootCharge <= .5 && !this.shotFading
      ? creativeFinish(this.shootCharge, this.possessing.distTo(goalX,0), aim.x,
          this.opponentsOf(this.possessing).find(p=>p.isGK)?.z ?? 0, this.possessing.z)
      : null;
    this.shotMarker.position.set(goalX, creative?.height ?? strikeHeight(this.shootCharge,fullHeight), creative?.z ?? z);
    this.shotMarker.rotation.y = this.possessing.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  dispose(): void {
    this.openingCrests?.dispose();
    disposeStudioFigure(this.sceneRoot);
    this.shadows.dispose();
    this.scene.remove(this.sceneRoot);
    this.stadium?.dispose();
  }
}


function throughLead(intent: InputIntent): number {
  return intent.through ? 7 * clamp((intent.passHold - .18) / .92, 0, 1) : 0;
}

function loftRange(intent: InputIntent) {
  return intent.loftedPass ? clamp((intent.passHold - .2) / .9, 0, 1) : 0;
}
