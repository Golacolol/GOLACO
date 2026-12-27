import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { offsideLineX, offsideDepthM } from "../rules/Offside";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";
import { passFlightTime } from "../ball/PassModel";
import { bodyAlignment } from "../ball/BodyMechanics";
import { HALF_WIDTH } from "../constants";

/** Shared experience belongs to the two players in this fixture, never a shirt slot. */
export class Partnerships {
  private links = new WeakMap<Player, WeakMap<Player, number>>();

  complete(a:Player,b:Player) {
    if (a===b || a.side!==b.side || a.isGK || b.isGK) return;
    const count=Math.min(5,(this.links.get(a)?.get(b)??0)+1);
    for (const [from,to] of [[a,b],[b,a]]) {
      const row=this.links.get(from)??new WeakMap<Player,number>();
      row.set(to,count);
      this.links.set(from,row);
    }
  }

  anticipation(a:Player,b:Player) {
    const count=this.links.get(a)?.get(b)??0;
    const read=(p:Player)=>stat01(.45*p.attrs.vision+.3*p.attrs.control+.25*p.attrs.passing);
    return (1-Math.pow(.62,count))*Math.sqrt(read(a)*read(b)*a.energy.value*b.energy.value);
  }
}

export interface Combination {
  anticipation?: number;
  runner: Player;
  receiver: Player;
  startX: number;
  channel: number;
  overlap: boolean;
  launchDelay: number;
  cleanArrival?: boolean;
  third?: { player: Player; depth: number; z: number };
}

export const RUN_WINDOW = 2.6;

function outsideLane(p: Player, receiver: Player, opponents: Player[]) {
  const side = Math.sign(receiver.z);
  const ahead = (receiver.x-p.x)*p.attackSign;
  if (classifyFootballRole(p)!=="FB" || Math.abs(receiver.z)<12 || p.z*side<8 ||
      ahead < -1 || ahead > 10 || Math.abs(p.z-receiver.z)>10 || p.energy.value<.38) return;
  const z = side*Math.min(HALF_WIDTH-2,Math.abs(receiver.z)+5);
  if (Math.abs(z-receiver.z)<3 || opponents.some(o=>!o.sentOff &&
      o.distTo(receiver.x+5*p.attackSign,z)<2.8)) return;
  return z;
}

/** Choose a shoulder once at release so moving markers don't flip the run each frame. */
export function planCombination(runner: Player, receiver: Player, opponents: Player[], teammates: Player[] = [], anticipation=0): Combination | null {
  const dir = runner.attackSign;
  const depth = runner.x * dir;
  const distance = runner.distTo(receiver.x, receiver.z);
  const laneZ = outsideLane(runner,receiver,opponents);
  if (runner.sliding || runner.prone || runner.stumble>0 || runner.sentOff || receiver.sentOff || runner.isGK || receiver.isGK || depth < -22 || depth > 35 || distance < 5 || distance > 19 ||
      (receiver.x - runner.x) * dir > (laneZ === undefined ? 5 : 10) || runner.energy.value < .28 ||
      ["CB", "DM"].includes(classifyFootballRole(runner))) return null;
  const outside = Math.sign(runner.z - receiver.z || runner.z || 1);
  let channel = runner.z;
  let best = -Infinity;
  for (const offset of [outside * 3, 0, -outside * 3]) {
    const z = clamp(runner.z + offset, 3 - HALF_WIDTH, HALF_WIDTH - 3);
    const x = runner.x + dir * 7;
    let space = 6;
    for (const p of opponents) {
      if (!p.sentOff) space = Math.min(space, p.distTo(x, z));
    }
    const score = space + Math.min(8, Math.abs(receiver.z - z)) * .25 - Math.abs(offset) * .12;
    if (score > best) { best = score; channel = z; }
  }
  // Pick one supporting runner at release, away from the return lane.
  // The receiver still chooses the next pass according to live pressure.
  const a = runner.attrs;
  const read = stat01(.5*(a.attackingAwareness ?? a.vision)+.3*(a.acceleration ?? a.pace)+.2*a.control);
  const turn = 1-bodyAlignment(runner.facing,dir*6,(laneZ ?? channel)-runner.z);
  const launchDelay = .04+.28*(1-read)*(1-.5*anticipation)+.22*turn+.14*(1-runner.energy.value);
  channel = laneZ ?? channel;
  const play: Combination = { runner, receiver, anticipation, startX: runner.x, channel, overlap: laneZ !== undefined, launchDelay };
  let bestThird = 0;
  for (const p of teammates) {
    if (p === runner || p === receiver || p.isGK || p.sentOff || p.sliding || p.slideRecoverTimer > 0 ||
        p.prone || p.stumble>0 || p.energy.value < .28 || ["CB","DM"].includes(classifyFootballRole(p))) continue;
    const ahead = (p.x-receiver.x)*dir;
    const gap = p.distTo(receiver.x,receiver.z);
    const outsideZ = outsideLane(p,receiver,opponents);
    if (classifyFootballRole(p)==="FB" && outsideZ===undefined) continue;
    if (gap < 5 || gap > 19 || ahead < (outsideZ===undefined ? -4 : -10) || ahead > 12 || offsideDepthM(p,runner.x,opponents)>0) continue;
    const z = outsideZ ?? clamp(p.z+Math.sign(p.z-channel || 1)*2,3-HALF_WIDTH,HALF_WIDTH-3);
    if (Math.abs(z-channel)<7) continue;
    const depth = (outsideZ===undefined ? p.x : receiver.x)*dir + 5 + stat01(p.attrs.attackingAwareness ?? p.attrs.vision)*4;
    if (opponents.some(o => !o.sentOff && o.distTo(depth*dir,z)<2.5)) continue;
    const lane = passingLaneQuality(receiver,depth*dir,z,opponents);
    const score = lane + (outsideZ===undefined ? 0 : .25) + stat01(p.attrs.attackingAwareness ?? p.attrs.vision)*.35 - Math.abs(gap-11)*.035;
    if (lane>.52 && score>bestThird) {
      play.third = {player:p,depth,z};
      bestThird = score;
    }
  }
  return play;
}

