import { skillPhase } from "../players/SkillMove";
import { prepareForFinish, reboundReadyTime, reboundRace, sightDelay, strikerTouch, shotFlight } from "./KeeperRead";
import { advanceClaimJump, claimBallHeight, crossContact, readCross, startClaimJump } from "./KeeperCross";
import { sweepPoint, type SweepPass } from "./KeeperSweep";
import { gloveExtension, keeperBrake, keeperFootwork, recoverySkill } from "../players/KeeperFootwork";
import { kickBall, motionCopy, stepBall } from "../ball/BallPhysics";
import { clamp } from "../../core/math";
import { BALL_GRAVITY, BALL_RADIUS, GOAL_HEIGHT, GOAL_WIDTH, HALF_LENGTH, HALF_WIDTH } from "../constants";
import { inPenaltyArea, inSixYardArea } from "../pitch/PitchZones";
import type { Ball } from "../ball/Ball";
import { preferKeeperPunch } from "../ball/AerialContest";
import { passFlightTime, passKickVector, solvePassGroundSpeed } from "../ball/PassModel";
import type { Player } from "../players/Player";
import { movePlayer } from "../players/PlayerMovement";
import { DIVE_DURATION_CLAIM, DIVE_DURATION_FULL, keeperUpright, startDive } from "../players/PoseMotion";
import { passingLaneQuality } from "./PassingAI";
import { TOUCHLINE_SAFE_MARGIN, clampInboundZ } from "../ThrowIn";

export interface KeeperTarget {
  x: number;
  z: number;
  rush: boolean;
  intercept?: boolean;
  setStep?: number;
  claimHeight?: number;
  claimTime?: number;
}

/** Prefer full-backs / wing-backs as primary restart outlets. */
export function isFullBackOutlet(player: Player): boolean {
  const s = player.slot;
  return s === "LB" || s === "RB" || s === "LWB" || s === "RWB";
}

export interface KeeperTargetOpts {
  manualCharge?: boolean;
  sweepPass?: SweepPass;
  steering?: { x: number; z: number; sprint: boolean; grip: number };
  opponents?: readonly Player[];
  defenders?: readonly Player[];
  cross?: boolean;
  friction?: number;
  windZ?: number;
  exposed?: boolean;
  /** Penalty / spot-kick: stay on the line until the ball is struck. */
  holdLine?: boolean;
  corner?: boolean;
  /** Free-kick wall phase: keep angle, never rush the planted ball. */
  setPieceHold?: boolean;
  /** Opponents within ~4m of the ball (crowded cross). */
  traffic?: number;
  /** Shot is live toward goal — dive / claim with more urgency. */
  incomingShot?: boolean;
  /** Lateral dive stretch multiplier (GameplayTuning). */
  diveReachMul?: number;
  /** Higher → more held catches vs parries (GameplayTuning). */
  holdBiasMul?: number;
}

/** Dive stretch in metres from diving / reflexes (SWOS-style reach table). */
export function keeperDiveReach(diving: number, reflexes: number, diveReachMul = 1): number {
  // Soft elite bonus — v15 cubic stretch made gloves flail across half the six-yard box.
  const elite = Math.max(0, (diving + reflexes) * 0.5 - 0.62);
  const base = diving * 1.72 + reflexes * 0.95 + diving * reflexes * 0.55 + elite * elite * 1.4;
  return clamp(base * clamp(diveReachMul, 0.7, 1.55), 0.85, 2.55);
}

/**
 * Catch vs parry decision table.
 * Soft / close / six-yard → hold; hot drives, high balls, stretched dives → parry.
 */
export function keeperSaveKind(
  speed: number,
  handling: number,
  inSix: boolean,
  dist: number,
  extras?: {
    reflexes?: number;
    diving?: number;
    ballY?: number;
    holdBiasMul?: number;
    support?: number;
    diveReachMul?: number;
  },
): "hold" | "parry" {
  const reflexes = extras?.reflexes ?? handling;
  const diving = extras?.diving ?? handling;
  const ballY = extras?.ballY ?? 0.4;
  const holdBias = clamp(extras?.holdBiasMul ?? 1, 0.65, 1.4);
  const diveReach = keeperDiveReach(diving, reflexes, extras?.diveReachMul ?? 1);

  // The body can back up the gloves on a central shot. Low skidders
  // and stretched saves have less margin, even with fast reactions.
  const central = clamp((1.1 - dist) / .6, 0, 1);
  const chest = clamp(1 - Math.abs(ballY - 1.08) / .75, 0, 1);
  // A square keeper can cushion the ball into the body with both hands.
  const cushion=central*chest*clamp((ballY-.55)/.35,0,1)*handling*(1.2+1.6*reflexes)*(extras?.support??0);
  const support = central * (4.2 + 1.8 * chest + 1.35 * handling) + cushion;
  const stretch = 3 * Math.max(0, dist - 1.2);
  const low = 2.5 * clamp((.85 - ballY) / .6, 0, 1);
  const limit = 7.4 + 6 * handling + 2.5 * reflexes + (inSix ? .6 : 0)
    + support - stretch - low;
  if (speed >= Math.min(21.5+cushion*.7, limit * holdBias ** 1.5)) return "parry";
  // High balls need diving reach; short keepers punch more.
  if (ballY > 2.15 && speed > 8.5 && diving < 0.7 / holdBias) return "parry";
  if (ballY > 2.45 && dist > 0.85 + diveReach * 0.25) return "parry";

  const holdDist = (inSix ? 1.95 + diving * 0.55 : 1.6 + diving * 0.62) * (0.92 + holdBias * 0.08);
  if (dist > holdDist * .92 && speed > 7.5) return "parry";
  return dist < holdDist ? "hold" : "parry";
}

/**
 * Stand on the angle bisector of the posts at a depth off the goal line.
 * Stepping out (depth) is what actually cuts the shooting angle; on the line alone
 * the geometric bisector stays near centre even for wide balls.
 */
export function keeperAngleStand(
  ballX: number,
  ballZ: number,
  goalX: number,
  attackSign: number,
  depth: number,
): { x: number; z: number } {
  const half = GOAL_WIDTH / 2;
  const standX = goalX + attackSign * clamp(depth, 0.35, 9);
  const dPostX = goalX - ballX;
  const vLz = -half - ballZ;
  const vRz = half - ballZ;
  const lenL = Math.hypot(dPostX, vLz) || 1;
  const lenR = Math.hypot(dPostX, vRz) || 1;
  const bx = dPostX / lenL + dPostX / lenR;
  const bz = vLz / lenL + vRz / lenR;
  let z: number;
  if (Math.abs(bx) < 1e-5) {
    z = clamp(ballZ * 0.22, -half + 0.35, half - 0.35);
  } else {
    const t = (standX - ballX) / bx;
    z = ballZ + t * bz;
  }
  return { x: standX, z: clamp(z, -half - 0.75, half + 0.75) };
}

