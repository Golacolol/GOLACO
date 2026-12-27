import { clamp, normalize2, stat01 } from "../../core/math";
import type { Ball } from "./Ball";
import type { Player } from "../players/Player";
import { aerialReachIndex } from "../players/PlayerStats";
import { headerElevation, JUMP_DURATION_CUE, startJump } from "../players/PoseMotion";
import { BALL_GRAVITY, BALL_RADIUS } from "../constants";

export type HeaderKind = "clear" | "flick" | "nod" | "goal";

/** Height in cm from the procedural player scale. */
export function playerHeightCm(player: Player): number {
  return Math.round(player.height * 100);
}

export function aerialReachBonus(player: Player): number {
  return aerialReachIndex(player.attrs, playerHeightCm(player));
}

/** True when the ball is in header contest range (not a ground collect). */
export function isAerialBall(ball: Ball, incomingAerial = false): boolean {
  return ball.y > 1.28 || incomingAerial || (ball.y > 0.95 && ball.vy > 2.2);
}

/** Maximum reach is for anticipating the flight. Contact uses the current pose. */
export function aerialContestReach(p: Player, speed: number) {
  const reach = .53 + .29*stat01(p.attrs.heading ?? p.attrs.finishing)
    + .13*aerialReachBonus(p) + (speed < 1 ? .06 : 0);
  return {reach, yMax: p.height + BALL_RADIUS + headerElevation(p,true)};
}

export function aerialStance(p:Player, ball:Ball) {
  const dx=ball.x-p.x, dz=ball.z-p.z;
  const d=Math.hypot(dx,dz);
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const speed=Math.hypot(ball.vx,ball.vz);
  const facing=speed>1 ? -(sin*ball.vx+cos*ball.vz)/speed : 0;
  const behind=clamp(-(sin*dx+cos*dz)/.72,0,1);
  const approach=clamp((p.vx*dx+p.vz*dz)/(5*Math.max(.3,d)),-1,1);
  const balance=stat01(p.attrs.balance ?? p.attrs.strength);
  const stability=clamp(.5+.5*balance-.32*behind-.18*Math.max(0,-approach)
    -.24*p.stumbleWeight-.16*(1-p.energy.value),0,1);
  return {facing,behind,approach,stability};
}

export function canMeetAerial(p:Player, ball:Ball, speed:number):boolean {
  if (p.sliding || p.slideRecoverTimer>0 || p.prone || p.ballControlLockout>0) return false;
  const d=p.distTo(ball.x,ball.z);
  if (ball.y<1.35) return d<1.35 && headerElevation(p)<.15;
  if (ball.y<p.height+headerElevation(p)-.56) return false;
  if (p.headerCooldown>.05 || ball.y>p.height+BALL_RADIUS+headerElevation(p)) return false;
  const {reach}=aerialContestReach(p,speed);
  if (d>reach) return false;
  const {behind,stability}=aerialStance(p,ball);
  return d<=reach*(.9+.13*stability-.28*behind);
}

/** Read the descending flight before the ball enters touching distance.
 * A late reader has less time to spring. A missed leap still has to land. */
