import { skillPhase, skillContact, exitDrive, exitProgress } from "./SkillMove";
import { jockeyStep } from "./DefensiveFootwork";
import { pivotSide, plantStep } from "./Footwork";
import { shoulderImpact } from "./Duel";
import { braceStrength, shielding, shoulderBase } from "./Shield";
import { clamp, normalize2, stat01 } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH, SPEED_BURST_DRAIN, SPEED_BURST_SPEED_MUL } from "../constants";
import { applyFacingHints, moveFacingHint, type FacingHint } from "./FacingControl";
import type { Player } from "./Player";

/** Playable inset — keep outfielders off the hard pitch barrier. */
const BOUND_X = HALF_LENGTH - 0.55;
const BOUND_Z = HALF_WIDTH - 0.55;

/**
 * Top speed from pace (m/s game units).
 * Pace 70 jog ≈ 6.9, sprint ≈ 8.7; pace 90 sprint ≈ 9.8 — slightly under the old peaks.
 */
export function topSpeedFromPace(pace: number, sprinting: boolean, jockeying: boolean, closeControl = false): number {
  const p = stat01(pace);
  if (jockeying || closeControl) return 2.95 + p * 1.15;
  if (sprinting) return 6.55 + p * 3.25;
  return 5.2 + p * 2.55;
}

/** Acceleration toward target velocity — higher acceleration reaches sprint sooner. */
export function accelFromAttrs(pace: number, acceleration: number, jockeying: boolean): number {
  const a = stat01(acceleration);
  const p = stat01(pace);
  // Acceleration dominates time-to-speed; pace contributes a little residual.
  if (jockeying) return 18 + a * 8 + p * 1.5;
  return 9 + a * 12 + p * 3;
}

/** Turn rate from agility; balance reduces speed loss on sharp turns. */
export function turnRateFromAttrs(agility: number, speed: number, jockeying: boolean): number {
  const ag = stat01(agility);
  const base = jockeying ? 2.85 : speed < 1.25 ? 1.55 : 2.15;
  return base + ag * 1.15;
}

