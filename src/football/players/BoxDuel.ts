import { clamp, stat01 } from "../../core/math";
import { HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH } from "../constants";
import type { Ball } from "../ball/Ball";
import type { Player } from "./Player";
import { shoulderBase } from "./Shield";

export interface BoxContact {
  rivalId: string;
  side: number;
  front: number;
  load: number;
  brace: number;
  strain: number;
}

function eligible(p:Player) {
  return !p.isGK && !p.sentOff && !p.prone && !p.sliding && !p.slideRecoverTimer &&
    !p.getUpTimer && !p.celebrating && !p.hasBall && !p.aerialFinish && !p.kickTimer &&
    !p.bodyRead && !p.throwCollection && !p.throwTimer &&
    Math.abs(p.x)>=HALF_LENGTH-PENALTY_AREA_LENGTH && Math.abs(p.z)<=PENALTY_AREA_WIDTH/2;
}

function brace(p:Player, rival:Player, nx:number, nz:number, load:number, dt:number):BoxContact {
  const a=p.attrs;
  const side=nx*Math.cos(p.facing)-nz*Math.sin(p.facing);
  const front=nx*Math.sin(p.facing)+nz*Math.cos(p.facing);
  const awareness=p.attackSign*p.x>0 ? a.attackingAwareness ?? a.vision : a.defensiveAwareness ?? a.defending;
  const read=stat01(.5*awareness+.3*(a.reactions??a.composure)+.2*(a.concentration??a.composure));
  const balance=stat01(a.balance??a.strength);
  const old=p.boxContact?.rivalId===rival.id ? p.boxContact : undefined;
  // A loaded outside boot can resist a shoulder. A player already in the air
  // keeps the leverage earned at take-off but cannot establish a fresh plant.
  const support=shoulderBase(p,side);
  const rush=clamp((p.speed-2)/5,0,1);
  const shape=clamp(.55+.3*Math.abs(side)+.14*support-.27*rush-.22*Math.max(0,-front)
    -.28*p.stumbleWeight-.14*clamp(p.jumpRecovery/.2,0,1),0,1);
  const base=(.42*stat01(a.strength)+.32*balance+.26*read)*shape*(.65+.35*p.energy.value);
  const response=1-Math.exp(-dt/(.23-.14*read));
  const prior=old?.brace??0;
  const ready=p.jumpTimer ? prior : prior+(base-prior)*response;
  const pressure=(old?.load??0)+(load-(old?.load??0))*(1-Math.exp(-dt*19));
  return {rivalId:rival.id,side,front,load:pressure,brace:ready,strain:0};
}

/** One physical opponent per player. Rank real contact ahead of a
 * marking assignment and retain the pair through small changes of distance. */
export function updateBoxDuels(players:Player[],ball:Ball,dt:number,setup=false,
    excluded?:ReadonlySet<string>) {
  const pairs:{a:Player;b:Player;nx:number;nz:number;load:number;cost:number}[]=[];
  const candidates=players.filter(p=>eligible(p) && !excluded?.has(p.id) &&
    (setup || p.jumpTimer || p.distTo(ball.x,ball.z)<12 ||
      (ball.vx*(p.x-ball.x)+ball.vz*(p.z-ball.z)>0 && p.distTo(ball.x,ball.z)<38)));
  for (const a of candidates) {
    if (a.side!=="home") continue;
    for (const b of candidates) {
      if (b.side===a.side) continue;
      const dx=b.x-a.x, dz=b.z-a.z;
      const d=Math.hypot(dx,dz);
      if (d>=1.12) continue;
      const held=a.boxContact?.rivalId===b.id;
      const marked=a.trackedRunnerId===b.id || b.trackedRunnerId===a.id;
      pairs.push({a,b,nx:d>.001?dx/d:1,nz:d>.001?dz/d:0,load:clamp((1.12-d)/.36,0,1),
        cost:d-(held ? .09 : 0)-(marked ? .05 : 0)});
    }
  }
  const used=new Set<Player>();
  for (const {a,b,nx,nz,load} of pairs.sort((u,v)=>u.cost-v.cost || u.a.id.localeCompare(v.a.id) || u.b.id.localeCompare(v.b.id))) {
    if (used.has(a) || used.has(b)) continue;
    used.add(a); used.add(b);
    const first=brace(a,b,nx,nz,load,dt);
    const second=brace(b,a,-nx,-nz,load,dt);
    const impact=clamp(((a.vx-b.vx)*nx+(a.vz-b.vz)*nz)/6,0,1);
    for (const [self,other] of [[first,second],[second,first]]) {
      self.strain=self.load*clamp(.24+.52*other.brace-.5*self.brace+.4*impact,0,1);
    }
    // Reserve a little more time for an off-balance landing, once per
    // impact, without extending the flight or accumulating time per frame.
    for (const [p,contact] of [[a,first],[b,second]] as const) {
      if (p.jumpTimer && p.headerLeap) {
        const balance=stat01(p.attrs.balance??p.attrs.strength);
        p.jumpRecovery=Math.max(p.jumpRecovery,p.jumpTimer+.1+contact.strain*(.26-.14*balance));
      }
    }
    a.boxContact=first;
    b.boxContact=second;
  }
  for (const p of players) if (!used.has(p)) p.boxContact=undefined;
}