export function anticipateHeader(p:Player, ball:Ball):void {
  p.headerLoad=0;
  if (p.isGK || p.sentOff || p.sliding || p.prone || p.slideRecoverTimer>0 || p.aerialFinish || p.getUpTimer>0 ||
      p.jumpTimer>0 || p.jumpRecovery>0 || p.headerCooldown>0 || p.kickTimer>0 ||
      p.ballControlLockout>0 || ball.y<p.height || p.distTo(ball.x,ball.z)>9) return;
  const peak=headerElevation(p,true);
  const height=ball.y-p.height-peak;
  // Backspin holds a cross up, topspin brings the meeting point forward.
  const gravity=BALL_GRAVITY-clamp(ball.spinX*2.8,-6,6);
  const disc=ball.vy**2+2*gravity*height;
  if (disc<0) return;
  const t=(ball.vy+Math.sqrt(disc))/gravity;
  const duration=JUMP_DURATION_CUE+.14*peak;
  const awareness=(p.x*p.attackSign>0 ? p.attrs.attackingAwareness : p.attrs.defensiveAwareness);
  const read=.56*stat01(p.attrs.reactions ?? p.attrs.composure)+.44*stat01(awareness ?? p.attrs.composure);
  const launch=duration*.4-.095*(1-read);
  if (t<0 || t>launch+.12) return;
  const bend=.5*t*t*clamp(ball.spinY*.55,-1,1);
  const dx=ball.x-p.x+(ball.vx-p.vx)*t-ball.vz*bend;
  const dz=ball.z-p.z+(ball.vz-p.vz)*t+ball.vx*bend;
  const gap=Math.hypot(dx,dz);
  if (gap>1.05+.44*read) return;
  // A fast cross can pass beside the runner even if the peak looks close.
  // Check the nearest point during the short forehead-height window.
  const rx=ball.vx-p.vx, rz=ball.vz-p.vz;
  const shift=clamp(-(dx*rx+dz*rz)/Math.max(.01,rx*rx+rz*rz),-Math.min(.06,t),.1);
  const miss=Math.hypot(dx+rx*shift,dz+rz*shift);
  const {reach}=aerialContestReach(p,Math.hypot(ball.vx,ball.vz));
  if (miss>reach+.08+.18*(1-read)) return;
  if (t>launch) {
    p.headerLoad=1-(t-launch)/.12;
    return;
  }
  // Commit the take-off before the stride releases its supporting boot.
  const sin=Math.sin(p.facing), cos=Math.cos(p.facing);
  const across=dx*cos-dz*sin;
  const back=clamp(-(dx*sin+dz*cos)/.8,0,1);
  const balance=stat01(p.attrs.balance??p.attrs.strength);
  const support=p.plant??p.stride.support;
  const lead=support && support.load>.2 ? -support.foot :
    Math.abs(across)>.1 ? Math.sign(across) : -p.stride.contactFoot;
  const stretch=clamp((gap-.35)/.95,0,1);
  const strain=clamp(.42*back+.32*stretch+.32*p.stumbleWeight+.25*(p.plant?.load??0),0,1);
  const squeeze=p.boxContact?.strain ?? 0;
  const spring=1-strain*(.36-.18*balance)-squeeze*(.19-.09*balance);
  p.headerLeap={lead,spring,peak:peak*spring};
  startJump(p,duration);
  p.jumpRecovery=duration+.22-.12*balance+.16*(1-spring);
  p.energy.spend(.008);
}

export function aerialTimingScore(p:Player, ball:Ball, timingMul=1):number {
  const height=p.height+headerElevation(p);
  if (ball.y>height+BALL_RADIUS+.18) return .05;
  const fit=clamp(1-Math.abs(ball.y-height+.06)/.72,0,1);
  const phase=p.jumpTimer>0 ? 1-p.jumpTimer/Math.max(.01,p.jumpDuration) : 0;
  const timing=p.jumpTimer>0 ? clamp(1-Math.abs(phase-.4)/.43,0,1)
    : ball.y<p.height-.06 ? .56 : .25;
  const descent=clamp((1-ball.vy)/5,0,1);
  return clamp((.33*fit+.51*timing+.24*descent)*clamp(timingMul,.55,1.45),.02,1.35);
}

/** A player across the delivery can hold the lane with a shoulder.
 * Players separated by more than a shoulder width cannot lean on each other. */
export function headerLeverage(p:Player, rival:Player, ball:Ball) {
  const dx=rival.x-p.x, dz=rival.z-p.z;
  const distance=Math.hypot(dx,dz);
  if (distance<.01 || distance>=1.12 || ball.y<1.35) return {bonus:0,brace:0};
  const near=clamp((1.12-distance)/.48,0,1);
  const side=(dx*Math.cos(p.facing)-dz*Math.sin(p.facing))/distance;
  const lane=(dx*ball.vx+dz*ball.vz)/(distance*Math.max(4,Math.hypot(ball.vx,ball.vz)));
  const base=.48*stat01(p.attrs.strength)+.32*stat01(p.attrs.balance??p.attrs.strength)
    +.2*aerialStance(p,ball).stability;
  const contact=p.boxContact?.rivalId===rival.id ? p.boxContact : undefined;
  const leverage=contact ? contact.load*.24*contact.brace-.19*contact.strain : 0;
  return {bonus:near*(.19*lane+.34*(base-.65)+.1*Math.abs(side)*base+leverage),
    brace:near*side*(1-.36*base)};
}

/** Higher = more likely to win the jump. */
export function aerialContestScore(
  player: Player,
  ballX: number,
  ballZ: number,
  ball?: Ball,
  timingMul = 1,
): number {
  const stance = ball ? aerialStance(player,ball) : null;
  const shape = stance ? .45*stance.stability + .24*stance.approach
    + .15*stance.facing - .43*stance.behind : 0;
  const air = aerialReachBonus(player);
  const dist = player.distTo(ballX, ballZ);
  const jump = stat01(player.attrs.jumping ?? player.attrs.strength);
  const heightCm = playerHeightCm(player);
  const heightTerm = clamp((heightCm - 170) / 35, -0.35, 0.55);
  const timing = ball ? aerialTimingScore(player, ball, timingMul) : 0.45 * timingMul;
  return (
    1.95 -
    dist +
    stat01(player.attrs.heading ?? player.attrs.finishing) * 0.58 +
    air * 0.52 +
    jump * 0.42 +
    heightTerm * 0.38 +
    stat01(player.attrs.strength) * 0.14 +
    timing * 1.12 + shape +
    (player.isGK ? 0.4 + stat01(player.attrs.gkHandling ?? player.attrs.composure) * 0.28 : 0)
  );
}

