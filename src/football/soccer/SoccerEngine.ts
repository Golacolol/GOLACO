import { clamp } from "../../core/math";
import type { InputIntent } from "../controls/InputIntent";
import { Ball } from "../ball/Ball";
import { HALF_LENGTH, HALF_WIDTH, GOAL_HEIGHT, GOAL_WIDTH } from "../constants";
import { SimulationControl } from "../SimulationControl";
import { advanceKeeperPose, startDive } from "../players/PoseMotion";
import type { Player, Side } from "../players/Player";
import type { MatchLevel } from "../gameplay/GameplayTuning";

export const END = 35, SIDE = 22, DUEL_SECONDS = 7;
const R = .21;
const other = (s: Side): Side => s === "home" ? "away" : "home";
// Team anchors are in the original stadium coordinates, before the half-time switch.
function shape(p:Player) {
  const dir=p.side==="home"?1:-1;
  return {x:p.anchorX*dir*END/HALF_LENGTH, z:p.anchorZ*dir*SIDE/HALF_WIDTH};
}
type Phase = "ready"|"play"|"goal"|"half"|"duelReady"|"duel"|"result"|"full";

export class SoccerEngine {
  readonly ball = new Ball();
  readonly control: SimulationControl;
  readonly players: Player[];
  score = {home:0,away:0};
  penalties = {home:0,away:0};
  attempts = {home:0,away:0};
  shootout = false;
  phase: Phase = "ready";
  private get active() { return this.phase==="play" || this.phase==="duel"; }
  timer = 0;
  half = 1;
  elapsed = 0;
  walls = true;
  owner: Player | null = null;
  selected: Player;
  side: Side = "home";
  lastGoal = false;
  charge = 0;
  private hold = 0;
  private lock = 0;
  private shot = false;
  private bend = 0;
  private receiver?: Player;
  private taker?: Player;
  private keeper?: Player;
  private kickNumber = 0;
  private burst = 0;
  private difficulty: number;
  onSound?: (event:"kick"|"goal"|"whistle"|"save",side:Side)=>void;

  constructor(readonly teams: Record<Side,Player[]>, readonly user: Side,
    readonly duration: number, simulation: boolean, level: MatchLevel) {
    this.players = [...teams.home,...teams.away];
    this.control = new SimulationControl(simulation);
    this.selected = teams[user][6];
    this.difficulty = level==="EASY" ? .83 : level==="HARD" ? 1.11 : 1;
    this.kickoff("home");
  }

  replaceTeam(side:Side,next:Player[]) {
    const old=this.teams[side];
    next.forEach((p,i)=>{
      const prev=old[i];
      p.attackSign=prev.attackSign;
      p.x=prev.x; p.z=prev.z; p.facing=prev.facing;
      if (prev===this.owner) {
        this.owner=p;
        p.hasBall=true;
        this.ball.ownerId=this.ball.lastTouchId=p.id;
      }
      if (prev===this.selected) this.selected=p;
      if (prev===this.receiver) this.receiver=p;
      if (prev===this.taker) this.taker=p;
      if (prev===this.keeper) this.keeper=p;
    });
    this.teams[side]=next;
    this.players.splice(side==="home"?0:7,7,...next);
  }

  get duel() { return this.phase==="duelReady" || this.phase==="duel" || this.phase==="result"; }
  get attacking() { return this.duel ? this.side===this.user : (this.owner?.side ?? this.ball.lastTouchSide)===this.user; }
  get winner() {
    if (this.phase !== "full") return null;
    const scores = this.shootout ? this.penalties : this.score;
    return scores.home > scores.away ? "home" : "away";
  }

  private resetPlayers() {
    this.owner = null;
    this.shot = false;
    this.bend = this.lock = this.charge = this.burst = 0;
    this.receiver = undefined;
    for (const p of this.players) {
      p.hasBall = p.sliding = p.sprinting = false;
      p.kickTimer = p.diveTimer = p.getUpTimer = p.slideTimer = p.slideRecoverTimer = 0;
      p.vx = p.vz = p.y = 0;
      p.facing = p.attackSign*Math.PI/2;
    }
  }

