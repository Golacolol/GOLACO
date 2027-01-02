import { passingLaneQuality } from "./PassingLane";
import { coverArrival, coverLane } from "./GoalCover";
import { farSideOffer } from "./SwitchPlay";
import { midfieldPocket } from "./Midfield";
import { buildUpShape, openBody } from "./BuildUp";
import { coverBreak, fullBackCover, organiseLine, stopBreak } from "./BackLine";
import { reboundOutlet, boxOutlet, holdBoxSupport, boxApproach, centralSupport, secondWave } from "./BoxMovement";
import { pressingArc, recoveryLane, regainOutletRun, transitionRead, turnoverPress } from "./Transition";
import { readDummy } from "../players/SkillMove";
import { watchBall } from "../players/DefensiveFootwork";
import { coordinateRuns, lineStep, runTarget } from "./OffBallRuns";
import { looseBallRead } from "../players/LooseBallRead";
import { recoveryRun } from "./LooseBall";
import { wantsShield } from "../players/Shield";
import { offsideLineX } from "../rules/Offside";
import { combinationTarget, type Combination } from "./CombinationPlay";
import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { attackingSupport } from "./AttackingAI";
import {
  awareness01,
  assignCentreBacks,
  boxMarkTarget,
  boxCover,
  inBoxRun,
  markBoxRunners,
  pickUpRuns,
  observeRunner,
  runnerRead,
  trackForward,
  markingStance,
  blockLineDepth,
  centreBackLineX,
  closeDownTarget,
  containTarget,
  coverShadowTarget,
  coverTarget,
  defensiveBlockFor,
  inCounterPressWindow,
  pressTarget,
  pressTrapTarget,
  selectClosingPlayers,
} from "./DefensiveAI";
import {
  classifyFootballRole,
  mustChaseLoose,
  roleShapeTarget,
  teamMatchPhase,
} from "./MatchBrain";
import { playStyleProfile, type PlayStyleProfile } from "./PlayStyle";
import { positionArchetype } from "./PositionArchetype";
import { bestSupportSpot } from "./SupportSpotCalculator";
import type { Ball } from "../ball/Ball";
import { movePlayer, topSpeedFromPace } from "../players/PlayerMovement";
import type { GameplayTuning } from "../gameplay/GameplayTuning";
import type { SetPieceContext } from "./SetPieceAI";
import { boxMovement, deliveryMovement, throwMovement, setPieceTarget } from "./SetPieceAI";
import { pitchClamp } from "../pitch/PitchZones";
import { HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH, PITCH_LENGTH } from "../constants";

export interface TeamAIResult {
  pressingId: string | null;
  /** Loose-ball primary pursuer (full press). */
  primaryPursuerId: string | null;
  /** Support: contain-only shape, or the intentional second closer on a double-team. */
  supportPursuerId: string | null;
}