export function goalkeeperTarget(gk: Player, ball: Ball, reactionMul = 1, opts?: KeeperTargetOpts): KeeperTarget {
  const endsFlipped = gk.attackSign !== (gk.side === "home" ? 1 : -1);
  const goalX = gk.ownGoalX() + (gk.ownGoalX() < 0 ? 0.55 : -0.55);
  const boxEdge = gk.ownGoalX() < 0 ? -HALF_LENGTH + 16.2 : HALF_LENGTH - 16.2;
  const clampBoxX = (x: number) => (goalX < boxEdge ? clamp(x, goalX, boxEdge) : clamp(x, boxEdge, goalX));
  const positioning = (gk.attrs.gkPositioning ?? gk.attrs.composure) / 100;
  const reflexes = (gk.attrs.gkReflexes ?? gk.attrs.composure) / 100;
  const speed = Math.hypot(ball.vx, ball.vz);
  // Read the flight a beat ahead so the stand tracks the ball, not where it was.
  const lookAhead = clamp((0.16 + positioning * 0.14 + reflexes * 0.08) * reactionMul, 0.12, 0.42);
  const readX = ball.x + ball.vx * lookAhead;
  const readZ = ball.z + ball.vz * lookAhead;
  const ballDepth = (readX - goalX) * gk.attackSign; // metres out from goal toward midfield
  // Closer / central threats → step further off the line to shrink the shooting angle.
  let coverDepth =
    1.05 +
    clamp((52 - ballDepth) / 52, 0, 1) * (3.5 + positioning * 2.1) +
    clamp((18 - Math.abs(readZ)) / 18, 0, 1) * 0.55;
  coverDepth *= 0.88 + positioning * 0.42;
  const angle = keeperAngleStand(readX, readZ, goalX, gk.attackSign, coverDepth);
  const lineTrack = angle.z;
  const towardGoal = Math.sign(ball.vx || 0) === -gk.attackSign || Math.sign(ball.x - goalX) === gk.attackSign;
  const shotComing = speed > 11 && Math.sign(ball.vx) === -gk.attackSign;
  const inBox = inPenaltyArea(ball.x, ball.z, gk.side, endsFlipped);
  const inSix = inSixYardArea(ball.x, ball.z, gk.side, endsFlipped);
  const loose = !ball.ownerId;
  // A defensive nick is not a deliberate back-pass or a change of carrier.
  const playSide=ball.beforeDeflection ? ball.beforeDeflection.side : ball.lastTouchSide;
  const opponentBall = !!ball.ownerId && playSide !== gk.side;
  const teammateTouch = !!ball.lastTouchId && playSide === gk.side && ball.lastTouchId !== gk.id;
  const distBall = gk.distTo(ball.x, ball.z);

  // Penalty / spot: plant on the line. Only shuffle laterally once the shot is live.
  if (opts?.holdLine) {
    const look = shotComing
      ? clamp((0.12 + speed * 0.004 + reflexes * 0.12) * reactionMul, 0.12, 0.42)
      : 0;
    const diveLead = shotComing ? reflexes * 0.35 : 0;
    return {
      x: goalX + gk.attackSign * 0.55,
      z: clamp(ball.z + ball.vz * (look + diveLead), -GOAL_WIDTH / 2 + 0.15, GOAL_WIDTH / 2 - 0.15),
      rush: false,
    };
  }

  // Free-kick hold: keep the angle, never charge a stationary planted ball.
  if (opts?.setPieceHold && (!loose || speed < 4.5)) {
    const hold = keeperAngleStand(ball.x, ball.z, goalX, gk.attackSign, 1.05 + positioning * 0.35);
    return { x: hold.x, z: hold.z, rush: false };
  }

  if (opts?.manualCharge && !opts.incomingShot && !opts.corner && !opts.setPieceHold &&
      (opponentBall || (loose && (!shotComing || opts.sweepPass) && playSide !== gk.side))) {
    return { x: clampBoxX(ball.x + .12 * ball.vx), z: clamp(ball.z + .12 * ball.vz, -19.5, 19.5), rush: true };
  }

  // A controlled dribble can momentarily have shot speed between touches.
  // Close from the current depth and set just short of the striker. Predict
  // lateral movement only, so a fast approach cannot pull us back to the line.
  const liveDepth = (ball.x-goalX)*gk.attackSign;
  const keeperDepth = (gk.x-goalX)*gk.attackSign;
  // Rebuild the shooting angle before closing down a second attacker.
  // Read a carrier's current position, since the ball can still have the
  // velocity of the preceding pass immediately after a change of possession.
  if (opponentBall && liveDepth < 30) {
    const owner=opts?.opponents?.find(p=>p.id===ball.ownerId);
    const move=owner?.skillMove;
    // Read the raised boot and shoulder, never the intended exit. A
    // composed keeper can hold the centre or recover before the real strike.
    if (move?.kind==="fakeShot" && liveDepth<16 && liveDepth>keeperDepth+.7 && distBall<9) {
      const phase=skillPhase(move);
      const read=.45*positioning+.3*reflexes+.25*gk.attrs.composure/100;
      const load=Math.sin(Math.PI*clamp((phase-.06)/(.8-.29*read),0,1));
      const bite=load*clamp(1.3*move.quality-.88*read,0,1);
      if (bite>.025) {
        const stand=keeperAngleStand(ball.x,ball.z,goalX,gk.attackSign,clamp(keeperDepth,.7,liveDepth-.6));
        return {x:stand.x,z:clamp(stand.z-move.foot*move.fx*bite*1.45,-3.45,3.45),
          rush:false,setStep:.78+.16*read};
      }
    }
    if (move?.roundSide && liveDepth<17 && distBall<6 && liveDepth>keeperDepth+.45) {
      // Read the shoulder before the ball moves. Better keepers stay balanced
      // longer and recover sooner once the exit becomes clear.
      const phase=clamp(move.age/(move.cutTime ?? move.duration),0,1);
      const read=.55*positioning+.45*reflexes;
      const sell=clamp(move.quality-.62*read,0,1);
      const weight=Math.sin(Math.PI*clamp(phase/(.62-.25*read),0,1));
      const shift=-move.roundSide*weight*sell*1.6;
      const depth=clamp(keeperDepth+.2-.7*phase,.85,Math.max(.85,liveDepth-.55));
      const stand=keeperAngleStand(ball.x,ball.z,goalX,gk.attackSign,depth);
      // Stay square on bent knees. A lateral recovery step is slower
      // than an all-out sprint, particularly after loading the wrong foot.
      const setStep=.39+.25*read-.19*sell;
      return {x:stand.x,z:clamp(stand.z+shift,-3.45,3.45),rush:false,setStep};
    }
    const lateral = ball.z + clamp((owner?.vz??ball.vz) * .1, -.55, .55);
    const lane = keeperAngleStand(ball.x, lateral, gk.ownGoalX(), gk.attackSign,
      Math.min(keeperDepth + .55, Math.max(.55, liveDepth)));
    const crossed = Math.abs(gk.z - lane.z) > 2.1 ||
      (gk.z * lane.z < 0 && Math.abs(gk.z - lane.z) > 1.2);
    const beaten = liveDepth < keeperDepth - .3;
    const recovering = gk.keeperReset > 0 && (gk.keeperReset > .65 || !opts?.exposed);
    if (crossed || beaten || recovering || liveDepth < 2.5) {
      const depth = clamp(liveDepth * .19, .6, Math.abs(lateral) > 7 ? 1.35 : 2.25);
      const cover = keeperAngleStand(ball.x, lateral, gk.ownGoalX(), gk.attackSign, depth);
      const post = GOAL_WIDTH / 2 - .18;
      return { x: cover.x, z: clamp(cover.z, -post, post), rush: false };
    }
  }

  // Read the runner rather than the velocity of a touch. At the edge of
  // the box, a turn across goal must release an earlier forward commitment.
  if (opponentBall && !opts?.incomingShot && liveDepth>=2.5 && liveDepth<25 && Math.abs(ball.z)<10) {
    const carrier=opts?.opponents?.find(p=>p.id===ball.ownerId);
    const forward=-(carrier?.vx ?? ball.vx)*gk.attackSign;
    const across=carrier?.vz ?? ball.vz;
    const facing=carrier ? -Math.sin(carrier.facing)*gk.attackSign : 1;
    // A diagonal sprint can change the shooting angle even as the striker
    // closes faster than they move sideways. Ignore small running adjustments.
    const diagonal=carrier && !carrier.skillMove?.roundSide
      ? clamp((Math.abs(across)-1.25)/3,0,1)*clamp((22-liveDepth)/9,0,1) : 0;
    const cut=clamp(Math.max(diagonal,(Math.abs(across)-Math.max(0,forward)) / 4,
      .85-facing, -forward/3),0,1);
    const lateral=ball.z+clamp(across*(.06+.07*positioning),-.65,.65);
    const central=clamp((11-Math.abs(lateral))/7,0,1);
    // Keep ordinary screened approaches on the existing covering line.
    // Blend back towards that line as the forward turns inside.
    if (liveDepth<10 && carrier && diagonal>.25) {
      const {read,exposed}=strikerTouch(gk,ball,carrier);
      // Keep attacking an exposed touch within reach. Otherwise brake and
      // move along the angle bisector, leaving room to push off either foot.
      if (distBall>2.2 || exposed<.6) {
        const check=clamp((diagonal-.25)*(1.25+.55*read),0,1);
        const cover=clamp(liveDepth*(.48+.16*central),.8,4.55);
        const depth=cover+Math.max(0,Math.min(liveDepth-1.5,keeperDepth+.55)-cover)*(1-check);
        // Cover the lane during the retreat, while still ahead of the set point.
        const midDepth=depth+.5*Math.max(0,keeperDepth+.55-depth);
        // Lead the next stride, with a limit so a reversal can still beat the keeper.
        const nextTouch=lateral+clamp(across*.14,-.7,.7)*check;
        const {z}=keeperAngleStand(ball.x,nextTouch,gk.ownGoalX(),gk.attackSign,midDepth);
        return {x:gk.ownGoalX()+gk.attackSign*depth,z,rush:false};
      }
    }
    if (liveDepth>=10 && (opts?.exposed || cut>.3)) {
      const close=clamp((24-liveDepth)/9,0,1);
      const set=1.65+central*(.95+.55*positioning);
      const advance=opts?.exposed ? central*close*(5+.45*clamp(forward/7,0,1)+Math.max(-.06,.85*gk.style.keeperAdvance)) : 0;
      const depth=set+advance*(1-.9*cut);
      const stand=keeperAngleStand(ball.x,lateral,gk.ownGoalX(),gk.attackSign,depth);
      return {...stand,rush:advance>2 && cut<.5};
    }
  }

  if (opponentBall && opts?.exposed && !opts.incomingShot && liveDepth>1 &&
      liveDepth<10 && Math.abs(ball.z)<10 && liveDepth>keeperDepth-.3) {
    const width = clamp((Math.abs(ball.z)-4)/6,0,1);
    const limit = (7.9+positioning*1.4)*(1-.43*width);
    const room = Math.max(.6, liveDepth-1.55);
    const advance = Math.min(room,limit,liveDepth*(.64+.1*positioning));
    const depth = Math.max(advance,Math.min(keeperDepth,liveDepth-.15,9));
    const striker=opts.opponents?.find(p=>p.id===ball.ownerId);
    if(striker && !striker.skillMove?.roundSide){
      const {read,exposed}=strikerTouch(gk,ball,striker);
      const gap=liveDepth-keeperDepth;
      const closing=clamp(-striker.vx*gk.attackSign/6,0,1);
      const cushion=1.65+read*(.65+.55*closing)-1.2*exposed-.38*gk.style.keeperAdvance*(1-exposed);
      const side=ball.z+clamp(striker.vz*(.06+.08*read),-.7,.7);
      const target=Math.min(limit,Math.max(.55,liveDepth-cushion));
      const stand=keeperAngleStand(ball.x,side,goalX,gk.attackSign,target);
      const set=gap<cushion+.75 && exposed<.6;
      return {...stand,rush:!set,setStep:set ? .55+.32*read : undefined};
    }
    const lateral = ball.z+clamp(ball.vz*.13,-.8,.8);
    const stand = keeperAngleStand(ball.x,lateral,goalX,gk.attackSign,depth);
    return {...stand,rush:true};
  }

  // A loose second ball is worth leaving the line for only if the keeper
  // can reach it before the next attacker and stay inside the goalmouth.
  if (loose && gk.keeperReset > 0 && ball.lastTouchId === gk.id && !gk.keeperGrounded &&
      !opts?.incomingShot && inSix && speed < 5 + reflexes && ball.y < 1.15 && ball.vy < 1.5) {
    if (ball.parriedBy===gk.id) {
      // Follow the actual bounce, including rolling friction. If beaten to it,
      // set against the next shot from the projected contact point.
      const flight=motionCopy(ball);
      for (let i=1;i<=12;i++) {
        stepBall(flight,.05);
        const {x,z,y}=flight;
        const depth=(x-gk.ownGoalX())*gk.attackSign;
        if (depth<=0 || depth>=5.2 || Math.abs(z)>=4.4) break;
        if (y>=1.15) continue;
        const arrival=i*.05;
        if (!reboundRace(gk,x,z,opts?.opponents,arrival)) break;
        if (reboundReadyTime(gk,x,z)<=arrival)
          return {x,z,rush:true,intercept:true};
      }
      return {...keeperAngleStand(ball.x+ball.vx*.15,ball.z+ball.vz*.15,gk.ownGoalX(),gk.attackSign,1.25),rush:false};
    }
    const t = clamp((distBall-1.2)/4.5,.08,.48);
    const x = ball.x+ball.vx*t, z = ball.z+ball.vz*t;
    const depth = (x-gk.ownGoalX())*gk.attackSign;
    const gap = gk.distTo(x,z);
    if (depth > 0 && depth < 5.2 && Math.abs(z)<4.4 && gap < 2.7+reflexes &&
        reboundRace(gk,x,z,opts?.opponents)) {
      return {x,z,rush:true};
    }
    // A close but contested spill must not fall into the generic rush below.
    return {...keeperAngleStand(ball.x,ball.z,gk.ownGoalX(),gk.attackSign,1.25),rush:false};
  }
  // After a parry, recover across the goal before looking for a second
  // challenge. Only break that recovery for a ball within a step.
  const immediate = inSix && distBall<2.3 && speed<6 && ball.y<1.25;
  const ownRelease = loose && ball.lastTouchId === gk.id && gk.kickTimer > 0;
  if (ownRelease || (!immediate && !opponentBall &&
      (gk.keeperReset > 0 || (loose && ball.lastTouchId === gk.id && speed > 3)))) {
    const cover = keeperAngleStand(readX, readZ, gk.ownGoalX(), gk.attackSign, 1.4);
    const post = GOAL_WIDTH / 2 - .25;
    return { x: cover.x, z: clamp(cover.z, -post, post), rush: false };
  }

  // On a corner, test the descending flight against reachable glove
  // positions. Never chase a cross sideways to the corner of the box.
  if ((opts?.corner || opts?.cross) && loose && !opts.incomingShot && !immediate) {
    const claim=readCross(gk,ball,opts,reactionMul);
    if (claim) return claim;
    // If the ball is beyond glove range, set towards the receiving
    // side instead of continuing to guard the side it came from.
    const read=keeperFootwork(gk,ball,false).positioning;
    const lead=clamp(gk.crossReadAge-.08,0,.32)*read;
    const meetingZ=readZ+ball.vz*lead;
    const central=clamp(1-Math.abs(meetingZ)/9,0,1);
    // Take a preparatory step on an early inswinger, without committing
    // to a jump or leaving the line for a cutback beyond the penalty spot.
    const travel=Math.abs(ball.vz)>3 ? -ball.z/ball.vz : -1;
    const projectedDepth=(ball.x+ball.vx*travel-goalX)*gk.attackSign;
    const step=opts.cross && !opts.corner && travel>.18 && travel<1.65 &&
      projectedDepth>1 && projectedDepth<8 && ball.y>1.2
      ? read*clamp(gk.crossReadAge*4,0,1)*clamp((8-projectedDepth)/3,0,1) : 0;
    return {x:goalX+gk.attackSign*(.67+central*.27*read+step),
      z:clamp(meetingZ*.16,-1.35,1.35),rush:false};
  }

  // A loose pass moving away from goal is not a through ball to race for.
  if (loose && !inSix && speed>5 && ball.vx*gk.attackSign>1 && ballDepth<38) {
    const cover = keeperAngleStand(readX,readZ,goalX,gk.attackSign,1.35);
    return {...cover,rush:false};
  }

  if (opts?.sweepPass && loose && !opts.steering && !opts.incomingShot && !opts.setPieceHold &&
      !opts.cross && !opts.corner && !gk.keeperGrounded && playSide!==gk.side &&
      ball.vx*gk.attackSign<-.5 && liveDepth>2 && liveDepth<42) {
    const point=sweepPoint(gk,ball,opts.sweepPass,opts.opponents ?? [],opts.defenders ?? [],reactionMul);
    if (point) return point;
    // Still reading, or beaten to the pass. Set on the angle rather than
    // letting the generic loose-ball rush bring us out a second time.
    const stand=keeperAngleStand(readX,readZ,gk.ownGoalX(),gk.attackSign,
      Math.min(liveDepth*.58,2.1+positioning*2.4));
    return {...stand,rush:false};
  }

  // Race a loose pass to the top of the box only with a clear head start.
  // Never cross the handling boundary or abandon goal for a controlled touch.
  if (loose && !opts?.incomingShot && !opts?.setPieceHold && !teammateTouch &&
      playSide && playSide!==gk.side && opts?.opponents &&
      liveDepth>9 && liveDepth<24 && Math.abs(ball.z)<12 && ball.y<1.25 &&
      ball.vy<2 && speed<18 && ball.vx*gk.attackSign<1 && !gk.keeperGrounded) {
    const flight=motionCopy(ball);
    const pace=(4.6+.028*gk.attrs.pace+positioning)*(.77+.23*gk.energy.value);
    for(let frame=1;frame<=24;frame++) {
      stepBall(flight,.1);
      const depth=(flight.x-gk.ownGoalX())*gk.attackSign;
      if (depth<4 || Math.abs(flight.z)>12) break;
      if (depth>16 || flight.y>1.2) continue;
      const t=frame*.1;
      const eta=Math.max(0,gk.distTo(flight.x,flight.z)-1.1)/pace+.24-.14*reflexes;
      if (eta>t) continue;
      const arrives=(p:Player)=>{
        if (p.isGK || p.sentOff || p.prone) return false;
        const gap=Math.hypot(p.x+.22*p.vx-flight.x,p.z+.22*p.vz-flight.z);
        return gap<1+(4+.042*p.attrs.pace)*(t+.18-.15*positioning);
      };
      if (!opts.opponents.some(arrives) && !opts.defenders?.some(arrives))
        return {x:flight.x,z:flight.z,rush:true,intercept:true};
      break;
    }
    const stand=keeperAngleStand(readX,readZ,goalX,gk.attackSign,2.2+positioning);
    return {...stand,rush:false};
  }

  // A distant pass between midfielders is not a breakaway. Stay available
  // to sweep without sprinting to the edge for every change of possession.
  if (loose && !opts?.incomingShot && liveDepth>=24 && ballDepth>18 &&
      playSide!==gk.side && opts?.opponents) {
    const central=clamp(1-Math.abs(readZ)/18,0,1);
    const threat=clamp((44-liveDepth)/20,0,1);
    const stand=keeperAngleStand(readX,readZ,goalX,gk.attackSign,
      1.45+threat*(1.5+central*(2+1.8*positioning)));
    return {...stand,rush:false};
  }

  // Shot: stay near the line and track the flight path laterally — still cut a little depth.
  const shotThreat = loose && (shotComing || (!!opts?.incomingShot && speed > 7 && Math.sign(ball.vx) === -gk.attackSign));
  if (shotThreat && !inSix) {
    const look = clamp((0.16 + speed * 0.006 + reflexes * 0.1) * reactionMul, 0.14, 0.48);
    const hold = keeperAngleStand(
      ball.x + ball.vx * look,
      ball.z + ball.vz * look,
      goalX,
      gk.attackSign,
      1.35 + positioning * 0.45,
    );
    return {
      x: hold.x,
      z: clamp(hold.z, -GOAL_WIDTH / 2 - 0.35, GOAL_WIDTH / 2 + 0.35),
      rush: false,
    };
  }

  // A square pass is a new shooting lane. If the receiver will get there
  // first, shuffle across the goal instead of racing out towards the pass.
  if (loose && inBox && Math.abs(ball.vz) > 4 && Math.abs(ball.vz) > Math.abs(ball.vx) &&
      distBall > 2 && opts?.opponents?.some(p => !p.sentOff && !p.isGK &&
        Math.hypot(p.x + p.vx * lookAhead - readX, p.z + p.vz * lookAhead - readZ) < 2.5)) {
    const cover = keeperAngleStand(readX, readZ, gk.ownGoalX(), gk.attackSign, 1.75);
    return { x: cover.x, z: clamp(cover.z, -3.4, 3.4), rush: false };
  }

  // 1v1 / through-ball: close the angle by stepping off the line toward the ball,
  // but stay inside the penalty area unless the striker is clear from a long way out.
  // Wide/byline balls must not drag the keeper to the corner flag.
  const throughThreat =
    (opponentBall || (loose && playSide !== gk.side && towardGoal)) &&
    ballDepth > 2.5 &&
    ballDepth < 44 &&
    Math.abs(readZ) < 24 &&
    distBall < 42;
  if (throughThreat) {
    const clearRun = ballDepth > 22 && speed > 4.5 && Math.abs(readZ) < 10;
    const wideByline = Math.abs(readZ) > 10;
    const closeMix = inBox ? (wideByline ? 0.62 : 0.78) : clearRun ? 0.58 : 0.48;
    let x = readX * closeMix + goalX * (1 - closeMix);
    // Never leave the box unless a clear long through-ball forces it.
    if (!clearRun || ballDepth < 28) x = clampBoxX(x);
    else {
      const softEdge = goalX < 0 ? boxEdge + 3.5 : boxEdge - 3.5;
      x = goalX < boxEdge ? clamp(x, goalX, softEdge) : clamp(x, softEdge, goalX);
    }
    // Wide/byline threats: step further out to shrink the near-post window.
    // Cover the near post on wide carries. Only commit beyond the six
    // when racing a loose through ball, never simply mirror the carrier.
    if (opponentBall) {
      const width = clamp((Math.abs(readZ) - 4) / 9, 0, 1);
      const step = clamp(ballDepth * .32, 1.2, 4.4);
      x = goalX + gk.attackSign * (step + (1.55 - step) * width);
    }
    const rushDepth = clamp((x - goalX) * gk.attackSign, 1.4, 9.5);
    const cover = keeperAngleStand(readX, readZ, goalX, gk.attackSign, rushDepth);
    const wide = Math.abs(readZ) > 8;
    const zMix = opponentBall ? .045 : wide ? .48 : .58;
    return {
      x,
      z: clamp(readZ * zMix + cover.z * (1 - zMix), -GOAL_WIDTH / 2 - (wide ? 2.4 : 1.4), GOAL_WIDTH / 2 + (wide ? 2.4 : 1.4)),
      rush: inBox && (speed > 5 || ballDepth < 16 || loose) && Math.abs(readZ) < 14,
    };
  }

  // Loose / contested ball in the box: claim it — come off the line hard.
  if (inSix || (inBox && (loose || opponentBall) && !teammateTouch)) {
    const commit = inSix || loose || opponentBall || speed > 4.5;
    const wide = Math.abs(ball.z) > 9;
    const mix = commit ? (inSix ? 0.95 : loose ? 0.88 : wide ? 0.58 : 0.8) : 0.58;
    const x = (loose ? ball.x : readX) * mix + goalX * (1 - mix);
    const coverDepth = clamp((x - goalX) * gk.attackSign + (wide ? 1.8 : 0), 1.2, 9);
    const cover = keeperAngleStand(ball.x, ball.z, goalX, gk.attackSign, coverDepth);
    const ballZMix = wide ? (commit ? 0.55 : 0.38) : commit ? 0.72 : 0.42;
    const z = ball.z * ballZMix + cover.z * (1 - ballZMix);
    return {
      x: clampBoxX(x),
      z: clamp(z, -GOAL_WIDTH / 2 - (wide ? 2.6 : 2.8), GOAL_WIDTH / 2 + (wide ? 2.6 : 2.8)),
      rush: commit && Math.abs(ball.z) < 16,
    };
  }

  // Soft claim: bobbling teammate touch inside the six / slow loose in the box.
  if (inBox && loose && (inSix || speed < 7.5)) {
    const mix = inSix ? 0.9 : 0.7;
    return {
      x: clampBoxX(ball.x * mix + goalX * (1 - mix)),
      z: clamp(ball.z * 0.65 + lineTrack * 0.35, -GOAL_WIDTH / 2 - 1.5, GOAL_WIDTH / 2 + 1.5),
      rush: true,
    };
  }

  if (inBox) {
    const wide = Math.abs(readZ) > 8;
    // Cut the angle off the line — do not park on the posts for wide box carriers.
    const soft = keeperAngleStand(readX, readZ, goalX, gk.attackSign, (wide ? 4.2 : 3.1) + positioning * 1.3);
    return {
      x: clampBoxX(readX * (wide ? 0.22 : 0.35) + soft.x * (wide ? 0.78 : 0.65)),
      z: clamp(soft.z, -GOAL_WIDTH / 2 - (wide ? 2.2 : 0.35), GOAL_WIDTH / 2 + (wide ? 2.2 : 0.35)),
      rush: opponentBall && distBall < 14,
    };
  }

  // Open play: central when the ball is distant; cut the angle as it approaches.
  return { x: angle.x, z: lineTrack, rush: false };
}

