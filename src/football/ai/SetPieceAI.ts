import { routineFreeKick } from "./FreeKickDecision";
import { runnerRead } from "./DefensiveAI";
import { clamp, stat01 } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH, PENALTY_AREA_LENGTH, SIX_YARD_LENGTH, SIX_YARD_WIDTH } from "../constants";
import { defendGoalX } from "../pitch/PitchEnds";
import { inPenaltyArea, inSixYardArea } from "../pitch/PitchZones";
import type { Player } from "../players/Player";
import type { Side } from "../players/Player";

export type SetPieceKind = "CORNER" | "GOAL_KICK" | "THROW_IN" | "FREE_KICK" | "PENALTY";

/** Corner / FK delivery script (OpenSWOS-style routines, reimplemented). */
export type CornerRoutine = "near_post" | "centre" | "far_post" | "short" | "edge";
export type SetPieceScript = CornerRoutine | "wall_charge";

/** Three quarters into the box. A strong reader is a little more likely
 * to spot a short option. Reroll a repeat once, independently per team. */
export function chooseCorner(vision:number, previous?:CornerRoutine, rng:()=>number=Math.random):CornerRoutine {
  const pick=():CornerRoutine=>{
    const roll=rng();
    if (roll<.16+.04*clamp(vision/100,0,1)) return "short";
    if (roll<.26) return "edge";
    if (roll<.51) return "near_post";
    if (roll<.77) return "centre";
    return "far_post";
  };
  const first=pick();
  return first===previous ? pick() : first;
}

export interface SetPieceContext {
  kind: SetPieceKind;
  takingSide: "home" | "away";
  ballX: number;
  ballZ: number;
  takerId?: string | null;
  endsFlipped?: boolean;
  /** Optional delivery script — shapes attacking runs. */
  script?: SetPieceScript;
  setupTime?: number;
  /** Seconds until the expected kick, or since actual contact. */
  releaseIn?: number;
  deliveryAge?: number;
  targetId?: string;
  marks?: ReadonlyMap<string, Mark>;
  /** After the kick: hold box shape and contest the flight instead of pushing out. */
  phase?: "setup" | "delivery";
  /** Predicted / scripted landing for delivery-phase contests. */
  landing?: { x: number; z: number } | null;
}

/** Pick a corner/FK script from taker vision + situation. */
export function chooseSetPieceScript(
  kind: SetPieceKind,
  ballZ: number,
  vision = 50,
  rng: () => number = Math.random,
): SetPieceScript {
  if (kind === "CORNER") return chooseCorner(vision,undefined,rng);
  if (kind === "FREE_KICK") {
    if (Math.abs(ballZ) > 16) return rng() < 0.45 ? "far_post" : "near_post";
    if (vision > 70 && rng() < 0.35) return "wall_charge";
    return rng() < 0.55 ? "edge" : "near_post";
  }
  return "edge";
}

export type SetPieceRole = "gk" | "cb" | "fb" | "mid" | "wide" | "st";

export function setPieceRole(player: Player): SetPieceRole {
  if (player.isGK || player.slot === "GK") return "gk";
  if (player.slot.includes("ST") || player.position === "ST") return "st";
  if (player.slot.includes("CB") || player.slot === "CB") return "cb";
  if (player.slot === "LB" || player.slot === "RB" || player.slot === "LWB" || player.slot === "RWB") return "fb";
  if (
    player.slot.includes("W") ||
    player.slot === "LM" ||
    player.slot === "RM" ||
    player.slot === "LAM" ||
    player.slot === "RAM"
  ) {
    return "wide";
  }
  return "mid";
}

export function setPieceTarget(player: Player, ctx: SetPieceContext): { x: number; z: number } {
  if (ctx.takerId && player.id === ctx.takerId) return { x: player.x, z: player.z };
  const attacking = player.side === ctx.takingSide;
  if (ctx.kind === "CORNER") return cornerSpot(player, ctx, attacking);
  if (ctx.kind === "FREE_KICK") return freeKickSpot(player, ctx, attacking);
  if (ctx.kind === "PENALTY") return penaltyKickSpot(player, ctx, attacking);
  if (ctx.kind === "GOAL_KICK") return goalKickSpot(player, ctx, attacking);
  return throwInSpot(player, ctx, attacking);
}

type Mark = {x: number; z: number; wall?: boolean; runnerId?: string; lane?: "near" | "far" | "central" | "edge"};

function runRead(p: Player) {
  const a=p.attrs;
  return stat01(.44*(a.attackingAwareness ?? a.vision)+.22*(a.reactions ?? a.composure)
    +.18*(a.acceleration ?? a.pace)+.16*(a.agility ?? a.pace))*(.72+.28*p.energy.value);
}

function shadow(p: Player, runner: Player) {
  const { confidence, lead }=runnerRead(p,runner);
  const motion=p.trackedRunnerId===runner.id && p.runnerMotion || runner;
  return { x:runner.x+motion.vx*lead*.55, z:runner.z+motion.vz*lead*.55, confidence };
}

