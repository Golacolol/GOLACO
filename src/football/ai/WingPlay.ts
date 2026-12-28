import { clamp, normalize2, stat01 } from "../../core/math";
import { bodyAlignment } from "../ball/BodyMechanics";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { offsideDepthM } from "../rules/Offside";
import { boxMeeting, boxTargetScore } from "./BoxMovement";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";

export interface WingMove {
  outside: boolean;
  x: number;
  z: number;
  remaining: number;
  opening?: {x:number;z:number};
}

export function wingZone(p: Player) {
  const depth=p.x*p.attackSign;
  if (depth<10 || depth>43 || Math.abs(p.z)<13) return false;
  const role=classifyFootballRole(p);
  return role==="WM" || role==="W";
}

/** Carry into a crossing position while the centre forward catches up.
 * Release the channel as soon as the full-back steps across it. */
export function wideCarry(p:Player, us:Player[], them:Player[], age:number, pressure:number) {
  const dir=p.attackSign, depth=p.x*dir;
  if (depth<12 || depth>=38 || Math.abs(p.z)<12 || pressure>.5 || p.skillMove ||
      p.stumble || p.energy.value<.22 || p.isGK || p.bodyTouch || p.prone) return;
  const crossing=stat01(p.attrs.crossing??p.attrs.longPassing);
  if (age>1.15+1.5*crossing || !us.some(q=>q!==p && !q.sentOff && !q.isGK &&
      !q.prone && !q.sliding && Math.abs(q.z)<12 && q.x*dir>Math.max(15,depth-7) &&
      (q.vx*dir>1 || q.x*dir>=depth))) return;
  const x=dir*Math.min(depth+8,41);
  const z=Math.sign(p.z)*clamp(Math.abs(p.z),15,21);
  if (them.some(q=>!q.sentOff && !q.prone && (q.x-p.x)*dir>0 &&
      (q.x-p.x)*dir<6 && Math.abs(q.z+.35*q.vz-p.z)<3.2)) return;
  if (passingLaneQuality(p,x,z,them,.55)<.65) return;
  return {x,z};
}

// Read the full-back's front shoulder and momentum. A defender already
// moving across the winger has to plant before following the other way.
export function takeOn(p:Player, them:Player[], pressure:number, age:number): WingMove | undefined {
  if (!wingZone(p) || p.skillCooldown>0 || p.skillMove || p.energy.value<.19 ||
      p.firstTouchTimer>0 || p.stumble>0 || p.prone || p.speed>6.8 || pressure>.76) return;
  const dir=p.attackSign, side=Math.sign(p.z), a=p.attrs;
  const craft=stat01(.36*a.dribbling+.26*a.control+.22*(a.agility??a.pace)+.16*(a.balance??a.strength));
  const burst=stat01(.55*(a.acceleration??a.pace)+.45*a.pace);
  const read=stat01(.4*a.vision+.3*a.composure+.3*(a.reactions??a.control));
  if (age<.56-.37*read || Math.sin(p.facing)*dir<.25) return;
  let marker:Player|undefined, gap=3.2+1.5*read;
  for (const d of them) {
    if (d.sentOff || d.isGK || d.sliding || d.prone || (d.x-p.x)*dir<.45) continue;
    const distance=p.distTo(d.x,d.z);
    if (distance<gap) { gap=distance; marker=d; }
  }
  if (!marker || gap<1.45) return;
  const d=marker, b=d.attrs;
  const defending=stat01(.45*b.defending+.3*(b.defensiveAwareness??b.defending)+.25*(b.reactions??b.pace));
  const square=bodyAlignment(d.facing,p.x-d.x,p.z-d.z);
  const natural=p.preferredFoot ? (p.preferredFoot==="R"?1:-1)*dir*side : 0;
  const shade=clamp(((d.z-p.z)+d.vz*(.12+.23*read))*side/2,-1,1);
  let best=.32+.36*defending+.13*square+.17*pressure, move:WingMove|undefined;
  for (const outside of [true,false]) {
    const lane=outside?1:-1;
    const dx=dir*(outside ? 6.5 : 4.2), dz=side*lane*(outside ? 3.4 : 5.6);
    const x=p.x+dx,z=p.z+dz;
    if (Math.abs(z)>HALF_WIDTH-1.6 || Math.abs(x)>HALF_LENGTH-2) continue;
    // Check the whole route, including cover behind the first defender.
    let room=5;
    for (const o of them) {
      if (o===d || o.sentOff || o.isGK || o.prone) continue;
      const t=clamp(((o.x-p.x)*dx+(o.z-p.z)*dz)/(dx*dx+dz*dz),.18,1);
      room=Math.min(room,o.distTo(p.x+t*(dx-.55*o.vx),p.z+t*(dz-.55*o.vz)));
    }
    if (room<2) continue;
    const technique=outside ? .43*burst+.32*craft+.25*stat01(a.crossing??a.passing)
      : .73*craft+.27*stat01(a.finishing);
    const score=technique+.14*natural*lane-.39*shade*lane+.09*bodyAlignment(p.facing,dx,dz)
      -.08*(5-room)-.2*(1-p.energy.value)-.13*(p.plant?.load??0);
    if (score>best) {
      best=score;
      move={outside,x,z,remaining:1.05+.32*craft};
    }
  }
  return move;
}

