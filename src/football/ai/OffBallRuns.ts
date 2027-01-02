import { clamp } from "../../core/math";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { classifyFootballRole } from "./MatchBrain";
import { passingLaneQuality } from "./PassingAI";

export interface SupportRun {
  carrierId: string;
  kind: "check" | "beyond" | "overlap" | "underlap" | "channel";
  x: number;
  z: number;
  remaining: number;
  duration?: number;
  delay?: number;
  startX?: number;
  checkAway?: {x:number;z:number;markerId:string};
  scanIn?: number;
  adjusted?: boolean;
  outlet?: boolean;
}

// Score both the receiving pocket and the route to it. Avoid sending two
// teammates to the same pass, even when the nearest defender is far away.
function space(from:Player, runner:Player, x:number, z:number, us:Player[], them:Player[], horizon=.5) {
  let gap = 8;
  for (const p of them) {
    if (p.sentOff) continue;
    gap = Math.min(gap, Math.hypot(x-p.x-p.vx*horizon,z-p.z-p.vz*horizon));
  }
  if (gap<2.5 || us.some(p=>p!==from && p!==runner && !p.sentOff && (p.distTo(x,z)<4 || Math.hypot(x-p.x-p.vx*horizon,z-p.z-p.vz*horizon)<3))) return -Infinity;
  const lane = passingLaneQuality(from,x,z,them,.45);
  if (lane<.12) return -Infinity;
  return gap + 4*lane - runner.distTo(x,z)*.21;
}

function alignment(p:Player,x:number,z:number) {
  return ((x-p.x)*Math.sin(p.facing)+(z-p.z)*Math.cos(p.facing))/Math.max(.01,p.distTo(x,z));
}

// Closest approach along the runner's route, separate from the passing lane.
function blocked(p:Player,x:number,z:number,them:Player[],horizon:number) {
  return them.some(o=>{
    if (o.sentOff) return false;
    const dx=x-p.x-o.vx*horizon, dz=z-p.z-o.vz*horizon;
    const t=clamp(((o.x-p.x)*dx+(o.z-p.z)*dz)/Math.max(.01,dx*dx+dz*dz),0,1);
    return t>.08 && o.distTo(p.x+t*dx,p.z+t*dz)<1.35;
  });
}

/** Read the passing shoulder and the space beyond it. Turning away from
 * the passer, or running tired, makes the second look less reliable. */
function runRead(p:Player,carrier:Player) {
  const a=p.attrs;
  const yaw=p.facing+p.lookYaw;
  const sight=((carrier.x-p.x)*Math.sin(yaw)+(carrier.z-p.z)*Math.cos(yaw))/
    Math.max(.1,p.distTo(carrier.x,carrier.z));
  const skill=(.46*(a.attackingAwareness??a.vision)+.24*(a.reactions??a.composure)+
    .18*a.vision+.12*(a.concentration??a.composure))/100;
  return skill*(.76+.24*p.energy.value)*(1-.2*clamp(-sight,0,1));
}

// Make one measured correction to an existing run. Keep depth and the
// original clock so changing lanes cannot restart a burst or bypass offside.
function rescan(p:Player,run:SupportRun,carrier:Player,us:Player[],them:Player[],dt:number) {
  if(run.adjusted || run.kind==="check" || run.remaining<.42 || p.distTo(run.x,run.z)<3) return;
  run.scanIn=(run.scanIn??0)-dt;
  if(run.scanIn>0) return;
  const read=runRead(p,carrier);
  run.scanIn=.48-.32*read;
  const horizon=Math.min(run.remaining,.23+.69*read);
  const crowded=(o:Player)=>!o.sentOff &&
    Math.hypot(run.x-o.x-horizon*o.vx,run.z-o.z-horizon*o.vz)<2.3+read;
  // A defender can cut across the run without occupying its endpoint.
  // A good scan catches that movement while there is time to bend the run.
  const screened=read>.6 && blocked(p,run.x,run.z,them,horizon);
  if(!screened && !them.some(crowded) && !us.some(o=>o!==p && o!==carrier && crowded(o))) return;
  let best=space(carrier,p,run.x,run.z,us,them,horizon)+(screened ? -3*read : 1);
  let lane=run.z;
  for(const side of [-1,1]){
    const z=run.z+side*(2.6+2*read);
    if(Math.abs(z)>HALF_WIDTH-2.5 || (run.kind==="overlap" && Math.abs(z)<=Math.abs(carrier.z)) ||
      (run.kind==="underlap" && Math.abs(z)>=Math.abs(carrier.z))) continue;
    const score=space(carrier,p,run.x,z,us,them,horizon)-.7*(1-alignment(p,run.x,z));
    if(score>best && !blocked(p,run.x,z,them,horizon)) { best=score; lane=z; }
  }
  if(lane!==run.z) {run.z=lane;run.adjusted=true;}
}