  private kickoff(side: Side) {
    this.resetPlayers();
    this.side = side;
    this.phase = "ready";
    this.timer = 1;
    for (const team of [this.teams.home,this.teams.away]) team.forEach((p,i)=>{
      const a=shape(p);
      p.x = (i===6 ? (p.side===side ? -.9 : -6) : Math.min(-4,a.x*.68-9))*p.attackSign;
      p.z = i===6 ? 0 : a.z*p.attackSign;
    });
    this.selected = this.teams[this.user][6];
    this.take(this.teams[side][6]);
    this.ball.reset(0,0);
    this.ball.ownerId = this.owner!.id;
  }

  private take(p:Player) {
    if (this.owner) this.owner.hasBall = false;
    this.owner = p;
    p.hasBall = true;
    this.ball.ownerId = this.ball.lastTouchId = p.id;
    this.ball.lastTouchSide = p.side;
    this.ball.vx = this.ball.vy = this.ball.vz = 0;
    this.shot = false;
    this.bend = this.hold = this.charge = 0;
    this.lock = .23;
    this.receiver = undefined;
    if (p.side===this.user) this.selected = p;
  }

  startDuel(side:Side, player?:Player) {
    this.resetPlayers();
    this.side = side;
    this.phase = "duelReady";
    this.timer = 1.5;
    const attack = this.teams[side];
    this.taker = player ?? attack[6-this.attempts[side]%6];
    this.keeper = this.teams[other(side)][0];
    for (const p of this.players) {
      p.x = -p.attackSign*(6 + this.teams[p.side].indexOf(p)*3);
      p.z = p.side==="home" ? -SIDE+1.5 : SIDE-1.5;
    }
    this.taker.x = -this.taker.attackSign*.9;
    this.taker.z = this.keeper.z = 0;
    this.keeper.x = (END-.6)*this.taker.attackSign;
    this.ball.reset();
    this.take(this.taker);
    this.selected = side===this.user ? this.taker : this.keeper;
    this.onSound?.("whistle",side);
  }

  private resolveDuel(goal:boolean) {
    this.lastGoal = goal;
    if (this.shootout) {
      this.attempts[this.side]++;
      if (goal) this.penalties[this.side]++;
    } else if (goal) this.score[this.side]++;
    this.phase = "result";
    this.timer = 1.6;
    this.onSound?.(goal?"goal":"whistle",this.side);
  }

  private advanceDuel() {
    if (!this.shootout) { this.kickoff(other(this.side)); return; }
    const a = this.attempts, s = this.penalties;
    const lead = s.home-s.away;
    const settled = a.home<=3 && a.away<=3 && (lead > 3-a.away || -lead > 3-a.home);
    if (settled || (a.home>=3 && a.home===a.away && lead!==0)) this.finish();
    else this.startDuel(other(this.side));
  }

  private finish() {
    this.phase = "full";
    this.timer = 0;
    this.onSound?.("whistle",this.side);
  }

  private period() {
    if (this.half===1) {
      this.phase = "half";
      this.timer = 2;
      this.onSound?.("whistle",this.side);
    } else if (this.score.home===this.score.away) {
      this.shootout = true;
      this.startDuel("home");
    } else this.finish();
  }

  private move(p:Player,dx:number,dz:number,pace:number,dt:number) {
    const d = Math.hypot(dx,dz);
    const k = 1-Math.exp(-dt*15);
    const speed = d>.05 ? pace*(.82+p.attrs.pace*.0025) : 0;
    p.vx += ((d ? dx/d*speed : 0)-p.vx)*k;
    p.vz += ((d ? dz/d*speed : 0)-p.vz)*k;
    p.sprinting = pace>8;
    if (d>.05) p.facing = Math.atan2(dx,dz);
    p.x = clamp(p.x+p.vx*dt,-END+.5,END-.5);
    p.z = clamp(p.z+p.vz*dt,-SIDE+.45,SIDE-.45);
  }

  private go(p:Player,x:number,z:number,speed:number,dt:number) {
    this.move(p,x-p.x,z-p.z,Math.min(speed,6*p.distTo(x,z)),dt);
  }