// A check away followed by a burst. Better readers can wait longer to
// accelerate, arriving as the ball is struck rather than standing at the mark.
function checkRun(p:Player,ctx:SetPieceContext,base:Mark) {
  const read=runRead(p);
  const beat=(ctx.setupTime ?? 0)*(1.7+.55*read)+p.shirtNumber*1.73;
  const delay=base.lane==="edge" ? .26 : base.lane==="far" ? .12 : 0;
  const cue=clamp((1.2-(ctx.releaseIn ?? Infinity))/.4,0,1);
  const start=.76-.18*read-delay;
  const burst=clamp((start-(ctx.releaseIn ?? Infinity))/(.66-.28*read),0,1);
  const width=base.lane==="far" ? -1 : 1;
  const shift=(1-cue)*Math.sin(beat)+cue*width*(1-1.7*burst);
  const drop=(1-cue)*.46*(1-Math.cos(beat))+cue*(1-burst)*(1.2+read);
  return {x:base.x-p.attackSign*drop,z:base.z+Math.sign(ctx.ballZ||1)*shift*(.65+.7*read)};
}

/** Keep the same marker through collection, aiming and the thrower's wind-up. */
export function throwMovement(p: Player, ctx: SetPieceContext, players: Player[], base: Mark): Mark {
  const flank = Math.sign(ctx.ballZ || 1);
  if (base.runnerId) {
    const runner = players.find(q=>q.id===base.runnerId && !q.sentOff);
    if (!runner) return base;
    // Shade the inside shoulder and anticipate the check towards the ball.
    const track=shadow(p,runner);
    const x=track.x-p.attackSign*1.05;
    const z=track.z-flank*(1.75-.85*track.confidence);
    return {
      x:clamp(x,Math.max(-HALF_LENGTH+.7,base.x-5),Math.min(HALF_LENGTH-.7,base.x+5)),
      z:clamp(z,Math.max(-HALF_WIDTH+2.3,base.z-5),Math.min(HALF_WIDTH-2.3,base.z+5)),
    };
  }
  if (p.side!==ctx.takingSide || p.isGK || Math.hypot(base.x-ctx.ballX,base.z-ctx.ballZ)>16) return base;
  const run=checkRun(p,ctx,base);
  return {x:clamp(run.x,-HALF_LENGTH+1,HALF_LENGTH-1),z:clamp(run.z,-HALF_WIDTH+1,HALF_WIDTH-1)};
}

/** Leave the wall and covering players in shape. Defenders see the
 * actual runner, never the destination of the scripted run. */
export function boxMovement(p:Player,ctx:SetPieceContext,players:Player[],base:Mark):Mark {
  if (base.wall || p.isGK || p.id===ctx.takerId || ctx.setupTime==null) return base;
  const attacking=p.side===ctx.takingSide;
  let x=base.x, z=base.z;
  if (attacking && base.lane) {
    const run=checkRun(p,ctx,base);
    x=run.x;
    z=run.z;
  } else if (base.runnerId) {
    const runner=players.find(q=>q.id===base.runnerId && !q.sentOff);
    if (!runner) return base;
    const track=shadow(p,runner);
    const reach=1.25+1.65*track.confidence;
    const tight=Math.abs(track.x)>=HALF_LENGTH-PENALTY_AREA_LENGTH && Math.abs(track.z)<16;
    const gap=tight ? 1.22-.56*track.confidence : 1.85-.8*track.confidence;
    const goalSide=track.x-p.attackSign*gap;
    x+=clamp(goalSide-x,-reach,reach);
    z+=clamp(track.z-z,-reach,reach);
  } else return base;
  x=clamp(x,-HALF_LENGTH+.6,HALF_LENGTH-.6);
  z=clamp(z,-HALF_WIDTH+.6,HALF_WIDTH-.6);
  if (Math.hypot(x-ctx.ballX,z-ctx.ballZ)<(attacking ? 1.6 : ctx.kind==="CORNER" ? 10.22 : 9.24)) return base;
  for (const [id,m] of ctx.marks ?? []) {
    if (id!==p.id && id!==base.runnerId && Math.hypot(x-m.x,z-m.z)<(m.wall ? 1.22 : 1.04)) return base;
  }
  return {x,z};
}

/** Anchor runs to the position actually reached when a quick kick interrupts setup. */
export function releaseMarks(players:Player[],marks:SetPieceContext["marks"]) {
  const released=new Map<string,Mark>();
  for (const p of players) {
    const m=marks?.get(p.id);
    if (m && !p.sentOff) released.set(p.id,{...m,x:p.x,z:p.z});
  }
  return released;
}

/** The first and second live challengers are handled in TeamAI. Other
 * runners split across the goal, with a late option for a partial clearance. */