/**
 * Resolve a contested header between nearby jumpers.
 * Cross-side duels use a weighted dice roll (same spirit as ground contests).
 */
export function resolveAerialDuel(
  challengers: Player[],
  ball: Ball,
  rng: () => number = Math.random,
  upsetMul = 1,
  timingMul = 1,
): { winner: Player; opponent?: Player; contested: boolean; margin: number } | null {
  if (!challengers.length) return null;
  if (challengers.length === 1) {
    return { winner: challengers[0]!, contested: false, margin: 1.5 };
  }

  const ranked = challengers
    .map((p) => ({ p, score: aerialContestScore(p, ball.x, ball.z, ball, timingMul) }))
    .sort((a, b) => b.score - a.score);

  const sides = new Set(challengers.map((c) => c.side));
  if (sides.size < 2) {
    return {
      winner: ranked[0]!.p,
      contested: false,
      margin: ranked[0]!.score - (ranked[1]?.score ?? ranked[0]!.score - 1),
    };
  }

  const bestHome = ranked.find((r) => r.p.side === "home");
  const bestAway = ranked.find((r) => r.p.side === "away");
  if (!bestHome || !bestAway) {
    return { winner: ranked[0]!.p, contested: true, margin: 0.2 };
  }

  const a = bestHome.score+headerLeverage(bestHome.p,bestAway.p,ball).bonus;
  const b = bestAway.score+headerLeverage(bestAway.p,bestHome.p,ball).bonus;

  const softUpset = clamp(upsetMul, 0.45, 1.55);
  // Soften mismatches so a well-timed smaller jumper can still pinch one.
  let homeChance = clamp(0.5 + .4*Math.tanh((a-b)*1.15), 0.1, 0.9);
  homeChance = 0.5 + (homeChance - 0.5) / softUpset;
  homeChance = clamp(homeChance, 0.12, 0.88);
  const winner = rng() < homeChance ? bestHome.p : bestAway.p;
  const margin = Math.abs(a - b);
  return { winner, opponent:winner===bestHome.p ? bestAway.p : bestHome.p, contested: true, margin };
}

/**
 * Prefer a controlled collect (chest/foot) whenever the ball is takeable.
 * Headers are for high / contested / goal-mouth situations — never chain-spam.
 */
export function shouldHeaderContest(opts: {
  ballY: number;
  contested: boolean;
  heading: number;
  control: number;
  incomingAerial: boolean;
  ballVy?: number;
  ballSpeed?: number;
  headerCooldown?: number;
}): boolean {
  if ((opts.headerCooldown ?? 0) > 0.05) return false;
  if (opts.ballY < 1.18 && !opts.incomingAerial) return false;

  const speed = opts.ballSpeed ?? 0;
  const descending = (opts.ballVy ?? -1) < 1.2;
  // Trap window: ball dropping into body height with enough control.
  const canTrap =
    opts.ballY < 1.68 &&
    descending &&
    opts.control >= 0.42 &&
    speed < 10.2 + opts.control * 4 &&
    !opts.incomingAerial;
  if (canTrap && !opts.contested) return false;
  if (canTrap && opts.contested && opts.control + 0.1 >= opts.heading) return false;

  // Incoming set-piece / lofted service: prefer the header once it hangs or is contested.
  if (opts.incomingAerial && opts.ballY > 1.35) {
    if (opts.contested || opts.ballY > 1.72) return true;
    if (opts.heading + 0.08 >= opts.control && opts.ballY > 1.55) return true;
  }
  // Truly high / hot aerials: header is the only honest option.
  if (opts.ballY > 2.05) return opts.heading > 0.28 || opts.contested || opts.incomingAerial;
  if (opts.contested && opts.ballY > 1.48) return true;
  if (opts.ballY > 1.72) return opts.heading > opts.control + 0.02 || opts.incomingAerial;
  // Soft loft: nod on when heading is competitive.
  return opts.heading > opts.control + 0.1 && opts.ballY > 1.42;
}