export function combinationTarget(play: Combination, opponents: Player[], ballX: number) {
  const { runner, receiver, startX, channel } = play;
  const dir = runner.attackSign;
  const line = Math.max(0, ballX * dir, offsideLineX(opponents, dir) * dir);
  const ready = receiver.hasBall && receiver.firstTouchTimer < .15 && receiver.kickTimer <= 0;
  const brake = Math.max(0, runner.vx * dir) * .22;
  const age = RUN_WINDOW-runner.giveAndGoTimer;
  const drive = clamp((age-play.launchDelay)/.32,0,1);
  const runDepth = play.overlap ? Math.max(startX*dir+12,receiver.x*dir+7) : startX*dir+12;
  // Peel wide before accelerating beyond the winger. Brake before the offside line.
  const width = play.overlap ? clamp(1-Math.abs(channel-runner.z)/7,.25,1) : 1;
  const depth = Math.min(startX*dir+1.5+(runDepth-startX*dir-1.5)*drive*width,
    line - (ready ? .65 : 1.6) - brake);
  return { x: dir * depth, z: runner.z+(channel-runner.z)*(.35+.65*drive), drive };
}

/** Aim and lane checks share the same meeting point, including moving cover. */
export function combinationLead(receiver: Player, runner: Player) {
  const distance = receiver.distTo(runner.x,runner.z);
  const read = stat01(.55*receiver.attrs.vision+.45*receiver.attrs.passing);
  // Lead a sprint for part of the flight without sending a short lay-off out of reach.
  const forward = clamp((runner.x-receiver.x)*runner.attackSign/Math.max(distance,1),0,1);
  const lead = passFlightTime(distance,"short")*(.38+.4*forward)*(.65+.35*read);
  return {x:runner.x+runner.vx*lead,z:clamp(runner.z+runner.vz*lead,2-HALF_WIDTH,HALF_WIDTH-2)};
}