export function deliveryMovement(p:Player,ctx:SetPieceContext,players:Player[],base:Mark,
    land:{x:number;z:number}) {
  const flank=Math.sign(ctx.ballZ||1);
  const dir=p.side===ctx.takingSide ? p.attackSign : -p.attackSign;
  const age=ctx.deliveryAge ?? 1;
  let x=base.x, z=base.z;
  if (p.id===ctx.targetId && ctx.kind==="FREE_KICK") return land;
  if (base.runnerId) {
    const runner=players.find(q=>q.id===base.runnerId && !q.sentOff);
    if (!runner) return base;
    const track=shadow(p,runner);
    const response=clamp((age-.2*(1-track.confidence))/.24,0,1);
    x+=response*(track.x+dir*(1.45-.8*track.confidence)-x);
    z+=response*(track.z+.24*flank-z);
  } else if (base.lane) {
    const read=runRead(p);
    const edge=base.lane==="edge";
    const delay=(edge ? .31 : base.lane==="far" ? .12 : 0)+.26*(1-read);
    const go=clamp((age-delay)/.32,0,1);
    const depth=edge ? 16 : base.lane==="near" ? 5.2 : base.lane==="far" ? 6.8 : 9;
    const width=edge ? 1.5 : base.lane==="near" ? 4.6 : base.lane==="far" ? -4.8 : 0;
    x+=go*(dir*(HALF_LENGTH-depth)-x);
    z+=go*(flank*width+clamp(land.z*.23,-1.6,1.6)-z);
  } else if (base.wall) {
    // Break out to guard the edge only after the kick.
    x+=dir*clamp(age-.15,0,1)*2;
  }
  return {x:clamp(x,-HALF_LENGTH+.5,HALF_LENGTH-.5),z:clamp(z,-HALF_WIDTH+.5,HALF_WIDTH-.5)};
}