export const KEEPER_DISTRIBUTE_MIN = 0.72;
export const KEEPER_DISTRIBUTE_MAX = 5;
/** Close CB/FB after a rush claim must still be a valid roll/throw target. */
const OUTLET_MIN_DIST = 6;
const OUTLET_MAX_DIST = 46;

export type KeeperDistAction =
  | { action: "wait" }
  | { action: "pass"; target: Player; delivery: "throw" | "roll" | "kick" }
  | { action: "punt"; x: number; z: number; targetId?: string };

/** How the keeper should release a claimed ball to an outlet. */
export function keeperPassDelivery(dist: number, pressure: number): "throw" | "roll" | "kick" {
  if (dist < 14 && pressure < 0.42) return "roll";
  if (dist < 26 && pressure < 0.62) return "throw";
  return "kick";
}

export function isDefensiveOutlet(player: Player): boolean {
  if (player.isGK) return false;
  const s = player.slot;
  if (s.includes("CB") || s === "LB" || s === "RB" || s === "LWB" || s === "RWB") return true;
  if (s === "LW" || s === "RW") return true;
  // Holding mids are valid short outlets when the back line is closed.
  if (s.includes("DM") || (s.includes("CM") && !s.includes("CAM") && !s.includes("AM"))) return true;
  return false;
}

export function keeperRestartReady(teammates: Player[], gk: Player): boolean {
  const outfield = teammates.filter((p) => p.id !== gk.id && !p.isGK);
  if (!outfield.length) return true;
  const defs = outfield.filter(isDefensiveOutlet);
  const pool = defs.length >= 2 ? defs : outfield;
  let near = 0;
  for (const p of pool) {
    if (Math.hypot(p.x - p.anchorX, p.z - p.anchorZ) <= 5.5) near += 1;
  }
  const need = Math.min(pool.length, Math.max(1, Math.ceil(pool.length * 0.55)));
  return near >= need;
}

function crowding(player: Player, teammates: Player[]): number {
  let n = 0;
  for (const mate of teammates) {
    if (mate.id === player.id || mate.isGK) continue;
    if (player.distTo(mate.x, mate.z) < 7) n += 1;
  }
  return n;
}

export function chooseKeeperOutlet(gk: Player, teammates: Player[], opponents: Player[], skipIds: string[] = []): Player | null {
  const fwd = gk.attackSign;
  const skip = new Set(skipIds);
  const scoreOutlet = (mate: Player, soft: boolean): number | null => {
    const dx = mate.x - gk.x;
    const dz = mate.z - gk.z;
    const dist = Math.hypot(dx, dz);
    if (dist < OUTLET_MIN_DIST || dist > OUTLET_MAX_DIST) return null;
    const forward = dx * fwd;
    // Allow slightly deeper square outlets to full-backs; never recycle into the six.
    if (forward < (isFullBackOutlet(mate) ? 3.5 : soft ? 4 : 6)) return null;
    const lane = passingLaneQuality(gk, mate.x, mate.z, opponents);
    if (lane < (soft ? 0.16 : 0.28)) return null;
    let marked = 12;
    for (const op of opponents) {
      if (op.isGK) continue;
      marked = Math.min(marked, mate.distTo(op.x, op.z));
    }
    if (marked < (soft ? 2.05 : 2.8)) return null;
    const crowd = crowding(mate, teammates);
    if (!soft && crowd >= 2 && !isFullBackOutlet(mate)) return null;
    if (crowd >= 3) return null;
    // Prefer FBs, but not when they hug the touchline — those releases go out constantly.
    const tooWide = Math.abs(mate.z) > HALF_WIDTH - TOUCHLINE_SAFE_MARGIN - 1;
    const role =
      isFullBackOutlet(mate) ? (tooWide ? 0.18 : 0.7)
      : mate.slot.includes("CB") ? 0.28
      : mate.slot.includes("DM") || mate.slot.includes("CM") ? 0.22
      : 0.12;
    const wideLane = Math.abs(mate.z) > 10 && Math.abs(mate.z) < HALF_WIDTH - 10 ? 0.18 : -0.12;
    const touchlineRisk = Math.max(0, Math.abs(mate.z) - (HALF_WIDTH - 8)) * 0.45;
    return marked * 0.62 + lane * 1.15 + role + wideLane - crowd * 0.55 + clamp(dist / 28, 0, 1) * 0.12 - touchlineRisk;
  };

  let best: Player | null = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate.id === gk.id || !isDefensiveOutlet(mate) || skip.has(mate.id)) continue;
    const score = scoreOutlet(mate, false);
    if (score == null || score <= bestScore) continue;
    bestScore = score;
    best = mate;
  }
  if (best) return best;

  // Soft fallback: still aim at a free teammate rather than an empty punt.
  // Prefer nearer outlets so distribution stays a throw/roll (short), not a hopeful kick.
  for (const mate of teammates) {
    if (mate.id === gk.id || mate.isGK || skip.has(mate.id)) continue;
    const dist = gk.distTo(mate.x, mate.z);
    if (dist > 32) continue;
    const score = scoreOutlet(mate, true);
    if (score == null) continue;
    const nearBonus = clamp((32 - dist) / 32, 0, 1) * 0.35;
    const total = score + nearBonus;
    if (total <= bestScore) continue;
    bestScore = total;
    best = mate;
  }
  return best;
}

