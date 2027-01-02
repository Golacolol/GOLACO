import { clamp, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { HALF_LENGTH } from "../constants";
import type { Player } from "../players/Player";
import { awareness01, reactions01 } from "./DefensiveAI";

export type LineCall =
  | { kind:"step"; carrier:string; depth:number; age:number }
  | { kind:"recover"; runner:string; chase:string; age:number };

interface Movement { x:number; weight:number; z?:number; drive?:number }

function readiness(p:Player) {
  const balance = stat01(p.attrs.balance ?? p.attrs.strength);
  return (.46*awareness01(p) + .34*reactions01(p) + .2*balance) * (.66+.34*p.energy.value);
}

function available(p:Player) {
  return !p.sentOff && !p.celebrating && !p.prone && !p.sliding && !p.slideRecoverTimer && !p.kickTimer;
}

// All depths increase towards the defended goal. Share one call, but let each
// defender plant, turn and accelerate through the normal movement model.
export function organiseLine(us:Player[], them:Player[], ball:Ball, dir:number,
  carrier:Player|undefined, receiver:Player|undefined, skip:ReadonlySet<string>,
  closers:ReadonlySet<string>, dt:number) {
  const previous = us.find(p=>p.lineCall)?.lineCall;
  for (const p of us) p.lineCall=undefined;
  if (!carrier && !receiver) return;
  const backs = us.filter(p=>!p.sentOff && /^(?:[LR]?CB|[LR]W?B)$/.test(p.slot));
  const unit = backs.filter(p=>available(p) && !skip.has(p.id) && !closers.has(p.id));
  if (!unit.length) return;
  const moves = new Map<Player,Movement>();
  const central = backs.filter(p=>p.slot.includes("CB")).map(p=>p.x*dir).sort((a,b)=>a-b);
  if (!central.length) return;
  const depth = (central[Math.floor(central.length/2)]! + central[Math.floor((central.length-1)/2)]!)/2;

  if (receiver) {
    const prior = previous?.kind==="recover" && previous.runner===receiver.id ? previous : undefined;
    const speed = ball.vx*dir;
    if (speed<3 || (!prior && (speed<6 || receiver.x*dir+clamp(receiver.vx*dir,0,8)*.75<depth-.5 ||
        ball.x*dir+speed*1.4<depth || receiver.x*dir<10 || ball.y>1.3))) return;
    // Stay with the break even once the ball has overtaken the runner.
    const lead = clamp((receiver.x-ball.x)*dir/speed,.18,.8);
    const channel = clamp(receiver.z*.55+(ball.z+ball.vz*lead)*.45,-31,31);
    const goalSide = Math.min(HALF_LENGTH-2.5,Math.max(receiver.x*dir+2+
      clamp(receiver.vx*dir,0,8)*.5,ball.x*dir+speed*.24));
    const cost = (p:Player)=>p.distTo(goalSide*dir,channel)-2*readiness(p)-(prior?.chase===p.id ? 3 : 0);
    unit.sort((a,b)=>cost(a)-cost(b));
    const chase = unit[0]!;
    const cover = unit.slice(1).sort((a,b)=>a.distTo(goalSide*dir,channel*.38)-b.distTo(goalSide*dir,channel*.38))[0];
    const call:LineCall = {kind:"recover",runner:receiver.id,chase:chase.id,age:(prior?.age ?? 0)+dt};
    for (const p of unit) {
      p.lineCall=call;
      const read=readiness(p);
      const turn = Math.max(0,-Math.sin(p.facing)*dir);
      const braking = clamp(-p.vx*dir/5,0,1);
      const delay = .025+(1-read)*.23+.09*turn+.09*braking;
      const drive=clamp((call.age-delay)/.13,0,1);
      const inside = channel-clamp(channel,-1.2,1.2);
      if (p===chase || p===cover) {
        const x=dir*Math.min(HALF_LENGTH-2.5,goalSide+(p===cover ? 1.6 : 0));
        moves.set(p,{x,z:p===chase ? inside : inside*.38,weight:.72+.27*read,drive});
      } else if (goalSide>p.x*dir+2) {
        moves.set(p,{x:dir*(goalSide-1),weight:.5+.3*read,drive});
      }
    }
    return moves;
  }

  if (!carrier || unit.length<2 || depth<6 || depth>HALF_LENGTH-16.5) return;
  const gap = depth-ball.x*dir;
  if (gap<4 || gap>27) return;
  const prior = previous?.kind==="step" && previous.carrier===carrier.id ? previous : undefined;
  const runner = them.some(p=>p!==carrier && !p.isGK && available(p) &&
    p.vx*dir>2.4 && Math.abs(p.z)<27 && p.x*dir>=depth-5 && p.x*dir<=depth+.2);
  const pressure = us.some(p=>available(p) && !p.isGK && p.distTo(carrier.x,carrier.z)<3.4);
  // An advanced wing-back can rejoin from in front. A deeper defender (even
  // a manually controlled one) would keep the forward onside.
  const compact = unit.filter(p=>Math.abs(p.x*dir-depth)<2.6);
  const safe = compact.length>=3 && us.every(p=>p.sentOff || p.isGK ||
    p.x*dir<depth-2.6 || (compact.includes(p) && p.x*dir<depth+1.35 && p.vx*dir<3.5));
  const cue = pressure && safe && gap>7 && compact.some(p=>readiness(p)>.6);
  // Lock the target at the call, never roll it forward each frame.
  const call:LineCall|undefined = prior && prior.age<2
    ? {...prior, age:cue ? prior.age+dt : Math.max(.65,prior.age+dt)}
    : runner && cue ? {kind:"step",carrier:carrier.id,depth,age:0} : undefined;
  for (const p of unit) {
    p.lineCall=call;
    const read=readiness(p);
    if (call && call.age<.65 && compact.includes(p)) {
      const planted=p.plant?.load??0;
      const turning=clamp(dir*Math.sin(p.facing),0,1);
      const delay=.035+.28*(1-read)+.1*clamp(p.vx*dir/3,0,1)+
        (.09*turning+.12*planted+.12*p.stumbleWeight)*(1-.55*read);
      const step=call.age>=delay ? 1.3+read : 0;
      moves.set(p,{x:dir*(call.depth-step),weight:1});
    } else if (runner && Math.abs(p.x*dir-depth)<7) {
      // Give an unhurried passer a cushion, especially when facing forward.
      const open=clamp(Math.sin(carrier.facing)*dir,0,1);
      const cushion=pressure ? 0 : .55+open*.95;
      moves.set(p,{x:dir*(depth+cushion),weight:.32+.49*read});
    }
  }
  return moves;
}

/** Shift with the point of attack once it passes midfield. The near back
 * screens the inside route, the far back narrows to the far-post lane.
 * Depth follows the centre-backs until the carrier breaks their line. */
export function fullBackCover(p:Player, ball:Ball, backs:Player[], attackers:Player[], dir:number) {
  const depth=ball.x*dir;
  if (depth<=13 || !available(p) || p.getUpTimer) return;
  const side=Math.sign(p.anchorZ || p.z || 1);
  const danger=clamp((depth-13)/22,0,1);
  const flank=clamp(side*ball.z/16,-1,1);
  const near=Math.max(0,flank);
  let line=0, count=0;
  for(const cb of backs) {
    if (cb.sentOff || cb.prone || !cb.slot.includes("CB")) continue;
    line+=cb.x*dir;
    count++;
  }
  const block=count ? line/count : depth+6;
  // Avoid playing a striker onside before the ball breaks the line.
  const goalSide=Math.min(HALF_LENGTH-3, depth>=block ? depth+2.1 : Math.min(block-.4,depth+9));
  let width=13-3*danger+Math.min(0,flank)*4;
  width+=(clamp(Math.abs(ball.z)-2,10,26)-width)*near;
  // Keep sight of an unmarked winger making a blind-side run.
  let runner:Player|undefined, best=Infinity;
  for (const q of attackers) {
    if (q.hasBall || q.isGK || !available(q) || q.z*side<6 || q.z*side>24) continue;
    const gap=goalSide-(q.x+.35*q.vx)*dir;
    if (gap>7 || gap< -4) continue;
    const cost=Math.abs(gap)+.4*Math.abs(width-side*q.z);
    if (cost<best) {runner=q;best=cost;}
  }
  if (runner) {
    const inside=clamp(side*(runner.z+.32*runner.vz)-1.6,4,22);
    width+=(inside-width)*(.78-.45*near);
  }
  return {x:dir*goalSide,z:side*width,weight:danger*(.78+.22*readiness(p))};
}

/** On a direct break, choose the player who can meet the next stride.
 * A nearby pursuer behind the carrier can be the furthest from that lane. */
export function stopBreak(us:Player[], carrier:Player, dir:number, skip:ReadonlySet<string>,
  previous:string|null|undefined, auto:boolean) {
  const depth=carrier.x*dir, width=Math.abs(carrier.z);
  // Leave midfield pressure to the normal block until the carrier is
  // within a few strides of the box. Stay narrower on the user side.
  if (depth<33 || width>(auto ? 18 : 17)) return;
  const driving=carrier.vx*dir>2.2 || (width>6 && carrier.vz*Math.sign(carrier.z)<-2.4 && carrier.vx*dir>-.5);
  if (!driving && !(depth>36 && width<10 && carrier.vx*dir>-.8)) return;
  const lead=driving ? .32 : .12;
  const x=dir*Math.min(HALF_LENGTH-.8,depth+lead*carrier.vx*dir+1.05);
  const z=carrier.z+lead*carrier.vz-clamp(carrier.z*.065,-.85,.85);
  let best=10, player:Player|undefined;
  for (const p of us) {
    if (p.isGK || !available(p) || p.getUpTimer) continue;
    const gap=(p.x-carrier.x)*dir;
    const distance=p.distTo(carrier.x,carrier.z);
    const engaged=distance<2.35 && gap>-.55;
    if (skip.has(p.id)) {
      if (engaged || (gap>=0 && p.distTo(x,z)<2.5)) return;
      continue;
    }
    if (gap<-.7 || distance>12 || (!engaged && !/CB|DM|CM|^[LR]W?B$/.test(p.slot))) continue;
    const cost=Math.hypot(x-p.x-.22*p.vx,z-p.z-.22*p.vz)
      -readiness(p)-(p.id===previous ? 1.25 : 0)-(engaged ? 5 : 0);
    if (cost<best) {best=cost;player=p;}
  }
  if (!player) return;
  // Shorten the lead as contact approaches so the defender can actually tackle.
  const reach=clamp((player.distTo(carrier.x,carrier.z)-1)/3,.15,1);
  return {player,x:carrier.x+(x-carrier.x)*reach,z:carrier.z+(z-carrier.z)*reach};
}

/** A spare full-back can inherit an exposed central forward even if stationary. */
export function coverBreak(marks:Map<Player,Player>, free:Player[], opponents:Player[],
  carrier:Player, line:number, dir:number) {
  const limit=Math.max(line*dir,carrier.x*dir)+.4;
  let best=16, back:Player|undefined, runner:Player|undefined;
  const taken=new Set(marks.values());
  for (const q of opponents) {
    if (q===carrier || q.isGK || !available(q) || taken.has(q) || Math.abs(q.z)>13 ||
        q.x*dir>limit || q.x*dir<Math.max(24,carrier.x*dir-6)) continue;
    for (const p of free) {
      if (!/^[LR]W?B$/.test(p.slot) || marks.has(p) || !available(p) || p.getUpTimer) continue;
      const cost=p.distTo(q.x+.35*q.vx+dir,q.z+.35*q.vz)+.4*Math.abs(q.z)
        +.5*(carrier.x-q.x)*dir-(p.trackedRunnerId===q.id ? 2 : 0);
      if (cost<best) {best=cost;back=p;runner=q;}
    }
  }
  if (back && runner) marks.set(back,runner);
  // If the first defender steps out with nobody behind, one free back
  // narrows into the route to goal. Leave the other side in shape.
  const x=dir*Math.min(HALF_LENGTH-2,carrier.x*dir+4);
  const z=clamp((carrier.z+.3*carrier.vz)*.45,-6,6);
  let cover:Player|undefined, gap=17;
  for (const p of free) {
    if (p.isGK || !available(p) || p.getUpTimer) continue;
    const distance=p.distTo(x,z);
    if (distance<3.5) return;
    if (marks.has(p) || !/^[LR]W?B$/.test(p.slot) || distance>=gap) continue;
    gap=distance;
    cover=p;
  }
  if (cover) return {player:cover,x,z};
}