export function movePlayer(
  player: Player,
  dt: number,
  dirX: number,
  dirZ: number,
  sprint: boolean,
  jockey: boolean,
  extras?: {
    hasBall?: boolean;
    pressure?: number;
    accelMul?: number;
    speedMul?: number;
    turnMul?: number;
    drainMul?: number;
    matchDrainScale?: number;
    grip?: number;
    boost?: boolean;
    keeperRush?: boolean;
    /** Extra facing hints (kick / receive / ball) applied with move intent. */
    facingHints?: FacingHint[];
  },
): void {
  if (player.sentOff) return;
  if (player.aerialFinish || player.sliding || player.slideRecoverTimer || player.jumpTimer ||
      player.prone || player.getUpTimer || player.celebrating || player.stumble || player.isGK)
    player.carryX = player.carryZ = 0;
  if (player.aerialFinish) {
    player.vx=player.vz=0;
    player.sprinting=player.boosting=false;
    player.tackleCooldown=Math.max(0,player.tackleCooldown-dt);
    return;
  }
  if (player.sliding || player.slideRecoverTimer > 0) player.plant = undefined;
  if (player.sliding) return;
  if (player.slideRecoverTimer > 0) {
    player.slideRecoverTimer = Math.max(0, player.slideRecoverTimer - dt);
    player.vx *= Math.pow(0.12, dt);
    player.vz *= Math.pow(0.12, dt);
    player.x += player.vx * dt;
    player.z += player.vz * dt;
    applyPitchBounds(player);
    player.sprinting = false;
    player.boosting = false;
    player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
    return;
  }
  // A jumper carries the take-off velocity until a boot can plant again.
  if (player.jumpTimer>0 && !player.isGK) {
    player.plant = undefined;
    player.x += player.vx*dt;
    player.z += player.vz*dt;
    applyPitchBounds(player);
    player.tackleCooldown = Math.max(0,player.tackleCooldown-dt);
    return;
  }
  const travel = Math.hypot(dirX, dirZ);
  // Callers that want a hard stop pass (0,0). A short non-zero vector is still a
  // direction (close-down / soft-carry) — never treat ~0.4–0.9m deltas as "arrived"
  // or nearest chasers freeze short of the ball while the clock runs.
  const arrived = travel < 0.08;
  let intent = arrived ? { x: 0, z: 0 } : normalize2(dirX, dirZ);
  const skill=player.hasBall ? player.skillMove : undefined;
  const phase=skill ? skillPhase(skill) : 0;
  const contact=skill ? skillContact(skill) : 0;
  // Rounding the keeper uses a longer running touch before the hips turn.
  const hipRelease=skill?.roundSide ? .2 : contact;
  const skillTurn=skill ? (phase < hipRelease ? .42 : 1.1+.86*skill.quality) : 1;
  // Keep the hips over the approach foot until contact. The upper body
  // sells the false direction independently of the actual running line.
  const loading=skill?.turn && phase<contact;
  if(skill && !arrived) intent=loading ? {x:skill.fx,z:skill.fz} : {x:skill.exitX,z:skill.exitZ};
  const trap=player.hasBall && player.firstTouchTimer>0 && player.receiveStep;
  if (trap && !skill && !jockey && !arrived) {
    const fx=Math.sin(player.facing), fz=Math.cos(player.facing);
    const across=intent.x*fz-intent.z*fx;
    const forward=intent.x*fx+intent.z*fz;
    if (forward<-.35) {
      // Open the hip on the receiving side before accelerating backwards.
      const side=Math.abs(across)<.08 ? pivotSide(trap) : Math.sign(across);
      const load=clamp(player.firstTouchTimer/Math.max(.001,trap.duration),0,1);
      const arc=side*load*(-forward-.35)*(.75-.3*trap.skill);
      intent=normalize2(intent.x+arc*fz,intent.z-arc*fx);
    }
  }
  intent = deflectFromBoundary(player, intent);
  const hasIntent = !arrived && Math.hypot(intent.x, intent.z) > 0.05;
  const wantBoost = !!(extras?.boost && hasIntent && player.energy.canBoost && !jockey && !player.isGK);
  player.boosting = wantBoost;
  player.sprinting = (sprint || !!extras?.boost) && hasIntent && player.energy.canSprint && !jockey && (!player.isGK || !!extras?.keeperRush);
  player.jockeying = jockey && !player.isGK;

  const pace = player.attrs.pace;
  const acceleration = player.attrs.acceleration ?? pace;
  const balance = player.attrs.balance ?? Math.round((player.attrs.strength + player.attrs.control) / 2);

  let max = hasIntent
    ? topSpeedFromPace(pace, player.sprinting, player.jockeying, extras?.hasBall && player.jockeying)
    : 3.8 + stat01(pace) * 1.8;
  const unsteady = player.stumbleWeight;
  max *= player.energy.speedMultiplier * (1-.32*unsteady);
  if (player.isGK) max *= 0.92;
  max *= extras?.speedMul ?? 1;
  max *= extras?.grip ?? 1;
  if (wantBoost && hasIntent) max *= SPEED_BURST_SPEED_MUL;
  // L2 stays available for close touches. Only leaning into contact
  // costs additional pace and energy, with a short recovery between efforts.
  if (player.hasBall && player.windUp>0) max *= .75-.55*player.windUp;
  const close = player.jockeying && (extras?.hasBall ?? player.hasBall);
  const defence=player.jockeying && !close ? jockeyStep(player,intent.x,intent.z) : undefined;
  if (defence) max *= defence.mobility;
  // Read the intended exit before rotating the hips. During a cut, the
  // existing velocity still points towards the old side for several frames.
  player.closeExit = close && hasIntent
    ? intent.x*Math.cos(player.facing)-intent.z*Math.sin(player.facing) : 0;
  const bracing = close && Math.abs(player.shieldSide)>.08 && player.shieldCooldown<=0;
  if (close) {
    const profile = shielding(player);
    max *= bracing ? profile.mobility / topSpeedFromPace(pace,false,true) : .9 + .18*profile.skill;
    if (bracing) {
      player.shieldTime += dt;
      if (player.shieldTime >= profile.duration) {
        player.shieldCooldown = 1.45-.45*profile.skill;
        player.shieldTime = 0;
      }
    }
  }
  if (!bracing) player.shieldTime = Math.max(0,player.shieldTime-dt*.55);

  if(skill){
    // Load the supporting boot before pushing out of the turn.
    const exit=clamp((phase-contact)/.38,0,1);
    const pivoting=skill.kind==="hook" || skill.kind==="drag";
    max*=skill.roundSide ? .54+clamp(phase/.4,0,1)*(.24+.48*skill.quality)
      : (pivoting ? .16 : .28)*(1-exit)+exit*(.72+.42*skill.quality);
  }
  const accel =
    accelFromAttrs(pace, acceleration, player.jockeying) *
    (defence?.response ?? 1) * player.energy.accelMultiplier * (1-.45*unsteady) *
    (extras?.accelMul ?? 1) *
    (wantBoost && hasIntent ? 1.18 : 1);
  const targetVx = intent.x * max;
  const targetVz = intent.z * max;
  const oldX = player.vx, oldZ = player.vz;
  const prevSpeed = player.speed;
  // Brake harder into a cut. Inertia still matters at full sprint.
  const dot = (player.vx * intent.x + player.vz * intent.z) / Math.max(0.01, prevSpeed);
  const braking = !hasIntent || (prevSpeed > 1 && dot < 0.45);
  // Personalise the first steps and planted cuts, leaving cruising speed alone.
  const launch = 1 + (player.style.launch - 1) * Math.max(0, 1 - prevSpeed / 5);
  const pivot = (player.jockeying ? (close ? 1+.24*shielding(player).skill : defence?.pivot ?? 1) : player.style.pivot)*(1-.28*unsteady);
  // Keep specialist footwork independent. Weight affects the first few steps
  // and changes of direction, never the player's maximum running speed.
  const freeRun = !player.isGK && !player.jockeying && !skill && !player.kickTimer;
  const grip = clamp(extras?.grip ?? 1,.65,1);
  const agility = stat01(player.attrs.agility ?? pace);
  const speedLoad = clamp((prevSpeed-2)/6,0,1);
  const cut = hasIntent ? speedLoad*clamp((.93-dot)/.93,0,1) : 0;
  const push = clamp(1-prevSpeed/5,0,1);
  const leverage = .055*stat01(player.attrs.strength) + .095*stat01(balance) - .105;
  let response = accel * (player.jockeying || !hasIntent ? 1 : braking ? pivot : launch) *
    (braking ? 0.19 + 0.08 * stat01(balance) : 0.105);
  if (freeRun) {
    // An agile runner can bend a run with the hips open. A runner
    // crossing closed hips still has to brake and plant before driving.
    const open = intent.x*Math.sin(player.facing) + intent.z*Math.cos(player.facing);
    const bend = speedLoad * Math.max(0,open) * Math.abs(intent.x*player.vz-intent.z*player.vx) / Math.max(.01,prevSpeed);
    response *= 1 + .15*player.style.corner*bend;
    if (!hasIntent || braking) {
      // On poor ground the old momentum takes longer to arrest.
      response *= grip * (1 + leverage - .09*player.inertia);
    } else {
      response *= 1 + push*(.14*(stat01(acceleration)-.7) - .08*player.inertia + .4*leverage)
        - cut*(.18*(1-agility) + .5*(1-grip));
    }
  }
  // Side steps need less braking than a turn back across closed hips.
  // A specialist move owns its own loading and release time.
  const closeCarry=close && !skill && !bracing && !player.firstTouchTimer && !player.ballControlLockout;
  const closed=closeCarry && hasIntent
    ? clamp(.7-intent.x*Math.sin(player.facing)-intent.z*Math.cos(player.facing),0,1) : 0;
  const poise=closeCarry ? .44*agility+.34*stat01(balance)+.22*stat01(player.attrs.dribbling) : 0;
  if (closeCarry && braking) {
    response*=grip*(.71+.63*poise-.1*player.inertia)*(.8+.2*player.energy.value);
  }
  if (skill?.turn && hasIntent) {
    const progress=exitProgress(skill,phase);
    const pushOff=Math.sin(Math.PI*progress);
    // Brake into the plant, then accelerate for one step. No velocity
    // injection or lasting increase to the player's usual top speed.
    response*=loading ? (.92+.72*skill.turn.brake)*grip :
      1+pushOff*grip*(1.12*exitDrive(skill)-.18);
  }
  // Absorb the landing without killing the approach run. Turning back
  // immediately costs more than following the header in stride.
  if (player.jumpRecovery>0 && !player.isGK) {
    const load=clamp(player.jumpRecovery/.18,0,1);
    response*=1-load*(.18+.27*(1-stat01(balance))+.19*Math.max(0,-dot));
  }
  if(unsteady && hasIntent) {
    // Fighting back into the hit is slower until the recovery step lands.
    const against=(intent.x*Math.cos(player.facing)-intent.z*Math.sin(player.facing))*player.stumbleSide;
    const catchLoad=player.balanceStep?.load??0;
    const pushBack=clamp(against,0,1);
    const control=.55*stat01(balance)+.45*agility;
    // Delay the counter-step until the outside boot actually takes weight.
    response*=1-unsteady*pushBack*(.62-catchLoad*(.23+.32*control)*grip);
  }
  const blend = 1 - Math.exp(-response * dt);
  const drive = skill ? 1 : plantStep(player, dt, intent.x, intent.z, dot, extras?.grip ?? 1,closeCarry && hasIntent);
  // A planted runner must unload the old direction before driving across it.
  // Ease the restriction as weight transfers onto the exit leg.
  const unloaded = player.plant ? clamp(player.plant.age / player.plant.duration,0,1) : 0;
  const redirect = closeCarry ? 1-closed*(.87-.45*poise+.2*(1-grip))
    : freeRun ? 1-cut*(1-unloaded)*(.16+.27*(1-agility)+.08*player.inertia+.4*(1-grip)) : 1;
  // Braking is immediate. Only the push into a new direction waits for
  // weight to come back over the feet. A run straight through stays free.
  const stability = .48*stat01(balance) + .32*agility + .2*stat01(player.attrs.strength);
  const across = Math.abs(player.carryX*intent.z - player.carryZ*intent.x);
  const against = Math.max(0, -player.carryX*intent.x - player.carryZ*intent.z);
  const transfer = (across*.65 + against) * (.34 - .21*stability);
  // A player can follow a pass immediately, but pushing back off the
  // swinging boot is harder early in a powerful follow-through.
  let swing = 0;
  if (player.kickDuration > 0 && player.kickTimer > 0 && player.strikeSetup) {
    const lateral = intent.x*Math.cos(player.facing) - intent.z*Math.sin(player.facing);
    const side = lateral*(player.kickSwingRight ? 1 : -1);
    const remaining = clamp(player.kickTimer/player.kickDuration,0,1);
    swing = remaining**2 * (.2 + .3*player.strikeEffort) * (1-.55*stability) *
      Math.max(0, -side, -dot);
  }
  const release = player.isGK || skill || bracing || unsteady ? 1 : 1-clamp(transfer+swing,0,.52);
  player.vx += (targetVx * drive * redirect * release - player.vx) * blend;
  player.vz += (targetVz * drive * redirect * release - player.vz) * blend;
  if (freeRun && !hasIntent && player.speed < .12) player.vx = player.vz = 0;

  {
    const hints: FacingHint[] = [...(extras?.facingHints ?? [])];
    // Face run intent as soon as the stick/AI asks — don't wait for speed to build.
    if (hasIntent) {
      hints.push(moveFacingHint(intent.x, intent.z));
    } else if (player.speed > 1.1) {
      // Coasting: keep hips on travel so skinned run clips don't skate sideways.
      hints.push(moveFacingHint(player.vx, player.vz));
    }
    // Brake into a reversal until the hips catch up. A jockey can still
    // backpedal while watching the ball.
    const facingBefore = player.facing;
    if (hints.length) {
      // Let the standing foot take weight before the hips open. Recover
      // rotation on push-off, leaving an in-stride reception unchanged.
      const plantedTurn=trap && trap.planted && player.plant && hasIntent && !skill && !jockey &&
        player.plant.foot===-trap.foot && !player.kickTimer;
      const phase=plantedTurn ? unloaded : 0;
      const hipRate=plantedTurn ? 1-.32*(1-phase)**2+.22*trap.skill*Math.sin(Math.PI*phase) : 1;
      applyFacingHints(player, hints, dt, {
        turnMul: (extras?.turnMul ?? 1) * skillTurn * hipRate *
          (closeCarry ? 1+closed*(.12+.58*poise)*grip : 1) *
          (hasIntent ? pivot : 1) * (freeRun ? 1-cut*(.17*(1-agility)+.045*player.inertia) : 1) *
          (hasIntent && !player.jockeying &&
          intent.x * Math.sin(facingBefore) + intent.z * Math.cos(facingBefore) < .35 ? 1.85 : 1),
        jockeying: player.jockeying,
      });
    }
    if (hasIntent && !player.isGK && !player.jockeying && player.speed > 1.5) {
      const forward = player.vx * Math.sin(player.facing) + player.vz * Math.cos(player.facing);
      if (forward < 0) {
        const brake = Math.exp(-dt * 8);
        player.vx *= brake;
        player.vz *= brake;
      }
    }
    const delta = player.facing - facingBefore;
    const turned = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
    // Sharp turns shed speed; balance resists that loss.
    if (turned > dt * 4.8 && prevSpeed > 2.5) {
      const shed = (1 - stat01(balance) * 0.55) * turned * 0.35;
      player.vx *= Math.max(0.72, 1 - shed);
      player.vz *= Math.max(0.72, 1 - shed);
    }
  }

  // Remember the velocity shed in a hard stop or cut, even if the hips
  // have already turned. Integrate the impulse over the step, then let
  // balance recover faster on firm ground and with fresh legs.
  const rate = (4 + 6*stability) * grip * (.7 + .3*player.energy.value);
  const decay = Math.exp(-rate*dt);
  const absorb = !player.isGK && !player.celebrating && !player.getUpTimer && !player.prone &&
    !unsteady && braking && prevSpeed > player.speed
    ? speedLoad * Math.sqrt(decay) / 5 : 0;
  player.carryX = player.carryX*decay + (oldX-player.vx)*absorb;
  player.carryZ = player.carryZ*decay + (oldZ-player.vz)*absorb;
  const magnitude = Math.hypot(player.carryX,player.carryZ);
  if (magnitude > 1) {
    player.carryX /= magnitude;
    player.carryZ /= magnitude;
  }

  updateStrideLoad(player,prevSpeed,dt,freeRun);

  player.x += player.vx * dt;
  player.z += player.vz * dt;
  applyPitchBounds(player);

  let intensity = energyIntensity(player, extras?.hasBall ?? player.hasBall, extras?.pressure ?? 0) * (extras?.drainMul ?? 1);
  if (bracing) intensity += .68 + .09*player.speed;
  if (wantBoost) intensity = SPEED_BURST_DRAIN * (extras?.drainMul ?? 1);
  player.energy.movement(dt, intensity, player.sprinting, wantBoost, extras?.matchDrainScale ?? 1);
  player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
}