/** Aim at the outlet's feet, pulled inbound so wide FB throws/kicks stay on the pitch. */
export function keeperOutletAimPoint(target: Player): { x: number; z: number } {
  // Soft inbound nudge only — a large ahead lead made FBs run past underhit rolls/throws
  // and "leave" the ball for the first attacker onto it.
  const inbound = clampInboundZ(target.z, TOUCHLINE_SAFE_MARGIN + 2.2);
  const towardMiddle = inbound * 0.88;
  return {
    x: target.x + target.attackSign * 0.55,
    z: towardMiddle,
  };
}

/**
 * Hand release impulse that actually reaches the outlet under stepBall friction.
 * Old fixed caps (roll≤14 / throw≤19) died ~8–12 m short of typical CB/FB outlets.
 */
export function keeperHandReleaseVector(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  delivery: "roll" | "throw",
  releaseSkill = 0.7,
): { vx: number; vz: number; vy: number } {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const dist = Math.max(1, Math.hypot(dx, dz));
  const kickBonus = 1 + clamp(releaseSkill, 0, 1) * 0.08;
  if (delivery === "roll") {
    const t = passFlightTime(dist, "short");
    const vy = 0.42;
    const mag = solvePassGroundSpeed(dist, vy, "short", t) * kickBonus;
    return { vx: (dx / dist) * mag, vz: (dz / dist) * mag, vy };
  }
  // Side-arm throw: mid loft, calibrated to land near the outlet.
  const kick = passKickVector(fromX, fromZ, toX, toZ, "through");
  const vy = clamp(kick.vy * 0.72, 2.4, 5.2);
  const t = passFlightTime(dist, "through");
  const mag = solvePassGroundSpeed(dist, vy, "through", t) * kickBonus;
  return { vx: (dx / dist) * mag, vz: (dz / dist) * mag, vy };
}

/**
 * Safer long clearance: prefer the freest teammate upfield so the kick is contested,
 * not dumped into empty space for the opposition. Fallback is a wide channel.
 * Real hands-punts typically land ~35–50 m upfield (rarely past halfway from the six).
 */
export function keeperPuntAim(
  gk: Player,
  teammates: Player[],
  rng: () => number,
  opponents: Player[] = [],
): { x: number; z: number; targetId?: string } {
  const fwd = gk.attackSign;
  let best: Player | null = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate.id === gk.id || mate.isGK) continue;
    const dx = mate.x - gk.x;
    const dist = Math.hypot(dx, mate.z - gk.z);
    const forward = dx * fwd;
    if (forward < 16 || dist < 22 || dist > 58) continue;
    let marked = 14;
    for (const op of opponents) {
      if (op.isGK) continue;
      marked = Math.min(marked, mate.distTo(op.x, op.z));
    }
    const lane = opponents.length ? passingLaneQuality(gk, mate.x, mate.z, opponents) : 0.7;
    const role =
      isStrikerOutlet(mate) ? 0.55
      : isFullBackOutlet(mate) ? 0.35
      : mate.slot.includes("CM") || mate.slot.includes("AM") ? 0.4
      : 0.2;
    const score = marked * 0.55 + lane * 0.9 + role + clamp(forward / 40, 0, 1) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  if (best) {
    // Long punt landing — do not reuse short-outlet feet aim (under-aimed / pulled inside).
    const depth = clamp((best.x - gk.x) * fwd, 32, 50);
    return {
      x: clamp(gk.x + fwd * depth, -HALF_LENGTH + 14, HALF_LENGTH - 14),
      z: clampInboundZ(best.z * 0.72 + (rng() - 0.5) * 4, 8),
      targetId: best.id,
    };
  }
  const fb = teammates.find((p) => isFullBackOutlet(p) && p.id !== gk.id);
  const wideZ = fb
    ? Math.sign(fb.z || 1) * Math.min(18, Math.max(12, Math.abs(fb.z) * 0.55))
    : rng() > 0.5
      ? 16
      : -16;
  const depth = 38 + rng() * 12; // 38–50 m
  return {
    x: clamp(gk.x + fwd * depth, -HALF_LENGTH + 14, HALF_LENGTH - 14),
    z: clampInboundZ(wideZ + (rng() - 0.5) * 5, 8),
  };
}

export function isStrikerOutlet(player: Player): boolean {
  if (player.isGK) return false;
  const s = player.slot;
  return player.position === "ST" || s.includes("ST") || s.includes("CF");
}

/** Realistic long goal-kick / punt carry from the six-yard line (~40–55 m). */
export const GOAL_KICK_LONG_MAX_M = 55;
export const GOAL_KICK_LONG_TYPICAL_M = 48;

/**
 * Dead-ball goal-kick aim: long services target strikers / the halfway channel;
 * short ones keep the FB/CB outlet nudge so the ball stays on the pitch.
 * Long aims are capped to real kick lengths so the ball does not sail into the final third.
 */
export function goalKickAimPoint(
  gk: Player,
  target: Player | null,
  wantLong: boolean,
  intentZ = 0,
): { x: number; z: number } {
  const fwd = gk.attackSign;
  if (wantLong && target) {
    const dx = target.x - gk.x + fwd;
    const dz = clampInboundZ(target.z + intentZ * 3, 5) - gk.z;
    const scale = Math.min(1, GOAL_KICK_LONG_MAX_M / Math.max(1,Math.hypot(dx,dz)));
    return { x: gk.x + dx * scale, z: gk.z + dz * scale };
  }
  if (target) return keeperOutletAimPoint(target);
  if (wantLong) {
    const depth = GOAL_KICK_LONG_TYPICAL_M + Math.abs(intentZ) * 2; // ~48–50 m
    return {
      x: clamp(gk.x + fwd * Math.min(depth, GOAL_KICK_LONG_MAX_M), -HALF_LENGTH + 12, HALF_LENGTH - 12),
      z: clampInboundZ(intentZ * 16 + (Math.sign(intentZ || 1) || 1) * 6, 8),
    };
  }
  return {
    x: clamp(gk.x + fwd * 22, -HALF_LENGTH + 14, HALF_LENGTH - 14),
    z: clampInboundZ(intentZ * 14, 8),
  };
}

/** Find the release speed for a high, dropping goal kick. Solve to the
 * first bounce, using the pitch conditions rather than the eventual roll. */
export function longGoalKick(fromX:number, fromZ:number, toX:number, toZ:number, friction=1, wind=0,
  puntSkill?:number) {
  const dx=toX-fromX, dz=toZ-fromZ;
  const distance=Math.max(1,Math.hypot(dx,dz));
  // A punt starts above the turf and travels flatter than a dead-ball kick.
  // Solve the actual first bounce instead of clipping the loft after solving.
  const vy=puntSkill==null ? clamp(10 + distance*.14,13,17.8)
    : clamp(6.4+distance*.17-1.5*puntSkill,6,15);
  const ball = { x:fromX,y:puntSkill==null ? BALL_RADIUS : .28,z:fromZ,vx:0,vy,vz:0,
    spinX:Math.min(.85,vy/10),spinY:0 };
  let speed=solvePassGroundSpeed(distance,vy,"long",2.4);
  let angle=Math.atan2(dz,dx);
  for(let i=0;i<5;i++) {
    ball.vx=speed*Math.cos(angle);
    ball.vz=speed*Math.sin(angle);
    const flight=motionCopy(ball);
    for(let frame=0;frame<210;frame++) {
      stepBall(flight,1/60,friction,wind);
      if (flight.y<=BALL_RADIUS) break;
    }
    const x=flight.x-fromX, z=flight.z-fromZ;
    if (Math.hypot(dx-x,dz-z)<.22) break;
    speed=clamp(speed+(distance-Math.hypot(x,z))*.8,10,42);
    angle+=Math.atan2(x*dz-z*dx,x*dx+z*dz);
  }
  return { vx:ball.vx, vy, vz:ball.vz, spinX:ball.spinX, spinY:ball.spinY };
}

/** Prefer an available aerial outlet with support for the second ball. */
export function chooseGoalKickLongTarget(
  gk: Player,
  teammates: Player[],
  intentX = gk.attackSign,
  intentZ = 0,
  opponents: Player[] = [],
): Player | null {
  const useStick = Math.hypot(intentX, intentZ) > 0.18;
  const intent = useStick
    ? { x: intentX / (Math.hypot(intentX, intentZ) || 1), z: intentZ / (Math.hypot(intentX, intentZ) || 1) }
    : { x: gk.attackSign, z: 0 };
  let best: Player | null = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate.id === gk.id || mate.isGK || mate.sentOff || mate.sliding || mate.slideRecoverTimer > 0) continue;
    const dx = mate.x - gk.x;
    const dz = mate.z - gk.z;
    const dist = Math.hypot(dx, dz);
    const forward = dx * gk.attackSign;
    if (dist < 26 || forward < 18) continue;
    // Prefer outlets inside a real long-kick window — do not chase ultra-deep STs.
    if (dist > GOAL_KICK_LONG_MAX_M + 8) continue;
    const dirLen = dist || 1;
    const align = (intent.x * (dx / dirLen) + intent.z * (dz / dirLen) + 1) / 2;
    if (useStick && align < 0.22) continue;
    const st = isStrikerOutlet(mate) ? 1.35 : mate.slot.includes("AM") || mate.slot.includes("CF") ? 0.55 : 0.1;
    const rangeFit = 1 - clamp(Math.abs(dist - GOAL_KICK_LONG_TYPICAL_M) / 28, 0, 0.55);
    const aim = goalKickAimPoint(gk,mate,true,intentZ);
    const gap = mate.distTo(aim.x,aim.z);
    let space = 8;
    for (const op of opponents) {
      if (!op.sentOff) space = Math.min(space,op.distTo(aim.x,aim.z));
    }
    const support = teammates.some(p => p!==mate && !p.isGK && !p.sentOff && p.distTo(aim.x,aim.z)<12);
    const aerial = ((mate.attrs.heading ?? 50) + (mate.attrs.jumping ?? 50) + mate.attrs.strength)/300;
    const score = forward*.016 + st*.55 + align*(Math.abs(intentZ)>.2 ? 3 : .7) + rangeFit
      + space*.39 - gap*.34 + aerial*.85 + (support ? .5 : 0);

    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

export function decideKeeperDistribution(opts: {
  gk: Player;
  teammates: Player[];
  opponents: Player[];
  possessionTime: number;
  pressure: number;
  skipIds?: string[];
  rng?: () => number;
}): KeeperDistAction {
  const { gk, teammates, opponents, possessionTime, pressure, skipIds } = opts;
  const min = pressure > 0.55 ? KEEPER_DISTRIBUTE_MIN * 0.42 : KEEPER_DISTRIBUTE_MIN;
  const ready = keeperRestartReady(teammates, gk);
  const outlet = chooseKeeperOutlet(gk, teammates, opponents, skipIds);
  const rng = opts.rng ?? Math.random;
  // Prefer a short/build-up pass. Punt only under heavy pressure or when forced by the clock.
  const puntChance = clamp(0.05 + pressure * 0.18 + (outlet ? 0 : 0.28), 0.05, 0.48);
  const wantPunt = rng() < puntChance;
  const puntAim = keeperPuntAim(gk, teammates, rng, opponents);
  const punt = { action: "punt" as const, x: puntAim.x, z: puntAim.z, targetId: puntAim.targetId };

  if (possessionTime < min) return { action: "wait" };
  if (!ready && possessionTime < KEEPER_DISTRIBUTE_MAX) return { action: "wait" };

  // Always take an open outlet when available unless the clock forces a clearance.
  if (outlet && !(possessionTime >= KEEPER_DISTRIBUTE_MAX && wantPunt && pressure > 0.5)) {
    if (!wantPunt || possessionTime < KEEPER_DISTRIBUTE_MAX) {
      const dist = gk.distTo(outlet.x, outlet.z);
      return { action: "pass", target: outlet, delivery: keeperPassDelivery(dist, pressure) };
    }
  }
  if (possessionTime >= KEEPER_DISTRIBUTE_MAX) {
    if (outlet) {
      const dist = gk.distTo(outlet.x, outlet.z);
      return { action: "pass", target: outlet, delivery: keeperPassDelivery(dist, pressure) };
    }
    return punt;
  }
  if (outlet) {
    const dist = gk.distTo(outlet.x, outlet.z);
    return { action: "pass", target: outlet, delivery: keeperPassDelivery(dist, pressure) };
  }
  if (possessionTime >= min + 0.55 && wantPunt) return punt;
  if (possessionTime >= min + 1.1) return punt;
  return { action: "wait" };
}

