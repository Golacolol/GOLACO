import { clamp, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import type { Player } from "../players/Player";
import { keeperFootwork } from "../players/KeeperFootwork";
import { topSpeedFromPace } from "../players/PlayerMovement";
import type { KeeperTargetOpts } from "./GoalkeeperAI";

export interface ClaimJump {
  age:number;
  duration:number;
  lift:number;
  side:number;
  caught?:{at:number; lift:number; facing?:number};
  lean?:number;
  punched?:boolean;
}

function spring(k:Player) {
  const jump=stat01(k.attrs.jumping ?? k.attrs.gkDiving ?? k.attrs.pace);
  return (.25+.33*jump)*(.72+.28*k.energy.value);
}

function standingReach(k:Player) {
  return 2.25*clamp(k.appearance.heightScale,.9,1.12);
}

// Project runners towards the meeting point. A team-mate in the run-up
// costs time too, even though they are unlikely to challenge the gloves.
function trafficAt(players:readonly Player[]|undefined,x:number,z:number,t:number) {
  let traffic=0;
  for(const p of players ?? []) {
    if (p.isGK || p.sentOff || p.prone || p.sliding) continue;
    const lead=Math.min(.65,t);
    const gap=Math.hypot(p.x+p.vx*lead-x,p.z+p.vz*lead-z);
    traffic+=clamp((3.1-gap)/1.8,0,1);
  }
  return traffic;
}

// Estimate where each runner will be when the keeper crosses their path.
// Endpoint traffic is already charged separately at the catch.
function blockedPath(k:Player,players:readonly Player[]|undefined,x:number,z:number,t:number) {
  const dx=x-k.x,dz=z-k.z,d2=dx*dx+dz*dz;
  if (d2<4) return 0;
  let cost=0;
  for (const p of players ?? []) {
    if (p.isGK || p.sentOff || p.prone || p.sliding) continue;
    const vx=dx-p.vx*Math.min(.65,t), vz=dz-p.vz*Math.min(.65,t);
    const u=((p.x-k.x)*vx+(p.z-k.z)*vz)/Math.max(.01,vx*vx+vz*vz);
    if (u<.08 || u>.85) continue;
    cost+=clamp(1-Math.hypot(p.x-k.x-u*vx,p.z-k.z-u*vz)/1.12,0,1);
  }
  return cost;
}

export function readCross(k:Player,b:Ball,opts:KeeperTargetOpts,reactionMul:number) {
  const feet=keeperFootwork(k,b,false);
  const a=k.attrs;
  const read=.45*feet.positioning+.3*stat01(a.reactions ?? a.composure)+
    .25*stat01(a.gkReflexes ?? a.composure);
  const delay=(.065+.225*(1-read)+.07*feet.turn+.06*feet.strain)/clamp(reactionMul,.7,1.4);
  const wait=Math.max(0,delay-k.crossReadAge);
  if (k.crossReadAge>0 && wait>0) return;
  const speed=topSpeedFromPace(a.pace,k.energy.canSprint,false)*k.energy.speedMultiplier;
  const flight=motionCopy(b);
  const maxHeight=standingReach(k)+spring(k);
  const goal=k.ownGoalX();
  const dt=1/30;
  for(let frame=1;frame<=57;frame++) {
    stepBall(flight,dt,opts.friction,opts.windZ);
    const {x,y,z,vy}=flight;
    const depth=(x-goal)*k.attackSign;
    if (depth<0 || y<=.12) break;
    if (vy>0 || y>maxHeight || y<.72 || depth>8 || Math.abs(z)>6) continue;
    const t=frame*dt;
    const rivals=opts.opponents ? trafficAt(opts.opponents,x,z,t) : opts.traffic ?? 0;
    const screen=trafficAt(opts.defenders,x,z,t);
    const crowd=Math.min(3,rivals+.55*screen);
    // Inside the six-yard box a keeper can reach above a crowd,
    // but still needs time to get around bodies in the approach.
    const command=depth<=5.5 && Math.abs(z)<4.5 ?
      read*stat01(.55*(a.gkHandling??a.composure)+.45*a.strength) : 0;
    // A hanging open-play cross gives a clear route beyond the six.
    // Keep the normal limit for corners, short flights and crowded lanes.
    const extension=opts.cross && !opts.corner && Math.abs(z)<4
      ? 2*read*clamp((k.crossReadAge+t-.48)/.55,0,1)*clamp(1-crowd,0,1) : 0;
    // Once moving out for an open-play cross, reassess the remaining
    // distance from the keeper. A single late runner calls for a punch,
    // not an abrupt retreat. A blocked approach still costs travel time.
    const out=(k.x-goal)*k.attackSign;
    const committed=opts.cross && !opts.corner && k.crossReadAge>.15 &&
      depth>5.5 && out>2 && k.vx*k.attackSign>1 && depth>=out-.3 && crowd<1.7;
    const limit=Math.max(3.1+4.8*read+extension-(.78-.42*command)*crowd,
      committed ? out+2.4*read : 0);
    if (depth>limit || Math.abs(z)>2.55+2.8*read-(.52-.32*command)*crowd) continue;
    const d=k.distTo(x,z);
    const along=((x-k.x)*k.vx+(z-k.z)*k.vz)/Math.max(.1,d);
    const plant=(1-clamp(along/speed,-1,1))*(.19-.1*feet.agility);
    const route=Math.min(2,blockedPath(k,opts.opponents,x,z,t)+.7*blockedPath(k,opts.defenders,x,z,t));
    const detour=route*(.38-.14*feet.agility-.08*stat01(a.strength));
    const travel=Math.max(0,t-wait-plant-.055*crowd-detour);
    const reach=.78+.14*command+speed*travel;
    if (d>reach || (y>standingReach(k) && t<.1 && !k.claimJump)) continue;
    // Arrive just goal-side of the ball so the gloves can meet it in front.
    return {x:goal+k.attackSign*Math.max(.45,depth-.29),z,rush:true,claimTime:t,claimHeight:y};
  }
}

export function startClaimJump(k:Player,height:number,time:number,x:number,z:number) {
  const lift=spring(k);
  const duration=Math.sqrt(8*lift/9.81);
  if (height<1.86 || time>duration*.5 || time<.045) return;
  // The plant absorbs the excess approach speed before take-off.
  // Do not jump on the strength of speed in the wrong direction.
  const drift=(1-Math.exp(-3*time))/3;
  const plant=(v:number,delta:number)=>v*delta<=0 ? 0 : Math.sign(v)*Math.min(Math.abs(v),Math.abs(delta)/drift);
  const dx=x-k.x,dz=z-k.z;
  const vx=plant(k.vx,dx),vz=plant(k.vz,dz);
  if (Math.hypot(dx-vx*drift,dz-vz*drift)>.84) return;
  const lean=clamp(dx*Math.cos(k.facing)-dz*Math.sin(k.facing),-1,1);
  k.vx=vx;
  k.vz=vz;
  k.claimJump={age:0,duration,lift,lean,side:Math.sign(z-k.z)||k.attackSign};
}

// Keep vertical motion in the simulation so reach and the rendered hands
// agree regardless of how often the player mesh is drawn.
export function advanceClaimJump(k:Player,dt:number) {
  const jump=k.claimJump;
  if (!jump) return;
  jump.age+=dt;
  const u=clamp(jump.age/jump.duration,0,1);
  k.y=4*jump.lift*u*(1-u);
  const held=jump.caught;
  if (held?.facing!=null) {
    const turn=k.attackSign*Math.PI/2-held.facing;
    const f=clamp((jump.age-held.at)/Math.max(.01,jump.duration-held.at),0,1);
    k.facing=held.facing+Math.atan2(Math.sin(turn),Math.cos(turn))*f*f*(3-2*f);
  }
  if (u>=1) k.claimJump=undefined;
}

export function claimBallHeight(k:Player) {
  const jump=k.claimJump;
  if (!jump?.caught) return 1.08;
  const tuck=clamp((jump.age-jump.caught.at)/Math.max(.1,jump.duration-jump.caught.at),0,1);
  return 1.08+k.y+(k.saveHeight-1.08-jump.caught.lift)*(1-tuck);
}

export function crossContact(k:Player,b:Ball,opts:KeeperTargetOpts) {
  const gap=k.distTo(b.x,b.z);
  const high=b.y-standingReach(k)-k.y;
  if (high>.04 || b.y<k.y+.55 || gap>1.13 || (b.x-k.x)*k.attackSign<-.38) return "miss";
  const feet=keeperFootwork(k,b,false);
  const handling=stat01(k.attrs.gkHandling ?? k.attrs.composure);
  const calm=stat01(k.attrs.composure);
  const crowd=opts.opponents ? trafficAt(opts.opponents,b.x,b.z,0) : opts.traffic ?? 0;
  const pressure=Math.min(3,crowd+.4*trafficAt(opts.defenders,b.x,b.z,0));
  const speed=Math.hypot(b.vx,b.vz,b.vy);
  const stretch=clamp((gap-.4)/.7,0,1)+clamp((high+.4)/.44,0,1);
  const jump=k.claimJump;
  const mistimed=jump ? Math.abs(2*jump.age/jump.duration-1) : 0;
  const quality=.58*handling+.22*calm+.2*feet.balance;
  const risk=.16*mistimed+.23*pressure+.24*stretch+.19*feet.strain+.035*Math.max(0,speed-8);
  // A secure two-handed gather is only a choice on marginal contacts.
  const margin=.055*k.style.keeperGather*(1-feet.strain);
  // Fast service needs two hands behind the ball, not just fingertips.
  const secureReach=.62+.4*handling-clamp((speed-15)*.055,0,.32);
  // Two hands above the shoulders can cushion a descending delivery at
  // the apex. A lateral stretch, traffic or a mistimed leap removes this.
  const cushion=jump && b.vy<0 && pressure<.85 && speed<22 && gap<=secureReach
    ? clamp((handling-.65)/.22,0,1)*clamp(1-2.4*mistimed,0,1)*
      clamp(1.25-pressure,0,1)*(1-feet.strain)*clamp((.85-gap)/.45,0,1) : 0;
  if (risk<=quality-.14+margin+.38*cushion && gap<=secureReach) return "catch";
  // Let a clean cross travel the last few centimetres into both gloves.
  // Never wait on a contested ball, a retreating ball or a ball heading in.
  const lateral=opts.cross && Math.abs(b.vz)>2*Math.abs(b.vx) && (b.x-k.x)*k.attackSign>.35;
  if (pressure<.35 && gap>.65 && handling>.55 && feet.strain<.65 && b.vy<=0 &&
      (b.vx*k.attackSign>=0 || lateral) && speed<18 && mistimed<.7) {
    const t=lateral ? clamp((gap-.22)/speed,.025,.075) : .06+.04*calm;
    const next=motionCopy(b);
    stepBall(next,t,opts.friction,opts.windZ);
    const travel=jump ? (1-Math.exp(-3*t))/3 : t;
    const dx=next.x-k.x-k.vx*travel,dz=next.z-k.z-k.vz*travel;
    if (Math.hypot(dx,dz)<gap-.22 && dx*k.attackSign>=-.15 && next.y>=1.45 &&
        next.y<=standingReach(k)+k.y && trafficAt(opts.opponents,next.x,next.z,t)<.35) return "wait";
  }
  return "punch";
}