export function wingExit(p:Player, move:WingMove) {
  // Push across the defender first, then straighten the run down the line.
  return normalize2((move.x-p.x)*(move.outside ? .88 : 1),move.z-p.z);
}

/** Near goal, keep the cutback inside finishing range. Use the
 * projected meeting point so a midfielder arriving at pace still qualifies. */
export function deepReset(p:Player,meet:{x:number;z:number}) {
  const depth=(p.oppGoalX()-p.x)*p.attackSign;
  const retreat=(p.x-meet.x)*p.attackSign;
  return depth>0 && depth<18 && Math.abs(p.z)<=12 && retreat>6 &&
    (Math.abs(meet.z)>7 || Math.hypot(depth+retreat,meet.z)>15);
}

export function crossingWindow(p:Player, us:Player[], them:Player[], forbidden:string[]) {
  if (p.x*p.attackSign<25 || Math.abs(p.z)<10) return;
  let best=1.9-.7*stat01(p.attrs.vision), target:Player|undefined;
  for (const q of us) {
    if (q===p || q.sentOff || q.prone || q.sliding || q.isGK || forbidden.includes(q.id) ||
        q.x*p.attackSign<29 || Math.abs(q.z)>11 || offsideDepthM(q,p.x,them)>0) continue;
    const {meet,space,score}=boxTargetScore(p,q,them,true);
    if (deepReset(p,meet)) continue;
    const dir=normalize2(meet.x-p.x,meet.z-p.z);
    const aerial=stat01(.55*(q.attrs.heading??q.attrs.finishing)+.45*(q.attrs.jumping??q.attrs.strength));
    // A running target can attack a marked shoulder. Keep the first
    // metres of the delivery clear even for an outstanding header.
    const advantage=clamp((aerial-.57)*2,0,1)*clamp(q.vx*p.attackSign/4,0,1);
    if (space<1.3-.65*advantage || passingLaneQuality(p,p.x+dir.x*5,p.z+dir.z*5,them,.22)<.55) continue;
    // Look for the run before the receiver reaches the penalty spot.
    const arriving=clamp((meet.x*p.attackSign-34)/6,0,1)*clamp(q.vx*p.attackSign/4,0,1);
    const value=score+.65*advantage+arriving*(.35+.5*aerial);
    if (value>best) { target=q; best=value; }
  }
  return target;
}

/** Look again between decision beats when a ground pass can reach the
 * middle before the defence recovers. Never wait for a speculative run. */