export function updateStrideLoad(player:Player,prevSpeed:number,dt:number,freeRun:boolean) {
  // Filter measured acceleration so a tap, a hard stop and a sustained
  // sprint have different poses. Never feed the pose back into velocity.
  const change = (player.speed-prevSpeed)/Math.max(dt,.001);
  const lean = freeRun ? clamp(change/16,0,1) : 0;
  const load = freeRun ? clamp(-change/26,0,1)*clamp(prevSpeed/4,0,1) : 0;
  player.driveLean += (lean-player.driveLean)*(1-Math.exp(-dt*12));
  player.brakeLoad += (load-player.brakeLoad)*(1-Math.exp(-dt*16));
}

/** Soft walls: clamp inside the pitch and kill velocity into the barrier. */
export function applyPitchBounds(player: Player): void {
  if (player.x > BOUND_X) {
    player.x = BOUND_X;
    if (player.vx > 0) player.vx = 0;
  } else if (player.x < -BOUND_X) {
    player.x = -BOUND_X;
    if (player.vx < 0) player.vx = 0;
  }
  if (player.z > BOUND_Z) {
    player.z = BOUND_Z;
    if (player.vz > 0) player.vz = 0;
  } else if (player.z < -BOUND_Z) {
    player.z = -BOUND_Z;
    if (player.vz < 0) player.vz = 0;
  }
}