export function parryBall(gk: Player, ball: Ball, reach = 1.5, punch = false, opponents: readonly Player[] = []): void {
  const incomingVy=ball.vy;
  const incomingVz=ball.vz;
  gk.saveHeight = ball.y;
  const speed = Math.max(8, Math.hypot(ball.vx, ball.vz));
  const away = gk.attackSign;
  const reflexes = (gk.attrs.gkReflexes ?? gk.attrs.composure) / 100;
  // Parry wide of the goal, not straight into the corridor of the pitch.
  let side = Math.abs(ball.z) > 1.2 ? Math.sign(ball.z)
    : Math.abs(ball.z - gk.z) > .25 ? Math.sign(ball.z - gk.z)
    : Math.abs(ball.vz) > .6 ? Math.sign(ball.vz) : Math.random() > .5 ? 1 : -1;
  // Only a square, controllable save gives the keeper a choice of palm.
  // Compare the likely follow-up lanes, including runners already moving in.
  if (punch || (Math.abs(ball.z-gk.z) < .45 && Math.abs(ball.z) < 1.2 &&
      Math.abs(ball.vz) < 3 && speed < 19 + 12*reflexes)) {
    const laneRisk = (direction: number) => {
      let risk = 0;
      for (const p of opponents) {
        if (p.sentOff || p.isGK) continue;
        const dx = p.x + .35*p.vx - (ball.x + away*3);
        const dz = p.z + .35*p.vz - (ball.z + direction*4);
        risk += Math.max(0, 6 - Math.hypot(dx,dz));
        // A runner can cut out the clearance before the landing point.
        const along=clamp(((p.x-ball.x)*away*3+(p.z-ball.z)*direction*4)/25,0,1);
        const near=Math.hypot(p.x+.35*along*p.vx-ball.x-away*3*along,
          p.z+.35*along*p.vz-ball.z-direction*4*along);
        risk+=Math.max(0,2.2-near)*reflexes;
      }
      return risk;
    };
    if (laneRisk(side) > laneRisk(-side) + 1) side *= -1;
  }
  // A square palm reverses a drive. At full extension the fingertips
  // redirect it across the face of the glove, retaining inward momentum.
  const inward = -ball.vx * away;
  const high = Math.max(0, ball.y - 1.5*clamp(gk.appearance.heightScale,.9,1.12));
  const extension = Math.hypot(ball.z - gk.z, high) / Math.max(.6, reach);
  const glance = punch ? 0 : clamp((extension - .42) / .52, 0, 1)
    * clamp((inward - 5) / 9, 0, 1);
  const block = speed * (.28 + Math.random() * .18);
  ball.vx = away * (block * (1 - glance) - inward * .42 * glance);
  ball.vz = side * (6.5 + speed * 0.22) + (Math.random() - 0.5) * 2.2;
  ball.vy = 1.35 + Math.min(3.2, speed * 0.07);
  const tipUp = glance * clamp(high / .8, 0, 1);
  ball.vy += tipUp * speed * .23;
  ball.vz *= 1 - tipUp * .55;
  // At the edge of a dive the fingers brush the ball rather than stopping
  // it dead. Retain the incoming direction on glancing, waist-high shots.
  const brush=glance*clamp((extension-.68)/.26,0,1)*clamp((inward-12)/6,0,1)*(1-tipUp);
  ball.vx+=(-away*inward-ball.vx)*.65*brush;
  // A keeper covering the post can use the outside hand to push wider.
  const outside=clamp((Math.abs(gk.z)-.6)/.95,0,1)*clamp(side*gk.diveDirZ,0,1);
  ball.vz+=(incomingVz-ball.vz)*(.58-.46*outside)*brush;
  ball.vy+=(incomingVy-ball.vy)*.52*brush;
  // A dipping drive or a last-moment skip can kick up off the wrists.
  // A balanced keeper angles the rebound down and outside the post.
  const awkward=clamp(Math.max((-incomingVy-3)/5,1-ball.bounceAge/.14),0,1);
  const handling = (gk.attrs.gkHandling ?? gk.attrs.composure)/100;
  if (!punch && inward>12 && ball.y<1.15 && awkward>0 && glance<.65) {
    const palm=handling*reflexes*clamp(1-Math.abs(gk.vz)/6,0,1);
    const contact=awkward*(1-glance);
    ball.vy+=contact*(1.2-3.1*palm);
    ball.vz*=1+contact*(.26*palm-.12);
    ball.spinX*=.25;
  }
  // A planted keeper can absorb a low, square drive when nobody is
  // following in. Hard, stretched or pressured saves still go wide.
  const square=Math.abs((ball.x-gk.x)*incomingVz+(ball.z-gk.z)*away*inward)/speed;
  const secure=handling*reflexes*clamp(1-Math.abs(gk.vz)/4,0,1);
  // On a firm palm with a runner arriving, steer outside the post
  // and keep the rebound down. Preserve fingertip and high tips.
  if (!punch && inward>8 && glance<.45 && ball.y<1.6 && side*ball.z>=0 &&
      opponents.some(p=>!p.sentOff && !p.isGK &&
        Math.hypot(p.x+.35*p.vx-ball.x,p.z+.35*p.vz-ball.z)<6)) {
    const steer=handling*reflexes*(1-glance)*(1-.65*awkward);
    const angle=Math.atan2(Math.abs(ball.vz),Math.abs(ball.vx));
    const wide=angle+steer*(Math.PI/2-angle)*.65;
    const pace=Math.hypot(ball.vx,ball.vz);
    ball.vx=Math.sign(ball.vx)*pace*Math.cos(wide);
    ball.vz=side*pace*Math.sin(wide);
    ball.vy*=1-.55*steer;
  }
  if (!punch && !gk.keeperGrounded && ball.y < 1.1+.32*secure && Math.abs(ball.z-gk.z)<.5 &&
      square<.35+.18*secure && inward>0 && Math.abs(incomingVy)<5 && ball.bounceAge>.09 &&
      speed < 13+handling*7+2.5*secure && gk.distTo(ball.x,ball.z)<.9+.35*secure &&
      !opponents.some(p=>!p.sentOff && !p.isGK &&
        Math.hypot(p.x+.3*p.vx-ball.x,p.z+.3*p.vz-ball.z)<5)) {
    ball.vx = away*speed*(.2-.1*handling);
    ball.vz = side*.85;
    ball.vy = .35;
  }
  // Fold both wrists on a save close to the diving shoulder. A follow-up
  // runner or a stretched glove calls for the full clearance instead.
  if (!punch && gk.diveTimer>0 && !gk.smothering && inward>0 &&
      (ball.z-gk.z)*gk.diveDirZ>=-.12 && Math.abs(ball.z-gk.z)<.82 &&
      square<.65+.38*handling && ball.y<1.65 && Math.abs(incomingVy)<4 &&
      ball.bounceAge>.13 && speed<16+7*handling && gloveExtension(gk)>.55 &&
      !opponents.some(p=>!p.isGK && !p.sentOff &&
        Math.hypot(p.x+.4*p.vx-ball.x,p.z+.4*p.vz-ball.z)<3.8)) {
    ball.vx=away*(1.6-handling);
    ball.vz=gk.diveDirZ*(1.7-.85*handling);
    ball.vy=-1.6;
  }
  ball.ownerId = null;
  ball.lastTouchId = gk.id;
  ball.lastTouchSide = gk.side;
  gk.saveAction="palm";
  gk.kickDuration=0;
  if (punch) {
    const offset=ball.z-gk.z;
    const both=Math.abs(offset)<.62 && ball.y<2.45;
    gk.saveAction=both ? "doublePunch" : "punch";
    gk.saveSide=-away*Math.sign(offset || side);
    const force=(8+6*gk.attrs.strength/100+2*reflexes)*(both ? 1 : .82);
    ball.vx=away*force;
    ball.vz=side*force*(both ? .52 : .84);
    ball.vy=3.5+1.65*reflexes;
    ball.spinX=.38;
  }
  ball.parriedBy = punch ? null : gk.id;
  // A second strike by the same attacker still needs a fresh read.
  gk.shotStance=undefined;
  gk.keeperReadTime=0;
  gk.keeperReset = 1.55;
  ball.spinY *= .23;
  // Better reflexes recover faster for a second save on the rebound.
  gk.kickTimer = clamp(0.48 - reflexes * 0.28, 0.14, 0.48);
  gk.handRelease = false;
  if (!punch && !gk.keeperGrounded && (Math.abs(ball.z-gk.z) > .5 || ball.y > 1.85)) startDive(gk, side, DIVE_DURATION_FULL * (0.78 + (1 - reflexes) * 0.2));
}

// Try to get a limb behind a close drive even when there is no time to
// launch. Sample the flight at the keeper plane so a hard drive cannot
// skip the grounded keeper between simulation frames.
function reflexBlock(gk:Player, ball:Ball, dt:number, reflexes:number, opponents?:readonly Player[]) {
  const sign=gk.attackSign;
  const depth=(ball.x-gk.x)*sign;
  const inward=-ball.vx*sign;
  if (depth<-.25 || depth>inward*.13+.24 || ball.lastTouchId===gk.id ||
      !inPenaltyArea(gk.x,gk.z,gk.side,sign!==(gk.side==="home" ? 1 : -1))) return false;
  const time=Math.max(0,depth/inward);
  const offset=ball.z+ball.vz*time-gk.z;
  const height=Math.max(BALL_RADIUS,ball.y+time*(ball.vy-.5*BALL_GRAVITY*time));
  const upright=keeperUpright(gk);
  const reach=.44+1.29*upright+.28*reflexes;
  // The extended glove has a head start. The other hand must come off
  // the turf and cross the body before it can cover the opposite side.
  let width=.45+.32*(1-upright)+.24*reflexes;
  if (gk.getUpTimer>0) {
    const skill=recoverySkill(gk);
    const side=Math.sign(offset);
    const support=side*gk.diveDirZ*(1-upright);
    const read=clamp((gk.keeperReadTime-.12+.09*skill)/.13,0,1);
    width+=.19*support+.23*side*gk.recoveryLean+.34*skill*read;
  }
  const gap=Math.hypot(offset,Math.max(0,height-reach));
  if (gap>width+.65 || height>reach+1.05) return false;
  gk.reflexBlock={remaining:.27,side:-sign*Math.sign(offset || ball.vz || gk.diveDirZ || 1),height};
  if (depth>Math.max(.22,inward*dt) || gap>width || height>reach) return false;
  // Leave ordinary catches, foot saves and full dives to the main save model.
  if (gk.claimJump || (!gk.getUpTimer && depth<=.83)) return false;
  if (depth>.22) {
    ball.x=gk.x+sign*.22;
    ball.z=gk.z+offset;
    ball.y=height;
  }
  parryBall(gk,ball,width,false,opponents);
  return true;
}