/** Plan the two teams together. Slot hashes alone collide in mirrored formations. */
export function planSetPieceMarks(players: Player[], ctx: SetPieceContext): Map<string,Mark> {
  const marks = new Map<string,Mark>();
  const active = players.filter(p => !p.sentOff && p.id !== ctx.takerId);
  const attackers = active.filter(p => !p.isGK && p.side === ctx.takingSide);
  const defenders = active.filter(p => !p.isGK && p.side !== ctx.takingSide);
  const goal = defendGoalX(ctx.takingSide === "home" ? "away" : "home", !!ctx.endsFlipped);
  const dir = Math.sign(goal);
  if (ctx.kind === "PENALTY") {
    const lineup = [...defenders, ...attackers].sort((a,b)=>a.anchorZ-b.anchorZ || a.id.localeCompare(b.id));
    lineup.forEach((p,i)=>{
      const z = (i-(lineup.length-1)/2)*1.82;
      const arc = Math.sqrt(Math.max(0,9.4**2-z*z));
      const d = Math.max(PENALTY_AREA_LENGTH+.65,11+arc);
      marks.set(p.id,{x:goal-dir*d,z});
    });
    for (const p of active.filter(p=>p.isGK)) {
      marks.set(p.id,p.side === ctx.takingSide ? setPieceTarget(p,ctx) : {x:goal,z:0});
    }
    return marks;
  }
  const side = Math.sign(ctx.ballZ || 1);
  const depth = (goal-ctx.ballX)*dir;
  const dist = Math.hypot(depth,ctx.ballZ);
  const corner = ctx.kind === "CORNER";
  const fk = ctx.kind === "FREE_KICK";
  const routine = fk && routineFreeKick(goal,ctx.ballX,ctx.ballZ);
  const close = fk && !routine && dist <= 36 && depth > 10;
  const count = !close ? 0 : Math.min(defenders.length, Math.abs(ctx.ballZ)>18 ? 2 : dist<24 ? 5 : dist<30 ? 4 : 3);
  const rank = (p: Player) => ({mid:0,wide:1,st:2,fb:3,cb:4,gk:5})[setPieceRole(p)];
  defenders.sort((a,b)=>rank(a)-rank(b) || b.height-a.height || a.id.localeCompare(b.id));
  const wall = defenders.slice(0,count);
  const near = side*1.55;
  const angle = Math.atan2(near-ctx.ballZ,goal-ctx.ballX);
  const ux = Math.cos(angle), uz = Math.sin(angle);
  wall.forEach((p,i)=>{
    const offset = (i-(count-1)*.5)*.68;
    marks.set(p.id,{wall:true,x:ctx.ballX+9.32*ux-offset*uz,z:ctx.ballZ+9.32*uz+offset*ux});
  });
  const used = [...marks.values(),{x:ctx.ballX,z:ctx.ballZ}];
  const reserve = (p:Player, target:Mark) => {
    const minimum = p.side === ctx.takingSide ? 1.65 : fk ? 9.24 : corner ? 10.22 : 2.15;
    const cx = corner ? Math.sign(ctx.ballX)*HALF_LENGTH : ctx.ballX;
    const cz = corner ? side*HALF_WIDTH : ctx.ballZ;
    // Search both sides of the assigned mark, including along the touchline.
    for (let k=0;k<140;k++) {
      const radius = k ? 1.45*(1+Math.floor((k-1)/12)) : 0;
      const x = clamp(target.x + radius*Math.cos(k*Math.PI/6),-HALF_LENGTH+.6,HALF_LENGTH-.6);
      const z = clamp(target.z + radius*Math.sin(k*Math.PI/6),-HALF_WIDTH+.6,HALF_WIDTH-.6);
      if (Math.hypot(x-cx,z-cz)<minimum || used.some(m=>Math.hypot(x-m.x,z-m.z)<1.45)) continue;
      marks.set(p.id,{x,z});
      used.push({x,z});
      return;
    }
    marks.set(p.id,target);
  };
  if (ctx.kind==="THROW_IN") {
    // Short, backwards and infield options. Pair each with a different
    // nearby opponent, leaving the rest of the back line in cover.
    const distance = (p:Player)=>p.distTo(ctx.ballX,ctx.ballZ);
    const options = attackers.sort((a,b)=>distance(a)-distance(b)).slice(0,3);
    const available = defenders.slice();
    const lanes = [[4,5],[-6,5],[2,11]];
    options.forEach((runner,i)=>{
      const [along,inward] = lanes[i];
      reserve(runner,{x:clamp(ctx.ballX,-HALF_LENGTH+6,HALF_LENGTH-6)+dir*along,z:ctx.ballZ-side*inward});
      const target = marks.get(runner.id)!;
      const gap = (p:Player)=>p.distTo(target.x,target.z);
      const marker = available.sort((a,b)=>gap(a)-gap(b)).shift();
      if (!marker) return;
      reserve(marker,{x:target.x+dir*1.2,z:target.z-side*1.2});
      marks.get(marker.id)!.runnerId=runner.id;
    });
    for (const p of active) if (!marks.has(p.id)) reserve(p,setPieceTarget(p,ctx));
    return marks;
  }
  if (routine) {
    // Keep the open-play shape. Nearby opponents retreat along their own
    // approach line and the closest support checks into a short passing lane.
    const distance = (p:Player) => p.distTo(ctx.ballX,ctx.ballZ);
    const support = attackers.sort((a,b)=>distance(a)-distance(b))[0];
    for (const p of active) {
      const d = distance(p);
      let target = {x:p.x,z:p.z};
      if (p.side !== ctx.takingSide && d < 9.3) {
        const angle = d > .1 ? Math.atan2(p.z-ctx.ballZ,p.x-ctx.ballX) : Math.atan2(0,dir);
        target = {x:ctx.ballX+9.4*Math.cos(angle),z:ctx.ballZ+9.4*Math.sin(angle)};
      } else if (p===support && d < 16 && (d<5 || d>11)) {
        const flank = Math.abs(ctx.ballZ)>HALF_WIDTH-8 ? -side : Math.sign(p.z-ctx.ballZ || 1);
        target = {x:ctx.ballX+dir*(p.x*dir<ctx.ballX*dir ? -4 : 4),z:ctx.ballZ+flank*6};
      }
      reserve(p,target);
    }
    return marks;
  }
  const order: Record<SetPieceRole,number> = {st:0,cb:1,wide:2,mid:3,fb:4,gk:5};
  const aerial=(p:Player)=>.35*(p.attrs.heading ?? p.attrs.finishing)+.3*(p.attrs.jumping ?? p.attrs.strength)
    +25*runRead(p)+10*(p.height-1.7);
  attackers.sort((a,b)=>order[setPieceRole(a)]-order[setPieceRole(b)] || aerial(b)-aerial(a));
  const line = clamp(depth-10, 6, 15);
  const lanes = [4.6,-4.6,8.8,-8.8,13,-13,18,-18,22,-22];
  const fromGoal = (d:number,z:number) => ({x:goal-dir*d,z:z*side});
  for (const p of active.filter(p=>p.isGK)) {
    const keeper = setPieceTarget(p,ctx);
    if (count && p.side !== ctx.takingSide) keeper.z = clamp(ctx.ballZ*.095-side*.92,-2.2,2.2);
    reserve(p,keeper);
  }
  const box = [[6,3],[8,-4],[10,1],[11,-8],[14,7],[17,-3],[21,0],[39,8],[42,-8]];
  const cover = [[4,2.7],[5,-4],[8,0],[10,-6],[12,6],[15,-2],[17,5],[10,15],[20,-9],[35,2]];
  // Centre backs mark the box first. Keep a counter outlet and two covering players.
  defenders.slice(count).reverse().forEach((p,i)=>{
    let m = setPieceTarget(p,ctx);
    if (corner) m = fromGoal(cover[i][0],cover[i][1]);
    if (close) m = fromGoal(line+(i%2)*.8,lanes[i]);
    reserve(p,m);
  });
  attackers.forEach((p,i)=>{
    let m = setPieceTarget(p,ctx);
    if (corner) {
      m = i===5 ? fromGoal(6,HALF_WIDTH-4) : fromGoal(box[i][0],box[i][1]);
      // Keep an outlet beside the flag and a separate cut-back option.
      if (ctx.script==="edge" && i===6) m=fromGoal(18,13);
      if (ctx.script==="near_post" && i===0) m=fromGoal(9,5);
      if (ctx.script==="far_post" && i===1) m=fromGoal(11,-6);
    }
    if (close) {
      if (i<4) m = fromGoal(line+2.3+(i%2),lanes[i]);
      else if (i===4) m = fromGoal(depth+1,Math.abs(ctx.ballZ)+4.6);
      else if (i===5) m = fromGoal(depth+5,Math.abs(ctx.ballZ)-7);
      else m = fromGoal(depth+9+(i-6)*3,lanes[i-6]*1.7);
    }
    reserve(p,m);
  });
  if (corner || fk) {
    const roles = ["near","far","central","edge"] as const;
    const available=defenders.slice(count);
    for (const [i,runner] of attackers.slice(0,4).entries()) {
      const target=marks.get(runner.id)!;
      target.lane=roles[i];
      const cost=(p:Player)=>{
        const m=marks.get(p.id)!;
        const skill=stat01(p.attrs.defensiveAwareness ?? p.attrs.defending);
        return Math.hypot(m.x-target.x-dir*1.2,m.z-target.z)-2*skill;
      };
      const marker=available.sort((a,b)=>cost(a)-cost(b)).shift();
      if (marker) marks.get(marker.id)!.runnerId=runner.id;
    }
  }
  return marks;
}

