import { skillPhase, skillContact, exitDrive } from "../players/SkillMove";
import { shielding, shieldApproach, shieldSet } from "../players/Shield";
import { BALL_RADIUS } from "../constants";
import { clamp, lerp, normalize2, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { topSpeedFromPace } from "../players/PlayerMovement";
import { recordRestartTouch, type Ball } from "./Ball";
import { facingDelta, overTurnLooseChance } from "./GroundContest";

export type TouchResult = "keep" | "loose";

export interface DribbleOpts {
  pressure: number;
  opponents?: Player[];
  receive?: {x:number;z:number;lead:number} | null;
  dt: number;
  /** 1 = legacy sticky follow; lower = ball freer between / at touches (REAL ~0.5). */
  magnetMul?: number;
  /** Scales sharp-turn spill chance. */
  turnLooseMul?: number;
  rng?: () => number;
}

/**
 * 0–1 how hard the carrier is dashing with the ball.
 * Near top sprint → control dies and interceptions become easy.
 */
export function dashCarryRisk01(player: Player): number {
  const top = topSpeedFromPace(player.attrs.pace, true, false);
  const ratio = clamp(player.speed / Math.max(top, 1), 0, 1.08);
  // Only the upper end of the speed band counts as a "dash".
  const nearTop = clamp((ratio - 0.7) / 0.3, 0, 1);
  if (player.jockeying) return 0;
  if (player.sprinting) return nearTop;
  // Fast non-sprint carries still leak a little control.
  return nearTop * 0.45;
}

export function dribbleAhead(speed: number, control: number, sprinting: boolean): number {
  const run = clamp((speed - 2.2) / 8.5, 0, 1);
  const base = lerp(0.62, sprinting ? 1.72 : 1.22, run);
  return base * lerp(1.12, 0.86, stat01(control));
}

export function touchInterval(speed: number): number {
  if (speed > 8) return 0.26;
  if (speed > 5.5) return 0.34;
  if (speed > 3) return 0.42;
  return 0.52;
}

/**
 * Open-play carry: players only push the ball (partial speed + direction).
 * No teleport-to-feet magnet — the ball keeps its own motion between touches.
 */
/** Shield against a nearby shoulder or rear challenge. A head-on
 * defender still has a clear route to the ball. */
export function shieldPressure(p: Player, opponents: Player[]): number {
  if (!p.jockeying || p.sprinting || p.boosting || p.skillMove || p.stumble || p.shieldCooldown>0 || p.speed > shielding(p).mobility+1.2) return 0;
  const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
  let strongest = 0;
  for (const d of opponents) {
    if (d.sentOff || d.sliding || d.slideRecoverTimer > 0 || d.isGK || d.prone || d.getUpTimer || d.jumpTimer) continue;
    const dx = d.x-p.x, dz = d.z-p.z;
    const gap = Math.hypot(dx,dz);
    if (gap > 1.84 || gap < .01) continue;
    const front = (dx*fx + dz*fz)/gap;
    const side = clamp((dx*fz - dz*fx)/gap * 2,-1,1);
    // Directly behind, put the preferred boot on the ball. Keep that side
    // until the marker clears the spine, avoiding left/right flicker.
    const shoulder=front<-.7 && Math.abs(side)<.32
      ? Math.sign(p.shieldSide) || (p.preferredFoot==="L"?1:-1) : side;
    const approach=shieldApproach(p,d,dx,dz,gap);
    const weight = shoulder * clamp((1.38-gap+approach)/.48,0,1) * clamp((.55-front)*1.7,0,1);
    if (Math.abs(weight)>Math.abs(strongest)) strongest = weight;
  }
  return strongest;
}

// Local +X is the right boot. Let the ball move towards the favoured
// side when the hips are open, easing off for a cut across the body.
export function carrySignature(p:Player) {
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const speed=Math.max(1,p.speed);
  const forward=(p.vx*fx+p.vz*fz)/speed;
  const cross=(p.vx*fz-p.vz*fx)/speed;
  const foot=p.preferredFoot==="L" ? -1 : p.preferredFoot==="R" ? 1 : 0;
  const skill=stat01(.55*p.attrs.dribbling+.45*p.attrs.control);
  const open=clamp(forward,0,1);
  const turn=clamp(Math.abs(cross)+Math.max(0,-forward),0,1);
  const bias=foot*open*(.092-.04*skill)*(1-.65*turn);
  // Take an earlier, shorter touch when the feet are still travelling
  // across the hips. Keep the full stride for a direct run into space.
  const compact=p.style.carry*(.035+.035*open)+turn*(.08+.07*skill);
  return {foot,bias,compact,skill};
}

// Close carries have discrete boot contacts. Between them the ball rolls on
// its own heading, even when the player has already started the next turn.
function closeCarry(ball:Ball,p:Player,dt:number,pressure:number,rng:()=>number,
  fx:number,fz:number,technique:number,control:number):TouchResult {
  // The player has moved this tick but the ball has not.
  const dx=ball.x-p.x+p.vx*dt, dz=ball.z-p.z+p.vz*dt;
  const gap=Math.hypot(dx,dz);
  const forward=dx*fx+dz*fz, across=dx*fz-dz*fx;
  const protectedSide=p.shieldSide;
  const cut=p.closeExit;
  const turning=Math.abs(cut)>.2 && Math.abs(protectedSide)<.35;
  const reach=.74+.13*control;
  // A long sprint touch must come back within reach before it can be cut.
  if (p.runningTouch) {
    p.runningTouch=false;
    p.touchTimer=0;
  }
  if (gap>2.45 || (gap>reach && (forward<-.48 || p.touchTimer<-.35))) return "loose";
  // Bring the free foot across as a marker arrives, then resume the touch rhythm.
  if (Math.abs(protectedSide)>.16 && across*protectedSide>-.04 && p.touchAge>.09)
    p.touchTimer=Math.min(p.touchTimer,0);
  if (p.touchTimer<=0 && gap<=reach) {
    const {foot:preferred,bias,compact}=carrySignature(p);
    const foot=p.plant?.close ? -p.plant.foot : Math.abs(across)>.17 ? Math.sign(across)
      : Math.abs(protectedSide)>.25 ? -Math.sign(protectedSide) : turning ? Math.sign(cut)
      : preferred && Math.abs(across)<.13 && (p.touchAge===Infinity || across*preferred>.025)
        ? preferred : p.dribbleFoot;
    const awkward=clamp(Math.abs(across-foot*.11)+Math.max(0,.24-forward),0,1);
    const weak=p.preferredFoot && preferred!==foot ? .16*(1-control) : 0;
    const composure=stat01(p.attrs.composure);
    const unsteady=p.stumbleWeight;
    const quality=clamp(.57*technique+.43*control-weak-.19*awkward-.3*unsteady-
      .2*(1-p.energy.value)-pressure*(1-composure)*.27,0,1);
    const duration=(.216-.102*quality)*(turning ? .89 : 1)*(1-.55*compact);
    const motion=clamp(p.speed/3,0,1);
    const brace=shieldSet(p);
    const lead=.32+.21*(1-quality)+.092*motion-.07*Math.abs(cut)+.19*unsteady-.22*compact-.055*brace*quality;
    const tap=turning ? cut*(.16+.12*quality) : (foot*.065+bias)*motion;
    const prep=p.kickPreparation;
    const aim=prep ? lerp(tap,prep.across,prep.load*quality) : tap;
    const lateral=aim*(1-Math.abs(protectedSide))-protectedSide*(.25+.12*control+.065*brace*quality)-.23*p.stumbleSide*unsteady;
    // Limit the angle per touch so a reversal travels around the support leg.
    const angle=Math.atan2(across,forward);
    const delta=Math.atan2(lateral,lead)-angle;
    const limit=.68+.47*quality;
    const heading=p.facing+angle+clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-limit,limit);
    const error=(rng()-.5)*(1-quality)*(.13+.23*pressure)*motion;
    const radius=Math.hypot(lead,lateral)+error;
    const tx=Math.sin(heading)*radius-dx, tz=Math.cos(heading)*radius-dz;
    const impulse=Math.min(1/duration,(2.7+1.4*quality)/Math.max(.001,Math.hypot(tx,tz)));
    const dragCompensation=duration*1.6/(1-Math.exp(-1.6*duration));
    recordRestartTouch(ball,p);
    ball.vx=(p.vx+tx*impulse)*dragCompensation;
    ball.vz=(p.vz+tz*impulse)*dragCompensation;
    p.touchTimer=duration+(p.touchAge===Infinity || p.touchTimer < -dt ? 0 : p.touchTimer);
    if (motion>.04 || Math.hypot(tx,tz)>.04) {
      p.dribbleFoot=-foot;
      p.touchForward=forward;
      p.touchAcross=across;
      p.stride.contactFoot=foot;
      p.touchAge=0;
    }
    if (pressure>.48 && rng()<pressure*(1-quality)*(.015+.025*awkward)) return "loose";
  }
  const drag=Math.exp(-1.6*dt);
  ball.x+=ball.vx*(1-drag)/1.6;
  ball.z+=ball.vz*(1-drag)/1.6;
  ball.vx*=drag;
  ball.vz*=drag;
  ball.y=BALL_RADIUS;
  ball.vy=0;
  return "keep";
}

