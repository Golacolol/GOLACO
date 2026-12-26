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
  caught?:{at:number; lift:number};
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
    const limit=3.1+4.8*read-.78*crowd;
    if (depth>limit || Math.abs(z)>2.55+2.8*read-.52*crowd) continue;
    const d=k.distTo(x,z);
    const along=((x-k.x)*k.vx+(z-k.z)*k.vz)/Math.max(.1,d);
    const plant=(1-clamp(along/speed,-1,1))*(.19-.1*feet.agility);
    const travel=Math.max(0,t-wait-plant-.055*crowd);
    const reach=.78+speed*travel;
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
  const drift=(1-Math.exp(-3*time))/3;
  const plant=(v:number,delta:number)=>v*delta<=0 ? 0 : Math.sign(v)*Math.min(Math.abs(v),Math.abs(delta)/drift);
  k.vx=plant(k.vx,x-k.x);
  k.vz=plant(k.vz,z-k.z);
  k.claimJump={age:0,duration,lift,side:Math.sign(z-k.z)||k.attackSign};
}

// Keep vertical motion in the simulation so reach and the rendered hands
// agree regardless of how often the player mesh is drawn.
export function advanceClaimJump(k:Player,dt:number) {
  const jump=k.claimJump;
  if (!jump) return;
  jump.age+=dt;
  const u=clamp(jump.age/jump.duration,0,1);
  k.y=4*jump.lift*u*(1-u);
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
  const quality=.58*handling+.22*calm+.2*feet.balance;
  const risk=.23*pressure+.24*stretch+.19*feet.strain+.035*Math.max(0,speed-8);
  // A secure two-handed gather is only a choice on marginal contacts.
  const margin=.055*k.style.keeperGather*(1-feet.strain);
  return risk>quality-.14+margin || gap>.62+.4*handling ? "punch" : "catch";
}