export function centralCutback(p:Player, us:Player[], them:Player[], forbidden:string[],
    age:number, pressure:number) {
  const dir=p.attackSign, depth=p.x*dir;
  const read=stat01(.6*p.attrs.vision+.4*p.attrs.passing);
  if(depth<37 || Math.abs(p.z)<7 || Math.abs(p.z)>20 || p.firstTouchTimer>.09 ||
      p.kickTimer || p.bodyTouch || p.stumble || p.skillMove || pressure>.72 || age<.4-.25*read) return;
  let best=-Infinity, target;
  for(const q of us) {
    if(q===p || q.sentOff || q.isGK || q.prone || q.sliding || q.getUpTimer || q.slideRecoverTimer ||
        q.stumble || forbidden.includes(q.id) || Math.abs(q.z)>=7 || q.x*dir<32 ||
        depth-q.x*dir<1 || p.distTo(q.x,q.z)>=22) continue;
    const {meet,space,score}=boxTargetScore(p,q,them,false);
    const retreat=depth-meet.x*dir;
    if(retreat<.6 || deepReset(p,meet) || meet.x*dir<HALF_LENGTH-16.5 || Math.abs(meet.z)>6 ||
        space<2) continue;
    const lane=passingLaneQuality(p,meet.x,meet.z,them,meet.time);
    if(lane<.77-.18*read) continue;
    // A winger running towards the byline can open up for a trailing
    // runner if the passing lane and the receiver are both clear.
    const open=space>=3 && lane>=.85;
    if(bodyAlignment(p.facing,meet.x-p.x,meet.z-p.z)<(open ? .46 : .62)-.22*read) continue;
    // The general passing lane test excludes keepers. Check the keeper
    // at the point in the flight where they could intercept the pull-back.
    const keeper=them.find(o=>o.isGK && !o.sentOff);
    if(keeper) {
      const dx=meet.x-p.x-keeper.vx*meet.time, dz=meet.z-p.z-keeper.vz*meet.time;
      const t=clamp(((keeper.x-p.x)*dx+(keeper.z-p.z)*dz)/(dx*dx+dz*dz||1),0,1);
      if(keeper.distTo(p.x+t*dx,p.z+t*dz)<2.2) continue;
    }
    const value=score+lane-.06*Math.abs(meet.z);
    if(value>best) { best=value; target=q; }
  }
  return target;
}

/** Spot the trailer before the winger runs out of pitch. Recheck the lane
 * at release because the screening midfielder may already be stepping in. */