export function updateTeamAI(
  players: Player[],
  side: "home" | "away",
  ball: Ball,
  possessingSide: "home" | "away" | null,
  dt: number,
  skipIds: Set<string>,
  extras?: {
    combination?: Combination | null;
    tuning?: GameplayTuning;
    grip?: number;
    setPiece?: SetPieceContext | null;
    kickOff?: boolean;
    keeperHold?: boolean;
    /** When set, these players close down instead of auto-selected closers. */
    forceClosers?: Player[];
    /** When false, skip automatic closer selection (user side uses Space/B press). */
    autoClosers?: boolean;
    /** Use aggressive pressTarget for forced closers. */
    aggressivePress?: boolean;
    /** Duration-aware stamina scale from the match clock. */
    matchDrainScale?: number;
    drainMul?: number;
    /** Seconds since possession last changed (counter-press window). */
    possessionChangeAge?: number;
    turnoverAge?: number;
    /** homeScore - awayScore from this side's perspective (positive = leading). */
    scoreDiff?: number;
    /** 0..1 through the match clock. */
    minute01?: number;
    /** Team play-style (route one vs possession). */
    playStyle?: PlayStyleProfile;
    looseAge?: number;
    possessionTime?: number;
    activeDelivery?: boolean;
    /** Flank at release, independent of the intended landing point. */
    fromZ?:number;
    incomingShot?: boolean;
    receiverId?: string | null;
    offsideAtRelease?: ReadonlySet<string>;
    windZ?: number;
    /** Sticky presser id from the previous tick for this side. */
    previousPressingId?: string | null;
  },
): TeamAIResult {
  const us = players.filter((p) => p.side === side);
  const them = players.filter((p) => p.side !== side);
  const looseBall = possessingSide == null;
  const inFlightAttack = looseBall && !!extras?.activeDelivery && ball.lastTouchSide === side;
  const defending = possessingSide !== side && !inFlightAttack;
  const autoClosers = extras?.autoClosers !== false;
  const forced = (extras?.forceClosers ?? []).filter(
    (p) => p.side === side && !p.isGK && !p.celebrating && !p.sentOff && !skipIds.has(p.id),
  );
  const playStyle = extras?.playStyle ?? playStyleProfile("balanced");
  // Sustain the press after losing the ball high up the pitch. The
  // usual fatigue and recovery checks still select one available hunter.
  const highLoss=defending && !looseBall && ball.x*(us[0]?.attackSign??0)>33 &&
    !extras?.setPiece && !extras?.keeperHold && !extras?.kickOff;
  const pressWindow = (highLoss ? 4.3 : 3.4) * (extras?.tuning?.counterPressWindowMultiplier ?? 1);
  const pressAggro = extras?.tuning?.counterPressAggressionMultiplier ?? 1;
  const age=extras?.turnoverAge ?? extras?.possessionChangeAge ?? Infinity;
  const liveCarrier=!looseBall && !extras?.setPiece && !extras?.keeperHold && !extras?.kickOff
    ? players.find(q=>q.side===possessingSide && q.hasBall && !q.isGK) : undefined;
  const changing=liveCarrier && age<pressWindow;
  const hunter=changing && defending && autoClosers && !forced.length
    ? turnoverPress(us,liveCarrier,ball,skipIds,age,pressWindow,extras?.previousPressingId) : undefined;
  const counterPress =
    defending &&
    !looseBall &&
    inCounterPressWindow(age, pressWindow) && (!changing || !!hunter || !!forced.length);
  const sample = us.find((p) => !p.isGK) ?? us[0];
  const ownGoal = sample?.ownGoalX() ?? (side === "home" ? -HALF_LENGTH : HALF_LENGTH);
  const attackSign = sample?.attackSign ?? (side === "home" ? 1 : -1);
  const block = defending
    ? defensiveBlockFor(ball.x, ownGoal, attackSign, extras?.scoreDiff ?? 0, extras?.minute01 ?? 0.5)
    : "mid";
  const blockDepth = blockLineDepth(block);
  // Default: ONE hunter. A second man is only drawn to the ball on an intentional
  // double-team (user forced >=2 closers, AI counter-press, or a touchline trap) —
  // that leaves someone exposed, which is what creates the pass / space.
  const touchlineTrap =
    defending && !looseBall && Math.abs(ball.z) > 18 && Math.abs(ball.x - ownGoal) > 28;
  const intentionalDouble =
    forced.length >= 2 ||
    (counterPress && !changing && pressAggro >= 1.0) ||
    (touchlineTrap && pressAggro >= 0.9);
  const closerSlots = intentionalDouble ? 2 : 1;
  const closingOpts = {
    skipIds,
    previousId: extras?.previousPressingId ?? null,
  };
  let closers =
    defending && !extras?.kickOff && !extras?.keeperHold
      ? forced.length > 0
        ? forced.slice(0, closerSlots)
        : autoClosers
          ? selectClosingPlayers(us, ball, closerSlots, closingOpts)
          : []
      : [];
  if (
    forced.length > 0 &&
    intentionalDouble &&
    closers.length < closerSlots &&
    defending &&
    !extras?.kickOff &&
    !extras?.keeperHold
  ) {
    const have = new Set(closers.map((p) => p.id));
    for (const p of selectClosingPlayers(us, ball, closerSlots, closingOpts)) {
      if (!have.has(p.id) && closers.length < closerSlots) closers = [...closers, p];
    }
  }
  if (hunter) closers=[hunter];
  // Recovery is independent of the user's press command. Never steer a skipped player.
  // Match already steers the free-kick receivers. Give the defending
  // side the same live interception and second-ball cover as on corners.
  const restartFlight=looseBall && extras?.setPiece?.phase==="delivery" && !extras.incomingShot &&
    (extras.setPiece.kind==="CORNER" ||
      (extras.setPiece.kind==="FREE_KICK" && extras.setPiece.takingSide!==side));
  const free = looseBall && !extras?.kickOff && !extras?.keeperHold &&
    (restartFlight || (!extras?.activeDelivery && !extras?.setPiece));
  const recovery = free ? recoveryRun(us, ball, skipIds, extras?.previousPressingId,
    extras?.tuning?.ballFrictionMultiplier, extras?.windZ, extras?.tuning?.maxSpeedMultiplier,undefined,extras?.looseAge,restartFlight) : null;
  if (free) closers = recovery ? [recovery.player] : [];
  const openDefence = defending && !extras?.setPiece && !extras?.keeperHold && !extras?.kickOff;
  const flight = openDefence && looseBall && extras?.activeDelivery && extras.receiverId
    ? { receiverId: extras.receiverId, offside: extras.offsideAtRelease } : undefined;
  const towardsGoal = -attackSign;
  const receiver = flight && them.find(p => p.id === flight.receiverId);
  // A square pass from an inside channel may have no cross metadata.
  const across=flight && receiver && ball.x*towardsGoal>34 && Math.abs(receiver.z)<12 &&
    Math.abs(ball.vz)>5 && Math.abs(ball.vx)<Math.abs(ball.vz) && (receiver.z-ball.z)*ball.vz>0;
  const serviceZ=flight ? extras?.fromZ ?? (across ? -Math.sign(ball.vz) : undefined) :
    openDefence && liveCarrier && ball.x*towardsGoal>26 && Math.abs(ball.z)>(ball.x*towardsGoal>34 ? 6 : 9) ? ball.z : undefined;
  const wideFlight=!!flight && serviceZ!==undefined;
  const liveLine = openDefence && (!looseBall || flight) ? offsideLineX(us, towardsGoal) : 0;
  const through = flight && receiver && ball.vx*towardsGoal > 6 && ball.y < 1.3 &&
    receiver.x*towardsGoal > 10 && (receiver.x-liveLine)*towardsGoal > -6 &&
    (receiver.x-ball.x)*towardsGoal > 1 &&
    !flight.offside?.has(flight.receiverId) && !forced.length;
  // Only break formation if someone can actually meet the pass before the receiver.
  const readable = flight && receiver && !forced.length && !flight.offside?.has(receiver.id) &&
    (wideFlight || ball.y<1.3) && Math.hypot(ball.vx,ball.vz)>.5;
  const intercept = readable ? recoveryRun(us,ball,skipIds,extras?.previousPressingId,
    extras?.tuning?.ballFrictionMultiplier, extras?.windZ, extras?.tuning?.maxSpeedMultiplier,
    {receiver,through:!!through,wide:wideFlight}) : null;
  if (intercept) closers = [intercept.player];
  // If the pass will beat us, keep the back line intact. One nearby
  // midfielder or forward can close the receiver's next touch instead.
  const closeReceiver = readable && !wideFlight && !intercept && !through && autoClosers
    ? us.filter(p=>!skipIds.has(p.id) && !p.isGK && !p.sentOff && !p.celebrating &&
        !p.sliding && !p.slideRecoverTimer && !p.prone && !p.kickTimer &&
        !p.slot.includes("CB") && !/^[LR]W?B$/.test(p.slot) && p.distTo(receiver.x,receiver.z)<8)
      .sort((a,b)=>a.distTo(receiver.x,receiver.z)-b.distTo(receiver.x,receiver.z)
        + 1.5*(awareness01(b)-awareness01(a)))[0] : undefined;
  if (closeReceiver) closers=[closeReceiver];
  else if (!intercept && flight && !forced.length && (readable || flight.offside?.has(flight.receiverId))) closers=[];
  // Keep the last line intact. If a centre-back steps out, leave the
  // midfielder free to screen instead of dragging both towards the carrier.
  if (openDefence && forced.length < 2 && closers.length > 1) {
    closers = closers[0]!.slot.includes("CB") ? closers.slice(0,1)
      : closers.filter((p,i) => !i || !p.slot.includes("CB"));
  }
  // Follow shots in. Once the keeper parries, one runner contests the
  // projected loose ball while a different player screens the exposed goal.
  const danger = openDefence && Math.abs(ball.x-ownGoal)<19 && Math.abs(ball.z)<18;
  const keeper=openDefence ? us.find(p=>p.isGK && !p.sentOff) : undefined;
  const recoveringKeeper = danger && keeper && keeper.keeperReset>0;
  const bypassed = danger && keeper && liveCarrier && Math.abs(ball.z)<10 &&
    (keeper.x-ownGoal)*attackSign>3 && (ball.x-keeper.x)*attackSign<.5;
  // A striker can carry the rebound beyond the keeper's recovery animation.
  // Keep tracking that possession even on the user's side with auto press off.
  const rebound = recoveringKeeper || bypassed || (danger && !!ball.reboundOwnerId && ball.reboundOwnerId===ball.ownerId);
  const shot = openDefence && extras?.incomingShot && (ball.vx * attackSign < -4) &&
    Math.abs(ball.x-ownGoal) < 26 && Math.abs(ball.z) < 15;
  const canCover = (p: Player) => !p.getUpTimer && !p.prone && !p.isGK && !p.sentOff && !p.celebrating && !p.sliding &&
    p.slideRecoverTimer <= 0 && !skipIds.has(p.id);
  const nearest = (x: number, z: number, exclude?: Player, cover?: Player) => us
    .filter(p => p !== exclude && p !== cover && canCover(p) && p.distTo(x,z) < 22)
    .sort((a,b) => a.distTo(x,z) - b.distTo(x,z))[0];
  const attacker = rebound && !looseBall ? them.find(p=>p.id===ball.ownerId && !p.sentOff) : undefined;
  const chaseX=attacker?.x ?? ball.x, chaseZ=attacker?.z ?? ball.z;
  const closest = rebound && !looseBall && !forced.length ? nearest(chaseX,chaseZ) : undefined;
  const previous = closest && us.find(p=>p.id===extras?.previousPressingId && canCover(p));
  // Retain the defender already running with the striker until a teammate
  // is clearly better placed. Never reassign a manually controlled player.
  const challenge = closest && previous && previous.distTo(chaseX,chaseZ)<closest.distTo(chaseX,chaseZ)+1.65
    ? previous : closest;
  const lead = challenge && attacker ? clamp(challenge.distTo(chaseX,chaseZ)/10,.1,.35) : 0;
  const pursuit = recovery ?? intercept ?? (challenge ? {
    player: challenge,
    x: ownGoal+attackSign*Math.max(.35,(chaseX+lead*(attacker?.vx??0)-ownGoal)*attackSign-.42),
    z: chaseZ+lead*(attacker?.vz??0),
  } : null);
  if (challenge) closers = [challenge];
  const emergency=openDefence && liveCarrier && !rebound && !forced.length
    ? stopBreak(us,liveCarrier,towardsGoal,skipIds,extras?.previousPressingId,autoClosers) : undefined;
  if (emergency) closers=[emergency.player];
  // When a dribbler beats the first challenge, a different defender
  // drops inside the next stride while the beaten player turns to recover.
  const beaten=!emergency && danger && liveCarrier && !rebound && us.find(q=>q.pressPose?.recovering &&
    (q.x-liveCarrier.x)*attackSign>0 &&
    q.pressPose.opponent===liveCarrier.id && !q.sentOff && q.distTo(ball.x,ball.z)<5);
  const lane=keeper && (shot || rebound) ? coverLane(keeper,ball,!!shot,recovery?.z??ball.z) :
    beaten && liveCarrier ? {
      x:ownGoal+attackSign*Math.max(.85,(ball.x+.24*liveCarrier.vx-ownGoal)*attackSign-2.3),
      z:clamp((ball.z+.24*liveCarrier.vz)*.74,-9,9),
    } : undefined;
  const screenX=lane?.x??ownGoal, screenZ=lane?.z??0;
  let goalCover:Player|undefined;
  let arrival:ReturnType<typeof coverArrival>|undefined;
  if (lane) for (const q of us) {
    if (!canCover(q) || q===pursuit?.player || forced.includes(q) || q.distTo(screenX,screenZ)>22) continue;
    if (beaten && (q===beaten || closers.includes(q) ||
        !["CB","FB","DM"].includes(classifyFootballRole(q)))) continue;
    const estimate=coverArrival(q,ball,screenX,screenZ,looseBall ? extras?.looseAge??Infinity : Infinity);
    if (!arrival || estimate.time<arrival.time) {
      arrival=estimate;
      goalCover=q;
    }
  }
  // The third defender protects the cut-back while the first two chase and cover.
  const runner = rebound && goalCover && pursuit ? them.filter(p=>!p.isGK && !p.sentOff &&
    p.id !== ball.ownerId && Math.abs(p.x-ownGoal)<13 && Math.abs(p.z)<9 &&
    p.distTo(pursuit.x,pursuit.z)>2.5)
    .sort((a,b)=>a.distTo(ownGoal,0)-b.distTo(ownGoal,0))[0] : undefined;
  const marker = runner ? nearest(runner.x,runner.z,pursuit?.player,goalCover) : undefined;
  // On a spill or dropping clearance, keep one outlet off the first
  // challenger's shoulder. Preserve goal cover and the cut-back marker.
  let second: {player:Player;x:number;z:number} | undefined;
  let farSpill: {player:Player;x:number;z:number} | undefined;
  let deliveryMark:Player|undefined;
  // Use the projected pickup until the first touch, then the actual carrier
  // during the same short window in which Match reassesses a rebound shot.
  const collector=ball.reboundOwnerId && possessingSide===side && (extras?.possessionTime??Infinity)<.8
    ? us.find(q=>q.hasBall && q.id===ball.reboundOwnerId) : undefined;
  const spill=recovery?.box && ball.parriedBy && ball.lastTouchSide!==side ? recovery :
    collector ? {player:collector,x:collector.x,z:collector.z} : undefined;
  // Follow a drive towards the likely spill outside the saving glove.
  // A central drive leaves both sides possible. Never read the save RNG.
  if (extras?.incomingShot && looseBall && !extras.setPiece && ball.lastTouchSide===side &&
      ball.vx*attackSign>5 && ball.x*attackSign>27 && Math.abs(ball.z)<12) {
    const goal=HALF_LENGTH*attackSign;
    const keeper=them.find(q=>q.isGK && !q.sentOff);
    const contact=keeper?.x ?? goal;
    const projected=ball.z+ball.vz*clamp((contact-ball.x)/ball.vx,0,.7);
    const offset=projected-(keeper?.z ?? 0);
    const flank=Math.abs(projected)>1.2 ? Math.sign(projected)
      : Math.abs(offset)>.35 ? Math.sign(offset) : Math.sign(ball.vz || attackSign);
    const spot={x:goal-attackSign*clamp((goal-contact)*attackSign+3,4,9),
      z:clamp(projected+flank*3,-6,6)};
    let best=20;
    for (const q of us) {
      if (!canCover(q) || q===pursuit?.player || q.id===ball.lastTouchId ||
          extras.offsideAtRelease?.has(q.id) || q.kickTimer || q.energy.value<.2 ||
          !["CF","W","AM","WM","CM"].includes(classifyFootballRole(q))) continue;
      const read=stat01(.55*(q.attrs.attackingAwareness??q.attrs.vision)+.45*(q.attrs.reactions??q.attrs.composure));
      const cost=q.distTo(spot.x,spot.z)+4*(1-read)-.27*q.vx*attackSign;
      if (cost<best) { best=cost; second={player:q,...spot}; }
    }
    // Before the parry there is no loose-ball pursuit yet. Send an
    // onside trailer to the opposite glove, leaving the shooter clear.
    if (second && Math.abs(projected)<3.3 && Math.abs(ball.vz)<8) {
      const x=spot.x-attackSign*1.2, z=-flank*2.65;
      let cost=15;
      for (const q of us) {
        if (q===second.player || q===pursuit?.player || q.id===ball.lastTouchId ||
            extras.offsideAtRelease?.has(q.id) || !canCover(q) || q.kickTimer ||
            q.energy.value<.25 || !["CF","W","AM","WM","CM"].includes(classifyFootballRole(q))) continue;
        const read=stat01(.6*(q.attrs.attackingAwareness??q.attrs.vision)+.4*(q.attrs.reactions??q.attrs.composure));
        const score=q.distTo(x,z)+3*(1-read)-.3*q.vx*attackSign;
        if (score<cost) { cost=score; farSpill={player:q,x,z}; }
      }
    }
  } else if (restartFlight && recovery) {
    // The first player attacks the live flight. A second attacks space
    // beyond contact or follows the runner on the goal side.
    const attacking=extras.setPiece!.takingSide===side;
    const dir=attacking ? attackSign : -attackSign;
    const flank=-Math.sign(extras.setPiece!.ballZ || 1);
    const far=pitchClamp(recovery.x-dir*1.6,recovery.z+flank*4.2,1);
    let best=16;
    if (attacking) {
      for (const p of us) {
        if (!canCover(p) || p===recovery.player || p.kickTimer || p.ballControlLockout) continue;
        const read=looseBallRead(p,ball,Infinity).ready;
        const cost=p.distTo(far.x,far.z)-2*read;
        if (cost<best) { best=cost; second={player:p,...far}; }
      }
    } else {
      for (const q of them) {
        if (!canCover(q) || q.kickTimer || q.distTo(far.x,far.z)>8 || q.distTo(recovery.x,recovery.z)<2) continue;
        // Keep the original marker if still in touch. A covering player
        // takes over if that marker has gone to contest the cross.
        const assigned=us.find(p=>extras.setPiece?.marks?.get(p.id)?.runnerId===q.id);
        const stay=assigned && assigned!==recovery.player && canCover(assigned) &&
          !assigned.kickTimer && !assigned.ballControlLockout && assigned.distTo(q.x,q.z)<5;
        for (const p of us) {
          if ((stay && p!==assigned) || !canCover(p) || p===recovery.player || p.kickTimer || p.ballControlLockout) continue;
          const read=runnerRead(p,q);
          const target=pitchClamp(q.x+q.vx*read.lead+dir*.75,q.z+q.vz*read.lead, .6);
          const cost=p.distTo(target.x,target.z)+read.cost+q.distTo(far.x,far.z);
          if (cost<best) {best=cost; second={player:p,...target}; deliveryMark=q;}
        }
      }
    }
  } else if (spill && !extras?.setPiece && !extras?.keeperHold && !extras?.kickOff &&
      spill.x*attackSign>=HALF_LENGTH-PENALTY_AREA_LENGTH && Math.abs(spill.z)>4 && Math.abs(spill.z)<=PENALTY_AREA_WIDTH/2) {
    const options=us.filter(q=>q!==spill.player && canCover(q) && !q.kickTimer && !q.ballControlLockout &&
      !extras?.offsideAtRelease?.has(q.id) && q.distTo(spill.x,spill.z)<=12 &&
      (collector || looseBallRead(q,ball,extras?.looseAge??Infinity).delay<=.05));
    second=reboundOutlet(spill,options,us,them);
  } else if (recovery && (recovery.box || ball.parriedBy || ball.y>.75 || Math.abs(ball.vy)>1.8 ||
      (ball.bounceAge<.35 && Math.hypot(ball.vx,ball.vz)>3))) {
    // Keep a runner inside a wide spill for a cutback, leaving
    // the nearest player to contest the actual rebound.
    const followInside=recovery.box && recovery.x*attackSign>0 && Math.abs(recovery.z)>4;
    let best=followInside ? 12 : 9;
    for (const q of us) {
      if (!canCover(q) || q===recovery.player || q===goalCover || q===marker || q.getUpTimer ||
          q.kickTimer || q.ballControlLockout || q.distTo(recovery.x,recovery.z)>12) continue;
      const read=looseBallRead(q,ball,extras?.looseAge??Infinity);
      if (read.delay>.05) continue;
      const flank=Math.sign(q.z-recovery.z || -ball.vz || attackSign);
      // Follow the likely miss beyond the first boot. On a dead ball the
      // attacker checks into a shooting lane and the defender stays goal-side.
      let spot=pitchClamp(recovery.x-attackSign*2.8,recovery.z+flank*3.1);
      if (recovery.box && Math.hypot(recovery.vx,recovery.vz)>.85) {
        const attacking=recovery.x*attackSign>0;
        const across=recovery.vz*.55;
        const lateral=followInside ? -Math.sign(recovery.z) :
          Math.abs(across)>1.5 ? Math.sign(across) : flank;
        const depth=attacking ? clamp(recovery.vx*attackSign*.5-1.6,-4,2) : -2.6;
        spot=pitchClamp(recovery.x+attackSign*depth,
          recovery.z+lateral*(attacking ? 3.35 : 2.5),.65);
        if (goalCover && Math.hypot(spot.x-screenX,spot.z-screenZ)<1.8) continue;
      }
      if (Math.hypot(spot.x-recovery.x,spot.z-recovery.z)<3) continue;
      const distance=q.distTo(spot.x,spot.z);
      const momentum=((spot.x-q.x)*q.vx+(spot.z-q.z)*q.vz)/Math.max(.1,distance);
      const cost=distance+3*(1-read.ready)-(recovery.box ? .22*momentum : 0);
      if (cost<best) { best=cost; second={player:q,...spot}; }
    }
  }
  if (closers.length > closerSlots) closers = closers.slice(0, closerSlots);
  const primaryPursuer = closers[0] ?? null;
  // Second man only on an intentional double-team. Auto "contain support" was still
  // dragging an extra body into the centre scrum — leave shape intact instead.
  const supportPursuer = intentionalDouble && closers[1] ? closers[1]! : null;
  const closerIds = new Set(closers.map((p) => p.id));
  const presser = primaryPursuer;
  const onBall = players.find((p) => p.hasBall && p.side === side) ?? null;
  const carrier =
    onBall ??
    (inFlightAttack
      ? [...us]
          .filter((p) => !p.isGK && !p.celebrating)
          .sort((a, b) => a.distTo(ball.x, ball.z) - b.distTo(ball.x, ball.z))[0] ?? null
      : null);
  const markedIds = new Set<string>();
  const coveringCbs = us.filter((p) => p.slot.includes("CB") && !closerIds.has(p.id) && !p.celebrating && !p.sentOff && !p.sliding && p.slideRecoverTimer <= 0);
  const cbLineX = defending ? centreBackLineX(coveringCbs, ball.x, { blockDepth }) : null;
  // Buckland support-spot refresh (~3 Hz) when we have the ball.
  const supportSpot =
    !defending && carrier ? bestSupportSpot(carrier, them, { buildup: block === "low" || ball.x * attackSign < 0 }) : null;
  const moveEx = {
    accelMul: extras?.tuning?.movementAccelerationMultiplier,
    speedMul: extras?.tuning?.maxSpeedMultiplier,
    turnMul: extras?.tuning?.turnMultiplier,
    drainMul: extras?.drainMul ?? extras?.tuning?.staminaDrainMultiplier,
    matchDrainScale: extras?.matchDrainScale ?? 1,
    grip: extras?.grip,
  };
  const aggressive = !!extras?.aggressivePress && forced.length > 0;
  const attackPhase = teamMatchPhase(side, ball, possessingSide, attackSign, {
    transitionAge: extras?.possessionChangeAge ?? 99,
  });

  // A wide carrier needs distinct targets for an early cross and cut-back.
  // Use the second-last opponent and ball to time runs before the delivery.
  // Continue the runs when the winger cuts inside. Near the byline even
  // a carrier only eight metres off centre needs a far-post option.
  const penetration = clamp((ball.x * attackSign - 29) / 12, 0, 1);

  // Read the carry before the final third. A lateral dribble or a
  // back-pass should leave the midfield in its normal shape.
  const surge = onBall && !onBall.isGK && !extras?.setPiece && !extras?.kickOff && !extras?.keeperHold
    ? clamp((onBall.vx*attackSign-2.5)/3,0,1)*clamp((ball.x*attackSign-9)/5,0,1) : 0;
  // Read the next strides of a driving winger before the box line.
  // Fade back to the normal width blend when the ball is held or cut inside.
  const drive=surge*clamp((ball.x*attackSign-20)/5,0,1)*
    clamp((Math.abs(ball.z)-7)/4,0,1)*clamp((41-ball.x*attackSign)/5,0,1);
  const width=Math.max(drive,clamp((Math.abs(ball.z)-11+6*penetration)/5,0,1));
  const wideAttack = onBall && !onBall.isGK && ball.x * attackSign > (surge ? 11 : 16) && width > 0;
  const line = onBall ? offsideLineX(them, attackSign) * attackSign : HALF_LENGTH;
  const threat=changing ? liveCarrier : (readable && age<pressWindow ? receiver : undefined);
  const tracking = openDefence && (!looseBall || !!flight);
  const available = coveringCbs.filter(p => !skipIds.has(p.id));
  const lineMoves = organiseLine(us,them,ball,towardsGoal,
    openDefence && !changing && !forced.length ? liveCarrier : undefined,
    receiver && !flight?.offside?.has(receiver.id) && !forced.length ? receiver : undefined,
    skipIds,closerIds,dt);
  const marks = tracking ? assignCentreBacks(available, them, liveLine, ball, flight) : null;
  let spareCover:ReturnType<typeof boxCover>;
  if (marks) {
    const freeMarkers=us.filter(p=>!skipIds.has(p.id) && !closerIds.has(p.id) && p!==goalCover && p!==marker);
    if (serviceZ!==undefined) markBoxRunners(marks,freeMarkers,them,ball,liveLine,serviceZ,flight);
    pickUpRuns(marks,freeMarkers,them,liveLine,ball,flight);
    if (emergency && liveCarrier) spareCover=coverBreak(marks,freeMarkers,them,liveCarrier,liveLine,towardsGoal);
    if(serviceZ!==undefined && !flight && primaryPursuer)
      spareCover=boxCover(freeMarkers,marks,ball,primaryPursuer) ?? spareCover;
  }
  for (const p of us) {
    const id=extras?.setPiece?.marks?.get(p.id)?.runnerId;
    const assigned=id && id!==deliveryMark?.id ? them.find(q=>q.id===id && !q.sentOff) : marks?.get(p);
    observeRunner(p,p===second?.player && deliveryMark ? deliveryMark : assigned,dt);
  }
  marks?.forEach(p => markedIds.add(p.id));
  const openPlay = !extras?.kickOff && !extras?.keeperHold && !extras?.setPiece && !defending;
  const legalDepth = Math.max(0,line,ball.x*attackSign);
  coordinateRuns(us,them,openPlay && !(extras?.combination && extras.combination.runner.giveAndGoTimer>0) ? onBall : null,skipIds,legalDepth,dt);
  const source = extras?.setPiece?.kind==="GOAL_KICK" && extras.setPiece.takingSide===side &&
    extras.setPiece.phase!=="delivery" ? us.find(q=>q.isGK && !q.sentOff)
    : (openPlay || extras?.keeperHold) && !defending ? onBall : undefined;
  const outlets = source ? buildUpShape(source,us,them) : undefined;
  const stepped = tracking && closers.find(p => p.slot.includes("CB"));
  const coverBack = stepped && available.filter(p => !marks?.has(p))
    .sort((a,b) => a.distTo(stepped.x,stepped.z) - b.distTo(stepped.x,stepped.z))[0];
  const transition = openDefence && (counterPress || changing || readable) ? clamp(1-age/(highLoss && hunter ? pressWindow : 2.4),0,1) : 0;
  const screen = transition && us.filter(p => !marks?.has(p) && !skipIds.has(p.id) && !closerIds.has(p.id) &&
    !p.sentOff && !p.sliding && !p.celebrating && p.slideRecoverTimer <= 0 &&
    ["DM","CM"].includes(classifyFootballRole(p)))
    .sort((a,b) => a.distTo(ball.x+7*towardsGoal,ball.z*.55)-b.distTo(ball.x+7*towardsGoal,ball.z*.55))[0];
  // Keep a complementary run alive while a pass travels. The receiver
  // has separate guidance and the offside snapshot belongs to release.
  // Read a forward pass in transit. Only anticipate the runner's next
  // strides when the ball and receiver are both advancing.
  const advancingPass=ball.vx*attackSign>6 && ball.x*attackSign>9;
  const intended=openPlay && inFlightAttack && !extras?.incomingShot && extras?.receiverId
    ? us.find(q=>q.id===extras.receiverId && !q.isGK && !q.sentOff &&
      (q.x*attackSign>21 || (advancingPass && q.x*attackSign>17 && q.vx*attackSign>2))) : undefined;
  const reservedOutlet=collector ? second?.player : undefined;
  const forwardOption=(q:Player)=>q!==reservedOutlet && q!==onBall && q!==intended && canCover(q) &&
    q.energy.value>.22 && !q.giveAndGoTimer &&
    ["CF","W","WM","AM"].includes(classifyFootballRole(q));
  const arriving=intended && (advancingPass || ball.x*attackSign>14) ? us.filter(q=>forwardOption(q) &&
    !extras?.offsideAtRelease?.has(q.id) && q.x*attackSign>15 && q.id!==ball.lastTouchId)
    .sort((a,b)=>a.distTo(41*attackSign,-Math.sign(intended.z)*5)-
      b.distTo(41*attackSign,-Math.sign(intended.z)*5))[0] : undefined;

  const inside = openPlay && onBall && !onBall.isGK && ball.x*attackSign>(surge ? 11 : 17) && width<1;
  const runners = inside || wideAttack ? us.filter(forwardOption)
    .sort((a,b)=>b.x*attackSign-a.x*attackSign+.28*(Math.abs(a.z)-Math.abs(b.z))) : [];
  // A wide forward can be level with the defence but still much
  // farther from the scoring lane than a runner through the middle.
  let leadingRunner=inside ? runners[0] : undefined;
  if (leadingRunner && Math.abs(leadingRunner.z)>12) {
    const distance=(r:Player)=>Math.hypot(41-r.x*attackSign,Math.max(0,Math.abs(r.z)-5));
    for (const q of runners) if (distance(q)+2<distance(leadingRunner)) leadingRunner=q;
  }
  // Choose a shoulder relative to the dribbler. A runner already inside
  // a half-space should not cross the carrier to reach the touchline.
  const separation=leadingRunner && onBall ? leadingRunner.z-onBall.z : 0;
  const shoulder=leadingRunner ? Math.sign(Math.abs(separation)>1.5 ? separation :
    (leadingRunner.z || leadingRunner.anchorZ || attackSign)) : 1;
  // Keep the winger as first choice until the carrier approaches the box.
  // A much closer midfielder can then take the cutback lane in their place.
  const opposite=inside ? runners.find(q=>q!==leadingRunner && (q.z-onBall.z)*shoulder<=0) : undefined;
  const nearLane=(p:Player)=>p.distTo(39*attackSign,-5*shoulder);
  const eight=inside && ball.x*attackSign>24-10*surge && (!opposite || ball.x*attackSign>29-11*surge)
    ? us.filter(q=>q!==reservedOutlet && q!==onBall && canCover(q) && !q.giveAndGoTimer && q.energy.value>.3 &&
        q.x*attackSign>17-7*surge && classifyFootballRole(q)==="CM")
      .sort((a,b)=>nearLane(a)-nearLane(b))[0] : undefined;
  const supportRunner=ball.x*attackSign<=17-4*surge ? undefined : eight && (!opposite || nearLane(eight)+4<nearLane(opposite)) ? eight : opposite;
  // Allocate each lane once, including when a lone forward is carrying.
  const nearRunner=wideAttack ? runners.find(q=>classifyFootballRole(q)==="CF") ??
    runners.find(q=>q.z*ball.z>=0) ?? runners[0] : undefined;
  const farRunner=wideAttack ? runners.find(q=>q!==nearRunner && (q.z || q.anchorZ)*ball.z<0) ?? runners.find(q=>q!==nearRunner) : undefined;
  const trailer = wideAttack ? us.filter(p => p !== reservedOutlet && p !== onBall && p!==nearRunner && p!==farRunner && canCover(p) && !p.giveAndGoTimer &&
    ["CM","AM"].includes(classifyFootballRole(p)) && p.energy.value > .22)
    .sort((a,b) => a.distTo(38*attackSign,0)-b.distTo(38*attackSign,0) ||
      b.attrs.vision-a.attrs.vision)[0] : undefined;

  // Send one midfielder behind the first wave, keeping the holding
  // player back and leaving the original receiver and markers alone.
  const breakingPass=intended && advancingPass && intended.vx*attackSign>2 &&
    intended.x*attackSign>18 && Math.abs(intended.z)<22;
  const lateArrival=intended && (breakingPass || extras?.fromZ!==undefined || intended.x*attackSign>29 ||
    (advancingPass && Math.abs(intended.z)>10 && intended.x*attackSign>23)) ? us.filter(q=>q!==intended &&
    q!==arriving && q.id!==ball.lastTouchId && canCover(q) && !extras?.offsideAtRelease?.has(q.id) &&
    q.x*attackSign>(breakingPass ? 13 : 21) && q.energy.value>.25 && !q.giveAndGoTimer &&
    ["CM","AM"].includes(classifyFootballRole(q)))
    .sort((a,b)=>a.distTo(39*attackSign,0)-b.distTo(39*attackSign,0))[0] : undefined;
  const centreRunner=wideAttack ? runners.find(q=>q!==nearRunner && q!==farRunner && q!==trailer &&
    classifyFootballRole(q)==="CF") : undefined;
  // Keep a clear cutback open across the box line. The second wave
  // can otherwise send the same midfielder level with both forwards.
  const holdTrailer=openPlay && onBall && trailer && Math.abs(onBall.z)>=9 &&
    onBall.x*attackSign>=HALF_LENGTH-20 && onBall.vx*attackSign>3 &&
    (onBall.x-trailer.x)*attackSign>=2 && (onBall.x-trailer.x)*attackSign<=7 &&
    Math.abs(trailer.z)<7 && passingLaneQuality(onBall,trailer.x,trailer.z,them,.45)>.55 &&
    !them.some(q=>!q.sentOff && q.distTo(trailer.x,trailer.z)<2);
  let wave=openPlay && onBall && onBall.x*attackSign>=HALF_LENGTH-16.5 && !inFlightAttack
    ? secondWave(onBall,us.filter(q=>q!==reservedOutlet && q!==onBall && canCover(q) && q!==leadingRunner && q!==nearRunner && q!==farRunner &&
        (!holdTrailer || q!==trailer) && ["CM","AM"].includes(classifyFootballRole(q))),us,them,legalDepth) : undefined;
  // A tucked-in winger already running beyond midfield can cover the
  // empty channel if neither central midfielder can reach it.
  if (!wave && openPlay && onBall && !inFlightAttack && onBall.x*attackSign>=HALF_LENGTH-16.5) {
    const tucked=runners.filter(q=>q!==leadingRunner && q!==nearRunner && q!==farRunner &&
      q.x*attackSign>=29 && q.x*attackSign<HALF_LENGTH-16.5 && q.vx*attackSign>2 &&
      Math.abs(q.z)<12 && ["W","WM"].includes(classifyFootballRole(q)));
    if(tucked.length) wave=secondWave(onBall,tucked,us,them,legalDepth);
  }
  // Keep the three runs separate when the trailer can reach the play.
  // Otherwise a forward can still offer a short pass before entry.
  const protectRuns=holdTrailer || drive>.5 && trailer && onBall && onBall.distTo(trailer.x,trailer.z)<20;
  const canShowShort=onBall && onBall.x*attackSign<HALF_LENGTH-16.5 &&
    (!trailer || (!protectRuns && Math.abs(onBall.z)<14));
  const outlet=openPlay && onBall && !inFlightAttack && !wave && onBall.x*attackSign>=25
    ? boxOutlet(onBall,us.filter(q=>q!==onBall && canCover(q) &&
        (canShowShort || (q!==nearRunner && q!==farRunner)) && (!protectRuns || q!==trailer) &&
        ["CF","CM","AM","W","WM"].includes(classifyFootballRole(q))),us,them,legalDepth)
    : undefined;
  // Keep a diagonal return available when the front line goes beyond
  // the carrier. Only release one central midfielder, leaving the pivot.
  const link=!outlet && inside && onBall && leadingRunner && supportRunner &&
    (leadingRunner.x-onBall.x)*attackSign>0 && (supportRunner.x-onBall.x)*attackSign>0 &&
    !wideAttack && !wave && onBall.vx*attackSign>2 &&
    ball.x*attackSign>17 && ball.x*attackSign<38 && !us.some(q=>q!==onBall && canCover(q) &&
      (q===supportRunner || classifyFootballRole(q)!=="CM") &&
      Math.abs(q.z-onBall.z)>3 && q.distTo(onBall.x,onBall.z)<9 &&
      (q.x-onBall.x)*attackSign>=-5 && (q.x-onBall.x)*attackSign<=1)
    ? us.filter(q=>q!==onBall && q!==supportRunner && canCover(q) && !q.giveAndGoTimer &&
        q.energy.value>.32 && classifyFootballRole(q)==="CM" && q.distTo(onBall.x,onBall.z)<17 &&
        (onBall.x-q.x)*attackSign>1)
      .sort((a,b)=>a.distTo(onBall.x,onBall.z)-b.distTo(onBall.x,onBall.z))[0] : undefined;
  for (const p of us) {
    if (skipIds.has(p.id) || p.celebrating || p.sentOff || p.sliding || p.slideRecoverTimer > 0) continue;
    if (p.isGK) {
      const setup = extras?.setPiece;
      if (!setup || setup.phase === "delivery" || p.keeperGrounded) continue;
      if (setup.kind !== "FREE_KICK" && !(setup.kind === "CORNER" && p.side !== setup.takingSide)) continue;
    }
    if (p.followPass && (defending || p.hasBall || extras?.kickOff || extras?.setPiece ||
        (p.followPass.remaining -= dt) <= 0)) p.followPass = null;
    p.giveAndGoTimer = Math.max(0, p.giveAndGoTimer - dt);
    if (extras?.kickOff) {
      // Hold kick-off shape desires so the first PLAYING frame doesn't read (0,0).
      p.desiredX = p.anchorX;
      p.desiredZ = p.anchorZ;
      movePlayer(p, dt, 0, 0, false, false, { hasBall: p.hasBall, pressure: 0, ...moveEx });
      continue;
    }
    if (!openPlay || !onBall || p.hasBall) p.pocket=undefined;
    const offer = outlets?.get(p);
    const stance = offer && source ? [openBody(p,source,offer.read)] : undefined;
    if (extras?.keeperHold) {
      // The taker checks their stride facing a held save, never a loose rebound.
      if(defending && p.shotReaction && p.shotReaction.age<(p.shotReaction.kind==="penalty"?1.16:.48)){
        movePlayer(p,dt,0,0,false,false,{...moveEx,hasBall:false,pressure:0});
        const turn=Math.atan2(ball.x-p.x,ball.z-p.z)-p.facing;
        p.facing+=clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-6*dt,6*dt);
        continue;
      }
      // Own team recycles to outlets; opposition must NOT hunt the keeper.
      let holdX = offer?.x ?? p.anchorX;
      let holdZ = offer?.z ?? p.anchorZ;
      if (onBall?.isGK && onBall.counterRunnerId===p.id && !p.prone) {
        const read=stat01(p.attrs.attackingAwareness ?? p.attrs.reactions ?? p.attrs.composure);
        const sign=p.attackSign;
        // Stay onside until the keeper actually releases.
        const depth=Math.min(Math.max(0,line)-.7,p.x*sign+6+5*read);
        p.desiredX=sign*depth;
        p.desiredZ=clamp(p.z+Math.sign(p.z)*1.1,-29,29);
        movePlayer(p,dt,p.desiredX-p.x,p.desiredZ-p.z,depth>p.x*sign+2,false,{
          ...moveEx,hasBall:false,pressure:0,accelMul:(moveEx.accelMul ?? 1)*(.68+.38*read)
        });
        continue;
      }
      if (defending) {
        const ownGoal = p.ownGoalX();
        holdX = clamp(p.anchorX * 0.42 + ownGoal * 0.12, -HALF_LENGTH + 8, HALF_LENGTH - 8);
        holdZ = clamp(p.anchorZ * 0.75, -22, 22);
        // Keep a respectful ring clear of the ball / GK.
        const awayX = holdX - ball.x;
        const awayZ = holdZ - ball.z;
        const clear = Math.hypot(awayX, awayZ);
        if (clear < 16) {
          const push = (16 - clear) / Math.max(0.4, clear);
          holdX += awayX * push;
          holdZ += awayZ * push;
        }
      }
      p.desiredX = holdX;
      p.desiredZ = holdZ;
      const dxk = holdX - p.x;
      const dzk = holdZ - p.z;
      const dsk = Math.hypot(dxk, dzk);
      if (dsk > 0.9) {
        // Walk back into shape — never sprint-press a keeper on the ball.
        movePlayer(p, dt, dxk, dzk, false, false, {
          hasBall: p.hasBall,
          pressure: 0,
          ...moveEx,
          facingHints: dsk<4 ? stance : undefined,
          speedMul: (moveEx.speedMul ?? 1) * (defending ? 0.62 : offer ? .72+.35*offer.read : .78),
          drainMul: (moveEx.drainMul ?? 1) * 0.55,
        });
      } else {
        movePlayer(p, dt, 0, 0, false, false, {
          hasBall: p.hasBall,
          pressure: 0,
          ...moveEx,
          facingHints: stance,
          drainMul: (moveEx.drainMul ?? 1) * 0.35,
        });
      }
      continue;
    }
    if (extras?.setPiece && !(restartFlight && (p===recovery?.player || p===second?.player))) {
      const ctx = extras.setPiece;
      const delivery = ctx.phase === "delivery";
      const land = restartFlight && recovery ? recovery : ctx.landing ?? { x: ball.x, z: ball.z };
      let spot = ctx.marks?.get(p.id) ?? setPieceTarget(p, ctx);
      const goalKick = ctx.kind === "GOAL_KICK";
      const corner = ctx.kind === "CORNER";
      const attacking = p.side === ctx.takingSide;
      if (delivery && (corner || ctx.kind === "FREE_KICK") && !p.isGK) {
        if (ctx.marks?.has(p.id)) {
          const handedOff=deliveryMark && ctx.marks.get(p.id)?.runnerId===deliveryMark.id;
          if (!handedOff) spot=deliveryMovement(p,ctx,players,spot,land);
        } else if (p.distTo(land.x,land.z)<18) {
          spot={x:.75*land.x+.25*spot.x,z:.75*land.z+.25*spot.z};
        }
      }
      const mobile = !delivery && (ctx.kind==="FREE_KICK" || corner || ctx.kind==="THROW_IN") && ctx.setupTime!=null &&
        ctx.marks?.has(p.id) && !ctx.marks.get(p.id)?.wall;
      if (goalKick && offer) spot=offer;
      if (mobile) spot = ctx.kind==="THROW_IN" ? throwMovement(p,ctx,players,spot) : boxMovement(p,ctx,players,spot);
      p.desiredX = spot.x;
      p.desiredZ = spot.z;
      const dxs = spot.x - p.x;
      const dzs = spot.z - p.z;
      const ds = Math.hypot(dxs, dzs);
      // Corners setup: attackers arrive quickly; defenders slower so a quick take can catch them.
      // Delivery: both sides contest. Goal kicks: walk to the mark.
      let sprint = !goalKick && ds > (corner && !attacking && !delivery ? 18 : 14);
      let speedMul = goalKick ? 0.58 : 0.85;
      if (corner) speedMul = attacking ? 0.98 : 0.52;
      if (delivery && (corner || ctx.kind === "FREE_KICK")) {
        sprint = ds > 2.8;
        speedMul = attacking ? 1.06 : 1.02;
      }
      const tracked=p.trackedRunnerId && them.find(q=>q.id===p.trackedRunnerId);
      if ((!delivery || tracked) && (ctx.kind === "FREE_KICK" || corner || ctx.kind==="THROW_IN") && ds < 2) {
        const step = ds>.09;
        movePlayer(p,dt,step ? dxs : 0,step ? dzs : 0,false,true,{
          ...moveEx, hasBall:false, pressure:0, speedMul:Math.min(.82,ds*1.65),
          facingHints:tracked ? [markingStance(p,tracked,ball)] : [{dirX:ctx.ballX-p.x,dirZ:ctx.ballZ-p.z,priority:65}],
        });
      } else if (!delivery && ctx.marks?.has(p.id) && ds < .12) {
        p.vx = p.vz = 0;
        p.facing = stance ? Math.atan2(stance[0]!.dirX,stance[0]!.dirZ) : Math.atan2(ctx.ballX-p.x,ctx.ballZ-p.z);
      } else if (ds > 0.6) {
        movePlayer(p, dt, dxs, dzs, sprint, false, {
          hasBall: p.hasBall,
          pressure: 0,
          ...moveEx,
          speedMul: (moveEx.speedMul ?? 1) * speedMul,
          drainMul: (moveEx.drainMul ?? 1) * (goalKick ? 0.4 : delivery ? 0.85 : corner && !attacking ? 0.55 : 0.7),
        });
      } else {
        movePlayer(p, dt, 0, 0, false, false, {
          hasBall: p.hasBall,
          pressure: 0,
          ...moveEx,
          drainMul: (moveEx.drainMul ?? 1) * 0.3,
        });
      }
      continue;
    }
    if (runner && marker === p) {
      p.desiredX = ownGoal + attackSign*clamp((runner.x+.22*runner.vx-ownGoal)*attackSign-.7,.9,13);
      p.desiredZ = runner.z+.22*runner.vz+clamp((ball.z-runner.z)*.18,-.6,.6);
      const gap = p.distTo(p.desiredX,p.desiredZ);
      movePlayer(p,dt,gap<.24 ? 0 : p.desiredX-p.x,gap<.24 ? 0 : p.desiredZ-p.z,gap>2,gap<1.5,{
        ...moveEx,hasBall:false,pressure:0,
        facingHints:[{dirX:ball.x-p.x,dirZ:ball.z-p.z,priority:65}],
      });
      continue;
    }
    if (goalCover === p && arrival) {
      p.desiredX = screenX;
      p.desiredZ = screenZ;
      const gap = p.distTo(screenX, screenZ);
      const reading=arrival.delay>0;
      const plant=gap<.18;
      const cruise=topSpeedFromPace(p.attrs.pace,p.sprinting,false)*p.energy.speedMultiplier;
      movePlayer(p,dt,reading ? p.vx : plant ? 0 : screenX-p.x,
        reading ? p.vz : plant ? 0 : screenZ-p.z,reading ? p.sprinting : gap>1.45,false,{
          ...moveEx,hasBall:false,pressure:0,
          speedMul:reading ? clamp(p.speed/Math.max(1,cruise),0,1) :
            (moveEx.speedMul??1)*clamp(gap*1.4,.25,1),
          accelMul:(moveEx.accelMul??1)*(.85+.35*arrival.ready),
          facingHints:reading || gap<2.2 ? [watchBall(p,ball)] : undefined,
        });
      continue;
    }
    const spillRun=farSpill?.player===p ? farSpill : second;
    if (spillRun?.player===p) {
      p.desiredX=spillRun.x;
      p.desiredZ=spillRun.z;
      const gap=p.distTo(spillRun.x,spillRun.z);
      movePlayer(p,dt,gap<.45 ? 0 : spillRun.x-p.x,gap<.45 ? 0 : spillRun.z-p.z,
        gap>4,false,{...moveEx,hasBall:false,pressure:0,
          facingHints:gap<2.5 ? [watchBall(p,ball)] : undefined});
      continue;
    }
    if (pursuit?.player === p) {
      p.desiredX = pursuit.x;
      p.desiredZ = pursuit.z;
      const distance = p.distTo(pursuit.x, pursuit.z);
      const chasing = p===challenge && attacker && attacker.vx*towardsGoal>2;
      // Carry existing momentum while spotting a deflection, then drive
      // towards contact and open the hips to the incoming ball.
      if (recovery?.player===p && recovery.delay>0) {
        const cruise=topSpeedFromPace(p.attrs.pace,p.sprinting,false)*p.energy.speedMultiplier;
        movePlayer(p,dt,p.vx,p.vz,p.sprinting,false,{
          ...moveEx,hasBall:false,pressure:0,speedMul:clamp(p.speed/Math.max(1,cruise),0,1),
          facingHints:[watchBall(p,ball)],
        });
        continue;
      }
      const contest=!!(intercept && wideFlight) || (!!recovery && (recovery.box || restartFlight || Math.hypot(ball.vx,ball.vz)>.85));
      const wait = distance < (chasing || contest ? .12 : .35);
      const readiness=contest ? looseBallRead(p,ball,extras?.looseAge??Infinity).ready : 0;
      if (recovery?.box && distance<4.5) {
        const dx=ball.x-p.x,dz=ball.z-p.z;
        const side=(dx*Math.cos(p.facing)-dz*Math.sin(p.facing))/Math.max(.25,Math.hypot(dx,dz));
        p.spillStep={side,load:clamp((4.5-distance)/3,0,1)*(.45+.55*readiness)};
      }
      movePlayer(p, dt, wait ? 0 : pursuit.x-p.x, wait ? 0 : pursuit.z-p.z,
        distance > (chasing || contest ? 1.2 : 2.5), false, {
          ...moveEx, hasBall: false, pressure: 0,
          speedMul: (moveEx.speedMul ?? 1)*clamp(distance/1.6,chasing ? .85 : contest ? .52 : .3,1),
          accelMul:contest ? 1+.42*readiness : 1,
          facingHints: wait || (p===recovery?.player && distance<1.3 && p.distTo(ball.x,ball.z)>distance) || (p===intercept?.player && distance<1.55) ? [watchBall(p,ball)] : undefined,
        });
      continue;
    }
    let target = { x: p.anchorX, z: p.anchorZ };
    const aw = awareness01(p);
    if (defending) {
      const goalX = p.ownGoalX();
      if (closerIds.has(p.id)) {
        const loose = possessingSide == null;
        const ballDist = p.distTo(ball.x, ball.z);
        const trap = Math.abs(ball.z) > 14;
        const isPrimary = primaryPursuer?.id === p.id;
        const isSupport = supportPursuer?.id === p.id;
        // Non-intentional support: contain only, held out of the collect ring.
        const containSupport = isSupport && !intentionalDouble;
        const arch = positionArchetype(p);
        const styleStand = !loose && isPrimary && !counterPress && !aggressive && !intentionalDouble
          ? clamp(playStyle.standOffBias+.18*p.style.patience,0,1) : playStyle.standOffBias;
        // Settled midfield possession: jockey / contain instead of crashing the collect ring.
        const settledCarry =
          !loose &&
          !aggressive &&
          !counterPress &&
          !intentionalDouble &&
          (extras?.possessionChangeAge ?? 99) > 0.85 &&
          Math.abs(ball.x) < 22;
        const standOff =
          !loose &&
          !aggressive &&
          !counterPress &&
          (settledCarry ||
            isSupport ||
            arch.standOff + styleStand * 0.55 > 0.68 ||
            (styleStand > 0.58 && !isPrimary) ||
            (aw > 0.55 && ballDist < 9));
        // Contain-first: high standOff / settled midfield never dive into the ring.
        const containPrimary =
          settledCarry &&
          isPrimary &&
          (ballDist < 5.2 || styleStand >= 0.45) &&
          !(aggressive || counterPress);
        if (p===closeReceiver && receiver) {
          const lead=Math.min(.15+.2*aw,receiver.distTo(ball.x,ball.z)/Math.max(1,Math.hypot(ball.vx,ball.vz)));
          target={x:receiver.x+receiver.vx*lead+towardsGoal*1.35,
            z:receiver.z+receiver.vz*lead-clamp(receiver.z*.07,-1,1)};
        } else if (containSupport || containPrimary) {
          // Hold a jockey gap — creates the lane instead of a permanent 50/50 duel.
          const raw = containTarget(p, ball.x, ball.z, goalX, Math.max(styleStand, 0.55));
          const away = Math.hypot(raw.x - ball.x, raw.z - ball.z) || 1;
          const hold = settledCarry ? 3.55 : 5.2;
          target =
            away < hold
              ? {
                  x: ball.x + ((raw.x - ball.x) / away) * hold,
                  z: ball.z + ((raw.z - ball.z) / away) * hold,
                }
              : raw;
        } else if (standOff && !isSupport) {
          target = containTarget(p, ball.x, ball.z, goalX, styleStand);
        } else if (
          aggressive ||
          counterPress ||
          isSupport ||
          (loose && isPrimary) ||
          (!loose && isPrimary && ballDist > 6.2 && styleStand < 0.42)
        ) {
          // Intentional second man (isSupport here) presses into the collect ring.
          target =
            trap && !loose
              ? pressTrapTarget(p, ball.x, ball.z, goalX)
              : pressTarget(p, ball.x, ball.z, goalX);
        } else if (aw > 0.52 && !aggressive) {
          target = containTarget(p, ball.x, ball.z, goalX, styleStand);
        } else {
          target = closeDownTarget(p, ball.x, ball.z, goalX);
        }
        const pressRead=!emergency && p===hunter && liveCarrier ? transitionRead(p,ball,age,true,ball) : undefined;
        if (pressRead && liveCarrier) target=pressingArc(p,liveCarrier,ball,pressRead.read);
        if (emergency) target={x:emergency.x,z:emergency.z};
        if(isPrimary && !loose && ballDist<3.2){
          const move=them.find(q=>q.hasBall)?.skillMove;
          if(move){
            const bias=readDummy(p,move);
            target={x:target.x+move.fz*bias,z:target.z-move.fx*bias};
          }
        }
        // Turn towards the runner's inside shoulder once beaten. Intercept
        // the next stride instead of jockeying towards the previous touch.
        const turn=p.pressPose;
        const recovering=turn?.recovering && liveCarrier && turn.opponent===liveCarrier.id &&
          isPrimary && !forced.length;
        if(recovering) {
          const progress=1-turn.recovering/turn.duration;
          const lead=.18+.23*progress;
          target=pitchClamp(liveCarrier.x+liveCarrier.vx*lead,
            liveCarrier.z+liveCarrier.vz*lead-clamp(liveCarrier.z*.1,-.6,.6),1);
        }
        // Pinch from opposite sides instead of running both teammates
        // into the same point behind the carrier.
        if (forced.length === 2 && !loose) {
          const lower = forced[0]!.z <= forced[1]!.z ? forced[0] : forced[1];
          target.z = ball.z + (p === lower ? -.65 : .65);
        }
        let dx = target.x - p.x;
        let dz = target.z - p.z;
        // If the waypoint is underfoot but the ball is still away, chase the ball (primary only on loose).
        if (p!==closeReceiver && !standOff && Math.hypot(dx, dz) < 0.35 && ballDist > 1.15 && !containSupport && (!loose || isPrimary)) {
          dx = ball.x - p.x;
          dz = ball.z - p.z;
        }
        const dist = Math.hypot(dx, dz);
        // Close the first few metres after a high turnover before
        // settling back into the usual jockey at tackling distance.
        const chase=highLoss && pressRead && ballDist>3 && p.energy.value>.35
          ? .18*pressRead.read*pressRead.drive*clamp(1-age/2,0,1) : 0;
        const sprint = recovering ? p.energy.value>.16 : pressRead ? pressRead.drive>.42 && ballDist>1.65 && p.energy.value>.17 :
          p===closeReceiver ? dist>3.2 :
          (loose && isPrimary) || counterPress || (loose && isSupport && intentionalDouble)
            ? ballDist > 1.4
            : loose && containSupport
              ? false
              : dist > (aggressive ? 1.4 : 3.1 - aw * 1.5);
        p.desiredX = target.x;
        p.desiredZ = target.z;
        const huntMul = pressRead ? (.65+.35*pressRead.drive)*(.94+.08*pressRead.read) :
          counterPress
            ? 1.05 + aw * 0.2 * pressAggro
            : aggressive || (loose && isPrimary) || (loose && isSupport && intentionalDouble)
              ? 1.05 + aw * 0.2
              : loose && containSupport
                ? 0.7 + aw * 0.25
                : 0.76 + aw * 0.42;
        const contain = emergency ? ballDist<2.4 : recovering ? false : pressRead ? ballDist<1.65 : p===closeReceiver ? !sprint : !loose && !aggressive && !counterPress && dist < 4.2;
        const settle = pressRead && !recovering
          ? clamp(dist/(.82+.65*pressRead.read),.2,1)
          : contain && (standOff || p===closeReceiver) ? clamp(dist/.82,0,1) : 1;
        movePlayer(p, dt, dx, dz, sprint, contain, {
          facingHints: contain ? [watchBall(p,ball)] : undefined,
          hasBall: p.hasBall,
          pressure: 0,
          ...moveEx,
          speedMul: (moveEx.speedMul ?? 1) * settle * huntMul * p.energy.pressMultiplier * (loose && isPrimary ? clamp(ballDist / 3, 0.32, 1) : 1),
          accelMul: (moveEx.accelMul ?? 1) * (recovering ? 1.12-.55*turn.wrongFoot*turn.recovering/turn.duration : pressRead ? .34+.66*pressRead.drive+chase : counterPress ? 1 + 0.18 * pressAggro : 1),
        });
        continue;
      }
      const cover = coverTarget(p, ball.x, ball.z, marks?.has(p) ? [] : them, {
        teammates: us,
        closerIds,
        markedIds,
        lineX: cbLineX,
        looseBall,
      });
      const shape = roleShapeTarget(p, ball, possessingSide);
      // Cover + role block — attackers lean on mid-block shape so they actually drop.
      let shapeW =
        shape.role === "CB" || shape.role === "DM"
          ? 0.55
          : shape.role === "W" || shape.role === "WM" || shape.role === "FB"
            ? 0.9
            : shape.role === "CF" || shape.role === "AM"
              ? 0.82
              : shape.role === "CM"
                ? 0.52
                : 0.4;
      const widthW =
        shape.role === "W" || shape.role === "WM" || shape.role === "FB" ? Math.min(0.96, shapeW + 0.12) : shapeW;
      target = {
        x: cover.x * (1 - shapeW) + shape.x * shapeW,
        z: cover.z * (1 - widthW) + shape.z * widthW,
      };
      // Hard depth ceiling — high cover anchors must not leave W/WM parked upfield.
      if (shape.role === "W" || shape.role === "WM") {
        const maxProg = shape.role === "W" ? 0.34 : 0.36;
        const maxX = p.attackSign * (maxProg * PITCH_LENGTH - HALF_LENGTH);
        if ((target.x - maxX) * p.attackSign > 0) target.x = maxX;
      }
      // Wide defenders of the mid-block must hold the channel while dropping.
      if (shape.role === "W" || shape.role === "WM" || shape.role === "FB") {
        const side = Math.sign(p.anchorZ || 1) || 1;
        const floorZ = side * (shape.role === "FB" ? 22 : 20);
        if (Math.abs(target.z) < Math.abs(floorZ)) target.z = floorZ;
      }
      // Central mids keep a soft lane floor so cover doesn't squash them onto the ball.
      if (shape.role === "CM" && Math.abs(p.anchorZ) > 8) {
        const side = Math.sign(p.anchorZ || 1) || 1;
        const floorZ = side * Math.min(14, Math.abs(p.anchorZ) * 0.68);
        if (Math.abs(target.z) < Math.abs(floorZ)) target.z = target.z * 0.4 + floorZ * 0.6;
      }
      // Cover shadow: CB sits behind the lead presser.
      if (shape.role === "CB" && presser && closerIds.has(presser.id)) {
        const shadow = coverShadowTarget(p, presser, ball.x, ball.z);
        target = { x: target.x * 0.55 + shadow.x * 0.45, z: target.z * 0.55 + shadow.z * 0.45 };
      }
    } else if (p.hasBall) {
      const dir = p.attackSign;
      const room = HALF_LENGTH - 2.5 - Math.abs(p.x);
      if (p.runTargetX !== 0 || p.runTargetZ !== 0) {
        target = pitchClamp(p.runTargetX, p.runTargetZ, 2.2);
      } else if (room < 4) {
        target = pitchClamp(p.x - dir * 3.5, p.z * 0.55, 2.5);
      } else {
        target = pitchClamp(p.x + dir * Math.min(8, room), p.z, 2.2);
      }
    } else {
      const support = attackingSupport(p, ball.x, ball.z, p.hasBall, carrier, us, them, attackPhase, playStyle);
      const shape = roleShapeTarget(p, ball, possessingSide);
      // Support runs dominate while we have (or just played) the ball — shape holds width.
      // Wide roles lean harder on channel shape so support runs don't collapse the flanks.
      const shapeW =
        shape.role === "FB"
          ? 0.94
          : shape.role === "W" || shape.role === "WM"
            ? 0.8
            : shape.role === "CF"
              ? attackPhase === "attack" || attackPhase === "chance" || attackPhase === "transition"
                ? 0.82
                : attackPhase === "build"
                  ? 0.6
                  : 0.36
              : shape.role === "AM"
                ? attackPhase === "attack" || attackPhase === "chance" || attackPhase === "transition"
                  ? 0.58
                  : 0.36
                : shape.role === "CM" || shape.role === "DM"
                  ? inFlightAttack
                    ? 0.48
                    : attackPhase === "build"
                      ? 0.62
                      : 0.55
                  : inFlightAttack
                    ? 0.22
                    : 0.3;
      const widthW =
        shape.role === "FB" || shape.role === "W" || shape.role === "WM"
          ? Math.min(0.97, shapeW + 0.22)
          : shape.role === "CM" || shape.role === "DM"
            ? Math.min(0.78, shapeW + 0.12)
            : shapeW;
      target = {
        x: support.x * (1 - shapeW) + shape.x * shapeW,
        z: support.z * (1 - widthW) + shape.z * widthW,
      };
      // Pin wide roles to the touchline channel after the support blend.
      if (shape.role === "FB" || shape.role === "W" || shape.role === "WM") {
        const side = Math.sign(p.anchorZ || shape.z || 1) || 1;
        const floorZ = side * (shape.role === "FB" ? 24 : shape.role === "W" ? 23 : 21);
        if (Math.abs(target.z) < Math.abs(floorZ)) target.z = floorZ;
      }
      // CF / overlapping FB / WM / W: never let a deep support pocket erase the attacking height floor.
      if (
        (shape.role === "CF" ||
          shape.role === "FB" ||
          shape.role === "AM" ||
          shape.role === "WM" ||
          shape.role === "W") &&
        (attackPhase === "attack" ||
          attackPhase === "chance" ||
          attackPhase === "transition" ||
          attackPhase === "build")
      ) {
        const dir = p.attackSign;
        const advancedX = dir > 0 ? Math.max(support.x, shape.x) : Math.min(support.x, shape.x);
        const heightW =
          shape.role === "CF"
            ? 0.9
            : shape.role === "FB"
              ? 0.96
              : shape.role === "W"
                ? 0.84
                : shape.role === "WM"
                  ? 0.78
                  : 0.55;
        target.x = target.x * (1 - heightW) + advancedX * heightW;
        if (shape.role === "CF" && attackPhase !== "build") {
          const floor = dir * (0.78 * PITCH_LENGTH - HALF_LENGTH);
          if ((floor - target.x) * dir > 0) target.x = floor;
        }
        if (shape.role === "CF" && attackPhase === "build") {
          const floor = dir * (0.66 * PITCH_LENGTH - HALF_LENGTH);
          if ((floor - target.x) * dir > 0) target.x = target.x * 0.35 + floor * 0.65;
        }
        if (shape.role === "FB") {
          const ballProg = clamp((ball.x * dir + HALF_LENGTH) / PITCH_LENGTH, 0, 1);
          const sameFlank =
            Math.sign(p.anchorZ || 1) === Math.sign(ball.z || 1) || Math.abs(ball.z) < 14;
          // Soft floors in deep build so FBs can show to feet instead of living in the final third.
          const floorProg =
            attackPhase === "chance" || attackPhase === "transition"
              ? sameFlank
                ? 0.88
                : 0.8
              : attackPhase === "attack" || ballProg > 0.5
                ? sameFlank
                  ? 0.86
                  : 0.78
                : ballProg > 0.4
                  ? sameFlank
                    ? 0.72
                    : 0.62
                  : ballProg > 0.28
                    ? sameFlank
                      ? 0.52
                      : 0.42
                    : sameFlank
                      ? 0.4
                      : 0.32;
          const floor = dir * (floorProg * PITCH_LENGTH - HALF_LENGTH);
          if ((floor - target.x) * dir > 0) {
            target.x =
              attackPhase === "build" && ballProg < 0.4
                ? target.x * 0.45 + floor * 0.55
                : floor;
          }
        }
        if (
          (shape.role === "WM" || shape.role === "W") &&
          (attackPhase === "attack" || attackPhase === "chance" || attackPhase === "transition")
        ) {
          const floor = dir * ((shape.role === "W" ? 0.72 : 0.7) * PITCH_LENGTH - HALF_LENGTH);
          if ((floor - target.x) * dir > 0) target.x = target.x * 0.2 + floor * 0.8;
        }
        if ((shape.role === "WM" || shape.role === "W") && attackPhase === "build") {
          const floor = dir * (0.58 * PITCH_LENGTH - HALF_LENGTH);
          if ((floor - target.x) * dir > 0) target.x = target.x * 0.35 + floor * 0.65;
        }
      }
      // Blend toward the live support-spot grid (Buckland FindSupport).
      // Skip CF depth pull — the grid parks strikers too deep for a high line.
      // Wide roles: only take lateral pull if it stays/goes wider.
      if (supportSpot && (shape.role === "CM" || shape.role === "AM")) {
        const sameSide = Math.sign(p.anchorZ || 1) === Math.sign(supportSpot.z || 1) || Math.abs(supportSpot.z) < 7;
        const pull = sameSide ? (inFlightAttack ? 0.22 : 0.16) : 0.08;
        const nextZ = target.z * (1 - pull) + supportSpot.z * pull;
        // Don't drag a wide-anchored mid onto a central Buckland spot.
        const collapse =
          Math.abs(p.anchorZ) > 8 && Math.abs(supportSpot.z) < Math.abs(p.anchorZ) * 0.55;
        target = {
          x: target.x * (1 - pull) + supportSpot.x * pull,
          z: collapse ? target.z : nextZ,
        };
      } else if (supportSpot && (shape.role === "WM" || shape.role === "W")) {
        const side = Math.sign(p.anchorZ || 1) || 1;
        if (Math.abs(supportSpot.z) >= Math.abs(target.z) - 1) {
          target.z = target.z * 0.55 + supportSpot.z * 0.45;
        }
        if (Math.abs(target.z) < 20) target.z = side * 22;
      } else if (supportSpot && shape.role === "CF") {
        const sameSide = Math.sign(p.anchorZ || 1) === Math.sign(supportSpot.z || 1) || Math.abs(supportSpot.z) < 7;
        const pull = sameSide ? 0.14 : 0.06;
        target = {
          x: target.x,
          z: target.z * (1 - pull) + supportSpot.z * pull,
        };
      }
      // Midfield lanes last — re-assert after support-spot pull so kick-off shape survives.
      if ((shape.role === "CM" || shape.role === "DM") && Math.abs(p.anchorZ) > 8) {
        const side = Math.sign(p.anchorZ || 1) || 1;
        const floorZ = side * Math.min(14, Math.max(9, Math.abs(p.anchorZ) * 0.75));
        if (Math.abs(target.z) < Math.abs(floorZ)) target.z = target.z * 0.25 + floorZ * 0.75;
      }
    }
    const play = extras?.combination;
    const breakForward = play && play.runner === p && !defending && !extras?.setPiece &&
      p.giveAndGoTimer > 0 && !p.hasBall && (!wideAttack || play.overlap);
    const burst = breakForward ? combinationTarget(play, them, ball.x) : null;
    if (burst) target = burst;
    const third = play?.third;
    const thirdRun = play && third?.player === p && play.runner.giveAndGoTimer > .3 &&
      !defending && (!wideAttack || classifyFootballRole(p)==="FB") && !extras?.setPiece && !p.hasBall;
    if (thirdRun) {
      const limit = Math.max(0,offsideLineX(them,attackSign)*attackSign,ball.x*attackSign);
      target = {x:attackSign*Math.min(third.depth,limit-1.25), z:third.z};
    }
    let boxRun = false, boxLane = false;
    if (wideAttack && !breakForward && !thirdRun && !p.hasBall && !extras?.setPiece) {
      const lane=p===trailer ? "late" : p===nearRunner ? "near" : p===farRunner ? "far"
        : p===centreRunner ? "centre" : null;
      if (lane && onBall) {
        // Start while the winger is advancing, before the first crossing window.
        const anticipation=stat01(p.attrs.attackingAwareness??p.attrs.vision);
        const chase=clamp(((onBall.x-p.x)*attackSign+3)/6,0,1);
        const early=surge*chase*(.65+.35*anticipation);
        // A long recovery to the far post or cutback pocket needs a
        // head start even if the runner is level with the winger.
        const launch=drive*clamp((ball.x*attackSign-(lane==="late"?21:17))/5,0,1);
        const weight=Math.max(launch,early,clamp((ball.x*attackSign-18+5*anticipation)/10,0,1))*width;
        const approach=boxApproach(p,onBall,lane,legalDepth,them);
        target.x+=(approach.x-target.x)*weight;
        target.z+=(approach.z-target.z)*weight;
        // Keep the far runner travelling while the winger looks down at
        // the ball. The near runner still checks for the delivery cue.
        const trailing=lane!=="near" && (approach.x-p.x)*attackSign>6 &&
          ball.x*attackSign>26 && p.energy.value>.32;
        boxRun=weight>.55 && (approach.burst || trailing ||
          ((approach.x-p.x)*attackSign>3 && ((launch>.5 && p.energy.value>.3) || (early>.5 && p.energy.value>.32))));
        if(weight>.55) boxLane=true;
      }
    }
    if (onBall && (p===leadingRunner || p===supportRunner) && !breakForward && !thirdRun && !p.giveAndGoTimer) {
      const late=p===supportRunner;
      const support=centralSupport(p,onBall,late ? -shoulder : shoulder,late,legalDepth,them);
      // As the winger moves between the two systems, keep one runner
      // committed instead of blending back towards the formation anchor.
      const priority=support.burst && !late && (ball.x*attackSign>26 ||
        (onBall.vx*attackSign>3 && (onBall.x-p.x)*attackSign>2));
      const weight=boxLane ? 0 : (priority ? 1 : 1-width*width)*support.weight;
      target.x+=(support.x-target.x)*weight;
      target.z+=(support.z-target.z)*weight;
      // Let a committed run start as soon as its channel opens.
      // Waiting for half weight discarded the early burst on a driving carry.
      if (weight>.5 || (support.burst && weight>(late ? .42 : .32))) {
        boxLane=true;
        boxRun=support.burst;
      }
    }
    // Keep a moving trailer committed for the last few metres when
    // the carrier cuts inside and the wide support blend fades out.
    if (!holdTrailer && !wave && openPlay && onBall && !inFlightAttack && !breakForward && !thirdRun &&
        p===trailer && !p.giveAndGoTimer && p.energy.value>.32 && p.vx*attackSign>2 &&
        p.x*attackSign>=30 && p.x*attackSign<HALF_LENGTH-16.5 && Math.abs(p.z)<9 &&
        onBall.x*attackSign>=HALF_LENGTH-16.5 && target.x*attackSign<HALF_LENGTH-16.5) {
      const lane=boxApproach(p,onBall,"late",legalDepth,them);
      if(lane.x*attackSign>=HALF_LENGTH-16 && onBall.distTo(lane.x,lane.z)>4 &&
          !us.some(q=>q!==p && !q.sentOff && q.distTo(lane.x,lane.z)<3.4) &&
          !them.some(q=>!q.sentOff && q.distTo(lane.x,lane.z)<1.8)) {
        target={x:lane.x,z:lane.z}; boxLane=true; boxRun=true;
      }
    }
    if (wave?.runner===p && !breakForward && !thirdRun) {
      target={x:wave.x,z:wave.z};
      boxLane=true;
      boxRun=true;
    }
    if (openPlay && onBall && !inFlightAttack && !boxLane && !breakForward && !thirdRun &&
        p.x*attackSign>=HALF_LENGTH-16.5 && target.x*attackSign<HALF_LENGTH-16.5 &&
        canCover(p) && ["CM","AM","CF"].includes(classifyFootballRole(p))) {
      const hold=holdBoxSupport(p,onBall,legalDepth,us,them);
      if (hold) { target=hold; boxLane=true; }
    }
    if (p===link && onBall && !boxLane && !breakForward && !thirdRun) {
      const flank=Math.sign(p.z-onBall.z) || -shoulder;
      const depth=onBall.x*attackSign;
      const x=attackSign*Math.min(legalDepth-.8,depth-3+.45*onBall.vx*attackSign);
      let best=-Infinity;
      for(const gap of [6,4,9,-5]){
        const z=onBall.z+flank*gap;
        if(Math.abs(z)>14 || us.some(q=>q!==p && !q.sentOff && q.distTo(x,z)<3)) continue;
        const score=passingLaneQuality(onBall,x,z,them,.4)-.06*Math.abs(z-p.z)-.08*Math.abs(gap-6);
        if(score>best){best=score;target={x,z};}
      }
      boxLane=best>-Infinity;
      boxRun=boxLane && (target.x-p.x)*attackSign>1;
    }
    if (outlet?.runner===p && !breakForward && !thirdRun) {
      target={x:outlet.x,z:outlet.z};
      boxLane=true;
      boxRun=(target.x-p.x)*attackSign>1;
    }
    if (p===arriving && intended && !breakForward && !thirdRun) {
      const read=stat01(p.attrs.attackingAwareness??p.attrs.vision);
      const flank=Math.sign(intended.z || extras?.fromZ || attackSign);
      const deep=extras?.fromZ!==undefined;
      const depth=deep ? 43+3*read : Math.min(43,intended.x*attackSign+7+4*read);
      target={x:depth*attackSign,z:-flank*(deep ? 4 : 6)};
      boxLane=true;
      boxRun=read>.42 && p.energy.value>.3;
    }
    if (p===lateArrival && intended && !breakForward && !thirdRun) {
      const read=stat01(.6*(p.attrs.attackingAwareness??p.attrs.vision)+.4*(p.attrs.reactions??p.attrs.composure));
      const side=Math.sign(extras?.fromZ || attackSign);
      // Before the receiver controls a through ball, support on the
      // other shoulder of the first run. Leave a real cutback angle.
      if (breakingPass && extras?.fromZ===undefined && intended.x*attackSign<30) {
        const flank=Math.sign(intended.z || attackSign);
        target={x:attackSign*(intended.x*attackSign+4+3*read),
          z:Math.abs(intended.z)<8 ? intended.z+5*flank : 2*flank};
      } else target={x:attackSign*(37+4*read),z:side*(intended.z*side>0?-1.6:1.6)};
      boxLane=true;
      boxRun=read>.5 && p.energy.value>.35;
    }
    // Trail a progressive pass in a separate lane while the receiver turns.
    // Leave the holding midfielder and centre-backs behind the play.
    const follow = p.followPass;
    const joining = follow && p !== trailer && !breakForward && !thirdRun && !boxLane && !defending && !p.hasBall &&
      !["CB","DM","GK"].includes(classifyFootballRole(p)) && p.energy.value > .2;
    if (joining) {
      const depth = Math.max(0,offsideLineX(them,attackSign)*attackSign,ball.x*attackSign);
      const advance = classifyFootballRole(p)==="FB" ? 5 : 9;
      const room = Math.max(0, (ball.x-follow.x)*attackSign);
      // Close the gap to a long forward pass, keeping a diagonal
      // return option behind the receiver rather than overtaking them.
      const bridge=classifyFootballRole(p)==="CM" && room>10 && p.energy.value>.3
        ? Math.min(6,(room-10)*.6)*stat01(p.attrs.vision) : 0;
      const support = follow.x*attackSign + Math.min(advance+bridge, 4 + room*.55);
      target.x = attackSign*Math.min(depth-1.1,Math.max(target.x*attackSign,support));
      const shoulder = Math.sign(follow.z-ball.z || follow.z || 1);
      target.z = .35*target.z + .65*(follow.z + shoulder*3);
    }
    if (p.hasBall && p.reception && p.firstTouchTimer > 0 && !extras?.setPiece) {
      target = {x:p.x+p.reception.x*2.4, z:p.z+p.reception.z*2.4};
    }
    const run = p.supportRun && !joining && !breakForward && !thirdRun && !boxLane && !p.hasBall;
    const timedRun=run && onBall ? runTarget(p,legalDepth,onBall,
      line===legalDepth ? lineStep(them,attackSign,line) : 0) : null;
    if (timedRun) target=timedRun;
    const mark = marks?.get(p);
    const boxMark=mark && (serviceZ!==undefined || emergency) && inBoxRun(mark,towardsGoal)
      ? boxMarkTarget(p,mark,ball,wideFlight) : undefined;
    if (boxMark) {
      target.x=boxMark.x;
      target.z=boxMark.z;
    } else if (mark) {
      const track = trackForward(p, mark, ball, liveLine, !!flight);
      const weight = flight || mark.vx*towardsGoal > 2 ? .9 + .09*aw : .63 + .28*aw;
      target.x += (track.x - target.x) * weight;
      target.z += (track.z - target.z) * weight;
    }
    if (!boxMark && p === coverBack && stepped) {
      const depth = Math.max(stepped.x*towardsGoal + 3, liveLine*towardsGoal - 1);
      target.x = towardsGoal*Math.max(depth, target.x*towardsGoal);
      target.z += (clamp(stepped.z*.4,-7,7)-target.z)*.65;
    }
    if (!boxMark && p === screen) {
      // On a high regain attempt, screen the first pass inside while
      // the forward presses. Stay behind the ball for a clearance.
      const squeeze=highLoss && hunter && p.energy.value>.35
        ? stat01(.6*(p.attrs.reactions??p.attrs.composure)+.4*(p.attrs.defensiveAwareness??p.attrs.defending)) : 0;
      const depth = Math.min(ball.x*towardsGoal+7-2*squeeze, HALF_LENGTH-12);
      target.x += (towardsGoal*depth-target.x)*transition;
      target.z += (ball.z*(.55+.25*squeeze)-target.z)*transition;
    }
    // Continue unmarked recovery runs during the first counter pass.
    // Assigned markers and the interceptor already have a specific target.
    if (defending && threat && !mark && p!==coverBack && p!==screen) {
      const response=transitionRead(p,ball,age,true);
      const lane=recoveryLane(p,threat,ball,response.read);
      if (lane) {
        const pull=clamp((pressWindow-age)/1.2,0,1)*(.4+.5*response.read);
        target.x+=(lane.x-target.x)*pull;
        target.z+=(lane.z-target.z)*pull;
      }
    }
    const covering=spareCover?.player===p ? spareCover : undefined;
    if(covering) target={x:covering.x,z:covering.z};
    const lineMove = boxMark || covering ? undefined : lineMoves?.get(p);
    if (lineMove) {
      target.x += (lineMove.x-target.x)*lineMove.weight;
      if (lineMove.z!=null) target.z += (lineMove.z-target.z)*lineMove.weight;
    }
    // Leave explicit pressing, man marking and coordinated line calls intact.
    const tuck=openDefence && (liveCarrier || flight) && !mark && !lineMove && !covering &&
      !closerIds.has(p.id) && p!==screen && classifyFootballRole(p)==="FB"
      ? fullBackCover(p,ball,us,them,towardsGoal) : undefined;
    if (tuck) {
      target.x+=(tuck.x-target.x)*tuck.weight;
      target.z+=(tuck.z-target.z)*tuck.weight;
    }
    const showing = offer && !breakForward && !thirdRun && !joining;
    if (showing && source) {
      // Hand back to normal attacking shape as the build-up reaches midfield.
      const weight = clamp((-source.x*attackSign-17)/7,0,1);
      target.x += (offer.x-target.x)*weight;
      target.z += (offer.z-target.z)*weight;
    }
    const outletRun = (changing || inFlightAttack) && !defending && !p.hasBall &&
      !extras?.setPiece && !extras?.kickOff && !extras?.keeperHold && !extras?.incomingShot &&
      !joining && !breakForward && !thirdRun && !boxLane && !timedRun
      ? regainOutletRun(p,ball,them,age,offer) : undefined;
    if (outletRun) {
      target.x+=(outletRun.x-target.x)*outletRun.weight;
      target.z+=(outletRun.z-target.z)*outletRun.weight;
    }
    const freeSupport = openPlay && onBall && !showing && !run && !joining && !breakForward && !thirdRun &&
      !boxLane && !changing && !p.hasBall ? onBall : undefined;
    const farOffer = freeSupport && farSideOffer(p,freeSupport,us,legalDepth);
    if (farOffer) {
      target.x += (farOffer.x-target.x)*.55;
      target.z = farOffer.z;
      target.x = attackSign*Math.min(legalDepth-1.1,target.x*attackSign);
    }
    p.pocket = freeSupport ? midfieldPocket(p,freeSupport,target,us,them,legalDepth,dt) : undefined;
    if (p.pocket) target={x:p.pocket.x,z:p.pocket.z};
    const pocketStance = (p.pocket || farOffer) && onBall ? [openBody(p,onBall,stat01(p.attrs.vision))] : undefined;
    const urgent = defending && (target.x-p.x)*towardsGoal > 2.4 &&
      (!!flight || !!covering || transition > .25 || p === coverBack || (mark && mark.vx*towardsGoal > 2));
    // Apply after every support/shape blend. Once the pass leaves the
    // boot, the snapshot in Match owns offside and free runs continue.
    let recovering = false;
    if (onBall && !onBall.isGK && !p.hasBall && !extras?.setPiece && classifyFootballRole(p) === "CF") {
      const limit = Math.max(0, line, ball.x * attackSign);
      recovering = p.x * attackSign > limit;
      if (!recovering && p!==outlet?.runner && !run && !wideAttack && !breakForward && !thirdRun && limit > 6 &&
          p.x*attackSign > limit-8 && target.x*attackSign > limit-5) {
        target.z = bendAroundMarker(p, them, target.z, aw);
      }
      const buffer = recovering ? 2.4 : .95 + clamp(p.vx * attackSign * .2, 0, 1.6);
      // Box lanes already account for awareness and braking distance.
      if (!timedRun || recovering) target.x = attackSign * Math.min(target.x * attackSign,
        limit - (boxLane && !recovering ? .6 : buffer));
    }
    target = pitchClamp(target.x, target.z, 2.2);
    p.desiredX = target.x;
    p.desiredZ = target.z;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < (boxMark ? .22 : tuck || outletRun ? .32 : .85) && !(p.hasBall && (p.switchTarget || p.wingMove?.opening))) {
      if (p.hasBall) {
        // Soft carry — unit direction so movePlayer keeps intent (not a micro-delta stop).
        const cutIn = Math.abs(p.z) > 12 ? -Math.sign(p.z) * 0.45 : 0;
        const len = Math.hypot(p.attackSign, cutIn) || 1;
        movePlayer(p, dt, (p.attackSign / len) * 1.25, (cutIn / len) * 1.25, false, false, {
          hasBall: true,
          pressure: 0,
          ...moveEx,
        });
      } else if (!flight && mustChaseLoose(p, ball, possessingSide, primaryPursuer?.id ?? null)) {
        // Only the primary pursuer refuses to plant on a loose ball.
        const bx = ball.x - p.x;
        const bz = ball.z - p.z;
        movePlayer(p, dt, bx, bz, p.distTo(ball.x, ball.z) > 2.2, false, {
          hasBall: false,
          pressure: 0,
          ...moveEx,
        });
      } else {
        // Stay open to play when settled into shape instead of looking
        // away from the ball after a recovery run.
        const watch = p.distTo(ball.x,ball.z) > 1 && p.speed < 2.4;
        movePlayer(p, dt, 0, 0, false, !!mark, { hasBall:false, pressure:0, ...moveEx,
          facingHints: showing ? stance : pocketStance ? pocketStance : mark ? [markingStance(p,mark,ball)] : watch ? [{dirX:ball.x-p.x,dirZ:ball.z-p.z,priority:55}] : undefined,
        });
      }
      continue;
    }
    // Sprint when covering real ground — attackers burst onto progressive / tracked runs.
    // Wide / front players must race back into the mid-block after turnover.
    const dropRole = classifyFootballRole(p);
    const wideDrop =
      defending &&
      (dropRole === "W" || dropRole === "WM" || dropRole === "CF") &&
      (p.x - target.x) * p.attackSign > 3.5;
    const fbOverlap =
      !defending &&
      (dropRole === "FB" || dropRole === "W" || dropRole === "WM") &&
      (target.x - p.x) * p.attackSign > 3.2 &&
      Math.abs(target.z) > 12;
    const far = dist > (wideDrop || fbOverlap ? 3.8 : 12);
    const runMul = extras?.tuning?.attackingRunMultiplier ?? 1;
    const progressive =
      !defending &&
      !p.hasBall &&
      dist > 8.5 &&
      (Math.abs(target.x - p.anchorX) > 4.5 || Math.abs(target.z - p.anchorZ) > 5.5);
    const energyOk = p.energy.value > 0.26;
    // Overlaps keep sprinting on fumes — arriving late is why final-third share stayed low.
    const overlapEnergyOk = dropRole === "FB" ? p.energy.value > 0.06 : p.energy.value > 0.12;
    // Let the trailer brake and turn towards the pass on the last stride.
    if (holdTrailer && p===trailer && boxLane && onBall) {
      // Brake against the winger's speed, before the next step would
      // close the angle. A midfielder still catching up keeps sprinting.
      const separation=(onBall.x-p.x)*attackSign;
      const closing=(p.vx-onBall.vx)*attackSign;
      if(dist<3 || separation-.45*closing<4) boxRun=false;
    }
    // The onside target moves with the carrier. Do not slow to a jog
    // two metres behind a sprinting player as if it were a static spot.
    const matching=boxRun && onBall && onBall.vx*attackSign>4 &&
      (onBall.x-p.x)*attackSign>1.5 && (target.x-p.x)*attackSign>.75;
    // Recover the last stride when a runner slows to wait for a cutback.
    const recoveringGoalSide=boxMark && mark && p.runnerMotion && p.runnerMotion.vx*towardsGoal<2 &&
      (mark.x-p.x)*towardsGoal>0 && dx*towardsGoal>0;
    // Match a moving shoulder using observed velocity so a feint can still work.
    const chasingRun=boxMark && p.runnerMotion && boxMark.ready>.3 &&
      p.runnerMotion.vx*towardsGoal>3.5 && dx*towardsGoal>.8 && !wideFlight;
    const wantSprint =
      (energyOk &&
        ((timedRun?.burst && dist>2.2) || ((run || boxRun || breakForward || thirdRun || joining) && dist > (matching ? 1 : boxRun ? 2.6 : 4) && (target.x - p.x) * attackSign > 0) ||
          (boxMark && (chasingRun || dist>3.8-1.4*boxMark.ready)) || (showing && dist>9-4*offer.read) || urgent || (recovering && dist > 3) || (mark && dist > 4.5) ||
          (far && defending) || (tuck && tuck.weight>.35 && dist>4.5) ||
          wideDrop ||
          (p.hasBall && dist > 14) ||
          (progressive && dist > 9.5 / Math.max(0.85, runMul)) ||
          (inFlightAttack && progressive && dist > 8))) ||
      (fbOverlap && overlapEnergyOk);
    const fbLag =
      !defending && dropRole === "FB" ? Math.max(0, (target.x - p.x) * p.attackSign) : 0;
    // Distance-scaled catch-up: overlaps were aiming high but never arriving (drift ~25m).
    const fbCatch =
      fbLag > 8 ? 1 + clamp(fbLag / 125, 0, 0.12) : fbOverlap && dropRole === "FB" ? 1.08 : 1;
    const shield = !wantSprint && p.x*attackSign < HALF_LENGTH-11 && wantsShield(p,them);
    // Side-step while tracking a nearby forward. Turn and sprint on a break.
    const jockey = (!!mark || !!tuck) && dist < 4.5 && !wantSprint && p.speed < 5;
    // On regaining the ball, allow an open runner to break immediately.
    // A player still tracking back needs to check, plant and reverse first.
    const redirect=outletRun || (threat && !p.hasBall && (defending ? -1 : 1)*dx*attackSign>1)
      ? transitionRead(p,ball,age,defending,target) : undefined;
    const launch=boxMark ? .45+.55*boxMark.ready : lineMove?.drive ?? burst?.drive ?? (redirect?.drive ?? 1);
    const gathering=run && (p.supportRun?.delay??0)>0;
    const opening = p.hasBall && (p.switchTarget ?? p.wingMove?.opening);
    const preparing = opening || timedRun?.checking || (boxLane && !boxRun) || gathering || launch<.35;
    movePlayer(p, dt, dx, dz, !preparing && (wantSprint || fbLag > 10 || !!(p.hasBall && p.wingMove?.outside && !p.skillMove && energyOk)), shield || jockey, {
      // Open the hips towards the channel while the head watches the ball.
      facingHints: opening ? [{dirX:opening.x-p.x,dirZ:opening.z-p.z,priority:70}]
        : outletRun && dist<4 ? [watchBall(p,ball)] : showing && dist<4 ? stance : pocketStance && dist<3.5 ? pocketStance : timedRun?.checking && onBall
        ? [{dirX:attackSign*.65,dirZ:clamp((onBall.z-p.z)/6,-1,1),priority:55}]
        : boxLane && !boxRun && dist<3 ? [watchBall(p,ball)] : preparing
        ? [{dirX:dx,dirZ:dz,priority:55}]
        : jockey && mark ? [markingStance(p,mark,ball)]
        : jockey && tuck ? [watchBall(p,ball)]
        : (run && p.supportRun?.kind==="check" && dist<2.5)
        ? [{dirX:ball.x-p.x,dirZ:ball.z-p.z,priority:55}] : undefined,
      hasBall: p.hasBall,
      pressure: 0,
      ...moveEx,
      accelMul: (moveEx.accelMul ?? 1) * (.32+.68*launch) * (timedRun?.burst ? 1.12 : 1) * (fbLag > 8 ? 1.65 : fbOverlap ? 1.35 : 1),
      speedMul:
        (moveEx.speedMul ?? 1) * (opening ? .42 : gathering ? p.supportRun?.checkAway ? .92 : .7 : 1) *
        (!p.hasBall && !closerIds.has(p.id) ? clamp(dist / (matching || recoveringGoalSide ? 1 : boxMark?.screening ? 1.8 : (chasingRun || boxRun) ? 2.5 : 4), 0.28, 1) : 1) *
        (fbCatch > 1
          ? fbCatch
          : fbOverlap
            ? 1.08
            : wideDrop
              ? 1.1
              : !defending && progressive
                ? clamp(0.95 + runMul * 0.08, 0.95, 1.12)
                : 1),
    });
  }
  return {
    // On the user side, closing the lane must not authorise an AI slide tackle.
    pressingId: emergency && !autoClosers ? null : presser?.id ?? null,
    primaryPursuerId: looseBall ? primaryPursuer?.id ?? null : null,
    supportPursuerId: looseBall ? supportPursuer?.id ?? null : null,
  };
}


/** Peel off a marker's shoulder before release. The onside limit still owns depth. */
export function bendAroundMarker(p: Player, opponents: Player[], lane: number, awareness: number) {
  let marker: Player | undefined;
  let gap = 5;
  for (const opponent of opponents) {
    if (opponent.isGK || opponent.sentOff || (opponent.x-p.x)*p.attackSign < -.5) continue;
    const d = p.distTo(opponent.x,opponent.z);
    if (d < gap) { marker = opponent; gap = d; }
  }
  if (!marker) return lane;
  const side = Math.sign(p.z-marker.z || p.anchorZ || lane || 1);
  const shoulder = marker.z + side * (3.2+awareness*1.8);
  const weight = clamp((5-gap)/2.5,0,1);
  return lane + (shoulder-lane)*weight;
}