function deflectFromBoundary(player: Player, intent: { x: number; z: number }): { x: number; z: number } {
  let { x, z } = intent;
  const edge = 0.4;
  if (player.x >= BOUND_X - edge && x > 0) x = 0;
  if (player.x <= -BOUND_X + edge && x < 0) x = 0;
  if (player.z >= BOUND_Z - edge && z > 0) z = 0;
  if (player.z <= -BOUND_Z + edge && z < 0) z = 0;
  if (Math.abs(player.x) > BOUND_X - 1.2 && Math.abs(x) < 0.05) {
    x = -Math.sign(player.x) * 0.35;
  }
  if (Math.abs(player.z) > BOUND_Z - 1.2 && Math.abs(z) < 0.05) {
    z = -Math.sign(player.z || 1) * 0.45;
  }
  const len = Math.hypot(x, z);
  if (len < 0.04) return { x: 0, z: 0 };
  return { x: x / len, z: z / len };
}

export function energyIntensity(player: Player, hasBall: boolean, pressure: number): number {
  const spd = player.speed;
  if (player.boosting) return SPEED_BURST_DRAIN;
  if (player.sprinting && hasBall) return 1.05 + pressure * 0.28;
  if (player.sprinting) return 0.9;
  if (hasBall && spd > 5) return 0.58 + pressure * 0.18;
  if (spd > 5.5) return 0.42;
  // Slow jog / walk sits well under the recover threshold so standing off pays off.
  if (spd > 3.2) return hasBall ? 0.32 : 0.22;
  if (spd > 1.2) return hasBall ? 0.16 : 0.1;
  return 0.02;
}