export function stepDribble(ball: Ball, player: Player, pressureOrOpts: number | DribbleOpts, maybeDt?: number): TouchResult {
  const opts: DribbleOpts =
    typeof pressureOrOpts === "number"
      ? { pressure: pressureOrOpts, dt: maybeDt ?? 1 / 60 }
      : pressureOrOpts;
  const { pressure, dt } = opts;
  const magnetMul = opts.magnetMul ?? 1;
  const turnLooseMul = opts.turnLooseMul ?? 1;
  const rng = opts.rng ?? Math.random;

  player.touchTimer -= dt;
  player.touchAge += dt;
  const dash = dashCarryRisk01(player);
  // Dash kills close control — effective touch quality collapses near top speed.
  const control = clamp(stat01(player.attrs.control) * (1 - dash * 0.62), 0.08, 1);
  const drib = clamp(stat01(player.attrs.dribbling) * (1 - dash * 0.48), 0.08, 1);
  // Use undiminished attributes for cadence. Sprint risk already reduces
  // precision above, but a good dribbler still takes shorter steps at pace.
  const agility=stat01(player.attrs.agility ?? player.attrs.dribbling);
  const balance=stat01(player.attrs.balance ?? player.attrs.strength);
  const technique=.6*stat01(player.attrs.dribbling)+.25*agility+.15*balance;
  const rhythm=clamp(1+(.76-technique)*.38+.1*(1-player.energy.value),.89,1.18);
  const close = player.jockeying;
  const finesse = close ? shielding(player).skill : 0;
  const fx = Math.sin(player.facing);
  const fz = Math.cos(player.facing);
  // Sprint touches must remain reachable at the next stride. Keep the
  // longer exposed lead without making straight-line runs self-destruct.
  const ahead = Math.min(1.96,
    dribbleAhead(player.speed, control * 100, player.sprinting) *
    (close ? .74-.17*finesse : player.style.touchReach) *
    (1 + dash * .32));
  const motion = clamp((player.speed - 2) / 4, 0, 1) * (close ? .2 : .65);
  const stride = normalize2(fx * (1-motion) + motion * player.vx / Math.max(1,player.speed),
    fz * (1-motion) + motion * player.vz / Math.max(1,player.speed));
  const side = shieldPressure(player, opts.opponents ?? []);
  // Unload the old shoulder before setting the new one. Keep shieldTime
  // running so alternating sides cannot bypass the exertion limit.
  const switching=side*player.shieldSide<0;
  const transfer=(7+7*agility+4*balance)*(switching ? .48+.31*balance : 1);
  player.shieldSide=lerp(player.shieldSide,side,1-Math.exp(-dt*transfer));
  const skill=player.skillMove;
  if(skill && !opts.receive && player.firstTouchTimer<=0 && player.ballControlLockout<=0){
    const t=skillPhase(skill);
    const drag=skill.kind==="drag";
    const start=skillContact(skill);
    const u=clamp((t-start)/((skill.roundSide ? .6 : .92)-start),0,1);
    const exit=u*u*(3-2*u);
    const arc=Math.sin(Math.PI*exit);
    const error=1-skill.quality;
    // Push into space only once the hip and exit lane agree.
    const aligned=clamp(Math.sin(player.facing)*skill.exitX+Math.cos(player.facing)*skill.exitZ,0,1);
    const stride=skill.roundSide ? .3*Math.sin(Math.PI*t) : .21*exitDrive(skill)*aligned*arc;
    const lead=.46+.62*error+.08*player.speed+stride;
    // Pull round the planted boot on reversals, rather than through the legs.
    const reverse=skill.exitX*skill.fx+skill.exitZ*skill.fz<-.6;
    // The boot circles a stepover without first dragging the ball sideways.
    const entry=skill.roundSide ? undefined : skill.entry;
    const hook=skill.kind==="hook";
    const sweep=hook?.32:reverse?.4:skill.kind==="cut"?-.09:0;
    const across=skill.foot*sweep*arc+(entry?.across??skill.foot*.09)*(1-exit);
    const forward=entry?.forward??(drag?.48:.42);
    const tx=lerp(skill.fx*forward,skill.exitX*lead,exit)+skill.fz*across;
    const tz=lerp(skill.fz*forward,skill.exitZ*lead,exit)-skill.fx*across;
    const dx=player.x+tx-ball.x,dz=player.z+tz-ball.z;
    const gain=Math.min(1-Math.exp(-dt*(12+12*skill.quality)),
      (player.speed+4.8)*dt/Math.max(.001,Math.hypot(dx,dz)));
    recordRestartTouch(ball,player);
    ball.vx=dx*gain/Math.max(.0001,dt);
    ball.vz=dz*gain/Math.max(.0001,dt);
    ball.x+=dx*gain;
    ball.z+=dz*gain;
    ball.y=BALL_RADIUS;
    ball.vy=0;
    player.touchTimer=Math.max(0,skill.duration-skill.age);
    player.dribbleFoot=-skill.foot;
    // A rushed exit exposes the touch to the same live challenges as a carry.
    const risk=clamp(pressure*error*error*turnLooseMul,0,1);
    if(player.distTo(ball.x,ball.z)>1.52 || (u>.35 && u<.9 && risk>0 && rng()<1-Math.exp(-4*risk*dt))){
      ball.vx+=skill.exitX*2.4;
      ball.vz+=skill.exitZ*2.4;
      player.ballControlLockout=.21;
      return "loose";
    }
    return "keep";
  }
  const signature=carrySignature(player);
  const freeCarry=!opts.receive && !player.firstTouchTimer && !player.kickPreparation && !close;
  const bias=freeCarry ? signature.bias : 0;
  const compact=freeCarry ? signature.compact : 0;
  const nextBoot=freeCarry && player.touchAge===Infinity && signature.foot
    ? -signature.foot : player.touchTimer<=0 ? -player.dribbleFoot : player.dribbleFoot;
  const tap=clamp((player.speed-.75)/2,0,1)*((close ? .052 : .1)*nextBoot-bias);
  const unsteady=player.stumbleWeight;
  const prep=player.kickPreparation;
  // Offset uses the opposite sign to the local boot axis. A sprint touch
  // remains out in front until the runner reaches it.
  const nudge=prep && !opts.receive && !player.firstTouchTimer
    ? lerp(tap,-prep.across,prep.load*(.48+.52*control)) : tap;
  const offset = player.stumbleSide*unsteady*.32 + player.shieldSide * (.23 + control * .16) +
    nudge*(1-Math.abs(player.shieldSide));
  // Blend a planned first touch with the actual stride. Poor control and
  // contact still affect the normal scatter, reach and loose-ball checks.
  const receive = opts.receive;
  const contact=player.receiveStep;
  if (receive && contact && player.firstTouchTimer>0 && player.ballControlLockout<=0) {
    // Cushion with the receiving foot, then guide the ball into the chosen
    // lane. Keep residual pass velocity on the first frame, even on a miscue.
    const first=player.touchTimer<=0;
    const steer=clamp(.42+.56*contact.skill+.085*contact.opening-.1*contact.strain,0,1);
    const aimX=lerp(stride.x,receive.x,steer)*receive.lead;
    const aimZ=lerp(stride.z,receive.z,steer)*receive.lead;
    // Player movement has already advanced this frame.
    const dx=player.x-player.vx*dt+aimX-ball.x, dz=player.z-player.vz*dt+aimZ-ball.z;
    // On long arrivals both targets can exceed the reach of one touch.
    // Keep the impulse itself sensitive to space and the receiving technique.
    const impulse=3.6+2*contact.skill+1.35*contact.push-.55*contact.brace;
    const gain=Math.min(8+6*contact.skill,impulse/Math.max(.01,Math.hypot(dx,dz)));
    const response=first ? 1 : 1-Math.exp(-dt*(9+12*contact.skill));
    const residual=first ? .85-.28*contact.cushion-.12*contact.brace : 1-response;
    recordRestartTouch(ball,player);
    ball.vx=ball.vx*residual+(player.vx+dx*gain)*response;
    ball.vz=ball.vz*residual+(player.vz+dz*gain)*response;
    ball.x+=ball.vx*dt;
    ball.z+=ball.vz*dt;
    ball.y=BALL_RADIUS;
    ball.vy=0;
    player.touchTimer=player.firstTouchTimer+.025;
    return player.distTo(ball.x,ball.z)>2.75 ? "loose" : "keep";
  }
  const blend = receive ? (.45+.55*control)*(1-.35*pressure) : 0;
  const leadTarget=ahead*(1-compact)+.38*unsteady;
  const tx = player.x + lerp(stride.x*leadTarget-fz*offset,receive ? receive.x*receive.lead : 0,blend);
  const tz = player.z + lerp(stride.z*leadTarget+fx*offset,receive ? receive.z*receive.lead : 0,blend);
  // Collect reach; retain hysteresis is larger so a carry does not drop mid-stride.
  // Dash pushes the ball further out — easier for a defender to nick.
  const reach = 1.65 + (1 - control) * 0.22 + (close ? 0.12 : 0) - dash * 0.28;

  // Sharp cut at pace — classic over-turn spill (rare unless heavily pressured).
  const turnRate = Math.abs(facingDelta(player.prevFacing, player.facing)) / Math.max(dt, 1 / 120);
  const spill = overTurnLooseChance(player, turnRate, pressure, turnLooseMul * (1 + dash * 1.6));
  if (spill > 0 && rng() < 1 - Math.pow(1 - spill * (0.35 + dash * 0.45), dt * 30)) {
    const away = normalize2(ball.x - player.x + fx * 0.2, ball.z - player.z + fz * 0.2);
    const kick = 1.6 + player.speed * 0.28 + pressure * 1.1;
    recordRestartTouch(ball,player);
    ball.vx = ball.vx * 0.45 + away.x * kick + (rng() - 0.5) * 0.9;
    ball.vz = ball.vz * 0.45 + away.z * kick + (rng() - 0.5) * 0.9;
    ball.vy = Math.max(ball.vy, 0.15);
    return "loose";
  }

  if (player.ballControlLockout > 0) {
    // After a poke: no magnet — just check the ball hasn't run away.
    if (player.distTo(ball.x, ball.z) > reach + 0.45) return "loose";
    return "keep";
  }

  if (close && !receive && !player.firstTouchTimer) {
    return closeCarry(ball,player,dt,pressure,rng,fx,fz,technique,control);
  }

  // End the long touch when the carrier slows to a normal jog.
  const running = !receive && !close && player.speed >= 5.3;
  if (!running && player.runningTouch) {
    player.runningTouch = false;
    player.touchTimer = 0;
    ball.vx = player.vx;
    ball.vz = player.vz;
  }
  if (running) {
    const dragRate = 2.1;
    const drag = Math.exp(-dragRate*dt);
    const travel = (1-drag)/dragRate;
    // Bend the rolling touch with the run. Damp sideways drift and only
    // check forward speed when the projected lead would exceed a stride.
    const rx = ball.x-player.x, rz = ball.z-player.z;
    const cross = -rx*stride.z + rz*stride.x;
    const lateralSpeed = -ball.vx*stride.z + ball.vz*stride.x;
    const correction = ((-bias-cross)*(5+2.8*balance)-lateralSpeed)*(1-Math.exp(-dt*(12+8*agility)));
    ball.vx -= stride.z*correction;
    ball.vz += stride.x*correction;
    const maxLead = lerp(1.12,1.83,clamp((player.speed-5.3)/3.7,0,1)) +
      (.76-technique)*.48+.12*(1-player.energy.value);
    const speed = ball.vx*stride.x + ball.vz*stride.z;
    const allowed = (maxLead-rx*stride.x-rz*stride.z)/Math.max(travel,.0001);
    const excess = Math.max(0,speed-Math.max(allowed,player.speed-3));
    ball.vx -= stride.x*excess;
    ball.vz -= stride.z*excess;
    // On transition into a run the boot can already be beside the ball.
    // Stop at the edge of its reach if the ball would roll past in one tick.
    const bootReach = .72;
    let roll = travel;
    if ((!player.runningTouch || player.touchTimer<=0) && rx*rx+rz*rz <= bootReach**2 &&
        (rx+ball.vx*travel)**2+(rz+ball.vz*travel)**2 > bootReach**2) {
      const vv = ball.vx**2+ball.vz**2;
      const dot = rx*ball.vx+rz*ball.vz;
      roll = (Math.sqrt(dot*dot+vv*(bootReach**2-(rx*rx+rz*rz)))-dot)/vv;
    }
    ball.x += ball.vx*roll;
    ball.z += ball.vz*roll;
    ball.vx *= drag;
    ball.vz *= drag;
    ball.y = BALL_RADIUS;
    ball.vy = 0;
    const dx = ball.x-player.x, dz = ball.z-player.z;
    const gap = Math.hypot(dx,dz);
    const lead = dx*stride.x + dz*stride.z;
    if (gap > 2.8 || (lead < -.6 && gap > 1.15)) return "loose";
    if (gap > bootReach+1e-6 && lead > .42) {
      player.runningTouch = true;
      return "keep";
    }
    if (lead >= -.4 && gap <= 1.08) {
      const rollingAway = ball.vx*stride.x + ball.vz*stride.z > player.speed;
      if (player.runningTouch && player.touchTimer > 0 && (lead > .45 || rollingAway)) return "keep";
      const risk = pressure * (.025 + dash*.16) * (1.1-drib);
      if (pressure > .3 && rng() < risk) return "loose";
      // Integrate exponential turf drag backwards so the next foot meets
      // the rolling ball about 70 cm in front at the end of the stride.
      const burst = clamp((player.speed-5.3)/3.7,0,1);
      const duration = (.39 + burst*.25 + dash*.055) * (1-.18*pressure) * player.style.touchTime * rhythm * (1-.65*compact);
      const impulse = dragRate / (1-Math.exp(-dragRate*duration));
      const forward = (player.speed*duration + .72+(.76-technique)*.23-lead)*impulse;
      const lateral = -dx*stride.z + dz*stride.x;

      player.touchForward = dx*fx + dz*fz;
      player.touchAcross = dx*fz - dz*fx;
      player.stride.contactFoot = player.stride.boot(player,player.touchAcross);
      player.touchAge = 0;
      player.dribbleFoot = -player.stride.contactFoot;
      const scatter = (rng()-.5) * (.1 + (1-drib)*.28 + pressure*.32);
      const weak=signature.foot && player.stride.contactFoot!==signature.foot;
      const error=weak ? 1+.65*(1-signature.skill) : 1;
      const across = (.14*player.dribbleFoot - bias + scatter*error-lateral)*impulse;
      recordRestartTouch(ball,player);
      ball.vx = stride.x*forward - stride.z*across;
      ball.vz = stride.z*forward + stride.x*across;
      player.stride.pushDuration = duration;
      player.touchTimer = duration*.75;
      player.runningTouch = true;
      return "keep";
    }
    player.runningTouch = false;
    player.touchTimer = 0;
  }

  // Carry momentum between contacts. Previously only the positional pull
  // moved the ball, so the carrier would run straight through it.
  if (player.touchTimer > 0) {
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    const drag = Math.exp(-0.62 * dt);
    ball.vx *= drag;
    ball.vz *= drag;
  }
  if (player.touchTimer <= 0) {
    // Short steps for close control, longer unprotected strides on a burst.
    player.touchTimer = rhythm * (close ? .16 + (1 - drib) * .06 - .045*finesse
      : touchInterval(player.speed) * player.style.touchTime * (1-compact) * .92 * (1 + dash * .19));
    const aheadDistance = (ball.x-player.x)*stride.x + (ball.z-player.z)*stride.z;
    const nextReach = aheadDistance > 0 ? Math.max(reach + .35, ahead + .34) : reach + .35;
    if (player.distTo(ball.x, ball.z) > nextReach) return "loose";

    // Sticky carry: pull the ball onto the stride and match player velocity.
    const scatter =
      ((1 - drib) * 0.18 + pressure * 0.28 + (1 - player.energy.value) * 0.12 + dash * 0.35) *
      (close ? .5-.24*finesse : 1);
    const ox = (rng() - 0.5) * scatter;
    const oz = (rng() - 0.5) * scatter;
    const magnet =
      lerp(0.62, 0.9, control) * magnetMul * (close ? 1.12 : 1) * (1 - dash * 0.55);
    // A settling foot can only bring the ball back a short distance per frame.
    const dx = tx + ox - ball.x, dz = tz + oz - ball.z;
    const pull = Math.min(clamp(magnet,.28,.95), (player.speed+5)*dt/Math.max(.001,Math.hypot(dx,dz)));
    ball.x += dx*pull;
    ball.z += dz*pull;
    if (ball.y < BALL_RADIUS + 0.35) ball.y = BALL_RADIUS;

    if (player.speed > .75 && !receive) {
      player.dribbleFoot = close && Math.abs(offset) > .045 ? Math.sign(offset) : -player.dribbleFoot;
      player.touchForward = (ball.x-player.x)*fx + (ball.z-player.z)*fz;
      player.touchAcross = (ball.x-player.x)*fz - (ball.z-player.z)*fx;
      player.stride.contactFoot = player.stride.boot(player,player.touchAcross);
      player.touchAge = 0;
      if (!close) player.dribbleFoot = -player.stride.contactFoot;
    }
    const intent = player.speed * (0.88 + dash * 0.3);
    const keep = lerp(0.18, 0.1, magnetMul);
    recordRestartTouch(ball,player);
    ball.vx = ball.vx * keep + player.vx * 0.62 + fx * intent * (0.22 + control * 0.1);
    ball.vz = ball.vz * keep + player.vz * 0.62 + fz * intent * (0.22 + control * 0.1);
    ball.vy *= 0.28;

    const pressSoft = pressure > 0.55 ? 0.7 : 0.45;
    const looseChance = clamp(
      (pressure * (0.09 * pressSoft + dash * 0.16)) *
        (1.1 - drib) *
        (1.05 - player.energy.value * 0.3) *
        (close ? 0.28 : 1) *
        (1.0 - magnetMul * 0.35),
      0,
      0.28,
    );
    if (pressure > .2 && (pressure > 0.48 || dash > 0.55) && rng() < looseChance) return "loose";
  } else {
    // Between touches: keep the ball glued under the stride while running.
    // Dash: weak follow so the ball sits ahead for a challenge.
    const follow =
      lerp(0.32, 0.68, control) * magnetMul * (close ? 1.25 : 1) * (1 - dash * 0.65);
    const dist = player.distTo(ball.x, ball.z);
    const behind = (ball.x-player.x)*stride.x + (ball.z-player.z)*stride.z < 0;
    if (behind && dist > .85 && player.speed > 3) {
      // Brake to recover a trailing touch instead of running away from it.
      const brake = Math.exp(-dt * 6);
      player.vx *= brake;
      player.vz *= brake;
      player.touchTimer = Math.min(player.touchTimer, .05);
    }
    if (follow > 0.01 && dist < reach + 0.75) {
      const error = Math.hypot(tx-ball.x,tz-ball.z);
      const pull = Math.min(1-Math.exp(-dt*(5+follow*12)), 6*dt/Math.max(.001,error));
      ball.x += (tx - ball.x) * pull;
      ball.z += (tz - ball.z) * pull;
      ball.vx = lerp(ball.vx, player.vx + fx * player.speed * 0.055, pull * 0.75);
      ball.vz = lerp(ball.vz, player.vz + fz * player.speed * 0.055, pull * 0.75);
    }
    if (ball.y < BALL_RADIUS + 0.08) ball.y = BALL_RADIUS;
  }

  // Retain beyond collect reach so a take cannot instantly drop (hysteresis).
  if (player.distTo(ball.x, ball.z) > 3.15 + (1 - control) * 0.22 - dash * 0.55) return "loose";
  return "keep";
}

export function firstTouchScatter(control: number, pressure: number, energy: number, aerial: boolean): number {
  const c = stat01(control);
  const air = aerial ? 1.55 : 1;
  return (1 - c) * 0.85 * air + pressure * 0.55 + (1 - energy) * 0.25;
}

export function scaledFirstTouch(control: number, pressure: number, energy: number, aerial: boolean, mul: number): number {
  return firstTouchScatter(control, pressure, energy, aerial) * mul;
}