function findChannel(us:Player[],them:Player[],carrier:Player,ready:(p:Player)=>boolean,maxDepth:number) {
  const dir=carrier.attackSign;
  let best=5;
  let choice:{player:Player,run:SupportRun,marker?:Player}|undefined;
  for (const p of us) {
    const ahead=(p.x-carrier.x)*dir;
    if (!ready(p) || ahead<1 || ahead>20 || !["CF","AM","W","WM"].includes(classifyFootballRole(p))) continue;
    const a=p.attrs;
    const read=runRead(p,carrier);
    const burst=((a.acceleration ?? a.pace)+a.pace)/200;
    // Read the nearest marker once when choosing a route. A defender
    // moving across the runner leaves space on the opposite shoulder.
    let marker:Player|undefined, gap=3.6;
    if (ahead>=5 && p.x*dir>0) for (const o of them) {
      if (o.isGK || o.sentOff || o.prone || (o.x-p.x)*dir<-.8) continue;
      const distance=p.distTo(o.x,o.z);
      if (distance<gap) {gap=distance;marker=o;}
    }
    // A forward already on the last shoulder can move laterally to stay
    // available. Score the space beyond the line, then hold until release.
    const shoulder=maxDepth-p.x*dir<3 && ahead>=5 && maxDepth<HALF_LENGTH-8;
    const x=dir*Math.min(shoulder ? maxDepth+5 : maxDepth,p.x*dir+5+burst*5);
    if ((x-p.x)*dir<3) continue;
    for (const side of [-1,1]) {
      const z=p.z+side*(5+read*2);
      if (Math.abs(z)>26 || carrier.distTo(x,z)>30) continue;
      const turn=(1-alignment(p,x,z))*.5;
      const closed=(1-alignment(carrier,x,z))*.5;
      const distance=p.distTo(x,z);
      const momentum=clamp(((x-p.x)*p.vx+(z-p.z)*p.vz)/(distance*7),-1,1);
      const delay=Math.max(0,carrier.firstTouchTimer)+closed*.32+(1-read)*.45+
        turn*(.45-.003*(a.agility ?? a.dribbling));
      const duration=clamp(distance/(4+3*burst)+.45-.25*momentum,1.35,2.65);
      // Limit extrapolation since defenders can change direction quickly.
      const horizon=Math.min(1.2,delay+duration*.45);
      const separation=marker ? clamp((p.z-marker.z-marker.vz*.4)*side,-2,2)*read : 0;
      const score=space(carrier,p,x,z,us,them,horizon)+separation+read*2+burst+p.energy.value+
        momentum-turn-closed-Math.abs(z)*.06;
      if (score<=best || blocked(p,x,z,them,horizon)) continue;
      best=score;
      choice={player:p,marker,run:{kind:"channel",carrierId:carrier.id,x,z,startX:p.x,delay,duration,remaining:duration}};
    }
  }
  if (!choice) return;
  const {player:p,run,marker}=choice;
  // Sell a short pass before turning out of a tight mark. Don't delay
  // a sprint already in progress or take a step into another player.
  if (marker && p.speed<3.2 && p.energy.value>.38 && (marker.z-p.z)*Math.sign(run.z-p.z)<.6) {
    const x=p.x-dir*1.85, z=p.z-Math.sign(run.z-p.z)*.95;
    if (!them.some(o=>!o.sentOff && o.distTo(x,z)<1.35) &&
        !us.some(q=>q!==p && !q.sentOff && q.distTo(x,z)<1.8)) {
      run.checkAway={x,z,markerId:marker.id};
      run.delay=Math.max(run.delay ?? 0,.48-.18*runRead(p,carrier));
    }
  }
  p.supportRun=run;
}