export function updateGoalkeeper(
  gk: Player,
  ball: Ball,
  dt: number,
  reactionMul = 1,
  opts?: KeeperTargetOpts,
): "hold" | "parry" | "clear" | null {
  const delivery=!!(opts?.corner || opts?.cross) && !ball.ownerId && !opts.incomingShot &&
    !opts.holdLine && !opts.setPieceHold && !gk.keeperGrounded && !gk.hasBall;
  gk.crossReadAge=delivery ? gk.crossReadAge+dt : 0;
  advanceClaimJump(gk,dt);
  const pass=opts?.sweepPass;
  if (!pass || ball.ownerId || gk.hasBall || gk.keeperGrounded || opts?.incomingShot ||
      opts?.manualCharge || opts?.steering || opts?.holdLine || opts?.setPieceHold) gk.sweepRead=undefined;
  else if (gk.sweepRead?.runnerId===pass.runnerId) gk.sweepRead.age+=dt;
  else gk.sweepRead={runnerId:pass.runnerId,age:dt,committed:false};
  if (!gk.keeperGrounded) gk.keeperReset = Math.max(0,gk.keeperReset-dt);
  const tracking = !!opts?.incomingShot && !ball.ownerId && ball.vx * gk.attackSign < -4;
  // A defensive nick is not a deliberate back-pass or a change of carrier.
  const playSide=ball.beforeDeflection ? ball.beforeDeflection.side : ball.lastTouchSide;
  const carrier=ball.ownerId && playSide!==gk.side
    ? opts?.opponents?.find(p=>p.id===ball.ownerId) : undefined;
  const prep=gk.keeperPreparation;
  const releaseReady=tracking && prep?.attacker===ball.lastTouchId ? prep.ready : 0;
  const canPrepare=carrier && !carrier.skillMove && !gk.keeperGrounded && !gk.claimJump &&
    !opts?.manualCharge && !opts?.steering && !opts?.holdLine && !opts?.setPieceHold &&
    !opts?.incomingShot && gk.distTo(ball.x,ball.z)<30 && (ball.x-gk.x)*gk.attackSign>.5;
  if (!canPrepare) gk.keeperPreparation=undefined;
  gk.keeperLoad=0;
  if (!tracking || (gk.shotStance && gk.shotStance.shooter!==ball.lastTouchId)) {
    gk.shotStance=undefined;
    gk.keeperReadTime=0;
  }
  if (tracking) gk.keeperReadTime+=dt;
  if (gk.keeperGrounded || gk.hasBall || ball.ownerId===gk.id) {
    gk.keeperSet=gk.keeperSpread=0;
  }
  if (gk.hasBall || ball.ownerId === gk.id) {
    gk.keeperAlert = 0;
    gk.keeperReset = 0;
    return null;
  }
  const reflexesPre = (gk.attrs.gkReflexes ?? gk.attrs.composure) / 100;
  const diving = (gk.attrs.gkDiving ?? gk.attrs.jumping ?? 62) / 100;
  const drive=!ball.ownerId && ball.vx*gk.attackSign < -.5 && (opts?.incomingShot ||
    (!opts?.cross && !opts?.corner && playSide!==gk.side && ball.vx*gk.attackSign < -8));
  if (drive && reflexBlock(gk,ball,dt,reflexesPre,opts?.opponents)) return "parry";
  // Read a follow-up during the rise. Only the shot launch below may
  // interrupt recovery, never ordinary movement or a standing catch.
  const rising=gk.getUpTimer>0;
  const secondShot=tracking && gk.keeperReset>0 && ball.lastTouchId!==gk.id;
  if (rising && !secondShot) {
    const up = 1-gk.getUpTimer/gk.getUpDuration;
    const skill=recoverySkill(gk);
    const handling=(gk.attrs.gkHandling??gk.attrs.composure)/100;
    const side=Math.sign(ball.z-gk.z);
    const support=side*(gk.diveDirZ*(1-up)+gk.recoveryLean);
    const reach=.51+.23*handling+.17*skill+.19*support;
    if (up < .49-.32*skill || ball.ownerId || gk.kickTimer > 0 || ball.y > .38+.34*up ||
        (ball.x-gk.x)*gk.attackSign<-.12 || gk.distTo(ball.x,ball.z)>reach ||
        Math.hypot(ball.vx,ball.vy,ball.vz) > 3.2+3.4*handling ||
        !inPenaltyArea(ball.x,ball.z,gk.side,gk.attackSign !== (gk.side === "home" ? 1 : -1))) return null;
    ball.ownerId = ball.lastTouchId = gk.id;
    ball.lastTouchSide = gk.side;
    ball.parriedBy = null;
    gk.keeperReset=0;
    ball.vx = ball.vy = ball.vz = 0;
    return "hold";
  }
  // A save locks out a second touch, but the keeper can still take recovery
  // steps. Retain the separate release lockout on throws and punts.
  const ownSpill=ball.parriedBy===gk.id && ball.lastTouchId===gk.id && !ball.ownerId;
  const handsBusy = ball.lastTouchId === gk.id && (gk.kickTimer > 0 || gk.diveTimer > 0);
  // The handling lockout is checked at contact, independently of footwork.

  const feet = keeperFootwork(gk,ball,tracking);
  if (!gk.keeperGrounded) gk.divePush = feet.push;
  gk.keeperAlert += (feet.alert-gk.keeperAlert)*(1-Math.exp(-dt*(6+8*feet.positioning)));
  const aim = goalkeeperTarget(gk, ball, reactionMul, opts);
  if (delivery && aim.claimTime!=null && aim.claimHeight!=null && !gk.claimJump &&
      !handsBusy && !opts?.steering && gk.distTo(aim.x,aim.z)<1.1+gk.speed*aim.claimTime) {
    startClaimJump(gk,aim.claimHeight,aim.claimTime,aim.x,aim.z);
  }
  if (gk.sweepRead) gk.sweepRead.committed=!!aim.intercept;
  // Check forward momentum without abandoning the lateral angle or
  // delaying a retreat. A heavy touch immediately reopens the rush.
  if (canPrepare && carrier && !aim.intercept) {
    const ready=prepareForFinish(gk,ball,carrier,dt);
    const advance=(aim.x-gk.x)*gk.attackSign;
    if (ready>.15 && advance>0) {
      const check=clamp((ready-.15)/.55,0,1);
      aim.x-=gk.attackSign*advance*check;
      const depth=(aim.x-gk.ownGoalX())*gk.attackSign;
      const stand=keeperAngleStand(ball.x,ball.z,gk.ownGoalX(),gk.attackSign,depth);
      aim.z+=(stand.z-aim.z)*check;
      if (check>.5) aim.rush=false;
    }
  }
  const gap=gk.distTo(aim.x,aim.z);
  // A rush to cut the angle is finished once the keeper reaches cover.
  // Keep chasing a loose ball and honour explicit charge commands.
  const holdPlant = !!opts?.holdLine || !!opts?.setPieceHold;
  const covering=!!ball.ownerId && playSide!==gk.side && !opts?.manualCharge;
  if (covering && gap<1.25 && !aim.intercept) aim.rush=false;
  // Lower the hips and spread the arms when the attacker is within a
  // stride of shooting. Keep that shape briefly as the ball is struck.
  const spread=covering && opts?.exposed && !aim.rush && !gk.keeperGrounded && !holdPlant
    ? clamp((4.8+.45*gk.style.keeperSpring-gk.distTo(ball.x,ball.z))/2.5,0,1)*(1-feet.strain) : 0;
  gk.keeperSpread+=(spread-gk.keeperSpread)*(1-Math.exp(-dt*(tracking ? 5 : 8+7*reflexesPre)));
  if (!tracking) {
    const square=!aim.rush && !gk.keeperGrounded && !gk.claimJump && playSide!==gk.side
      ? feet.alert*clamp(1-gap/1.45,0,1)*clamp(1-gk.speed/3,0,1)*(1-feet.strain) : 0;
    const rate=square>gk.keeperSet ? 4+5*feet.positioning+3*feet.balance : 18;
    gk.keeperSet+=(square-gk.keeperSet)*(1-Math.exp(-dt*rate));
  }
  if (tracking && !gk.diveTimer && !gk.claimJump) {
    const initial=gk.shotStance??={vz:gk.vz,turn:feet.turn,strain:feet.strain,
      set:gk.keeperSet,ready:releaseReady*(1-feet.strain),shooter:ball.lastTouchId,
      screen:sightDelay(gk,ball,opts?.defenders,opts?.opponents)};
    // Delay directional commitment. A close drive can still hit a planted keeper.
    const reactions = (gk.attrs.reactions ?? gk.attrs.composure)/100;
    // A forward stride must brake before a lateral push. A planted
    // keeper already square to the shot retains the usual reaction time.
    const braking=clamp(gk.vx*gk.attackSign/5,0,1)*(.085-.045*feet.agility);
    // A keeper without a release cue must identify the flight first.
    // Preserve the recovery read when already watching a second shot.
    const commitment=clamp((Math.abs(gk.x-gk.ownGoalX())-2)/4,0,1);
    const recognition=secondShot ? 0 : commitment*(.055+.075*(1-feet.positioning)+.04*(1-reactions))*(1-initial.ready);
    // A clear view of the plant helps anticipation, but a screened
    // keeper still needs to pick up the flight after release.
    const anticipation=initial.ready*feet.positioning*reactions*clamp(1-9*initial.screen,0,1);
    const delay = (.27 + recognition + braking - .115 * reflexesPre - .045*reactions + .065*(1-gk.energy.value)
      + initial.screen - .024*initial.ready - .044*anticipation)
      / clamp(reactionMul, .7, 1.4);
    const eta=(gk.x-ball.x)/ball.vx;
    const flight=eta<.85 ? shotFlight(gk,ball,opts?.friction,opts?.windZ) : undefined;
    const t=flight?.contact?.t ?? eta;
    const horizon=clamp(t,0,.7);
    const projectedZ=flight?.contact?.z ?? ball.z+ball.vz*horizon;
    const projectedHeight=flight?.contact?.y ?? ball.y+horizon*(ball.vy-.5*BALL_GRAVITY*horizon);
    gk.saveHeight = Math.max(BALL_RADIUS, projectedHeight);
    const lateral = projectedZ - gk.z;
    // A keeper shuffling across a cutback must plant before pushing back.
    const reverse=keeperPlantDelay(initial.vz,lateral,reflexesPre)*(1.32-.48*feet.agility);
    const plant=reverse+.085*initial.turn+.033*initial.strain-.027*initial.set;
    const read = clamp((gk.keeperReadTime - delay - plant) / .13, 0, 1);
    // Recover depth on a distant shot, then set the feet before contact.
    if (t<.46 || (gk.x-gk.ownGoalX())*gk.attackSign<2.3) aim.x = gk.x;
    aim.rush = false;
    aim.z = clamp(gk.z + lateral * read, -GOAL_WIDTH / 2, GOAL_WIDTH / 2);
    const launch = .17 + .022*gk.style.keeperSpring + .065*reflexesPre + .03*feet.positioning + .03*clamp(Math.abs(lateral)-1,0,1);
    // Aim at the interception point, but judge a diagonal shot at the goal
    // line. An advanced keeper can meet it well outside the posts.
    const goal=flight?.goal;
    const onTarget=!!goal && Math.abs(goal.z)<GOAL_WIDTH/2+BALL_RADIUS && goal.y<GOAL_HEIGHT+BALL_RADIUS;
    const reachableHeight=projectedHeight<Math.max(GOAL_HEIGHT+BALL_RADIUS,(2.25+.3*diving)*clamp(gk.appearance.heightScale,.9,1.12));
    // A chip clearing the set position but dropping under the bar calls
    // for recovery steps, not a sideways dive beneath the ball.
    if (goal && onTarget && (!reachableHeight || t<=0) && read>0 && !holdPlant) {
      aim.x=gk.ownGoalX()+gk.attackSign*.55;
      aim.z=gk.z+(goal.z-gk.z)*read;
    }
    const wide=t>0 && reachableHeight && Math.abs(lateral)>(secondShot ? .78 : .95) &&
      (onTarget || (Math.abs(projectedZ)<GOAL_WIDTH/2+.65 && (!goal || goal.y<GOAL_HEIGHT+.42)));
    if (wide && read>0) {
      // The near leg steps out and loads before driving into the dive.
      gk.keeperLoad=-Math.sign(lateral)*gk.attackSign*clamp(read/.35,0,1)*clamp((launch+.12-t)/.12,0,1);
    }
    // On close drives there may be no time for a full plant. A reflex
    // reach has less propulsion and still needs actual glove contact.
    const reflex=onTarget && t<.095 && gk.keeperReadTime>=.55*delay+.35*Math.max(0,plant);
    // A planted knee can support a shorter second push. Changing sides
    // requires more of the rise and takes longer than continuing the roll.
    const skill=secondShot ? recoverySkill(gk) : 0;
    const reverseSide=lateral*gk.diveDirZ<0;
    const up=rising ? 1-gk.getUpTimer/gk.getUpDuration : 1;
    // A knee already loaded towards the follow-up supports an earlier
    // second push. Keep the cost of reversing the original dive.
    const loaded=rising && !reverseSide ? clamp(gk.recoveryLean*Math.sign(lateral),0,1)*skill : 0;
    const planted=up>=.66-.22*skill+(reverseSide ? .15 : 0)-.1*loaded;
    const reattack=secondShot && gk.keeperReadTime>=delay*(.92-.38*skill)+.5*reverse;
    if (wide && (read>.35 || reflex || reattack) && t<launch &&
        (!rising || (planted && t>.09-.035*loaded && projectedHeight<1.25+up))) {
      const late=clamp((.16-t)/.16,0,1);
      const unprepared=.2*clamp(1-read/.35,0,1);
      gk.divePush=clamp(feet.push+.045*initial.set-.11*late-.85*reverse-unprepared,.5,1.1);
      gk.keeperLoad=0;
      const kneeLaunch=rising ? {
        roll:gk.smothering ? 0 : gk.diveDirZ*gk.attackSign*1.34*(1-keeperUpright(gk)),
        crouch:.28*Math.sin(Math.PI*up),
      } : undefined;
      if (rising) {
        gk.divePush*=.56+.32*up+.12*skill+.06*loaded-(reverseSide ? .1 : 0);
        gk.getUpTimer=gk.recoveryLean=0;
      }
      startDive(gk,lateral,DIVE_DURATION_FULL*(.89+.11*clamp(projectedHeight/2,0,1))*(.7+.3*up));
      gk.kneeLaunch=kneeLaunch;
      gk.vz = Math.sign(lateral)*(2.1 + reflexesPre + 1.55*diving)*gk.divePush;
    }
  }
  if (gk.getUpTimer>0) return null;
  const distTarget = tracking ? gk.distTo(aim.x, aim.z) : gap;
  const endsFlipped = gk.attackSign !== (gk.side === "home" ? 1 : -1);
  const loose = !ball.ownerId;
  const inBoxEarly = inPenaltyArea(ball.x, ball.z, gk.side, endsFlipped);
  // Sprint onto claims and when the angle stand has moved — keepers must shuffle fast.
  const lateralGap = Math.abs(aim.z - gk.z);
  const allowSprint =
    !holdPlant && !aim.setStep &&
    (aim.rush || distTarget > 2.4 || lateralGap > 1.15 || (loose && inBoxEarly && distTarget > 1.4));
  const reactBoost = 1 + reflexesPre * 0.18;
  // After a parry run back across the goal before taking short adjustment steps.
  const recoveringAcrossGoal = gk.keeperReset > 0 && distTarget >= 2.4;
  const shuffle = !aim.rush && !recoveringAcrossGoal && lateralGap > Math.abs(aim.x-gk.x)
    ? feet.shuffle : 1;
  // During shot flight a side-step has a shorter stride than a sprint.
  // Preserve a deliberate rush, manual steering and recovery after a save.
  const lateralStep=tracking && !opts?.steering && !secondShot && !aim.rush &&
    lateralGap>Math.abs(aim.x-gk.x);
  const stepSpeed=lateralStep ? .44+.18*feet.agility+.09*feet.positioning : 1;
  const moveEx = {
    keeperRush:(!!aim.intercept && !!gk.sweepRead) || (aim.claimTime!=null && distTarget>2),
    speedMul: (allowSprint ? 1.14 : 1.06) * reactBoost * shuffle * stepSpeed * (aim.setStep ?? 1),
    accelMul: (allowSprint ? 1.28 : 1.12) * (1 + reflexesPre * 0.22) * shuffle * stepSpeed,
  };
  if (gk.diveTimer > 0) {
    // Preserve the push-off direction even if the ball changes direction.
    gk.vx = 0;
    const drag=Math.exp(-dt*4.6);
    gk.z = clamp(gk.z + gk.vz*(1-drag)/4.6,-HALF_WIDTH+.6,HALF_WIDTH-.6);
    gk.vz *= drag;
  } else if (gk.claimJump) {
    // Preserve take-off momentum. A late change of flight cannot be chased in midair.
    gk.x+=gk.vx*dt;
    gk.z+=gk.vz*dt;
    gk.vx*=Math.exp(-3*dt);
    gk.vz*=Math.exp(-3*dt);
  } else if (opts?.steering && !holdPlant && Math.hypot(opts.steering.x, opts.steering.z) > .1) {
    const { x, z, sprint, grip } = opts.steering;
    movePlayer(gk, dt, x, z, sprint, false, {
      grip, accelMul: 1.2, speedMul: Math.min(1, Math.hypot(x, z)) * (sprint ? 1.35 : 1),
      facingHints: [{ dirX: ball.x - gk.x, dirZ: ball.z - gk.z, priority: 65 }],
    });
  } else if (aim.rush && !aim.intercept && loose && inBoxEarly && !holdPlant && !opts?.corner && !opts?.cross) {
    // Commit onto the ball itself when claiming, not only the cover spot.
    const bx = ball.x + ball.vx * 0.1;
    const bz = ball.z + ball.vz * 0.1;
    movePlayer(gk, dt, bx - gk.x, bz - gk.z, true, false, moveEx);
  } else {
    const brake=covering && !aim.rush && !holdPlant
      ? keeperBrake(gk,aim.x-gk.x,aim.z-gk.z,feet) : 1;
    movePlayer(gk, dt, aim.x - gk.x, aim.z - gk.z, allowSprint, false, {
      ...moveEx,
      // Ease into the set position rather than running past the shooting lane.
      speedMul: moveEx.speedMul * brake * clamp(distTarget * (aim.claimTime!=null ? .68 : tracking || aim.rush ? 1.55 : .82), aim.claimTime!=null ? 0 : .08, 1),
      facingHints:[{dirX:ball.x-gk.x,dirZ:ball.z-gk.z,priority:65}],
    });
  }
  // Face the ball so body shape tracks the play.
  if (!gk.keeperGrounded && Math.hypot(ball.x - gk.x, ball.z - gk.z) > 0.4) {
    // Keep the chest open to the incoming flight at contact.
    const desired = tracking ? Math.atan2(-ball.vx,-ball.vz) : Math.atan2(ball.x - gk.x, ball.z - gk.z);
    const delta = desired - gk.facing;
    const turn = dt*(6 + 3*feet.agility + 2.5*feet.positioning);
    gk.facing += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -turn,turn);
  }

  const handling = (gk.attrs.gkHandling ?? gk.attrs.composure) / 100;
  const reflexes = reflexesPre;
  const speed = Math.hypot(ball.vx, ball.vz);
  // Prediction directs footwork. Only the live ball can reach the gloves.
  if (!inBoxEarly && gk.sweepRead?.committed && loose && !gk.keeperGrounded &&
      gk.kickTimer<=0 && ball.y<=.45 && gk.distTo(ball.x,ball.z)<=1 &&
      (ball.x-gk.x)*gk.attackSign>=-.15) {
    // Outside the handling area clear towards the nearer flank with the boot.
    const side=Math.sign(ball.z || ball.vz || gk.attackSign);
    const power=(gk.attrs.gkKicking ?? gk.attrs.longPassing)/100;
    kickBall(ball,gk.attackSign*(13+9*power),side*(10+4*power),5+3*power);
    ball.lastTouchId=gk.id;
    ball.lastTouchSide=gk.side;
    ball.parriedBy=null;
    gk.kickSwingRight=side*gk.attackSign<0;
    gk.strike(.43,"loft",.95);
    gk.sweepRead=undefined;
    return "clear";
  }
  // A keeper landing on the same side can wrap a loose ball into the chest
  // after the initial contact. Never reach through the body or reset the dive.
  if (ownSpill && inBoxEarly && gk.diveTimer>0 && gk.kickTimer<=0 &&
      gk.diveTimer<.5*gk.diveDuration && ball.y<.48+.34*handling &&
      (ball.x-gk.x)*gk.attackSign>=-.08 && (ball.z-gk.z)*gk.diveDirZ>=-.18 &&
      gk.distTo(ball.x,ball.z)<.72+.58*handling &&
      Math.hypot(speed,ball.vy)<2.2+2.8*handling) {
    gk.smothering=true;
    gk.keeperReset=0;
    gk.saveHeight=ball.y;
    gk.vx=gk.vz=0;
    ball.ownerId=gk.id;
    ball.parriedBy=null;
    ball.vx=ball.vy=ball.vz=0;
    return "hold";
  }
  if (handsBusy || !inBoxEarly) return null;
  const aerial=delivery && ball.y>=1.45 ? crossContact(gk,ball,opts!) : undefined;
  if (aerial==="miss" || aerial==="wait" || (gk.claimJump && ball.y<gk.y+.55)) return null;
  const claimDist = gk.distTo(ball.x, ball.z);
  const inSix = inSixYardArea(ball.x, ball.z, gk.side, endsFlipped);
  const shotThreat =
    !!opts?.incomingShot || (!opts?.corner && !opts?.cross && speed > 8 && Math.sign(ball.vx) === -gk.attackSign);
  const teammateTouch = !!ball.lastTouchId && ball.lastTouchId !== gk.id && playSide === gk.side;
  // Back-passes / teammate releases outside the six: leave them for the feet.
  // Inside the six the keeper may smother a bobble.
  if (teammateTouch && !inSix && !opts?.incomingShot) return null;

  const diveReach = keeperDiveReach(diving, reflexes, opts?.diveReachMul ?? 1);
  // Soft box gather only for truly slow bobbles — mid-pace rolls need a real close / dive.
  const softClaim = loose && Math.hypot(speed,ball.vy) < 6.6;
  const forward = (ball.x - gk.x) * gk.attackSign;
  // A dribble across the keeper is not a loose rebound. The gloves can
  // smother an exposed touch in front but cannot reach back through the body.
  const rounding=!!carrier?.skillMove?.roundSide;
  // A slow finish behind the hips must not be collected through the keeper.
  if ((carrier && forward<-.18) || (loose && forward<-.36 && ball.vx*gk.attackSign<0)) return null;
  let tackle=false;
  if(carrier && !rounding && !opts?.incomingShot) {
    const touch=strikerTouch(gk,ball,carrier);
    // Allow for the time to get down when a touch escapes across the
    // keeper. A ball moving into the body needs no lateral adjustment.
    const drift=Math.sign(ball.z-gk.z)*(ball.vz-gk.vz);
    const escape=clamp(drift,0,6)*(.095-.05*touch.read+.035*feet.strain)
      *clamp(Math.abs(ball.z-gk.z)/.65,0,1);
    const reach=.66+.36*touch.read+.64*touch.exposed-.27*feet.strain+.12*gk.keeperSet-escape;
    if(gk.keeperGrounded || claimDist>reach || (touch.lead<.08 && claimDist>.55)) return null;
    tackle=forward>.12 && ball.y<.65 && touch.exposed>.35;
  }
  if (rounding) {
    const away=(ball.z-gk.z)*(ball.vz-gk.vz);
    const reach=.84+.32*reflexes+.26*diving+.18*feet.positioning
      -.24*feet.strain-.25*clamp(away/5,0,1);
    if (claimDist>reach || gk.keeperGrounded) return null;
  }
  // Follow a blocked shot with a forward gather once the hands are free.
  const rebound = ball.parriedBy===gk.id && ball.lastTouchId===gk.id && gk.keeperReset>0;
  // Meet a controllable through pass low and square. Keep hard, wide or
  // awkward contacts on the existing save/parry path.
  const scoop = gk.sweepRead?.committed && forward>0 && ball.y<.55 &&
    Math.abs(ball.z-gk.z)<.48+.3*handling && feet.turn<.35 &&
    speed<9+7*handling-2*feet.strain;
  const smother = scoop || rounding || tackle || loose && !teammateTouch && !gk.keeperGrounded && ball.y < (rebound ? .72 : .58) &&
    speed < (rebound ? 6 : 10) && forward > (rebound ? .28 : .48) &&
    Math.abs(ball.z - gk.z) < (rebound ? .85+.32*diving : .72) &&
    (rebound || forward > .88 || speed > 2 || (opts?.traffic ?? 0) > 0);
  const gatherRange = (softClaim ? (inSix ? 1.48 : 1.22)
    : speed > 15 ? 1.12 : speed > 11 ? 1.28 : inSix ? 1.52 : 1.32) +
    handling * 0.28 + reflexes * 0.1 + diveReach * (softClaim ? 0.06 : 0.2) +
    (aim.rush && softClaim ? 0.1 : 0);
  // Reaching back against a committed dive is limited by body position.
  const wrongFoot = tracking && gk.diveTimer > 0 && (ball.z - gk.z) * gk.diveDirZ < -.25;
  // Reach grows with the actual dive instead of appearing in one frame.
  const extension = gloveExtension(gk);
  // A committed dive keeps its launch balance. Its own velocity is not a stumble.
  const push = gk.diveTimer > 0 ? gk.divePush : feet.push;
  const strain = gk.diveTimer > 0 ? Math.max(0, 1 - push) : feet.strain;
  // Covering a high corner needs upward reach as well as lateral stretch.
  // A glove cannot cover its full horizontal span while reaching overhead.
  const highReach=clamp((ball.y-1.15)/1.1,0,1)*clamp((speed-10)/9,0,1);
  // At full stretch the moving torso has already covered part of the dive.
  // Leave less time to adjust the hands on fast shots outside the shoulders.
  const lateReach=clamp((speed-14)/5,0,1)*clamp((Math.abs(ball.z-gk.z)-.75)/.65,0,1);
  // The torso and set hands can block a surprise shot. Arm extension
  // needs time after sighting it, especially while closing or reversing.
  const start=gk.shotStance;
  const reaction=tracking && start ? clamp((gk.keeperReadTime-
    (.17-.075*reflexes+start.screen+.045*start.strain-.035*start.ready)/
    clamp(reactionMul,.7,1.4))/.16,0,1) : 1;
  const stretch = wrongFoot ? .06 : tracking
    ? .145+.045*reaction + (.34-.14*highReach-.14*lateReach)*extension*reaction : .48;
  const span=clamp(gk.appearance.heightScale,.9,1.12);
  const catchRange = scoop ? 1.1+.25*handling : smother ? 1.35 + .55 * diving + .2 * reflexes : shotThreat && !softClaim
    ? 0.64 + diveReach * stretch * push * span + handling * 0.12 : gatherRange;
  if (shotThreat && !softClaim && !smother) {
    const depth = (ball.x - gk.x) * gk.attackSign;
    if (depth < -0.36 || depth > 0.83) return null;
    // Once the shoulder lands the gloves can still sweep low, but cannot
    // reach back up to a standing catch height on a delayed strike.
    const landing=gk.diveTimer>0 ? clamp(1-gk.diveTimer/(.36*gk.diveDuration),0,1) : 0;
    // During take-off the hands cannot simultaneously cover ankle height
    // and the top corner. The cost applies outside the torso on firm shots.
    const outside=clamp((Math.abs(ball.z-gk.z)-.35)/.55,0,1);
    const risingDrive=clamp((speed-15)/6,0,1)*outside;
    const high = Math.max(0, ball.y - (1.5-1.15*landing-.32*risingDrive)*span);
    // Depth, height and lateral extension share one span.
    const fast=clamp((speed-11)/8,0,1);
    // The dive already moves the shoulders. Beyond a body block the
    // glove must travel from the loaded hand towards the actual contact.
    const travel=start ? clamp((gk.keeperReadTime-.16-start.screen+
      .06*reflexes+.035*start.ready)/.23,0,1) : 1;
    const lifting=gk.diveTimer>0 ? (1-extension)*outside*clamp((speed-14)/7,0,1)*
      clamp((.36-gk.keeperReadTime)/.12,0,1) : 0;
    const adjusted=span*(.98+.15*reaction-.34*lifting+
      extension*reaction*push*travel*(.22+.23*diving));
    const reach=tracking ? catchRange-fast*Math.max(0,catchRange-adjusted) : catchRange;
    if (Math.hypot(ball.z - gk.z, high, depth) > reach) return null;
  }
  const maxY = softClaim
    ? 1.55 + diving * 0.28
    : 2.85 + diving * 0.35 + handling * 0.2 + reflexes * 0.12;
  if (claimDist > catchRange || ball.y > maxY) return null;
  if (!aerial && (opts?.cross || opts?.corner) && !opts.incomingShot && ball.y>1.55 &&
      Math.hypot(claimDist,ball.y-1.55*span)>1.24+.32*diving) return null;

  const canSmother = loose || playSide !== gk.side || speed > 3.5;
  if (!canSmother && ball.ownerId && ball.ownerId !== gk.id) return null;

  // Dive only on a real stretch / live shot — re-arming every frame looked like constant jumping.
  const lateral = ball.z - gk.z;
  const absLat = Math.abs(lateral);
  const liveShot = !!opts?.incomingShot;
  // A fast low strike within a single lateral step can beat the hands.
  // Deflect with the near boot while the other leg carries the weight.
  if (liveShot && tracking && !gk.keeperGrounded && ball.y<.24+.18*reflexes &&
      speed>14 && forward>-.07 && forward<.78 && absLat>.27 &&
      absLat<(.55+.34*reflexes+.16*feet.agility+.13*gk.keeperSpread)*feet.push && feet.turn<.5) {
    const side=Math.sign(lateral);
    gk.saveAction="foot";
    gk.saveSide=-side*gk.attackSign;
    gk.saveHeight=ball.y;
    gk.shotStance=undefined;
    gk.keeperReadTime=0;
    gk.keeperReset=1.25;
    gk.kickDuration=0;
    gk.kickTimer=.46-.15*reflexes;
    gk.handRelease=false;
    ball.vx=gk.attackSign*(3+speed*.21);
    ball.vz=side*(5+speed*.25);
    ball.vy=.65+speed*.046;
    ball.spinX=ball.spinY=0;
    ball.ownerId=null;
    ball.lastTouchId=ball.parriedBy=gk.id;
    ball.lastTouchSide=gk.side;
    return "parry";
  }
  const hotDrive = shotThreat && speed > 13.5 && absLat > 0.7;
  const wantDive = (liveShot || !(opts?.cross || opts?.corner)) && !smother && !gk.keeperGrounded && absLat > 0.5 && (liveShot || hotDrive) && !softClaim;
  if (wantDive) {
    gk.vz = Math.sign(lateral) * Math.min(5.4, absLat * 3.6) * feet.push;
    startDive(gk, Math.sign(lateral) || 1, DIVE_DURATION_FULL * (0.82 + diving * 0.18 + reflexes * 0.1));
  }

  const punch = aerial ? aerial==="punch" : !liveShot && !gk.keeperGrounded && (preferKeeperPunch({
    ballY: ball.y,
    ballSpeed: speed,
    handling,
    inSix,
    traffic: opts?.traffic ?? 0,
  }) || (ball.y>1.8 && (opts?.traffic ?? 0)>=2 && (speed>8 || ball.y>2.1)));
  // Prefer holding soft loose balls / six-yard claims over punching them away.
  const forceHold = aerial ? aerial==="catch" : scoop || (rounding && speed<7+handling*4) || softClaim && ball.y < 1.45 && (opts?.traffic ?? 0) < 2;
  // A late bounce or fast drop asks more of the hands. A set keeper
  // can absorb a clean drive with the chest behind both gloves.
  const bounce=clamp(1-ball.bounceAge/.17,0,1);
  const vertical=Math.max(0,Math.abs(ball.vy)-2.5);
  // Once within reach, judge chest support perpendicular to the flight.
  // Sampling the ball farther in front of the gloves at a smaller time step
  // should not make a straight drive look like a stretched save.
  // Below the knees the hands must extend ahead of the chest to scoop.
  const scoopReach=.6*clamp((.85-ball.y)/.35,0,1);
  const acrossFlight=tracking
    ? Math.abs((ball.x-gk.x)*ball.vz-(ball.z-gk.z)*ball.vx)/speed : 0;
  const handleDist=tracking ? Math.hypot(scoopReach,acrossFlight) : claimDist;
  // A late block with one glove outside the body is harder to secure.
  // Keep straight chest catches and slow scoops independent of this cost.
  const stance=gk.shotStance;
  const late=tracking && stance ? clamp((.24+.08*stance.strain+stance.screen
    -.075*reflexes-.055*stance.ready-gk.keeperReadTime)/.13,0,1) : 0;
  const snatch=late*clamp((acrossFlight-.45)/.45,0,1)*clamp((speed-8)/6,0,1)
    *(5-3*handling);
  const difficulty=shotThreat ? snatch+5.6*strain+(bounce*4.4+vertical*.48)*(1.35-.75*handling)
    +(gk.shotStance?.screen??0)*12-.95*(gk.shotStance?.set??0)
    -1.3*gk.style.keeperGather*clamp(1-strain-bounce-handleDist*.65,0,1) : 0;
  // Measure support at the leading shoulder, independently of arm extension.
  // A dive into the shot can still get two gloves behind a body-height ball.
  const shoulder=liveShot && !wrongFoot && lateral*gk.diveDirZ>=0
    ? extension*clamp((handling-.64)/.18,0,1)*clamp((1.18-absLat)/.65,0,1)*clamp(1-Math.abs(ball.y-1.1)/.75,0,1)
      *clamp(1-2*strain-bounce-.18*vertical,0,1) : 0;
  // Two palms aligned with the flight can take pace off a clean drive.
  // Keep low skids, late drops and one-handed blocks on the parry path.
  const pocket=tracking && !wrongFoot && !late && !bounce && !gk.getUpTimer &&
    ball.y>.64 && ball.y<1.72 && Math.abs(ball.vy)<3.55 && absLat<.86 && handleDist<1 &&
    strain<.2 && (gk.shotStance?.screen??0)<.08 && speed<13+10*handling &&
    (extension<.1 || lateral*gk.diveDirZ>=-.12);
  const absorption=pocket ? clamp((handling-.62)/.23,0,1)*(1-strain)*(.75+.25*reflexes) : 0;
  // A balanced keeper can close both hands over a low, straight
  // shot. Skids, screened strikes and shots across the body stay live.
  const basket=tracking && !wrongFoot && !gk.getUpTimer && forward>0 &&
    ball.y<.75 && absLat<.84 && speed<14+9*handling
    ? clamp((handling-.44)/.36,0,1)*clamp((.8-acrossFlight)/.4,0,1)
      *clamp(1-2*strain-bounce-late-vertical*.35-(stance?.screen??0)*3,0,1)
      *(1-extension*.42) : 0;
  // On a low dive the lower hand and turf form a cradle. Measure
  // support from the diving shoulder, keeping fingertip saves live.
  const softHands=clamp((handling-.68)/.18,0,1);
  const cradle=tracking && !wrongFoot && lateral*gk.diveDirZ>0 && !gk.getUpTimer &&
    ball.y<.48 && Math.abs(ball.vy)<2 && speed<12+9*handling+1.8*softHands
    ? extension*clamp((handling-.5)/.3,0,1)*clamp((1.24+.18*softHands-acrossFlight)/.48,0,1)
      *clamp((1.45+.1*softHands-absLat)/.4,0,1)*clamp(1-3*strain-bounce-late-(stance?.screen??0)*4,0,1)
    : 0;
  // A balanced dive can wrap both hands around a clean shot between
  // knee and chest height. Fade this support at the end of the reach.
  const wrap=tracking && !wrongFoot && !gk.getUpTimer && forward>0 &&
    lateral*gk.diveDirZ>=0 && speed<13+10*handling && Math.abs(ball.vy)<3.6
    ? extension*clamp((handling-.68)/.14,0,1)*clamp((1.38-acrossFlight)/.48,0,1)
      *clamp((1.46-absLat)/.45,0,1)*clamp(1-Math.abs(ball.y-.82)/.88,0,1)
      *clamp(1-2.4*strain-bounce-late-.35*vertical-(stance?.screen??0)*4,0,1)
    : 0;
  // Support from the body and from the diving arm overlap. Apply
  // the strongest one once, with extra control for handling specialists.
  const cushion=Math.max((2.7+1.5*softHands)*absorption,5*basket,
    (4+3*softHands)*cradle,6*wrap);
  const kind = forceHold
    ? "hold"
    : keeperSaveKind(speed+difficulty-cushion, handling, inSix,
        Math.max(0,handleDist-Math.max(.42*shoulder*handling,.45*absorption,.3*basket,(.53+.18*softHands)*cradle,.62*wrap)), {
        reflexes,
        diving,
        ballY: ball.y,
        holdBiasMul: opts?.holdBiasMul,
        support: liveShot ? clamp(1-2*strain-1.4*bounce-.2*vertical-.62*extension+.62*shoulder,0,1) : 0,
        diveReachMul: opts?.diveReachMul,
      });
  const gloveDistance=Math.hypot(handleDist,Math.max(0,ball.y-1.5*span));
  const fingertips = liveShot && !softClaim && extension > .35 && gloveDistance > catchRange*.86;
  if (!forceHold && (punch || fingertips || wrongFoot || kind !== "hold")) {
    if (gk.claimJump && punch) gk.claimJump.punched=true;
    parryBall(gk, ball, catchRange, punch && !liveShot, opts?.opponents);
    return "parry";
  }
  gk.keeperReset = 0;
  gk.saveHeight = ball.y;
  const lowSave = shotThreat && !gk.keeperGrounded && ball.y < .65 && absLat < .5 && forward > 0;
  if (smother || lowSave) {
    startDive(gk, lateral, DIVE_DURATION_CLAIM);
    gk.smothering = true;
    gk.vx = gk.vz = 0;
  }
  // Claim into the hands — Match follows the keeper through recovery.
  ball.reset(gk.x + gk.attackSign * 0.35, gk.z);
  if (gk.claimJump) {
    const jump=gk.claimJump;
    jump.caught={at:jump.age,lift:gk.y,facing:gk.facing};
    gk.vx=gk.vz=0;
  }
  ball.y = gk.claimJump ? claimBallHeight(gk) : 1.05;
  ball.ownerId = gk.id;
  ball.lastTouchId = gk.id;
  ball.lastTouchSide = gk.side;
  gk.handRelease = false;
  if (!gk.claimJump) gk.facing = gk.attackSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  if (shotThreat && !gk.keeperGrounded && absLat > .5) {
    startDive(gk, Math.sign(lateral) || gk.diveDirZ || 1, DIVE_DURATION_CLAIM);
  }
  return "hold";
}

export function keeperPlantDelay(vz: number, lateral: number, reflexes: number) {
  if (Math.abs(lateral) < .45 || lateral*vz >= 0) return 0;
  return clamp((Math.abs(vz)-.8)/4,0,1) * (.115-.055*reflexes);
}