/** A planted carrier can brace against a shoulder, but cannot use the
 * same leverage when sprinting or taking contact from straight ahead. */
export function contactResistance(p: Player, nx: number, nz: number, duel=true): number {
  const balance = stat01(p.attrs.balance ?? p.attrs.strength);
  const base = .64 + .32 * stat01(p.attrs.strength) + .22 * balance;
  const size = Math.max(.88,Math.min(1.12,(p.appearance.bodyWidth ?? 1)*p.appearance.heightScale));
  if (!duel) return base*size*(.89+.11*p.energy.value);
  const lateral=Math.abs(nx*Math.cos(p.facing)-nz*Math.sin(p.facing));
  const committed=p.kickTimer>0 || p.jumpTimer>0 || !!p.skillMove;
  const stance=shoulderBase(p,nx*Math.cos(p.facing)-nz*Math.sin(p.facing));
  const grounded=committed ? .81 : 1+.1*lateral*balance*clamp(1-p.speed/8,0,1)+.14*stance;
  // A defender arriving in stride can lean through a shoulder. Diving
  // across the carrier or reaching mid-kick sacrifices that leverage.
  const approach=p.vx*nx+p.vz*nz;
  const timing=clamp(1-Math.abs(approach-2.4)/2.4,0,1);
  const technique=stat01(.5*(p.attrs.defensiveAwareness??p.attrs.defending)+
    .3*(p.attrs.reactions??p.attrs.composure)+.2*p.attrs.strength);
  const challenge=!p.hasBall && !committed && !p.stumble && p.speed>1 ?
    lateral*timing*(.22*technique+.08*stance-.055) : 0;
  const receive=p.hasBall && !committed && !p.sprinting && !p.stumble && p.firstTouchTimer>0 && p.receiveStep;
  // The ball must be leaving on the far side before the receiving player
  // can ride a shoulder. No extra resistance on an exposed touch.
  const away=receive && receive.exit ? clamp(-nx*receive.exit.x-nz*receive.exit.z,0,1) : 0;
  const brace=receive ? away*lateral*receive.brace*clamp(1-p.speed/6,0,1) : 0;
  // A player caught mid-pivot is vulnerable from the unsupported side.
  const pivot=receive && receive.planted && p.plant ? Math.max(0,-stance)*lateral : 0;
  const recovery=(1-pivot*(.24-.12*balance))*(1-(.32-.17*(p.balanceStep?.load??0))*p.stumbleWeight);
  return base*size*(.84+.16*p.energy.value)*grounded*recovery*(1+challenge+.28*brace)*(1+.48*braceStrength(p,nx,nz));
}