export function applySetPieceShape(players: Player[], ctx: SetPieceContext, opts?: { soft?: boolean }) {
  const grouped = ctx.kind !== "GOAL_KICK";
  const marks = grouped ? planSetPieceMarks(players,ctx) : new Map<string,Mark>();
  for (const p of players) {
    if (p.sentOff || p.id === ctx.takerId) continue;
    const t = marks.get(p.id) ?? setPieceTarget(p,ctx);
    p.desiredX = t.x;
    p.desiredZ = t.z;
    if (opts?.soft) continue;
    p.sliding = false;
    p.slideTimer = p.slideRecoverTimer = p.throwTimer = p.getUpTimer = p.diveTimer = p.jumpTimer = p.y = 0;
    p.carryX = p.carryZ = 0;
    p.kickTimer = p.kickDuration = p.pokeTimer = 0;
    p.x = t.x;
    p.z = t.z;
    p.vx = p.vz = 0;
    p.facing = Math.atan2(ctx.ballX-p.x, ctx.ballZ-p.z);
  }
  return marks;
}

function cornerSpot(player: Player, ctx: SetPieceContext, attacking: boolean): { x: number; z: number } {
  const inGoalX = Math.sign(ctx.ballX || 1) * HALF_LENGTH;
  const zSign = Math.sign(ctx.ballZ || 1);
  const dir = Math.sign(inGoalX);
  const role = setPieceRole(player);
  const idx = slotIndex(player);
  if (player.isGK) {
    // Central with a light near-post bias — not parked halfway to the corner flag.
    const own = player.ownGoalX() + (player.ownGoalX() < 0 ? 0.7 : -0.7);
    const nearPost = clamp(zSign * 0.85, -1.35, 1.35);
    return { x: own, z: nearPost };
  }
  if (attacking) {
    const script = ctx.script ?? "far_post";
    if (script === "short" && (role === "mid" || role === "wide") && idx % 2 === 0) {
      // Short corner pocket beside the flag.
      return { x: ctx.ballX - dir * 3.2, z: ctx.ballZ - zSign * 3.5 };
    }
    if (role === "st") {
      if (script === "near_post") return { x: inGoalX - dir * 5.2, z: zSign * (2.4 + idx * 0.8) };
      if (script === "far_post") return { x: inGoalX - dir * (7.5 + idx * 3.5), z: -zSign * (4.2 + idx) };
      if (script === "edge") return { x: inGoalX - dir * (11 + idx * 2), z: (idx % 2 === 0 ? 1 : -1) * 6 };
      return { x: inGoalX - dir * (6.5 + idx * 4.5), z: zSign * (idx % 2 === 0 ? 3.2 : -5.5) };
    }
    if (role === "wide") return { x: inGoalX - dir * (9 + (idx % 2) * 5), z: zSign * (idx % 2 === 0 ? -8 : 10) };
    if (role === "mid") return { x: inGoalX - dir * (16 + (idx % 3) * 3), z: (idx % 2 === 0 ? 1 : -1) * (5 + idx) };
    if (role === "cb") return { x: inGoalX - dir * 20, z: idx % 2 === 0 ? 8 : -8 };
    return { x: ctx.ballX - dir * 4, z: ctx.ballZ - zSign * (idx % 2 === 0 ? 2.2 : 14) };
  }
  if (role === "cb") return { x: inGoalX - dir * (4.4 + (idx % 2) * 3.2), z: zSign * (idx % 2 === 0 ? 3.1 : -3.1) };
  if (role === "st") return { x: inGoalX - dir * 11, z: (idx % 2 === 0 ? 1 : -1) * 6 };
  if (role === "wide") return { x: inGoalX - dir * 8.5, z: zSign * (idx % 2 === 0 ? 8.5 : -6) };
  if (role === "mid") return { x: inGoalX - dir * (12 + (idx % 2) * 4), z: (idx % 2 === 0 ? 2 : -4) };
  return { x: inGoalX - dir * 18, z: (idx % 2 === 0 ? 12 : -12) };
}