function available(play: Combination, runner: Player, opponents: Player[], ballX: number) {
  const {receiver} = play;
  const dir = runner.attackSign;
  const touch=stat01(.45*receiver.attrs.passing+.3*receiver.attrs.control+.25*receiver.attrs.vision);
  const square=bodyAlignment(receiver.facing,runner.x-receiver.x,runner.z-receiver.z);
  const quick=runner===play.runner && touch>.65 && square>.68 && runner.vx*dir>2.6;
  if (!receiver.hasBall || play.runner.giveAndGoTimer <= .15 || runner.sentOff || runner.sliding ||
      runner.prone || runner.stumble>0 || runner.slideRecoverTimer > 0 ||
      (runner === play.runner && (runner.x-play.startX)*dir < (quick ? 1.35 : 2)) ||
      (runner.x-receiver.x)*dir < (play.overlap ? 1.8 : quick ? 1.25 : 3.5) || runner.vx*dir < 1 ||
      offsideDepthM(runner,ballX,opponents)>0) return false;
  const distance = receiver.distTo(runner.x,runner.z);
  if (distance < (quick ? 3.8 : 5) || distance > 21) return false;
  const {x,z} = combinationLead(receiver,runner);
  return !opponents.some(p=>!p.sentOff && Math.hypot(p.x+p.vx*.25-x,p.z+p.vz*.25-z)<1.65) &&
    passingLaneQuality(receiver,x,z,opponents,.45)>=.74;
}

export function canReturn(play: Combination, opponents: Player[], ballX: number) {
  return available(play,play.runner,opponents,ballX);
}

export function releaseDelay(receiver: Player, target?: Player, pressure=0): number {
  const a = receiver.attrs;
  const read = stat01(.32*a.vision+.23*a.composure+.25*a.passing+.2*a.control);
  const turn = target ? 1-bodyAlignment(receiver.facing,target.x-receiver.x,target.z-receiver.z) : 0;
  return .09+.44*(1-read)+.13*(1-receiver.energy.value)+turn*.36+pressure*(1-read)*.32;
}

export function combinationOutlet(play: Combination, opponents: Player[], ballX: number,
    age: number, pressure: number, automatic: boolean) {
  const p=play.receiver;
  if (age>1.45 || p.kickTimer>0 || p.stumble>0 || p.prone || p.bodyTouch) return;
  for (const target of [play.runner,play.third?.player]) {
    if (!target || !available(play,target,opponents,ballX)) continue;
    const alignment=bodyAlignment(p.facing,target.x-p.x,target.z-p.z);
    const shared=target===play.runner ? play.anticipation??0 : 0;
    const delay=releaseDelay(p,target,pressure)-.115*shared*alignment;
    // A prepared player can cushion a low pass straight on. Otherwise plant and turn.
    const instant=age===0 && play.cleanArrival && delay<.29 && alignment>.78 && pressure<.66;
    if (automatic && !instant && (age<delay || p.firstTouchTimer>.1 || alignment<.54)) continue;
    if (!automatic && alignment<.4) continue;
    return target;
  }
}

/** Recycle a screened long effort only if a teammate can receive facing space. */
export function extraPass(p:Player,team:Player[],opponents:Player[],forbidden:string[],
    minute01:number,lead:number) {
  const goal=p.oppGoalX(), distance=p.distTo(goal,0);
  if (distance<19 || (minute01>.94 && lead<=0)) return;
  const clearDrive=passingLaneQuality(p,goal,0,opponents,.22)>.42;
  if (clearDrive && distance<22) return;
  const vision=stat01(p.attrs.vision);
  let best=0, outlet:Player|undefined;
  for (const q of team) {
    const gain=distance-q.distTo(goal,0), range=p.distTo(q.x,q.z);
    // Even with a clear drive, favour a runner breaking into a central
    // shooting lane. Preserve the shot ahead of a static or screened outlet.
    if (clearDrive && (q.vx*p.attackSign<2 || Math.abs(q.z)>8 || distance-gain>17 ||
        passingLaneQuality(q,goal,0,opponents,.35)<.6)) continue;
    if (q===p || q.isGK || q.sentOff || q.prone || q.sliding || q.getUpTimer ||
        q.slideRecoverTimer || forbidden.includes(q.id) || gain<3 || range<5 || range>10+10*vision ||
        offsideDepthM(q,p.x,opponents)>0 || bodyAlignment(p.facing,q.x-p.x,q.z-p.z)<.5 ||
        passingLaneQuality(p,q.x,q.z,opponents,.5)<.8) continue;
    const t=Math.min(.65,range/15);
    if (opponents.some(o=>!o.sentOff && Math.hypot(o.x+t*o.vx-q.x,o.z+t*o.vz-q.z)<2.6)) continue;
    const score=gain+2*bodyAlignment(q.facing,goal-q.x,-q.z)-.12*range;
    if (score>best) { best=score; outlet=q; }
  }
  return outlet;
}