/** A planted player absorbs a shove sooner. Keep the impact visible as
 * the feet recover without accumulating roll on repeated contact. */
export function settleContact(p:Player,dt:number) {
  if (!p.contactLean && !p.contactPitch) return;
  const balance=stat01(p.attrs.balance??p.attrs.strength);
  const support=p.plant?.load??0;
  const rate=4.4+balance*(3.4+2*p.energy.value+1.6*support)-1.7*p.stumbleWeight;
  p.contactPitch*=Math.exp(-dt*rate);
  if (Math.abs(p.contactPitch)<.0001) p.contactPitch=0;
  p.contactLean*=Math.exp(-dt*rate);
  if (Math.abs(p.contactLean)<.0001) p.contactLean=0;
}

function compressShoulder(p:Player,impact:number,front:number) {
  // Opponents meeting chest-on rock back. A chasing player hitting
  // someone from behind sends that player's shoulders forward instead.
  if (!p.isGK && !p.jumpTimer && !p.slideRecoverTimer && !p.prone && !p.getUpTimer &&
      Math.abs(front)>Math.abs(p.contactPitch)) p.contactPitch=clamp(front,-.29,.29);
  const limit=.24+.08*(1-stat01(p.attrs.balance??p.attrs.strength));
  const target=clamp(impact,-limit,limit);
  p.contactLean=p.contactLean*target<0 ? .45*p.contactLean+.55*target :
    Math.abs(target)>Math.abs(p.contactLean) ? target : p.contactLean;
}