// During a pressured reception, offer one short diagonal behind the
// carrier. A forward can still stretch the defence on the same touch.
function offerReturn(us:Player[],them:Player[],carrier:Player,skip:Set<string>,line:number) {
  const step=carrier.receiveStep;
  if (!step || step.checkedSupport || carrier.firstTouchTimer<=0) return;
  step.checkedSupport=true;
  const dir=carrier.attackSign, depth=carrier.x*dir;
  if (depth< -16 || depth>21 || !them.some(o=>!o.sentOff && !o.prone && !o.isGK &&
      o.distTo(carrier.x,carrier.z)<2.8)) return;
  const exit=step.exit ?? carrier.reception;
  let best=3, runner:Player|undefined, lane=0;
  const x=carrier.x-dir*4;
  for (const p of us) {
    if (p===carrier || p.isGK || p.sentOff || p.celebrating || p.prone || p.sliding ||
        p.slideRecoverTimer || p.getUpTimer || p.stumble || p.energy.value<.3 ||
        p.x*dir>line || p.giveAndGoTimer>0 || p.followPass || p.supportRun || skip.has(p.id)) continue;
    const gap=p.distTo(carrier.x,carrier.z);
    if (gap>=4 && gap<10 && passingLaneQuality(carrier,p.x,p.z,them,.35)>.6 &&
        them.every(o=>o.sentOff || o.distTo(p.x,p.z)>2.6)) return;
    // Keep players ahead of the ball and late box runners moving forward.
    if (gap>16 || (p.x-carrier.x)*dir>0 || p.vx*dir>2.5 ||
        !["CM","DM"].includes(classifyFootballRole(p))) continue;
    for (const side of [-1,1]) {
      const z=carrier.z+side*6;
      if (Math.abs(z)>HALF_WIDTH-3 || p.distTo(x,z)>8 || blocked(p,x,z,them,.5) ||
          passingLaneQuality(carrier,x,z,them,.45)<.55) continue;
      const score=space(carrier,p,x,z,us,them)+runRead(p,carrier) +
        (exit ? .8*exit.z*side : 0);
      if (score>best) {best=score;runner=p;lane=z;}
    }
  }
  if (runner) runner.supportRun={kind:"check",carrierId:carrier.id,x,z:lane,remaining:1.45,outlet:true};
}

/** Hold a choice across strides. Reconsider on a change of possession,
 * a blocked destination, or the end of the short burst. */