function freeKickSpot(player: Player, ctx: SetPieceContext, attacking: boolean): { x: number; z: number } {
  const endsFlipped = !!ctx.endsFlipped;
  const defendingSide: Side = ctx.takingSide === "home" ? "away" : "home";
  const defGoal = defendGoalX(defendingSide, endsFlipped);
  const toGoalX = defGoal - ctx.ballX;
  const toGoalZ = 0 - ctx.ballZ;
  const len = Math.hypot(toGoalX, toGoalZ) || 1;
  const ux = toGoalX / len;
  const uz = toGoalZ / len;
  const ballInBox = inPenaltyArea(ctx.ballX, ctx.ballZ, defendingSide, endsFlipped);
  const shooting = !ballInBox && len < 32 && Math.abs(ctx.ballZ) < 22;
  const nearGoal = len < 40;
  const role = setPieceRole(player);
  const idx = slotIndex(player);
  const boxEdge = penaltyBoxEdgeX(defGoal);
  const outsideBoxX = defGoal < 0 ? boxEdge + 2.8 : boxEdge - 2.8;
  const towardAttack = (x: number) => (defGoal < 0 ? Math.max(x, outsideBoxX) : Math.min(x, outsideBoxX));
  const towardDefend = (x: number) => (defGoal < 0 ? Math.min(x, outsideBoxX + 18) : Math.max(x, outsideBoxX - 18));

  // Goalkeepers always hold their own goal (defensive or watching from afar).
  if (player.isGK) {
    const own = player.ownGoalX() + (player.ownGoalX() < 0 ? 0.7 : -0.7);
    const z = attacking ? clamp(ctx.ballZ * 0.05, -2.5, 2.5) : clamp(ctx.ballZ * 0.2, -3.5, 3.5);
    return { x: own, z };
  }

  let x: number;
  let z: number;
  const wallEligible = role === "cb" || role === "mid" || (role === "fb" && idx < 2);

  if (!attacking) {
    // Wall between ball and goal on shooting free kicks.
    if (shooting && wallEligible && idx < 4) {
      const wall = 9.25;
      const spread = (idx - 1.5) * 1.05;
      x = ctx.ballX + ux * wall - uz * spread;
      z = clamp(ctx.ballZ + uz * wall + ux * spread, -HALF_WIDTH + 2, HALF_WIDTH - 2);
    } else if (role === "cb" || role === "fb") {
      // Offside line: edge of the box when the kick threatens, else compact near the ball.
      if (nearGoal || shooting) {
        x = outsideBoxX + (defGoal < 0 ? 0.9 : -0.9);
        z =
          role === "fb"
            ? Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * (13.5 + idx)
            : (idx % 2 === 0 ? 1 : -1) * (3.5 + idx * 3.2);
      } else {
        x = towardAttack(ctx.ballX + ux * (11 + (role === "fb" ? 1.5 : 0)));
        z =
          role === "fb"
            ? Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * (14 + idx)
            : clamp(ctx.ballZ + (idx % 2 === 0 ? 6 : -6), -HALF_WIDTH + 3, HALF_WIDTH - 3);
      }
    } else if (role === "st") {
      // Hold a counter line near halfway relative to the kick — don't abandon the play.
      x = towardDefend(ctx.ballX - ux * 16);
      z = (idx % 2 === 0 ? 1 : -1) * (7 + idx);
    } else {
      x = towardAttack(ctx.ballX + ux * (13 + idx));
      z = clamp(ctx.ballZ + (idx % 2 === 0 ? 8 : -8), -HALF_WIDTH + 3, HALF_WIDTH - 3);
    }
  } else {
    // Attackers stay near the kick for short options; only stretch toward the box when close.
    if (role === "st") {
      const run = nearGoal ? Math.min(12, Math.max(6, len - 14)) : 8 + idx * 1.5;
      x = towardAttack(ctx.ballX + ux * run);
      z = (idx % 2 === 0 ? 1 : -1) * (4.5 + idx * 2.2);
    } else if (role === "wide") {
      x = towardAttack(ctx.ballX + ux * (nearGoal ? 7 : 5 + idx));
      z = Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * (14 + idx);
    } else if (role === "mid") {
      if (idx % 3 === 0) {
        x = ctx.ballX - ux * (3.5 + idx * 0.5);
        z = ctx.ballZ + (idx % 2 === 0 ? 7.5 : -7.5);
      } else {
        x = towardAttack(ctx.ballX + ux * (4.5 + idx));
        z = ctx.ballZ + (idx % 2 === 0 ? 6.5 : -6.5);
      }
    } else {
      x = ctx.ballX - ux * (9 + idx * 2);
      z = ctx.ballZ + (idx % 2 === 0 ? 11 : -11);
    }
  }

  // Hard rules: nobody in the six-yard box; attackers / non-wall defenders outside the 18.
  const allowBox = !attacking && shooting && wallEligible && idx < 4;
  const spot = enforceBoxClearance({ x, z }, defendingSide, endsFlipped, attacking, allowBox || !attacking);
  return {
    x: clamp(spot.x, -HALF_LENGTH + 1.5, HALF_LENGTH - 1.5),
    z: clamp(spot.z, -HALF_WIDTH + 2, HALF_WIDTH - 2),
  };
}