export function separatePlayers(players: Player[], live = false): void {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const min = a.radius + b.radius - 0.08;
      if (d < min && !a.sentOff && !b.sentOff) {
        const push = min - d;
        // At coincident centres use the incoming line of travel. A fixed
        // pitch axis would shove both players sideways and depend on team order.
        const relative = d > .001 ? 0 : Math.hypot(a.vx-b.vx,a.vz-b.vz);
        const nx = d > .001 ? dx/d : relative>.01 ? (a.vx-b.vx)/relative : a.id<b.id ? 1 : -1;
        const nz = d > .001 ? dz/d : relative>.01 ? (a.vz-b.vz)/relative : 0;
        // Keep loose-ball and teammate separation independent of shielding technique.
        const duel=live && a.side!==b.side && (a.hasBall || b.hasBall) && !a.isGK && !b.isGK &&
          !a.sliding && !b.sliding && !a.prone && !b.prone && !a.getUpTimer && !b.getUpTimer && !a.slideRecoverTimer && !b.slideRecoverTimer && a.y<.12 && b.y<.12;
        const paired=a.boxContact?.rivalId===b.id && b.boxContact?.rivalId===a.id && !a.hasBall && !b.hasBall;
        const aMass = contactResistance(a,nx,nz,duel)*(paired ? 1+.55*a.boxContact!.brace : 1);
        const bMass = contactResistance(b,-nx,-nz,duel)*(paired ? 1+.55*b.boxContact!.brace : 1);
        const total = aMass + bMass;
        // Inelastic shoulder contact cancels closing speed only. Preserve
        // tangential motion so players can ride a challenge down the wing.
        if (!a.sliding && !b.sliding) {
          const closing = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
          const impulse = closing * .86 / total;
          if (a.side !== b.side && (closing > 1.2 || (live && (a.hasBall || b.hasBall) &&
              a.vx*b.vx+a.vz*b.vz>6 && !a.isGK && !b.isGK))) {
            // Shoulder compression depends on the lateral component of contact.
            const hit = clamp(closing*.038,.055,.24);
            const force=live ? clamp((closing-1.2)*.043,0,.26) : 0;
            const sa=Math.sin(a.facing),ca=Math.cos(a.facing),sb=Math.sin(b.facing),cb=Math.cos(b.facing);
            compressShoulder(a,hit*(nx*ca-nz*sa)*bMass/aMass,force*(nx*sa+nz*ca)*bMass/aMass);
            compressShoulder(b,-hit*(nx*cb-nz*sb)*aMass/bMass,-force*(nx*sb+nz*cb)*aMass/bMass);
          }
          if (duel && closing>1.2) {
            // Resolve both impacts from the same pre-contact velocities.
            const incomingA=a.vx*nx+a.vz*nz, incomingB=-b.vx*nx-b.vz*nz;
            const speed=Math.max(a.speed,b.speed);
            shoulderImpact(a,b,nx,nz,closing,bMass/aMass,incomingB,speed);
            shoulderImpact(b,a,-nx,-nz,closing,aMass/bMass,incomingA,speed);
          }
          a.vx -= nx * impulse * bMass;
          a.vz -= nz * impulse * bMass;
          b.vx += nx * impulse * aMass;
          b.vz += nz * impulse * aMass;
        }
        a.x -= nx * push * (bMass / total);
        a.z -= nz * push * (bMass / total);
        b.x += nx * push * (aMass / total);
        b.z += nz * push * (aMass / total);
      }
    }
  }
}