export function pickAerialFlickTarget(
  winner: Player,
  teammates: Player[],
  ballX: number,
  ballZ: number,
): Player | null {
  const dir = winner.attackSign;
  let best: Player | null = null;
  let bestScore = -1;
  for (const mate of teammates) {
    if (mate.id === winner.id || mate.isGK || mate.sentOff) continue;
    const ahead = (mate.x - ballX) * dir;
    if (ahead < 2.5 || ahead > 22) continue;
    const lateral = Math.abs(mate.z - ballZ);
    if (lateral > 16) continue;
    const gap = winner.distTo(mate.x, mate.z);
    if (gap < 3.5 || gap > 20) continue;
    const score = ahead * 0.55 - lateral * 0.12 + (14 - gap) * 0.08 + stat01(mate.attrs.heading ?? 50) * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return bestScore > 1.2 ? best : null;
}

/** Build a realistic header impulse (clear / flick / nod / goal). */
export function headerKickVector(
  winner: Player,
  kind: HeaderKind,
  aimX: number,
  aimZ: number,
  ball?: Ball,
  contested = false,
) {
  const head = stat01(winner.attrs.heading ?? winner.attrs.finishing);
  const str = stat01(winner.attrs.strength);
  const dir = normalize2(aimX - winner.x, aimZ - winner.z);
  let power = 8;
  let lift = 2.4;
  if (kind === "clear") {
    power = 12 + head * 6 + str * 4;
    lift = 4.2 + (1 - head) * 1.8;
  } else if (kind === "flick") {
    power = 9 + head * 5;
    lift = 3.4 + head * 1.6;
  } else if (kind === "nod") {
    power = 7.5 + head * 4;
    lift = 1.1 + head * 0.9;
  } else {
    // goal header — driven downward / flat
    power = 11 + head * 7 + str * 2;
    lift = 0.85 + (1 - head) * 0.7;
  }
  let error = 0, turn = 0;
  if (ball) {
    const stance = aerialStance(winner,ball);
    const sin=Math.sin(winner.facing), cos=Math.cos(winner.facing);
    turn=dir.x*cos-dir.z*sin;
    const twist=clamp((1-dir.x*sin-dir.z*cos)*.5,0,1);
    const timing=clamp(aerialTimingScore(winner,ball),0,1);
    const composure=stat01(winner.attrs.composure);
    const pressure=contested ? .23*(1-.55*str-.45*composure)
      +(winner.boxContact?.strain??0)*(.2-.09*timing) : 0;
    // A shoulder-side contact glances off the forehead. Retain a share
    // of the incoming flight, especially on an awkward, late stretch.
    const offset=(ball.x-winner.x)*cos-(ball.z-winner.z)*sin;
    const edge=clamp((Math.abs(offset)-.22)/.55,0,1);
    const glance=clamp(.6*edge+.4*stance.behind+.26*Math.abs(winner.headerBrace),0,1)
      *(1-.5*head-.25*timing);
    const quality=clamp(.42*head+.34*timing+.24*stance.stability
      -twist*(kind==="flick" ? .08 : .29)-pressure-.35*glance,0,1);
    const speed=Math.hypot(ball.vx,ball.vz);
    if (speed>1 && glance>0) {
      const carry=glance*clamp(speed/15,0,1)*(kind==="flick" ? .55 : .35);
      const aim=normalize2(dir.x+carry*ball.vx/speed,dir.z+carry*ball.vz/speed);
      dir.x=aim.x;
      dir.z=aim.z;
      turn=dir.x*cos-dir.z*sin;
    }
    const momentum=clamp((winner.vx*dir.x+winner.vz*dir.z)/7,-1,1);
    power*=.66+.42*quality+.1*momentum;
    error=(1-quality)*(kind==="goal" ? 6 : 4);
    if (kind==="goal") {
      // Get over the ball from close range, leave lift on a longer effort.
      const close=clamp((13-winner.distTo(aimX,aimZ))/7,0,1);
      lift+=1.8*(1-quality)-2.7*close*quality*timing;
    } else if (kind==="clear") lift+=.85*(1-quality);
    else if (kind==="nod") lift-=.95*quality;
  }
  // Hang time scale with gravity so lofted headers still challenge keepers.
  lift *= BALL_GRAVITY / 15.4;
  return {
    vx: dir.x * power,
    vz: dir.z * power,
    vy: lift,
    error, turn,
    power,
    lift,
  };
}

/** Prefer punch when a high cross is crowded in the box. */
export function preferKeeperPunch(opts: {
  ballY: number;
  ballSpeed: number;
  handling: number;
  inSix: boolean;
  traffic: number;
}): boolean {
  if (opts.ballY < 1.55) return false;
  if (opts.inSix && opts.traffic < 2 && opts.handling > 0.62) return false;
  const crowd = clamp(opts.traffic / 3, 0, 1);
  const high = clamp((opts.ballY - 1.4) / 1.4, 0, 1);
  const hot = clamp((opts.ballSpeed - 8) / 12, 0, 1);
  return crowd * 0.45 + high * 0.35 + hot * 0.25 + (1 - opts.handling) * 0.2 > 0.52;
}