export function coordinateRuns(us:Player[], them:Player[], carrier:Player|null, skipped:Set<string>,
    line:number, dt:number) {
  let active = false;
  for (const p of us) {
    if (p!==carrier) p.runScan = 0;
    const run=p.supportRun;
    if (!run) continue;
    if (run.checkAway && run.delay && carrier && carrier.firstTouchTimer<=.08) {
      const marker=them.find(o=>o.id===run.checkAway!.markerId);
      // Break as soon as the defender commits to the short movement.
      if (!marker || marker.sentOff || marker.vx*p.attackSign< -1.8 || p.distTo(marker.x,marker.z)>4)
        run.delay=0;
    }
    const wait=Math.min(dt,run.delay ?? 0);
    run.delay=(run.delay ?? 0)-wait;
    run.remaining-=dt-wait;
    if (!carrier || run.carrierId!==carrier.id || p.sentOff || p.sliding || p.prone || p.getUpTimer || skipped.has(p.id) ||
        p.slideRecoverTimer>0 || p.stumble>0 || run.remaining<=0) {
      p.supportRun=null;
    } else {
      // Give a runner one chance to bend away before abandoning a lane.
      const originalZ=run.z;
      const occupied=them.some(o=>!o.sentOff && o.distTo(run.x,run.z)<1.5);
      if (occupied) run.scanIn=0;
      rescan(p,run,carrier,us,them,dt);
      if ((occupied && run.z===originalZ) || (run.kind==="channel" && blocked(p,run.x,run.z,them,Math.min(.8,run.remaining)))) {
        p.supportRun=null;
      } else if (!run.outlet) active=true;
    }
  }
  if (carrier && !carrier.isGK) offerReturn(us,them,carrier,skipped,line);
  if (!carrier || carrier.isGK || active || (carrier.runScan-=dt)>0) return;
  carrier.runScan=.44-.24*(.6*carrier.attrs.vision+.4*(carrier.attrs.reactions??carrier.attrs.composure))/100;
  const dir=carrier.attackSign, depth=carrier.x*dir;
  if (depth < -HALF_LENGTH+30 || depth>34 || line<depth+5) return;
  const ready = (p:Player)=>p!==carrier && !p.supportRun && !p.sentOff && !p.celebrating && !p.sliding && !p.prone && !p.getUpTimer &&
    p.slideRecoverTimer<=0 && p.stumble<=0 && !skipped.has(p.id) && !p.followPass && p.giveAndGoTimer<=.3 &&
    p.energy.value>.3 && p.x*dir<=line+.2;
  const maxDepth=Math.min(line-1.4,HALF_LENGTH-5);
  let best=1.5;
  let runner:Player|undefined, lane=0;
  const setRun=(p:Player,kind:SupportRun["kind"],tx:number,z:number)=>{
    const read=runRead(p,carrier);
    const turn=(1-alignment(p,tx,z))*.5;
    const delay=kind==="check" ? 0 : (.24*(1-read)+.15*turn+.32*carrier.firstTouchTimer);
    p.supportRun={carrierId:carrier.id,kind,x:tx,z,remaining:1.9,delay};
  };
  // In early build-up keep the full-back available behind the ball.
  // Only the advanced players should stretch the opposition at this depth.
  if (depth < -12) {
    const open=carrier.firstTouchTimer<=0 && Math.sin(carrier.facing)*dir>.35 &&
      !them.some(p=>!p.sentOff && !p.prone && p.distTo(carrier.x,carrier.z)<3);
    if (open) findChannel(us,them,carrier,ready,maxDepth);
    return;
  }
  if (Math.abs(carrier.z)>=15) {
    const side=Math.sign(carrier.z);
    const x=dir*Math.min(maxDepth,depth+14);
    for (const p of us) {
      if (!ready(p) || classifyFootballRole(p)!=="FB" || p.z*side<8 ||
          p.distTo(carrier.x,carrier.z)>17 || (x-p.x)*dir<4) continue;
      for (const z of [carrier.z+side*6,carrier.z-side*8]) {
        if (Math.abs(z)>HALF_WIDTH-2.5) continue;
        // Run outside an inverted winger and inside a winger hugging the
        // line. A moving marker can shut the route before the pass arrives.
        const inside=Math.abs(z)<Math.abs(carrier.z);
        const turn=clamp(-carrier.vz*side/4,-1,1);
        const preference=clamp((Math.abs(carrier.z)-20)/5-turn,-1,1);
        if (depth>20 && blocked(p,x,z,them,.65)) continue;
        const score=space(carrier,p,x,z,us,them)+runRead(p,carrier)+.45*alignment(p,x,z)
          +(depth>20 ? (inside ? 1 : -1)*preference*1.8 : 0);
        if (score>best) { best=score; runner=p; lane=z; }
      }
    }
    if (runner) setRun(runner,Math.abs(lane)>Math.abs(carrier.z)?"overlap":"underlap",x,lane);
    return;
  }
  // A tightly marked nine checks towards the ball. Only vacate the
  // front line when a midfielder can attack the other shoulder.
  const nine=us.find(p=>ready(p) && classifyFootballRole(p)==="CF" &&
    (p.x-carrier.x)*dir>9 && (p.x-carrier.x)*dir<23 && Math.abs(p.z)<12 &&
    them.some(o=>!o.sentOff && o.distTo(p.x,p.z)<3.6));
  const channel=()=>findChannel(us,them,carrier,ready,maxDepth);
  if (!nine || line-depth<10) return channel();
  const x=dir*Math.min(maxDepth,nine.x*dir+4);
  if ((x-nine.x)*dir < -2) return channel();
  for (const p of us) {
    if (!ready(p) || !["CM","AM"].includes(classifyFootballRole(p)) ||
        p.distTo(nine.x,nine.z)>17 || (nine.x-p.x)*dir<2) continue;
    for (const z of [nine.z-6,nine.z+6]) {
      const score=space(carrier,p,x,z,us,them) + (p.attrs.attackingAwareness ?? p.attrs.finishing)*.015;
      if (score>best) { best=score; runner=p; lane=z; }
    }
  }
  if (!runner) return channel();
  const checkX=nine.x-dir*4.5, checkZ=nine.z+Math.sign(nine.z-lane)*2.5;
  if (space(carrier,nine,checkX,checkZ,us,them)<1) return channel();
  setRun(nine,"check",checkX,checkZ);
  setRun(runner,"beyond",x,lane);
}