  private outlet(p:Player,x:number,z:number,back:boolean) {
    const len = Math.hypot(x,z);
    const dx = len>.15 ? x/len : p.attackSign*(back?-1:1);
    const dz = len>.15 ? z/len : 0;
    let best = -Infinity, target: Player | undefined;
    for (const q of this.teams[p.side]) {
      if (q===p || (q.isGK && !back)) continue;
      const d = p.distTo(q.x,q.z) || 1;
      const space = Math.min(6,...this.teams[other(p.side)].map(r=>r.distTo(q.x,q.z)));
      const weight = ((q.x-p.x)*dx+(q.z-p.z)*dz)/d*9 + space*.5 - d*.09
        + (back ? -1 : .15)*(q.x-p.x)*p.attackSign;
      if (weight>best) { best=weight; target=q; }
    }
    return target;
  }

  private kick(p:Player, shot:boolean, power:number, aim:number, target?:Player, through=false, loft=false) {
    const b = this.ball, dir = p.attackSign;
    const x = target ? clamp(target.x+target.vx*.22+(through?dir*(4+power*6):0),-END+1,END-1) : dir*END;
    const z = target ? target.z+target.vz*.22 : clamp(aim,-1,1)*(GOAL_WIDTH/2-.4);
    const d = Math.hypot(x-b.x,z-b.z) || 1;
    const speed = shot ? (19+power*20)*(.88+p.attrs.shotPower*.0016) : 16 + power*9 + Math.min(7,d*.24);
    b.vx = (x-b.x)/d*speed;
    b.vz = (z-b.z)/d*speed;
    b.vy = loft ? (shot ? 7 : clamp(d/speed*6,3,9)) : shot ? 1.9+power*2.4 : .8;
    p.facing = Math.atan2(x-p.x,z-p.z);
    p.strike(.28,shot?"shot":loft?"loft":"pass",power);
    p.hasBall = false;
    this.owner = b.ownerId = null;
    this.lock = .24;
    this.receiver = target;
    this.shot = shot;
    this.charge = 0;
    this.bend = shot && p.side===this.user && !this.control.automatic ? .52 : 0;
    if (target?.side===this.user) this.selected = target;
    this.onSound?.("kick",p.side);
  }

  private carrier(p:Player,dt:number,input:InputIntent,manual:boolean) {
    this.hold += dt;
    const dir = p.attackSign, duel = this.phase==="duel";
    if (manual) {
      this.move(p,input.moveX,input.moveZ,input.sprint?11.6:8.8,dt);
      this.charge = clamp(input.shootHold/.78,0,1);
    } else {
      const lane = Math.sin(this.kickNumber*2.41+this.half)*(duel?8:3);
      this.go(p,dir*(END-1),lane,duel?10:8,dt);
    }
    const b = this.ball;
    b.x = clamp(p.x+Math.sin(p.facing)*.92,-END+.22,END-.22);
    b.z = clamp(p.z+Math.cos(p.facing)*.92,-SIDE+.2,SIDE-.2);
    b.y = R;
    if (manual) {
      if (input.shoot || input.chip || (duel && (input.pass || input.through))) {
        this.kick(p,true,Math.max(.14,this.charge),input.independentAim?input.aimY:input.moveZ,undefined,false,input.creativeShot||input.chip);
      } else if (!duel && (input.pass || input.through || input.cross || input.quickPass)) {
        const q = this.outlet(p,input.moveX,input.moveZ,input.quickPass<0);
        if (q) this.kick(p,false,clamp(input.passHold/.85,0,1),0,q,input.through,
          input.loftedPass||input.cross||input.quickPass>0);
      }
      return;
    }
    const distance = END-p.x*dir;
    const underPressure = this.teams[other(p.side)].some(r=>r.distTo(p.x,p.z)<3);
    const release = 13 + Math.sin(this.kickNumber*1.72)*3;
    if (!p.isGK && (distance < (duel ? release : 16) || (duel && underPressure))) {
      const placement = Math.sin(++this.kickNumber*2.39);
      const aim = duel ? -Math.sign(p.z || dir)*(.78+.21*placement) : placement*.96;
      this.kick(p,true,.55+Math.abs(aim)*.38,aim);
    } else if (!duel && (this.hold > (p.isGK ? .45 : 1.5) || (this.hold>.32 && underPressure))) {
      const q = this.outlet(p,dir,0,false);
      if (q && (q.x-p.x)*dir > -3) this.kick(p,false,.48,0,q);
    }
  }