export function wideRelease(p:Player, us:Player[], them:Player[], forbidden:string[],
    age:number, pressure:number, direct:number) {
  const depth=p.x*p.attackSign;
  const acute=depth>40 && Math.abs(p.z)>Math.abs(p.oppGoalX()-p.x);
  // A forward cutting inside can still look back for a late runner
  // before the shooting angle becomes acute. Only allow a ground pass here.
  const insideChannel=depth>39 && Math.abs(p.z)>=8;
  if (depth<25 || Math.abs(p.z)<(acute?6:insideChannel?8:10) || p.firstTouchTimer>.1 || p.kickTimer>0 ||
      p.stumble>0 || p.bodyTouch || pressure>.88) return;
  const read=stat01(.4*p.attrs.vision+.35*(p.attrs.crossing??p.attrs.passing)+.25*p.attrs.composure);
  const turn=1-bodyAlignment(p.facing,p.attackSign*Math.max(0,43-depth),-p.z);
  const early=depth<40 && Math.abs(p.z)>13 && turn<.43;
  if (age<.21+.6*(1-read)+turn*(acute?.28:.46)+.22*(1-p.energy.value)-.13*direct-(early?.22*read:0)) return;
  if (depth>36) {
    let best=1.87-.58*read, target:Player|undefined;
    for (const q of us) {
      if (q===p || q.isGK || q.sentOff || q.prone || q.sliding || q.getUpTimer || q.slideRecoverTimer ||
          Math.abs(q.z)>=7 || q.x*p.attackSign<32 ||
          (forbidden.includes(q.id) && (q.vx*p.attackSign<1.5 || depth<40)) ||
          (p.x-q.x)*p.attackSign<1 || p.distTo(q.x,q.z)>=22) continue;
      const {meet,space,score}=boxTargetScore(p,q,them,false);
      // A moving trailer can meet a pass behind the first rank of defenders.
      if (deepReset(p,meet)) continue;
      const retreat=(p.x-meet.x)*p.attackSign;
      if (retreat<(insideChannel && !acute && Math.abs(p.z)<10 ? 2 : 0) || Math.abs(meet.z)>=Math.abs(p.z)-1) continue;
      const central=clamp((meet.x*p.attackSign-34)/6,0,1)*(1-Math.abs(meet.z)/9);
      const value=score+(acute ? .32*read : 0)+.65*central*read;
      // An arriving midfielder can meet a pull-back before the marker
      // recovers. Keep the passing lane check at the projected contact.
      const arriving=clamp(q.vx*p.attackSign/5,0,1)*read*central;
      if (value>best && space>1.35-.3*arriving &&
          passingLaneQuality(p,meet.x,meet.z,them,meet.time)>.66-.17*arriving) {
        target=q;
        best=value;
      }
    }
    if (target) return {target,type:"short" as const};
  }
  if (Math.abs(p.z)<10) return;
  const target=crossingWindow(p,us,them,forbidden);
  if (target && boxMeeting(p,target,true).x*p.attackSign>33 && !target.getUpTimer && !target.slideRecoverTimer &&
      (depth>33 || direct+read>1.18 || pressure>.45)) return {target,type:"cross" as const};
}

/** Play around a compact block when a free wide player can face forward.
 * A high full-back counts too, including in a three-centre-back formation. */
export function flankOutlet(p:Player,us:Player[],them:Player[],forbidden:string[],stretch:number) {
  const dir=p.attackSign, depth=p.x*dir;
  if (depth<3 || depth>32 || Math.abs(p.z)>13 || p.firstTouchTimer>.1 || p.stumble ||
      p.kickTimer || p.bodyTouch || p.isGK) return;
  const block=them.filter(o=>!o.sentOff && !o.isGK && (o.x-p.x)*dir>0 &&
    (o.x-p.x)*dir<19 && Math.abs(o.z)<10);
  // One defender directly screening the carrier can close the central
  // route as effectively as two sitting deeper.
  if (block.length<2 && !block.some(o=>o.distTo(p.x,p.z)<7 && Math.abs(o.z-p.z)<2.8)) return;
  const vision=stat01(p.attrs.vision);
  let best=1.65-.45*stretch-.22*vision, target:Player|undefined;
  for (const q of us) {
    if (q===p || q.sentOff || q.isGK || q.prone || q.sliding || q.getUpTimer ||
        q.slideRecoverTimer || forbidden.includes(q.id) || q.x*dir<15 ||
        Math.abs(q.z)<12 || Math.abs(q.z)>29 || offsideDepthM(q,p.x,them)>0) continue;
    const ahead=(q.x-p.x)*dir,d=p.distTo(q.x,q.z);
    if (ahead<1 || ahead>20 || d>21+11*vision || d<8) continue;
    const open=bodyAlignment(p.facing,q.x-p.x,q.z-p.z);
    if (open<.43 || passingLaneQuality(p,q.x,q.z,them,.44)<.72) continue;
    let room=8;
    for (const o of them) if (!o.sentOff && !o.prone)
      room=Math.min(room,Math.hypot(q.x+.4*q.vx-o.x-.4*o.vx,q.z+.4*q.vz-o.z-.4*o.vz));
    const score=.14*room+.04*ahead+.45*open+.3*vision-.04*Math.max(0,d-19);
    if (room>2.85 && score>best) {target=q;best=score;}
  }
  return target;
}