/** Forecast the second-last opponent again after a short step. A covering
 * full-back can hold the line even while both centre-backs step out. */
export function lineStep(them:Player[],dir:number,line:number) {
  let last=-Infinity, second=-Infinity;
  for (const p of them) {
    if (p.sentOff) continue;
    const depth=(p.x+p.vx*.24)*dir;
    if (depth>last) { second=last; last=depth; }
    else if (depth>second) second=depth;
  }
  return Number.isFinite(second) ? clamp(line-second,0,1.8) : 0;
}

export function runTarget(p:Player, line:number, carrier?:Player, step=0) {
  const run=p.supportRun!;
  const dir=p.attackSign;
  const speed=Math.max(0,p.vx*dir);
  let buffer=1+clamp(speed*.23,0,1.8);
  let shoulderDepth=Infinity;
  const bend=carrier && run.kind!=="check" && run.x*dir>=line-4 && line-p.x*dir<7;
  if (bend) {
    const a=p.attrs;
    const awareness=((a.attackingAwareness ?? a.vision)*.55+(a.reactions ?? a.vision)*.3+
      (a.agility ?? a.dribbling)*.15)/100;
    const open=clamp(alignment(carrier,p.x+dir*4,run.z),0,1);
    const ready=open*clamp(1-carrier.firstTouchTimer*3,0,1);
    // Let a diagonal develop sideways during the first touch. Once the
    // carrier opens up, attack the shoulder without running past the line.
    if (run.kind==="channel" && carrier.firstTouchTimer>.08 && run.x*dir>line && line<=39 &&
        (p.x-carrier.x)*dir>5 && line-p.x*dir>0) {
      const lateral=clamp(Math.abs(run.z-p.z)/4,0,1);
      const hold=clamp((1-ready)*lateral,0,1);
      shoulderDepth=line-(line-p.x*dir)*hold;
    }
    // Read the step and shorten the stride. Fatigue and a closed passer
    // move the holding point deeper, leaving room to turn back onside.
    buffer=.45+.83*(1-awareness)+.6*(1-ready)+.42*(1-p.energy.value)
      +speed*(.29-.13*awareness)+step*awareness;
    // Sprint along the shoulder when the passer can release. A runner
    // looking away takes longer to notice a coordinated step up.
    const sight=clamp(alignment(p,carrier.x,carrier.z),0,1);
    const read=awareness*(.62+.38*sight);
    buffer=Math.max(.2,buffer-.55*ready*read-step*(1-read)*.48);
  }
  // Drift across the line first, then bend forward as the passer opens up.
  const preparing=(run.delay ?? 0)>0;
  // A supporting midfielder or full-back can jog into the lane before
  // accelerating. Only the last-line runner holds depth for the release.
  if (preparing && run.checkAway) {
    return {x:dir*Math.min(run.checkAway.x*dir,line-buffer),z:run.checkAway.z,checking:true,burst:false};
  }
  const depth=preparing && run.kind==="channel" ? run.startX ?? p.x : run.x;
  const z=preparing ? p.z+clamp(run.z-p.z,-1.6,1.6) : run.z;
  const limit=Math.min(line-buffer,shoulderDepth);
  const checking=!!bend && limit-p.x*dir<1.2;
  const burst=!!run.checkAway && !checking && (run.duration ?? 0)-run.remaining<.8;
  return {x:dir*Math.min(depth*dir,limit),z,checking,burst};
}