  private goalie(p:Player,dt:number,input:InputIntent,manual:boolean) {
    const b=this.ball, dir=p.attackSign;
    const depth=END+b.x*dir;
    if (manual && input.keeperCharge) this.go(p,b.x,b.z,12,dt);
    else if (manual && this.duel && Math.hypot(input.moveX,input.moveZ)>.1) {
      this.move(p,input.moveX,input.moveZ,10,dt);
    } else {
      const rush = !manual && this.duel && !this.shot && depth<15+3*Math.cos(this.kickNumber*2.7) && depth>2;
      const arrival = b.vx*dir < -1 ? clamp((p.x-b.x)/b.vx,0,.16) : 0;
      const lane = clamp((b.z+b.vz*arrival)*(this.shot?1:.5),-3.3,3.3);
      this.go(p,dir*(-END+(rush?Math.min(9,depth*.64):1.25)),lane,rush?9:6.6,dt);
    }
    p.facing = Math.atan2(b.x-p.x,b.z-p.z);
    if (b.lastTouchSide===p.side || b.y>2.55 || p.distTo(b.x,b.z)>1.32 || depth<0) return;
    if (Math.abs(b.z-p.z)>.55) startDive(p,b.z-p.z,.42);
    this.onSound?.("save",p.side);
    if (this.duel) this.resolveDuel(false);
    else if (this.shot && Math.abs(b.z-p.z)>.72) {
      b.vx = dir*12;
      b.vz = Math.sign(b.z-p.z)*14;
      b.vy = 3;
      b.lastTouchSide = p.side;
      this.shot = false;
      this.bend = 0;
    } else this.take(p);
  }

  private flight(dt:number,input:InputIntent) {
    const b=this.ball;
    if (this.bend>0) {
      const t = Math.min(dt,this.bend);
      b.vz += input.moveZ*21*t;
      b.vy -= input.moveX*12*t;
      this.bend -= t;
    }
    const friction = Math.exp(-dt*(b.y<=R+.02 ? .63 : .12));
    b.vx *= friction; b.vz *= friction;
    b.vy -= 17*dt;
    b.x += b.vx*dt; b.z += b.vz*dt; b.y += b.vy*dt;
    if (b.y < R) { b.y=R; b.vy=Math.abs(b.vy)*.48; }
    if (Math.abs(b.z)>SIDE-R) {
      if (this.duel) { this.resolveDuel(false); return; }
      if (!this.walls) {
        const side=other(b.lastTouchSide ?? "home");
        const q=this.closest(side);
        q.x=b.x; q.z=Math.sign(b.z)*(SIDE-1);
        this.take(q);
        return;
      }
      b.z=Math.sign(b.z)*(SIDE-R);
      b.vz *= -.9;
    }
    if (Math.abs(b.x)<END) return;
    const scoring = this.teams.home[0].attackSign*b.x>0?"home":"away";
    const goal = Math.abs(b.z)<GOAL_WIDTH/2-R && b.y<GOAL_HEIGHT-R;
    if (this.duel) { this.resolveDuel(goal && scoring===this.side); return; }
    if (goal) {
      this.score[scoring]++;
      this.side = scoring;
      this.phase="goal";
      this.timer=1.8;
      this.onSound?.("goal",scoring);
    } else if (this.walls) {
      b.x=Math.sign(b.x)*(END-R); b.vx *= -.86;
      this.shot=false; this.bend=0;
    } else this.take(this.teams[other(scoring)][0]);
  }

  private closest(side:Side,exclude?:Player) {
    const b=this.ball;
    return this.teams[side].slice(1).filter(p=>p!==exclude)
      .sort((a,c)=>a.distTo(b.x,b.z)-c.distTo(b.x,b.z))[0];
  }

