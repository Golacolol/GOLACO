import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import type { Ball } from "../ball/Ball";
import { HALF_LENGTH } from "../constants";
import { classifyFootballRole } from "./MatchBrain";

/** Spot the change of possession, unload the planted foot and turn.
 * Looking over a shoulder helps recognition but does not turn the hips. */
export function transitionRead(p:Player, ball:Ball, age:number, defending:boolean, target?:{x:number;z:number}) {
  const a=p.attrs, dx=ball.x-p.x, dz=ball.z-p.z;
  const d=Math.max(.1,Math.hypot(dx,dz)), yaw=p.facing+p.lookYaw;
  const sight=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/d;
  const awareness=defending ? a.defensiveAwareness??a.defending : a.attackingAwareness??a.vision;
  const read=stat01(.4*awareness+.35*(a.reactions??a.composure)+.25*(a.concentration??a.composure));
  const dir=defending ? -p.attackSign : p.attackSign;
  // A counter-press can require a forward step even when the rest of
  // the team has to turn back. Measure the pivot towards this player's job.
  const tx=target ? target.x-p.x : dir, tz=target ? target.z-p.z : 0;
  const distance=Math.max(.1,Math.hypot(tx,tz));
  const turn=(1-(tx*Math.sin(p.facing)+tz*Math.cos(p.facing))/distance)*.5;
  const braking=clamp(-(p.vx*tx+p.vz*tz)/(7*distance),0,1);
  const agility=stat01(a.agility??a.pace), balance=stat01(a.balance??a.strength);
  const delay=.04+.24*(1-read)+.17*Math.max(0,-sight)+.09*(1-p.energy.value);
  const pivot=(turn*.24+braking*.19+.09*(p.plant?.load??0))*(1-.4*agility-.32*balance);
  const drive=clamp((age-delay)/(.12+pivot),0,1);
  return {read,delay,drive,pivot};
}

/** Choose the player who can close the carrier, allowing for a bad approach
 * angle or a player who has already been beaten. Keep close calls stable. */
export function turnoverPress(team:Player[],carrier:Player,ball:Ball,skip:Set<string>,
  age:number,window:number,previous?:string|null) {
  let best=Infinity;
  let winner:Player|undefined;
  for (const p of team) {
    if (skip.has(p.id) || p.isGK || p.sentOff || p.sliding || p.prone || p.getUpTimer ||
        p.slideRecoverTimer || p.celebrating || p.kickTimer || p.jumpTimer) continue;
    const d=p.distTo(ball.x,ball.z);
    if (d>14) continue;
    const {delay,read,pivot}=transitionRead(p,ball,age,true,ball);
    const intensity=.4*stat01(p.attrs.aggression??p.attrs.defending)+.35*p.energy.value+
      .25*stat01(p.attrs.stamina);
    const behind=(p.x-carrier.x)*p.attackSign;
    const beaten=behind>1.5 && carrier.vx*p.attackSign < -2;
    if (age>window*(.45+.55*intensity) || (beaten && behind>4)) continue;
    const dx=(ball.x-p.x)/Math.max(.1,d), dz=(ball.z-p.z)/Math.max(.1,d);
    const facing=dx*Math.sin(p.facing)+dz*Math.cos(p.facing);
    const approach=p.vx*dx+p.vz*dz;
    const speed=5+2*stat01(p.attrs.acceleration??p.attrs.pace)+1.5*intensity;
    const cost=Math.max(0,delay+pivot-age)+Math.max(0,d-.22*approach)/speed+
      .14*(1-facing)*(1.4-read)+(beaten ? .55 : 0)+(p.slot.includes("CB") && d>4 ? .32 : 0)
      -(p.id===previous ? .18 : 0);
    if (cost<best) { winner=p; best=cost; }
  }
  return winner;
}

/** Bend the run from the inside to show the carrier towards the touchline.
 * Taper the arc before tackling distance so a sharp cut can beat the press. */
export function pressingArc(p:Player,carrier:Player,ball:Ball,read:number) {
  const gap=p.distTo(ball.x,ball.z);
  const arc=clamp((gap-1.4)/4,0,1);
  const lead=arc*(.09+.22*read);
  // A fast approach needs a braking step. More alert defenders read
  // the closing speed sooner and leave room to react to the next touch.
  const closing=((p.vx-carrier.vx)*(ball.x-p.x)+(p.vz-carrier.vz)*(ball.z-p.z))/Math.max(.1,gap);
  const cushion=clamp((closing-3)/5,0,1)*clamp((5-gap)/2,0,1)*(.14+.42*read);
  return {x:ball.x+carrier.vx*lead-p.attackSign*(.24+arc*.62+cushion),
    z:ball.z+carrier.vz*lead-clamp(ball.z/8,-1,1)*arc*(.65+read)};
}

/** Recover on the inside shoulder, leaving the centre backs on their marks. */
export function recoveryLane(p:Player,carrier:Player,ball:Ball,read:number) {
  const role=classifyFootballRole(p);
  if (role==="CB" || role==="CF" || (p.x-ball.x)*p.attackSign<1.5) return;
  const dir=-p.attackSign;
  const depth=Math.min(HALF_LENGTH-5,ball.x*dir+3+read*3+Math.max(0,carrier.vx*dir)*.35);
  const flank=Math.sign(p.anchorZ || p.z || 1);
  const nextZ=ball.z+carrier.vz*(.18+.28*read);
  if (role==="FB") {
    // Close the inside shoulder on the ball side. The other back narrows
    // towards the far post instead of following the carrier across the pitch.
    const near=clamp((nextZ*flank+3)/12,0,1);
    const wide=clamp(Math.abs(p.anchorZ),13,23);
    const inside=clamp(nextZ*flank-2.5,7,26);
    const tuck=wide*(.65-.22*read);
    return {x:depth*dir,z:flank*(tuck+(inside-tuck)*near)};
  }
  const width=role==="WM" || role==="W" ? .68 : .32;
  return {x:depth*dir,z:width*p.anchorZ+(1-width)*nextZ*.62};
}

/** Stagger the two wide outlets until the first pass has settled. Use
 * formation sides so a full-back tracking inside can find their way out. */
export function regainOutletRun(p:Player, ball:Ball, opponents:Player[], age:number,
    offer?:{x:number;z:number}) {
  const dir=p.attackSign;
  const depth=ball.x*dir;
  if (age>=3.4 || depth>=0 || classifyFootballRole(p)!=="FB") return;
  const flank=Math.sign(p.anchorZ || p.z || dir);
  const read=transitionRead(p,ball,age,false).read;
  const near=clamp((ball.z*flank+5)/10,0,1);
  const release=clamp((age-.15)/1.65,0,1)*read*p.energy.value;
  const base=offer ? offer.x*dir : Math.max(-29,depth+9);
  const width=offer ? Math.abs(offer.z) : 25;
  const z=flank*clamp(width-5+near*8,16,30);
  let x=dir*(base-3+near*4+release*(3+near*4));
  // A marked outlet checks short, leaving space behind the presser.
  for (const q of opponents) {
    if (q.sentOff || q.isGK || q.prone) continue;
    if (Math.hypot(q.x+.35*q.vx-x,q.z+.35*q.vz-z)<2+2*read) {
      x-=dir*(3+2*read);
      break;
    }
  }
  const weight=clamp((3.4-age)/.9,0,1)*clamp(-depth/8,0,1);
  return {x,z,weight};
}
