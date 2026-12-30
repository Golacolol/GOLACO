import { BALL_GRAVITY, HALF_LENGTH, PENALTY_SPOT } from "../constants";
import { clamp, dist2, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import type { Ball } from "../ball/Ball";

/** True attacking roles — typically poor at organised defending. */
export function isAttackingDefender(player: Player): boolean {
  const s = player.slot;
  return (
    player.position === "ST" ||
    s.includes("ST") ||
    s === "LW" ||
    s === "RW" ||
    s === "LAM" ||
    s === "RAM" ||
    s === "CAM"
  );
}

/**
 * Effective defensive awareness for closing / cover.
 * Attackers read much lower even if the raw attribute is mid-pack.
 */
export function awareness01(player: Player): number {
  const raw = stat01(player.attrs.defensiveAwareness ?? player.attrs.defending);
  if (isAttackingDefender(player)) return raw * 0.38;
  if (player.slot.includes("CM") && !player.slot.includes("DM")) return raw * 0.72;
  return raw;
}

export function aggression01(player: Player): number {
  return stat01(player.attrs.aggression ?? player.attrs.defending);
}

export function reactions01(player: Player): number {
  return stat01(player.attrs.reactions ?? player.attrs.composure);
}

export function closeDownRange(player: Player): number {
  // Slightly shorter engage so carriers get a decision window before the press arrives.
  return 6.2 + awareness01(player) * 11 + aggression01(player) * 2.4;
}

export function selectPressingPlayer(
  defenders: Player[],
  ball: Ball,
  _attackerId: string | null,
): Player | null {
  return selectClosingPlayers(defenders, ball, 1)[0] ?? null;
}

export interface ClosingSelectOpts {
  /** Match skip set (user control, set-piece takers, etc.). */
  skipIds?: Set<string>;
  /** Sticky presser from last tick — avoid frame-to-frame handoff flicker. */
  previousId?: string | null;
  /** Always return a hunter even when everyone is far from the ball. */
  requireCloser?: boolean;
}

function canCloseDown(p: Player, skipIds?: Set<string>): boolean {
  if (p.isGK || p.celebrating || p.sentOff) return false;
  if (p.sliding || p.slideRecoverTimer > 0) return false;
  if (skipIds?.has(p.id)) return false;
  return true;
}

export function selectClosingPlayers(
  defenders: Player[],
  ball: Ball,
  max = 2,
  opts?: ClosingSelectOpts,
): Player[] {
  const pool = defenders
    .filter((p) => canCloseDown(p, opts?.skipIds))
    .map((p) => {
      const aw = awareness01(p);
      const ag = aggression01(p);
      const d = p.distTo(ball.x, ball.z);
      // Attackers engage shorter — but always contest within 12m so the nearest
      // player never stands still while the ball is loose nearby.
      const engage = Math.max(12, closeDownRange(p) * (isAttackingDefender(p) ? 0.55 : 1));
      // Wingers stuck high after turnover shouldn't monopolise the press — midfield/FB lead.
      const wingStuckHigh =
        (p.slot === "LW" || p.slot === "RW" || p.slot === "LM" || p.slot === "RM") &&
        (p.x - ball.x) * p.attackSign > 8;
      const roleBias =
        p.slot.includes("CB") || p.slot.includes("DM") || p.slot === "LB" || p.slot === "RB"
          ? 2.4
          : isAttackingDefender(p)
            ? -6.5
            : wingStuckHigh
              ? -4.2
              : 0;
      const score = d * (1.12 - aw * 0.32) - aw * 6 - ag * 4.5 - roleBias + (wingStuckHigh ? 5.5 : 0);
      return { p, d, engage, score };
    });
  if (!pool.length) return [];
  const ranked = pool.filter((row) => row.d < row.engage).sort((a, b) => a.score - b.score);
  let picked = ranked.slice(0, max).map((row) => row.p);
  const nearest = [...pool].sort((a, b) => a.d - b.d)[0]!;
  // Live defence / far recovery: always have someone reacting to the ball.
  if (!picked.length) {
    if (opts?.requireCloser || nearest.d < 42) return [nearest.p];
    return [];
  }
  // Absolute nearest leads when clearly closer than the role pick.
  if (!picked.some((p) => p.id === nearest.p.id)) {
    const leadDist = picked[0]?.distTo(ball.x, ball.z) ?? 99;
    if (nearest.d + 1.6 < leadDist) {
      picked = [nearest.p, ...picked].slice(0, max);
    } else if (picked.length < max) {
      picked.push(nearest.p);
    }
  }
  // Hysteresis: keep the previous hunter while still near the lead.
  const prevId = opts?.previousId ?? null;
  if (prevId && picked[0]?.id !== prevId) {
    const prev = pool.find((row) => row.p.id === prevId);
    if (prev) {
      const lead = picked[0]!;
      const leadD = lead.distTo(ball.x, ball.z);
      if (prev.d <= leadD + 1.45) {
        picked = [prev.p, ...picked.filter((p) => p.id !== prevId)].slice(0, max);
      }
    }
  }
  return picked;
}

export function jockeyTarget(
  defender: Player,
  ballX: number,
  ballZ: number,
  goalX: number,
  standOffBias = 0.48,
): { x: number; z: number } {
  const toBallX = ballX - goalX;
  const toBallZ = ballZ - 0;
  const len = Math.hypot(toBallX, toBallZ) || 1;
  const aw = awareness01(defender);
  const ag = aggression01(defender);
  // Awareness + team standOffBias sit deeper; aggression closes for a press.
  const standOff = 1.15 + (1 - aw) * 0.5 - ag * 0.55 + standOffBias * 1.1;
  return {
    x: ballX - (toBallX / len) * Math.max(0.55, standOff),
    z: ballZ - (toBallZ / len) * Math.max(0.45, standOff),
  };
}

export function closeDownTarget(
  defender: Player,
  ballX: number,
  ballZ: number,
  goalX: number,
): { x: number; z: number } {
  const jockey = jockeyTarget(defender, ballX, ballZ, goalX);
  const aw = awareness01(defender);
  const react = 0.32 + aw * 0.4 + reactions01(defender) * 0.28;
  return {
    x: defender.x + (jockey.x - defender.x) * react,
    z: defender.z + (jockey.z - defender.z) * react,
  };
}

export interface CoverOpts {
  /** Teammates used for CB line / mark ownership. */
  teammates?: Player[];
  /** Players already closing the ball — don't also mark their man. */
  closerIds?: Set<string>;
  /** Runners already marked this tick (mutated when we claim a mark). */
  markedIds?: Set<string>;
  /** Shared defensive line X for centre-backs. */
  lineX?: number | null;
  /** Loose ball: soften ball-magnet so the block does not collapse onto the ball. */
  looseBall?: boolean;
}

export function coverTarget(
  player: Player,
  ballX: number,
  ballZ: number,
  runners: Player[] = [],
  opts?: CoverOpts,
): { x: number; z: number } {
  const aw = awareness01(player);
  const d = Math.hypot(ballX - player.x, ballZ - player.z);
  const engage = closeDownRange(player);
  const loose = !!opts?.looseBall;
  // Cap ball-magnet so covering players hold formation lines instead of swarming.
  const compact = Math.min(
    loose
      ? d < engage
        ? 0.1 + aw * 0.12
        : 0.05 + aw * 0.06
      : d < engage
        ? 0.28 + aw * 0.42
        : 0.12 + aw * 0.14,
    loose ? 0.22 : 0.48,
  );
  let x = player.anchorX + (ballX - player.anchorX) * compact;
  // Wide anchors keep channel — ball Z pull was collapsing the block after kick-off.
  const lateral =
    Math.abs(player.anchorZ) > 14 ? 0.05 + aw * 0.05 : Math.abs(player.anchorZ) > 8 ? 0.08 + aw * 0.08 : 0.12 + aw * 0.14;
  let z = player.anchorZ + (ballZ - player.anchorZ) * lateral;
  const ownGoal = player.ownGoalX();
  const isCb = player.slot.includes("CB");
  const isScreen = player.slot.includes("DM") || (player.slot.includes("CM") && !player.slot.includes("CAM"));

  // CB pair: share a compact line depth so one doesn't ball-watch alone.
  if (isCb && opts?.lineX != null && Number.isFinite(opts.lineX)) {
    const linePull = 0.55 + aw * 0.3;
    x = x * (1 - linePull) + opts.lineX * linePull;
    const mates = (opts.teammates ?? []).filter((t) => t.id !== player.id && t.slot.includes("CB"));
    if (mates.length) {
      const partner = mates.reduce((a, b) =>
        Math.abs(a.z - player.z) < Math.abs(b.z - player.z) ? a : b,
      );
      const gapZ = player.z - partner.z;
      if (Math.abs(gapZ) < 5.5) {
        z += Math.sign(gapZ || player.anchorZ || 1) * (5.5 - Math.abs(gapZ)) * 0.35;
      } else if (Math.abs(gapZ) > 14) {
        z += (partner.z - player.z) * 0.12;
      }
    }
  }

  // DM/CM screen: sit between ball and own goal rather than pure ball-anchor blend.
  if (isScreen && !isCb) {
    const toBallX = ballX - ownGoal;
    const toBallZ = ballZ;
    const len = Math.hypot(toBallX, toBallZ) || 1;
    const depth = 10 + aw * 6;
    const screenX = ownGoal + (toBallX / len) * depth;
    const screenZ = (toBallZ / len) * depth * 0.35 + player.anchorZ * 0.55;
    const blend = 0.4 + aw * 0.35;
    x = x * (1 - blend) + screenX * blend;
    z = z * (1 - blend) + screenZ * blend;
  }

  // Shadow a dangerous ahead-of-ball runner instead of pure ball-watching.
  if (!isAttackingDefender(player) && runners.length) {
    const dir = player.attackSign;
    let best: Player | null = null;
    let bestThreat = -1;
    for (const r of runners) {
      if (r.isGK || r.side === player.side) continue;
      if (opts?.markedIds?.has(r.id)) continue;
      // Don't also mark a runner a closer is already hunting.
      if (
        opts?.closerIds &&
        opts.teammates?.some((t) => opts.closerIds!.has(t.id) && t.distTo(r.x, r.z) < 3.8)
      ) {
        continue;
      }
      // The opposition runs against our attack axis. Only track a
      // retreating outlet as a fallback when no penetrating run exists.
      if (r.sentOff) continue;
      const ahead = (ballX - r.x) * dir;
      const towardGoal = -r.vx * dir;
      if (ahead < 1.5 && (ahead < -5 || Math.abs(towardGoal) < 3)) continue;
      const gap = player.distTo(r.x, r.z);
      if (gap > 18) continue;
      // Recognise a runner accelerating past the ball before he gets goal-side.
      const breaking = towardGoal > 2 && ahead > -3 && ahead < 8 && gap < 12;
      const threat = (breaking ? aw * 2.4 : 0) + Math.max(0, ahead) * .35 + Math.max(0, towardGoal) * .8
        + (14 - gap) * .15 + (Math.abs(r.z) < 10 ? 1.8 : 0);
      if (threat > bestThreat) {
        bestThreat = threat;
        best = r;
      }
    }
    if (best && bestThreat > 2.2) {
      const mark = 0.35 + aw * 0.4;
      const predict = (.12 + aw * .32) * reactions01(player);
      x = x * (1 - mark) + (best.x + best.vx * predict - dir * 1.4) * mark;
      z = z * (1 - mark) + (best.z + best.vz * predict) * mark;
      opts?.markedIds?.add(best.id);
    }
  }
  return { x, z };
}

/**
 * Average CB cover depth for a compact back line.
 * Optional `blockDepth` (metres from own goal along attack) pulls the line
 * toward a high/mid/low block (Tiki-Tech).
 */
export function centreBackLineX(
  cbs: Player[],
  ballX: number,
  opts?: { blockDepth?: number | null },
): number | null {
  if (!cbs.length) return null;
  let sum = 0;
  for (const cb of cbs) {
    const aw = awareness01(cb);
    const compact = 0.16 + aw * 0.22;
    let x = cb.anchorX + (ballX - cb.anchorX) * compact;
    if (opts?.blockDepth != null && Number.isFinite(opts.blockDepth)) {
      const goal = cb.ownGoalX();
      const attack = cb.attackSign;
      const blockX = goal + attack * opts.blockDepth;
      x = x * 0.55 + blockX * 0.45;
    }
    sum += x;
  }
  return sum / cbs.length;
}

export function nearestPressTargets(defenders: Player[], ball: Ball, max = 2): Player[] {
  return defenders
    .filter((p) => !p.isGK && !p.celebrating)
    .map((p) => ({ p, d: p.distTo(ball.x, ball.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((row) => row.p);
}

export function pressTarget(
  defender: Player,
  ballX: number,
  ballZ: number,
  goalX: number,
): { x: number; z: number } {
  const toBallX = ballX - goalX;
  const toBallZ = ballZ;
  const len = Math.hypot(toBallX, toBallZ) || 1;
  const aw = awareness01(defender);
  const ag = aggression01(defender);
  const standOff = 0.22 + (1 - aw) * 0.28 - ag * 0.08;
  return {
    x: ballX - (toBallX / len) * Math.max(0.12, standOff),
    z: ballZ - (toBallZ / len) * Math.max(0.12, standOff) * 0.35,
  };
}

/** Defensive block height relative to own goal (Tiki-Tech). */
export type DefensiveBlock = "high" | "mid" | "low";

export function defensiveBlockFor(
  ballX: number,
  ownGoalX: number,
  attackSign: number,
  scoreDiff = 0,
  minute01 = 0.5,
): DefensiveBlock {
  const progress = clamp01(((ballX - ownGoalX) * attackSign) / 80);
  // Protect a lead late → drop; chasing → push higher.
  if (scoreDiff > 0 && minute01 > 0.7) return "low";
  if (scoreDiff < 0 && minute01 > 0.65) return "high";
  if (progress > 0.62) return "high";
  if (progress < 0.32) return "low";
  return "mid";
}

function clamp01(n: number): number {
  return clamp(n, 0, 1);
}

/** Depth offset from own goal for the back line by block. */
export function blockLineDepth(block: DefensiveBlock): number {
  if (block === "high") return 28;
  if (block === "low") return 12;
  return 18;
}

/**
 * Contain: hold the goal-side arc without diving in (open-soccer jockey cousin).
 * Slightly wider stand-off than jockeyTarget.
 */
export function containTarget(
  defender: Player,
  ballX: number,
  ballZ: number,
  goalX: number,
  standOffBias = 0.48,
): { x: number; z: number } {
  const jockey = jockeyTarget(defender, ballX, ballZ, goalX, standOffBias);
  const aw = awareness01(defender);
  // Sit off the ball and shade the goal — not a press.
  const standOffExtra = 1.05 + aw * 0.85 + standOffBias * 0.9;
  const toBallX = ballX - goalX;
  const toBallZ = ballZ;
  const len = Math.hypot(toBallX, toBallZ) || 1;
  return {
    x: jockey.x - (toBallX / len) * standOffExtra * 0.55,
    z: jockey.z - (toBallZ / len) * standOffExtra * 0.28,
  };
}

/**
 * Cover shadow: CB holds the line behind a pressing full-back / midfielder.
 */
export function coverShadowTarget(
  cb: Player,
  presser: Player,
  ballX: number,
  ballZ: number,
): { x: number; z: number } {
  const aw = awareness01(cb);
  const dir = cb.attackSign;
  const behind = 3.2 + aw * 2.2;
  return {
    x: presser.x - dir * behind + (ballX - presser.x) * 0.15,
    z: presser.z * 0.55 + ballZ * 0.25 + cb.anchorZ * 0.2,
  };
}

/** True while a team should counter-press after winning/losing the ball. */
export function inCounterPressWindow(ageSec: number, windowSec = 3.4): boolean {
  return ageSec >= 0 && ageSec < windowSec;
}

/**
 * Sideline / weak-foot press trap: shepherd the carrier toward the touchline.
 */
export function pressTrapTarget(
  defender: Player,
  ballX: number,
  ballZ: number,
  goalX: number,
): { x: number; z: number } {
  const base = pressTarget(defender, ballX, ballZ, goalX);
  const touch = Math.sign(ballZ || defender.anchorZ || 1);
  return {
    x: base.x,
    z: base.z + touch * 1.15,
  };
}

void dist2;

/** Read a run from body orientation and visible motion. A defender already
 * checking this shoulder can react sooner to a change of pace. */
export function runnerRead(p:Player, runner:Player) {
  const a=p.attrs;
  const focus=stat01(a.concentration ?? a.composure);
  const skill=.5*awareness01(p)+.3*reactions01(p)+.2*focus;
  const yaw=p.facing+p.lookYaw;
  const sight=((runner.x-p.x)*Math.sin(yaw)+(runner.z-p.z)*Math.cos(yaw)) /
    Math.max(.1,p.distTo(runner.x,runner.z));
  const blind=clamp(-sight,0,1)*(p.trackedRunnerId===runner.id ? .45 : 1);
  const read=skill*(.74+.26*p.energy.value)*(1-blind*(.8-.42*skill));
  const turning=clamp(-(p.vx*runner.vx+p.vz*runner.vz)/36,0,1);
  return {confidence:read,blind,lead:.06+.48*read, cost:1.7*blind+turning*(2-stat01(a.agility ?? a.pace))
    -1.9*read-(p.trackedRunnerId===runner.id ? .65+focus : 0)};
}

/** Retain the last observed direction through a check or cut. Read the
 * new movement faster when facing it. Never consult the attacker's target. */
export function observeRunner(p:Player,runner:Player|undefined,dt:number) {
  if(!runner) {
    p.trackedRunnerId=null;
    p.runnerMemory=0;
    p.runnerMotion=undefined;
    return;
  }
  const same=p.trackedRunnerId===runner.id;
  const {confidence,blind}=runnerRead(p,runner);
  if(!same || !p.runnerMotion) {
    p.runnerMotion={vx:runner.vx*confidence,vz:runner.vz*confidence};
  } else {
    const response=1-Math.exp(-dt/(.045+.2*(1-confidence)+.16*blind));
    p.runnerMotion.vx+=(runner.vx-p.runnerMotion.vx)*response;
    p.runnerMotion.vz+=(runner.vz-p.runnerMotion.vz)*response;
  }
  p.runnerMemory=-runner.vx*p.attackSign>2.6 ? .22+.52*awareness01(p)
    : same ? Math.max(0,p.runnerMemory-dt) : 0;
  p.trackedRunnerId=runner.id;
}

function canTrack(p:Player){
  return !p.sentOff && !p.sliding && !p.prone && !p.getUpTimer && !p.celebrating && p.slideRecoverTimer<=0;
}

/** Stand half-open to keep the pass and the runner in view. */
export function markingStance(p:Player,runner:Player,ball:Ball) {
  const d=Math.max(.1,p.distTo(ball.x,ball.z));
  const weight=(.25+.55*awareness01(p))/Math.max(.1,p.distTo(runner.x,runner.z));
  return {dirX:(ball.x-p.x)/d+(runner.x-p.x)*weight,
    dirZ:(ball.z-p.z)/d+(runner.z-p.z)*weight,priority:55};
}

/** Assign each covering centre-back one forward. Do not chase a player
 * beyond the live line until the ball has been released. */
export function assignCentreBacks(backs: Player[], opponents: Player[], lineX: number, ball: Ball,
  flight?: { receiverId: string; offside?: ReadonlySet<string> }) {
  const marks = new Map<Player, Player>();
  if (!backs.length) return marks;
  const dir = -backs[0]!.attackSign;
  const limit = Math.max(0, lineX * dir, ball.x * dir);
  const danger = (p: Player) => p.x*dir + clamp(p.vx*dir,0,8)*.55 -
    Math.abs(p.z + .35*p.vz)*.25 + (p.id === flight?.receiverId ? 5 : 0);
  const threats = opponents.filter(p => {
    if (!canTrack(p) || p.hasBall || p.isGK || Math.abs(p.z) >= 23) return false;
    if (flight ? flight.offside?.has(p.id) : p.x*dir > limit + .5) return false;
    if (p.slot.includes("ST") || p.position === "ST" || p.slot === "CF") return true;
    // Pick up a late central run without following a winger to the touchline.
    return p.x*dir > 9 && Math.abs(p.z + .45*p.vz) < 16 &&
      (p.vx*dir > 2.1 || p.id === flight?.receiverId) && p.x*dir > lineX*dir - 9;
  }).sort((a,b) => danger(b) - danger(a));
  for (const striker of threats) {
    let nearest: Player | undefined;
    let cost = 18;
    for (const cb of backs) {
      if (marks.has(cb) || !canTrack(cb)) continue;
      const read=runnerRead(cb,striker);
      const gap = cb.distTo(striker.x + read.lead*striker.vx, striker.z + read.lead*striker.vz) + read.cost
        + .22 * Math.abs(cb.anchorZ - striker.z);
      if (gap < cost) { nearest = cb; cost = gap; }
    }
    if (nearest) marks.set(nearest, striker);
  }
  return marks;
}

export function trackForward(cb: Player, striker: Player, ball: Ball, lineX: number, released = false) {
  const dir = -cb.attackSign;
  const anticipation = runnerRead(cb,striker).lead;
  const motion=cb.trackedRunnerId===striker.id && cb.runnerMotion ? cb.runnerMotion : striker;
  if (!cb.slot.includes("CB")) {
    // Cover the inside shoulder and follow a diagonal cut without drifting
    // out towards the touchline when the runner checks back.
    const inside=clamp(striker.z*.08,-1.25,1.25);
    const lead=clamp(motion.vx*dir*anticipation,-.6,2.8);
    return {x:striker.x+dir*(1.45+lead),z:striker.z+motion.vz*anticipation-inside};
  }
  const goalSide = striker.x * dir + 1.45 + clamp(motion.vx * dir * anticipation, -.5, 2);
  const line = lineX * dir;
  // Hold the line against a dropping nine. Cover a run into the box.
  const depth = clamp(goalSide, line - 6, Math.max(line + 3, ball.x * dir + 1, released ? goalSide : line));
  const shade = clamp((ball.z - striker.z) * .08, -1, 1);
  return { x: dir * depth, z: striker.z + motion.vz * anticipation + shade };
}

/** Respond to the visible burst, without reading the attacking team's plan.
 * Leave the first presser and centre-back assignments intact. */
export function pickUpRuns(marks:Map<Player,Player>, defenders:Player[], opponents:Player[],
    lineX:number, ball:Ball, flight?:{receiverId:string; offside?:ReadonlySet<string>}) {
  if (!defenders.length) return;
  const dir=-defenders[0].attackSign;
  const assigned=new Set(marks.values());
  const retained=(p:Player,runner:Player)=>p.trackedRunnerId===runner.id && p.runnerMemory>0;
  // An inward diagonal can threaten the box before a winger reaches
  // sprint speed. Only act early if this defender can see the movement.
  const cuttingIn=(p:Player)=>p.x*dir>14 && p.vx*dir>1 && Math.abs(p.z)>8 &&
    Math.abs(p.z)<24 && p.vz*Math.sign(p.z)<-2.4;
  // Pick up a lateral run across the box even before the runner turns
  // towards goal. Only use observed motion and the position of the ball.
  const acrossBox=(p:Player)=>p.x*dir>32 && Math.abs(p.z)<16 && Math.abs(p.vz)>2.2 &&
    (ball.z-p.z)*p.vz>0 && p.vx*dir>-.75;
  // A trailing option can be a pass away from goal. Track a moving
  // threat through the inside channel without following deep midfielders.
  const arriving=(p:Player)=>ball.x*dir>29 && p.x*dir>20 && p.vx*dir>3 && Math.abs(p.z)<15 &&
    (Math.abs(p.z)<5 || p.z*ball.z<0 || p.z*p.vz<0) &&
    (p.x-ball.x)*dir > -9 && (p.x-ball.x)*dir < 2;
  const runners=opponents.filter(p=>!p.hasBall && !p.isGK && canTrack(p) &&
    !assigned.has(p) && p.x*dir>2 && ((p.x-ball.x)*dir > -4 || arriving(p)) &&
    (p.vx*dir>2.6 || cuttingIn(p) || acrossBox(p) || flight?.receiverId===p.id || defenders.some(d=>retained(d,p))) &&
    (flight ? !flight.offside?.has(p.id) : p.x*dir<=Math.max(lineX*dir,ball.x*dir)+.4));
  runners.sort((a,b)=>(b.x-a.x)*dir + (b.vx-a.vx)*dir*.55);
  for (const runner of runners) {
    let marker:Player|undefined, best=13;
    for (const p of defenders) {
      if (marks.has(p) || !canTrack(p)) continue;
      const wide=/^[LR]W?B$/.test(p.slot);
      if (!wide && !/DM|CM|^[LR]M$/.test(p.slot)) continue;
      const staying=retained(p,runner);
      const weakSide=arriving(runner) && ball.z*runner.z<0 && Math.abs(ball.z)>6;
      if (wide && (Math.abs(runner.z)<(staying || weakSide ? 5 : 9) || p.z*runner.z<0)) continue;
      const read=runnerRead(p,runner);
      // Picking up a delayed run requires a shoulder check. A defender
      // already following it can rely on their last observation.
      if (!staying && arriving(runner) && (runner.x-ball.x)*dir<=-4 &&
          read.blind>.35 && read.confidence<.55 && flight?.receiverId!==runner.id) continue;
      if (!staying && runner.vx*dir<=2.6 && flight?.receiverId!==runner.id &&
          (!(cuttingIn(runner) || acrossBox(runner)) || read.confidence<.6 || read.blind>.25)) continue;
      const gap=p.distTo(runner.x+runner.vx*read.lead,runner.z+runner.vz*read.lead);
      const cost=gap + (wide && Math.abs(runner.z)>16 ? -1 : 0) + read.cost;
      if (cost<best) { best=cost; marker=p; }
    }
    if (marker) marks.set(marker,runner);
  }
}

/** Anticipate the last two strides, including an inward far-post run. */
export function inBoxRun(q:Player,dir:number) {
  return q.x*dir>31 && Math.abs(q.z)<13 ||
    q.x*dir>26 && q.vx*dir>2 && (q.x+.65*q.vx)*dir>31 && Math.abs(q.z+.65*q.vz)<13;
}

/** One spare defender covers the gap behind the player pressing wide.
 * Stay inside the ball, between the presser and the central receivers. */
export function boxCover(available:Player[],marks:Map<Player,Player>,ball:Ball,press:Player) {
  const dir=-press.attackSign, depth=ball.x*dir;
  if(depth<34 || Math.abs(ball.z)<7 || press.distTo(ball.x,ball.z)>8) return;
  let best=10, cover;
  for(const q of marks.values()){
    if(!inBoxRun(q,dir) || Math.abs(q.z)>8 || Math.abs(q.z-ball.z)<6) continue;
    const x=q.x+.35*q.vx, z=q.z+.35*q.vz;
    const fraction=clamp(5/Math.max(1,Math.abs(ball.z-z)),.32,.7);
    const spotX=dir*Math.min(HALF_LENGTH-2,depth+(x*dir-depth)*fraction+.55);
    const spotZ=ball.z+(z-ball.z)*fraction;
    if(press.distTo(spotX,spotZ)<3 || [...marks.keys()].some(p=>p.distTo(spotX,spotZ)<2.5)) continue;
    for(const p of available){
      if(p===press || marks.has(p) || !canTrack(p) || p.isGK || !/CB|DM|CM|^[LR]W?B$/.test(p.slot)) continue;
      if(p.z*ball.z<0 && Math.abs(p.z)>3) continue;
      const cost=p.distTo(spotX,spotZ)+.25*Math.abs(q.z)+.15*Math.abs(x*dir-42);
      if(cost<best){best=cost;cover={player:p,x:spotX,z:spotZ};}
    }
  }
  return cover;
}

/** Read the return pass from the carrier's position and the runner's
 * observed stride. A forward already attacking a post is a separate job. */
function spotThreat(ball:Ball,dir:number,q:Player,motion:{vx:number;vz:number}) {
  const depth=ball.x*dir;
  if(depth<38 || Math.abs(ball.z)<6 || Math.abs(ball.z-q.z)<4 || (ball.x-q.x)*dir<1.5) return 0;
  const x=q.x*dir+clamp(.55*motion.vx*dir,-1,4);
  const z=q.z+clamp(.55*motion.vz,-3,3);
  const distance=Math.hypot(x-(HALF_LENGTH-PENALTY_SPOT),z);
  return clamp((6-distance)/4,0,1)*clamp((depth-x)/3,0,1);
}

/** Fill gaps left by the centre backs. At the byline a dangerous receiver
 * often checks backwards or stops completely. Keep the far full-back on
 * the weak side and let a midfielder screen the pull-back. */
export function markBoxRunners(marks:Map<Player,Player>, available:Player[], opponents:Player[],
    ball:Ball, line:number, fromZ:number, flight?:{receiverId:string;offside?:ReadonlySet<string>}) {
  if (!available.length) return;
  const dir=-available[0].attackSign;
  // Hand over only when the replacement is already close enough to
  // take responsibility. Keep the centre back free to cover the press.
  for(const [cb,q] of marks){
    if(!cb.slot.includes("CB")) continue;
    if(q.x*dir<29 || Math.abs(q.z)>13 || cb.distTo(q.x,q.z)<5) continue;
    const far=q.z*fromZ<0 && Math.abs(q.z)>3;
    const trailing=(ball.x-q.x)*dir>2 && Math.abs(q.z)<9;
    if(!far && !trailing) continue;
    let next:Player|undefined, best=5;
    for(const p of available){
      if(marks.has(p) || !canTrack(p) || p.isGK) continue;
      if(!(far && /^[LR]W?B$/.test(p.slot) && p.z*q.z>0) &&
         !(trailing && /DM|CM|^[LR]M$/.test(p.slot))) continue;
      const read=runnerRead(p,q);
      const gap=p.distTo(q.x+read.lead*q.vx,q.z+read.lead*q.vz);
      if(read.confidence>.4 && gap<best && gap+3<cb.distTo(q.x+read.lead*q.vx,q.z+read.lead*q.vz)){
        next=p; best=gap;
      }
    }
    if(next){ marks.delete(cb); marks.set(next,q); }
  }
  const taken=new Set(marks.values());
  const runners=opponents.filter(q=>canTrack(q) && !q.isGK && !q.hasBall && !taken.has(q) &&
    (!flight || q.id!==ball.lastTouchId) && inBoxRun(q,dir) &&
    (flight ? !flight.offside?.has(q.id) : q.x*dir<=Math.max(line*dir,ball.x*dir)+.4));
  // Keep the weak-side full-back on a close far-post run and the
  // midfielder on the player checking for a cutback. Reassess on release.
  if(!flight) for(const p of available){
    if(!p.trackedRunnerId || !canTrack(p) || marks.has(p)) continue;
    const q=runners.find(r=>r.id===p.trackedRunnerId);
    if(!q || taken.has(q) || p.distTo(q.x,q.z)>=4) continue;
    const far=/^[LR]W?B$/.test(p.slot) && q.z*fromZ<0 && Math.abs(q.z)>3;
    const late=/DM|CM|^[LR]M$/.test(p.slot) && (ball.x-q.x)*dir>1 && Math.abs(q.z)<8;
    if(far || late){
      marks.set(p,q);
      taken.add(q);
    }
  }
  // Before allocating the remaining post runs, reserve one free midfielder
  // for the most dangerous central arrival. Keep existing close marks intact.
  if(!flight && ball.x*dir>=38){
    let pair:{p:Player;q:Player}|undefined, best=0;
    for(const q of runners){
      if(taken.has(q)) continue;
      const threat=spotThreat(ball,dir,q,q);
      if(!threat) continue;
      for(const p of available){
        if(marks.has(p) || !canTrack(p) || p.isGK || !/DM|CM|^[LR]M$/.test(p.slot)) continue;
        const read=runnerRead(p,q);
        const gap=p.distTo(q.x+read.lead*q.vx+dir,q.z+read.lead*q.vz);
        const score=threat*read.confidence-gap/15;
        if(score>best){pair={p,q};best=score;}
      }
    }
    if(pair){marks.set(pair.p,pair.q);taken.add(pair.q);}
  }
  const danger=(q:Player)=>q.x*dir-.4*Math.abs(q.z)+.42*q.vx*dir+(q.id===flight?.receiverId ? 12 : 0);
  runners.sort((a,b)=>danger(b)-danger(a));
  for (const q of runners) {
    if(taken.has(q)) continue;
    const far=q.z*fromZ<0 && Math.abs(q.z)>3;
    const late=q.x*dir<40 && Math.abs(q.z)<9;
    let best=13, marker:Player|undefined;
    for (const p of available) {
      if (!canTrack(p) || marks.has(p) || p.isGK) continue;
      const wide=/^[LR]W?B$/.test(p.slot);
      const mid=/DM|CM|^[LR]M$/.test(p.slot);
      if (!wide && !mid && !p.slot.includes("CB")) continue;
      if (wide && p.z*q.z<0 && Math.abs(q.z)>3) continue;
      const read=runnerRead(p,q);
      const gap=p.distTo(q.x+q.vx*read.lead,q.z+q.vz*read.lead);
      const fit=late && mid ? 2.8 : far && wide ? 2.4 : 0;
      const cost=gap+read.cost-fit;
      if (cost<best) {best=cost;marker=p;}
    }
    if (marker) marks.set(marker,q);
  }
}

/** Before release stay goal-side. As the pass comes across, step onto the
 * passing line only if the hips and supporting foot can make the turn. */
export function boxMarkTarget(p:Player,q:Player,ball:Ball,released:boolean) {
  const dir=-p.attackSign;
  const read=runnerRead(p,q);
  const v=p.trackedRunnerId===q.id && p.runnerMotion ? p.runnerMotion : q;
  const dx=ball.x-q.x,dz=ball.z-q.z,d=Math.max(.1,Math.hypot(dx,dz));
  const speed=Math.hypot(ball.vx,ball.vz);
  // A pass travelling across the box may be going to another runner.
  // Stay goal-side unless the observed trajectory enters this player's reach.
  const vx=ball.vx-v.vx, vz=ball.vz-v.vz;
  const eta=-(vx*dx+vz*dz)/(vx*vx+vz*vz || 1);
  const closing=released && -(ball.vx*dx+ball.vz*dz)/d>1 && eta>0 &&
    Math.hypot(dx+vx*eta,dz+vz*eta)<2.6+Math.min(1,eta);
  const alignment=(Math.sin(p.facing)*dx+Math.cos(p.facing)*dz)/d;
  const agility=stat01(p.attrs.agility??p.attrs.pace);
  const strain=clamp(.32*(1-alignment)+.23*(p.plant?.load??0)+.3*p.stumbleWeight,0,1);
  const ready=read.confidence*(1-strain*(1-.55*agility));
  const lead=closing ? Math.min(read.lead,d/Math.max(1,speed)) : read.lead;
  // Delay stepping across the runner until the flight can be met.
  // On a high cross keep the goal-side shoulder while the ball is overhead.
  const high=closing && ball.y>2.4 && (ball.vy>0 || ball.y+ball.vy*lead-.5*BALL_GRAVITY*lead*lead>2.4);
  // The player who wins the race to the ball has a separate pursuit target.
  // Other markers shade the passing lane without giving up the inside shoulder.
  // Once goal-side, move partway into the lane before the pass. Keep
  // room for a stronger step on release and leave aerial marks unchanged.
  const threat=!released && ball.ownerId ? spotThreat(ball,dir,q,v) : 0;
  const screen=(p.x-q.x)*dir>=0 ? threat*ready : 0;
  const step=high ? .2+.35*ready : closing ? .55+ready*1.1 : .22+.45*ready;
  const depth=high ? 1.1-.35*ready : closing ? 1.05-1.28*ready : 1.25-.5*ready;
  const shoulder=clamp(dir*v.vx*lead,-1.5,2.6)+depth+dir*step*dx/d;
  // A runner checking back can reverse again. Hold a small goal-side cushion
  // even when the observed velocity still points away from goal.
  let x=q.x+dir*Math.max(closing && !high ? .35 : .75,shoulder);
  let z=q.z+clamp(v.vz*lead,-2.6,2.6)+step*dz/d;
  if(screen>0){
    // Meet the lane from the projected receiver back towards the ball.
    // Adding depth to the lane itself would leave a gap in front of us.
    const rx=q.x+clamp(v.vx*lead,-1.5,1.5), rz=q.z+clamp(v.vz*lead,-2,2);
    const fraction=Math.min(.4,1.55/Math.max(1,Math.hypot(ball.x-rx,ball.z-rz)));
    const lane=rx+(ball.x-rx)*fraction;
    x+=(dir*Math.max(dir*lane,dir*q.x+.75)-x)*screen;
    z+=(rz+(ball.z-rz)*fraction-z)*screen;
  }
  return {x,z,ready,screening:screen>.15};
}