/** Penalty: only the taker and defending GK inside the box; everyone else on the arc / edge. */
function penaltyKickSpot(player: Player, ctx: SetPieceContext, attacking: boolean): { x: number; z: number } {
  const endsFlipped = !!ctx.endsFlipped;
  const defendingSide: Side = ctx.takingSide === "home" ? "away" : "home";
  const defGoal = defendGoalX(defendingSide, endsFlipped);
  const boxEdge = penaltyBoxEdgeX(defGoal);
  const outsideBoxX = defGoal < 0 ? boxEdge + 2.5 : boxEdge - 2.5;
  const role = setPieceRole(player);
  const idx = slotIndex(player);

  if (player.isGK) {
    if (!attacking) {
      return { x: defGoal + (defGoal < 0 ? 0.55 : -0.55), z: 0 };
    }
    const own = player.ownGoalX() + (player.ownGoalX() < 0 ? 0.7 : -0.7);
    return { x: own, z: 0 };
  }

  // Shared edge-of-box line so both teams hold shape for the rebound.
  let x = outsideBoxX + (defGoal < 0 ? 0.6 : -0.6);
  let z: number;
  if (attacking) {
    if (role === "st") z = (idx % 2 === 0 ? 1 : -1) * (5.5 + idx * 2.2);
    else if (role === "wide") z = Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * (12 + idx);
    else if (role === "mid") {
      x = outsideBoxX + (defGoal < 0 ? 3.5 + idx : -(3.5 + idx));
      z = (idx % 2 === 0 ? 8 : -8);
    } else {
      x = outsideBoxX + (defGoal < 0 ? 6 + idx : -(6 + idx));
      z = (idx % 2 === 0 ? 14 : -14);
    }
  } else if (role === "cb") {
    z = (idx % 2 === 0 ? 1 : -1) * (4 + idx * 3);
  } else if (role === "fb") {
    z = Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * (13 + idx);
  } else {
    x = outsideBoxX + (defGoal < 0 ? 4 + idx : -(4 + idx));
    z = (idx % 2 === 0 ? 10 : -10);
  }

  const cleared = enforceOutsidePenalty({ x, z }, defendingSide, endsFlipped);
  return {
    x: clamp(cleared.x, -HALF_LENGTH + 1.5, HALF_LENGTH - 1.5),
    z: clamp(cleared.z, -HALF_WIDTH + 2, HALF_WIDTH - 2),
  };
}

function penaltyBoxEdgeX(defGoal: number): number {
  return defGoal < 0 ? -HALF_LENGTH + PENALTY_AREA_LENGTH : HALF_LENGTH - PENALTY_AREA_LENGTH;
}

/** Push a spot out of the six-yard box; attackers also leave the penalty area. */
function enforceBoxClearance(
  spot: { x: number; z: number },
  defendingSide: Side,
  endsFlipped: boolean,
  attacking: boolean,
  allowPenaltyArea: boolean,
): { x: number; z: number } {
  let { x, z } = spot;
  if (inSixYardArea(x, z, defendingSide, endsFlipped)) {
    const defGoal = defendGoalX(defendingSide, endsFlipped);
    const sixEdge = defGoal < 0 ? -HALF_LENGTH + SIX_YARD_LENGTH + 1.5 : HALF_LENGTH - SIX_YARD_LENGTH - 1.5;
    x = sixEdge;
    if (Math.abs(z) < SIX_YARD_WIDTH / 2 - 0.5) {
      z = Math.sign(z || 1) * (SIX_YARD_WIDTH / 2 + 1.2);
    }
  }
  if (attacking || !allowPenaltyArea) {
    if (inPenaltyArea(x, z, defendingSide, endsFlipped)) {
      return enforceOutsidePenalty({ x, z }, defendingSide, endsFlipped);
    }
  }
  return { x, z };
}

function enforceOutsidePenalty(
  spot: { x: number; z: number },
  defendingSide: Side,
  endsFlipped: boolean,
): { x: number; z: number } {
  let { x, z } = spot;
  if (!inPenaltyArea(x, z, defendingSide, endsFlipped)) return spot;
  const defGoal = defendGoalX(defendingSide, endsFlipped);
  const boxEdge = penaltyBoxEdgeX(defGoal);
  x = defGoal < 0 ? boxEdge + 2.5 : boxEdge - 2.5;
  if (Math.abs(z) > 18) z = Math.sign(z) * 16;
  return { x, z };
}