  update(dt:number,input:InputIntent) {
    if (this.phase==="full") return;
    this.control.update(dt,input.anyGameplay);
    const b = this.ball;
    b.prevX=b.x; b.prevZ=b.z;
    this.timer-=dt;
    if (!this.active) {
      if (this.timer>0 && !input.skip) return;
      if (this.phase==="goal") this.kickoff(other(this.side));
      else if (this.phase==="half") {
        this.half=2;
        for (const p of this.players) p.attackSign *= -1;
        this.kickoff("away");
      } else if (this.phase==="result") this.advanceDuel();
      else {
        this.phase=this.phase==="duelReady"?"duel":"play";
        this.timer = this.duel ? DUEL_SECONDS : 0;
        this.onSound?.("whistle",this.side);
      }
      return;
    }
    if (this.phase==="duel" && this.timer<=1e-8) { this.resolveDuel(false); return; }
    if (!this.duel) {
      this.elapsed+=dt;
      if (this.elapsed>=this.duration*this.half/2) { this.period(); return; }
    }
    this.lock-=dt;
    this.burst-=dt;
    const auto=this.control.automatic;
    if (!auto && !this.duel && this.owner?.side!==this.user && input.switchPlayer)
      this.selected=this.closest(this.user,this.selected);
    for (const p of this.players) {
      p.kickTimer=Math.max(0,p.kickTimer-dt);
      p.slideTimer=Math.max(0,p.slideTimer-dt);
      p.sliding=p.slideTimer>0;
      if (p.isGK) advanceKeeperPose(p,dt);
    }
    if (this.owner) this.carrier(this.owner,dt,input,!auto && this.owner.side===this.user);
    else this.flight(dt,input);
    if (!this.active) return;
    for (const side of ["home","away"] as const) {
      const keeper=this.teams[side][0];
      if (keeper!==this.owner && (!this.duel || keeper===this.keeper)) this.goalie(keeper,dt,input,!auto && side===this.user);
      if (!this.active) return;
      if (this.duel) continue;
      const chase = this.closest(side);
      const pressing = side===this.user && !auto && input.doublePressHeld;
      const second = pressing ? this.closest(side,chase) : null;
      for (const p of this.teams[side]) {
        if (p.isGK || p===this.owner) continue;
        const manual = !auto && this.selected===p;
        const defending = this.owner?.side!==side;
        const speed = manual ? (input.sprint?12:9) : 9*(side===this.user?1:this.difficulty);
        if (manual && input.tackle && this.burst<=0 && defending) {
          const d=p.distTo(b.x,b.z)||1;
          p.slideDirX=(b.x-p.x)/d; p.slideDirZ=(b.z-p.z)/d;
          p.slideTimer=p.slideDuration=.35; p.sliding=true; this.burst=.95;
        }
        if (p.sliding) this.move(p,p.slideDirX,p.slideDirZ,16,dt);
        else if (manual && !(defending && input.passHeld) &&
          (Math.hypot(input.moveX,input.moveZ)>.12 || p!==this.receiver))
          this.move(p,input.moveX,input.moveZ,speed,dt);
        else if ((defending && (p===chase || p===second || (manual && input.passHeld))) || p===this.receiver)
          this.go(p,b.x+.14*b.vx,b.z+.14*b.vz,speed,dt);
        else {
          const a=shape(p);
          const x = a.x*.74+(defending?-6:5) + b.x*p.attackSign*.53;
          this.go(p,clamp(x,-30,30)*p.attackSign,a.z*p.attackSign+b.z*.25,7.8,dt);
        }
        if (p.kickTimer>0 || b.y>1.3 || p.distTo(b.x,b.z)>(p.sliding?1.55:1.04)) continue;
        if (!this.owner) {
          if (!this.shot || Math.hypot(b.vx,b.vz)<16 || p.sliding) this.take(p);
        } else if (defending && this.lock<=0) {
          const victim=this.owner;
          const behind=(p.x-victim.x)*Math.sin(victim.facing)+(p.z-victim.z)*Math.cos(victim.facing)<-.1;
          if (p.sliding && behind && END-victim.x*victim.attackSign<11 && Math.abs(victim.z)<12) {
            this.startDuel(victim.side,victim);
            return;
          }
          this.take(p);
        }
      }
    }
  }
}