function goalKickSpot(player: Player, ctx: SetPieceContext, attacking: boolean): { x: number; z: number } {
  const dir = ctx.takingSide === "home" ? (ctx.endsFlipped ? -1 : 1) : (ctx.endsFlipped ? 1 : -1);
  const role = setPieceRole(player);
  const idx = slotIndex(player);
  // Taking GK stands on the ball; opposition GK stays in their own goal.
  if (player.isGK) {
    if (attacking) {
      return {
        x: ctx.ballX - player.attackSign * 0.85,
        z: ctx.ballZ,
      };
    }
    const own = player.ownGoalX() + (player.ownGoalX() < 0 ? 0.7 : -0.7);
    return { x: own, z: clamp(ctx.ballZ * 0.08, -3, 3) };
  }
  // Taking CB line — opposition must stay midfield-side of this and outside the box.
  const lastDefX = ctx.ballX + dir * 12;
  const takingOwn = ctx.takingSide === "home"
    ? (ctx.endsFlipped ? HALF_LENGTH : -HALF_LENGTH)
    : (ctx.endsFlipped ? -HALF_LENGTH : HALF_LENGTH);
  const boxEdge = takingOwn < 0 ? -HALF_LENGTH + PENALTY_AREA_LENGTH : HALF_LENGTH - PENALTY_AREA_LENGTH;
  // Just outside the 18, midfield-side of the box edge.
  const outsideBoxX = boxEdge + dir * 2.2;

  if (attacking) {
    if (role === "st") return { x: dir * 8, z: (idx % 2 === 0 ? 6 : -6) };
    if (role === "wide") return { x: dir * 4, z: Math.sign(player.anchorZ || (idx % 2 === 0 ? 1 : -1)) * 22 };
    if (role === "mid") return { x: dir * -6, z: (idx % 2 === 0 ? 10 : -10) };
    if (role === "cb") return { x: lastDefX, z: idx % 2 === 0 ? 8 : -8 };
    return { x: ctx.ballX + dir * 18, z: Math.sign(player.anchorZ || 1) * 20 };
  }

  // Opposition: outside the penalty area and not deeper than the taking team's last defenders.
  const clampOppX = (desired: number): number => {
    // Midfield-side of both the box edge and the last-defender line.
    if (dir > 0) return Math.max(desired, outsideBoxX, lastDefX + 1.5);
    return Math.min(desired, outsideBoxX, lastDefX - 1.5);
  };

  let x: number;
  let z: number;
  // Hold toward halfway — never camp on the edge of the six waiting to rush the GK.
  if (role === "st") {
    x = clampOppX(dir * 10);
    z = idx % 2 === 0 ? 6 : -6;
  } else if (role === "cb") {
    x = clampOppX(dir * 4);
    z = idx % 2 === 0 ? 9 : -9;
  } else if (role === "wide" || role === "fb") {
    x = clampOppX(dir * 6);
    z = clamp(player.anchorZ || (idx % 2 === 0 ? 18 : -18), -22, 22);
  } else {
    x = clampOppX(dir * 2);
    z = clamp(player.anchorZ, -18, 18);
  }

  // Hard safety: never leave an opponent inside the taking team's box.
  if (inPenaltyArea(x, z, ctx.takingSide, !!ctx.endsFlipped)) {
    x = outsideBoxX + dir * 0.5;
  }
  return { x, z };
}

function throwInSpot(player: Player, ctx: SetPieceContext, attacking: boolean): { x: number; z: number } {
  const zSign = Math.sign(ctx.ballZ || 1);
  const attackDir = player.attackSign;
  const role = setPieceRole(player);
  const idx = slotIndex(player);
  if (player.isGK) {
    const own = player.ownGoalX() + (player.ownGoalX() < 0 ? 0.8 : -0.8);
    return { x: own, z: clamp(ctx.ballZ * 0.08, -3, 3) };
  }
  const ax = player.anchorX;
  const az = player.anchorZ;
  const compact = attacking ? 0.2 : 0.1;
  const push = attacking ? 2.4 : 1.2;
  let x = ax + attackDir * push + (ctx.ballX - ax) * compact;
  let z = az + (ctx.ballZ - az) * (attacking ? 0.16 : 0.08);
  const nearThrow = Math.hypot(ax - ctx.ballX, az - ctx.ballZ) < 26;
  if (attacking && nearThrow && (role === "mid" || role === "wide" || role === "fb") && idx < 2) {
    x = ctx.ballX + attackDir * (3.5 + idx * 2.4);
    z = clamp(ctx.ballZ - zSign * (5 + idx * 2.2), -HALF_WIDTH + 2.5, HALF_WIDTH - 2.5);
  } else if (!attacking && nearThrow && (role === "wide" || role === "fb") && idx === 0) {
    x = ctx.ballX - attackDir * 3.2;
    z = clamp(ctx.ballZ - zSign * 5.5, -HALF_WIDTH + 2.5, HALF_WIDTH - 2.5);
  }
  return {
    x: clamp(x, -HALF_LENGTH + 2, HALF_LENGTH - 2),
    z: clamp(z, -HALF_WIDTH + 2, HALF_WIDTH - 2),
  };
}

function slotIndex(player: Player): number {
  let n = 0;
  for (let i = 0; i < player.slot.length; i++) n += player.slot.charCodeAt(i);
  return n % 4;
}
