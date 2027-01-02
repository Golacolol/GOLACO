import { stepScoredBall } from "../ball/BallPhysics";
import type { NetHit } from "../ball/NetContact";
import { advanceCarry, carryBall } from "../players/KeeperCarry";
import { advanceReaction, react } from "../players/ShotReaction";
import { regroupTime } from "../ai/KeeperDistribution";
import { attackingPass, placeShot, runLane, stopDribble } from "./ArcadeAttack";
import { CoopPair } from "../controls/CoopPair";
import { clamp } from "../../core/math";
import type { InputIntent } from "../controls/InputIntent";
import type { GoalEvent } from "../GoalEvent";
import { Ball } from "../ball/Ball";
import { HALF_LENGTH, HALF_WIDTH, GOAL_HEIGHT, GOAL_WIDTH } from "../constants";
import { SimulationControl } from "../SimulationControl";
import { advanceKeeperPose, startDive } from "../players/PoseMotion";
import type { Player, Side } from "../players/Player";
import type { MatchLevel } from "../gameplay/GameplayTuning";

// The score is replicated, so both views select the same five-second routine.
const goalPoses=["bow","jump","punch","sky","point","ears","knee","arms"] as const;
export const END = 35, SIDE = 22, DUEL_SECONDS = 7;
export const GOAL_SECONDS=5;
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
  secondControlled?: Player;
  readonly coop?: CoopPair;
  private secondBurst = 0;
  side: Side = "home";
  lastGoal = false;
  charge = 0;
  readonly goals: GoalEvent[] = [];
  netHits: NetHit[] = [];
  passCharge = 0;
  private handling = false;
  private hold = 0;
  private releaseAt = 1.15;
  private saves = 0;
  private carryStyle = 0;
  private deliveries = 0;
  // Recent use of each flank, positive towards +Z. Favour the other side
  // when two outlets are similarly open, decaying as play moves on.
  private flankUse = {home:0,away:0};
  private lock = 0;
  private shot = false;
  private bend = 0;
  private receiver?: Player;
  private destination?: {x:number;z:number};
  private taker?: Player;
  private keeper?: Player;
  private kickNumber = 0;
  private burst = 0;
  private difficulty: number;
  onSound?: (event:"kick"|"goal"|"whistle"|"save",side:Side)=>void;

  constructor(readonly teams: Record<Side,Player[]>, readonly user: Side,
    readonly duration: number, simulation: boolean, level: MatchLevel, private readonly venueId = "", readonly versus = false, coop = false) {
    if (coop && !simulation) this.coop=new CoopPair();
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
        p.keeperAtFeet=prev.keeperAtFeet;
        this.owner=p;
        p.hasBall=true;
        this.ball.ownerId=this.ball.lastTouchId=p.id;
      }
      if (this.coop && prev===this.coop.runner) this.coop.runner=p;
      if (prev===this.secondControlled) this.secondControlled=p;
      if (prev===this.selected) this.selected=p;
      if (prev===this.receiver) this.receiver=p;
      if (prev===this.taker) this.taker=p;
      if (prev===this.keeper) this.keeper=p;
    });
    this.teams[side]=next;
    this.coop?.sync(this.selected,this.teams[this.user]);
    this.players.splice(side==="home"?0:7,7,...next);
  }

  get duel() { return this.phase==="duelReady" || this.phase==="duel" || this.phase==="result"; }
  get attacking() { return this.duel ? this.side===this.user : (this.owner?.side ?? this.ball.lastTouchSide)===this.user; }
  get winner() {
    if (this.phase !== "full") return null;
    const scores = this.shootout ? this.penalties : this.score;
    return scores.home > scores.away ? "home" : "away";
  }

  private meeting={x:0,z:0};

  get celebratingGoal() {
    return this.phase==="goal" || (this.phase==="result" && this.lastGoal && !this.shootout);
  }

  private startCelebration() {
    this.timer=GOAL_SECONDS;
    const team=this.teams[this.side];
    // Never send an own-goal scorer off celebrating with the other team.
    const lead=team.find(p=>p.id===this.ball.lastTouchId && !p.isGK) ?? this.closest(this.side);
    const nearby=team.filter(p=>!p.isGK && p!==lead)
      .sort((a,b)=>a.distTo(lead.x,lead.z)-b.distTo(lead.x,lead.z));
    this.meeting={x:clamp(lead.x+lead.attackSign*3,-END+4,END-4),
      z:clamp(lead.z+(lead.z<0?-5:5),-SIDE+3,SIDE-3)};
    for(const p of this.players){
      p.vx=p.vz=p.kickTimer=p.slideTimer=p.slideRecoverTimer=0;
      p.sprinting=p.sliding=false;
      p.celebrationSlot=p===lead ? 0 : p===nearby[0] ? 1 : p===nearby[1] ? 2 : -1;
    }
    this.celebrate(0);
  }

  private celebrate(dt:number) {
    for(const p of this.players){
      if(p.isGK) advanceKeeperPose(p,dt);
      const slot=p.celebrationSlot;
      if(slot<0) continue;
      const x=this.meeting.x-(slot ? 1.4*p.attackSign : 0);
      const z=this.meeting.z+(slot===1 ? 1.45 : slot===2 ? -1.45 : 0);
      this.go(p,x,z,slot ? 7.6 : 5.4,dt);
      if(p.distTo(x,z)<.28) p.facing=Math.atan2(this.meeting.x-p.x-.4*p.attackSign,this.meeting.z-p.z+1);
    }
    this.poseCelebration();
  }

  // Both local and online views use the same goal clock and player slots.
  poseCelebration() {
    const age=GOAL_SECONDS-this.timer;
    for(const p of this.players){
      const slot=p.celebrationSlot;
      p.celebrating=this.celebratingGoal && slot>=0;
      if(!p.celebrating){
        p.celebrationKind="none";
        p.celebrationPoseTime=0;
        continue;
      }
      const running=p.speed>.65 || age<.3;
      p.celebrationPoseTime=running ? 0 : Math.max(.01,age-1.2);
      const goal=Math.max(0,this.score.home+this.score.away-1);
      p.celebrationKind=slot===1 ? "cheer" : slot===2 ? "punch" : goalPoses[(goal+p.shirtNumber)%goalPoses.length];
    }
  }

  private resetPlayers() {
    this.netHits=[];
    this.owner = null;
    this.handling=false;
    this.passCharge=0;
    this.shot = false;
    this.bend = this.lock = this.charge = this.burst = 0;
    this.receiver = undefined;
    this.destination = undefined;
    for (const p of this.players) {
      p.shotReaction=undefined;
      p.keeperCarry=undefined;
      p.celebrating=false;
      p.celebrationSlot=-1;
      p.celebrationKind="none";
      p.celebrationPoseTime=0;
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
    if (this.versus) this.secondControlled=this.teams[other(this.user)][6];
    if (this.coop) { this.coop.p2Leads=false; this.coop.runner=this.teams[this.user][5]; }
    this.secondBurst=0;
    this.take(this.teams[side][6]);
    this.ball.reset(0,0);
    this.ball.ownerId = this.owner!.id;
  }

  private take(p:Player, caught=false) {
    if(p.sliding){
      // Fold the tackling leg underneath a clean win. The carrier can
      // still play a first-time pass or shot during this shorter rise.
      p.slideExitPhase=clamp(1-p.slideTimer/.35,0,1);
      p.sliding=false;
      p.slideTimer=0;
      p.slideRecoverMax=p.slideRecoverTimer=.21;
      p.vx*=.42;
      p.vz*=.42;
    }
    this.handling = caught && p.isGK;
    this.releaseAt=1.15;
    if(this.handling && this.shot){
      this.carryStyle=(this.saves+1+Math.floor(this.elapsed))%3;
      const shooter=this.players.find(q=>q.id===this.ball.lastTouchId);
      if(shooter && shooter.side!==p.side) react(shooter,"saved",p.z);
      const pause=regroupTime(p,this.teams[p.side],END,this.score[p.side]-this.score[other(p.side)],
        this.elapsed/this.duration,(++this.saves*.61803398875+this.elapsed*.137)%1);
      this.releaseAt=Math.max(this.releaseAt,pause);
    }
    if (p.isGK) p.keeperAtFeet = !this.handling;
    this.passCharge = 0;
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
    this.destination = undefined;
    if (p.side===this.user) this.selected = p;
    else if (this.versus) this.secondControlled=p;
    this.coop?.sync(this.selected,this.teams[this.user]);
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
    this.coop?.sync(this.selected,this.teams[this.user]);
    if (this.versus) this.secondControlled=side===this.user ? this.keeper : this.taker;
    this.onSound?.("whistle",side);
  }

  private recordGoal(side:Side) {
    this.score[side]++;
    const scorer=this.players.find(p=>p.id===this.ball.lastTouchId);
    if (scorer) this.goals.push({scoringTeam:side,scorerId:scorer.id,scorerName:scorer.displayName,
      scorerNumber:scorer.shirtNumber,ownGoal:scorer.side!==side,gameTime:this.elapsed,
      period:this.half===1?1:2,homeScore:this.score.home,awayScore:this.score.away,
      venueId:this.venueId,shotType:this.duel?"setpiece":"open"});
  }

  private resolveDuel(goal:boolean) {
    this.lastGoal = goal;
    if(!goal && this.taker){
      const p=this.taker;
      p.vx=p.vz=p.kickTimer=0;
      p.hasBall=p.sprinting=false;
      p.facing=Math.atan2(this.ball.x-p.x,this.ball.z-p.z);
      react(p,"penalty",this.ball.z);
    }
    if (this.shootout) {
      this.attempts[this.side]++;
      if (goal) this.penalties[this.side]++;
    } else if (goal) this.recordGoal(this.side);
    this.phase = "result";
    if(goal && !this.shootout) this.startCelebration();
    else this.timer = 1.6;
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

  // Score the passing lane as well as the space at the receiver. A loft
  // clears intermediate defenders but still needs room at the landing spot.
  private outlet(p:Player,x:number,z:number,kind:"short"|"long"|"through"|"back"|"auto",power=0) {
    const len=Math.hypot(x,z), dir=p.attackSign;
    const ai=kind==="auto", long=kind==="long", back=kind==="back";
    const range=long ? 23+power*16 : kind==="through" ? 15+power*12 : 7+power*14;
    const dx=len>.15 ? x/len : dir*(back?-1:1), dz=len>.15 ? z/len : 0;
    let best=-Infinity, target:Player|undefined;
    for(const q of this.teams[p.side]) {
      if(q===p || (q.isGK && !back)) continue;
      const rx=q.x-p.x, rz=q.z-p.z, d=Math.hypot(rx,rz)||1;
      const angle=(rx*dx+rz*dz)/d, progress=rx*dir;
      let space=7, lane=3;
      for(const r of this.teams[other(p.side)]) {
        space=Math.min(space,r.distTo(q.x,q.z));
        const t=((r.x-p.x)*rx+(r.z-p.z)*rz)/(d*d);
        if(t>.06 && t<.94) lane=Math.min(lane,r.distTo(p.x+t*rx,p.z+t*rz));
      }
      const wide=Math.abs(q.z)>9, cutback=Math.abs(p.z)>9 && q.x*dir>14 && Math.abs(q.z)<8;
      const switchPlay=ai && (p.isGK || this.deliveries%4===2) && d>21 && space>3 &&
        progress>-4 && (wide || Math.abs(rz)>15);
      const weight=ai ? (switchPlay?10:0)+space*.85+lane*1.6+clamp(progress,-12,14)*.32-Math.abs(d-14)*.28+
        (wide && Math.abs(p.z)<8 ? 5 : 0)+(cutback ? 9 : 0)+
        (wide ? -Math.sign(q.z)*this.flankUse[p.side]*4 : 0)
        : angle*(len>.15?15:3)-Math.abs(d-range)*.55+space*.35+lane*(long?.15:.68)
          +(back ? -progress*.45 : kind==="through" ? progress*.32 : 0);
      if(weight>best) {best=weight;target=q;}
    }
    return target;
  }

  private support(p:Player,defending:boolean,dt:number) {
    const a=shape(p), dir=p.attackSign, b=this.ball;
    const depth=b.x*dir, wide=Math.abs(a.z)>7, striker=a.x>10;
    let x=a.x*.74+(defending?-6:5)+depth*.53;
    let z=a.z*dir*(defending?.78:1)+b.z*(defending?.34:.12);
    const carrier=this.owner ?? this.receiver;
    if (!defending && carrier && !carrier.isGK && !this.handling && depth> -10) {
      const run=runLane(p,carrier,depth,END);
      if(run) {
        this.go(p,run.x,run.z,9.2,dt);
        return;
      }
    }
    if (!defending) {
      if (wide && a.x>-10) {
        // Overlap on the near wing, arrive at the far post on a deep cross.
        x+=Math.sign(z)===Math.sign(b.z)?6:3;
        if(depth>13 && Math.abs(b.z)>9 && z*b.z<0) z=Math.sign(z)*5;
      }
      if(striker) {
        x=Math.min(x,depth+17);
        z+=Math.abs(b.z)>8 ? -Math.sign(b.z)*3 : 4*Math.sin(this.elapsed*.75);
      }
      if(this.handling) {
        x=a.x*.72-5;
        z=wide ? Math.sign(a.z)*dir*Math.max(11,Math.abs(a.z)) : z;
      }
    } else if(this.handling) {
      // Screen the outlets rather than chasing a ball held in two hands.
      x=Math.min(16,a.x*.64+4);
      z=a.z*dir*.88;
    }
    if(defending && depth< -10 && a.x< -10) {
      x=Math.max(-29,Math.min(x,depth-4));
      z=clamp(z*.68+b.z*.12,-10,10);
    }
    this.go(p,clamp(x,-30,29)*dir,clamp(z,-SIDE+2,SIDE-2),7.8,dt);
  }

  private kick(p:Player, shot:boolean, power:number, aim:number, target?:Player, through=false, loft=false, meeting?:{x:number;z:number}) {
    p.slideRecoverTimer=0;
    const b = this.ball, dir = p.attackSign;
    const lead=target ? clamp(p.distTo(target.x,target.z)/32,.12,.62) : 0;
    const x = meeting ? meeting.x : target ? clamp(target.x+target.vx*lead+(through?dir*(3+power*7):0),-END+1,END-1) : dir*END;
    const z = meeting ? meeting.z : target ? clamp(target.z+target.vz*lead,-SIDE+1,SIDE-1) : clamp(aim,-1,1)*(GOAL_WIDTH/2-.4);
    const d = Math.hypot(x-b.x,z-b.z) || 1;
    const speed = shot ? (19+power*20)*(.88+p.attrs.shotPower*.0016) : (loft ? 24 : 14) + power*8 + Math.min(11,d*.4);
    if (target) this.deliveries++;
    this.handling=false;
    p.keeperCarry=undefined;
    this.passCharge=0;
    b.vx = (x-b.x)/d*speed;
    b.vz = (z-b.z)/d*speed;
    b.vy = loft ? (shot ? 7 : clamp(d/speed*8.5,3,12)) : shot ? 1.9+power*2.4 : .8;
    p.facing = Math.atan2(x-p.x,z-p.z);
    p.strike(.28,shot?"shot":loft?"loft":"pass",power);
    p.hasBall = false;
    this.owner = b.ownerId = null;
    this.lock = .24;
    this.receiver = target;
    this.destination=target && (loft || through) ? {x,z} : undefined;
    this.shot = shot;
    this.charge = 0;
    this.bend = shot && (this.versus || p.side===this.user) && !this.control.automatic ? .52 : 0;
    if (target?.side===this.user) this.selected = target;
    else if (this.versus && target) this.secondControlled=target;
    this.coop?.sync(this.selected,this.teams[this.user]);
    this.onSound?.("kick",p.side);
  }

  private carrier(p:Player,dt:number,input:InputIntent,manual:boolean) {
    this.hold += dt;
    const dir = p.attackSign, duel = this.phase==="duel";
    if(p.slideRecoverTimer>0) this.move(p,0,0,0,dt);
    else if(this.handling) {
      if(!manual && this.releaseAt>2 && !p.keeperGrounded)
        advanceCarry(p,dt,this.releaseAt-this.hold,this.carryStyle,END,SIDE);
      else this.go(p,dir*(-END+3),clamp(p.z,-4,4),3,dt);
      p.facing=dir*Math.PI/2;
    } else if (manual) {
      this.move(p,input.moveX,input.moveZ,input.sprint?11.6:8.8,dt);
    } else {
      const lane=duel ? Math.sin(this.kickNumber*2.41+this.half)*8 :
        Math.abs(p.z)>8 && END-p.x*dir>7 ? Math.sign(p.z)*11 : Math.sign(p.z)*1.6;
      if(p.isGK) this.go(p,dir*(-END+4),0,4,dt);
      else this.go(p,dir*(END-1),lane,duel?10:8,dt);
    }
    const b = this.ball;
    b.x = clamp(p.x+Math.sin(p.facing)*.92,-END+.22,END-.22);
    b.z = clamp(p.z+Math.cos(p.facing)*.92,-SIDE+.2,SIDE-.2);
    b.y = this.handling ? 1.08 : R;
    if(this.handling && p.keeperCarry) carryBall(p,b,R,END,SIDE);
    if (manual && !(this.handling && this.hold>5)) {
      this.charge=clamp(input.shootHold/.78,0,1);
      this.passCharge=input.passHeld ? clamp(input.passHold/.85,0,1) : 0;
      if (input.shoot || input.chip || (duel && (input.pass || input.through))) {
        this.kick(p,true,Math.max(.14,this.charge),input.independentAim?input.aimY:input.moveZ,undefined,false,input.creativeShot||input.chip);
      } else if (!duel && (input.pass || input.through || input.cross || input.quickPass)) {
        const power=clamp(input.passHold/.85,0,1);
        const partner=this.coop && input.quickPass===1 && !p.isGK ? this.coop.runner : undefined;
        const long=input.loftedPass||input.cross||(!partner && input.quickPass>0);
        const q=partner ?? this.outlet(p,input.moveX,input.moveZ,long?"long":input.through?"through":input.quickPass<0?"back":"short",power);
        if(q) this.kick(p,false,power,0,q,input.through,long);
      }
      return;
    }
    const distance = END-p.x*dir;
    const underPressure = this.teams[other(p.side)].some(r=>r.distTo(p.x,p.z)<3);
    if(duel){
      if(distance<13+Math.sin(this.kickNumber*1.72)*3 || underPressure) {
        const aim=-Math.sign(p.z || dir)*(.78+.21*Math.sin(++this.kickNumber*2.39));
        this.kick(p,true,.55+Math.abs(aim)*.38,aim);
      }
      return;
    }
    const opponents=this.teams[other(p.side)];
    // Step closer when clear. A good finisher can hit an earlier shot before a marker closes.
    const range=11.7+(p.attrs.finishing-70)*.035+(underPressure?1.75:0);
    if(!p.isGK && distance<range && Math.abs(p.z)<6.6){
      const aim=placeShot(p,opponents,END,Math.sin(this.elapsed*5+p.z*.9+p.vx));
      this.kick(p,true,.55+Math.min(1,Math.abs(aim))*.38,aim);
      return;
    }
    // Don't recycle a clear breakaway just because the usual pass timer expired.
    if(!p.isGK && distance<16 && Math.abs(p.z)<6 && !underPressure &&
      !opponents.some(r=>!r.isGK && (r.x-p.x)*dir>0 && Math.abs(r.z-p.z)<3)) return;
    if(!p.isGK && this.hold>.18){
      const pass=attackingPass(p,this.teams[p.side],opponents,END,this.hold);
      if(pass){
        this.kick(p,false,pass.power,0,pass.q,pass.through,false,pass.point);
        return;
      }
    }
    if(this.hold > (p.isGK ? this.releaseAt : 1.65) || (!p.isGK && this.hold>.36 && underPressure) ||
       (distance<7 && this.hold>.6)){
      const q=this.outlet(p,0,0,"auto");
      if(q) this.kick(p,false,.48,0,q,false,p.distTo(q.x,q.z)>21);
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
      const cover=this.shot && !this.duel ? clamp((p.attrs.gkReflexes??70)/100,.4,.95) : 0;
      const lane = clamp((b.z+b.vz*arrival)*(this.shot?1:.5),-3.3,3.3);
      const stepOut=!this.duel && this.owner && this.owner.side!==p.side && depth<13 && Math.abs(b.z)<8
        ? clamp((13-depth)*.24,0,1.8) : 0;
      this.go(p,dir*(-END+(rush?Math.min(9,depth*.64):1.25+stepOut)),lane,rush?9:6.6+cover*3,dt);
    }
    p.facing = Math.atan2(b.x-p.x,b.z-p.z);
    if (!this.owner && this.receiver===p && p.distTo(b.x,b.z)<1.3 && b.y<1.3) {
      this.take(p);
      return;
    }
    if (b.lastTouchSide===p.side || b.y>2.55 || p.distTo(b.x,b.z)>1.32 || depth<0) return;
    if (Math.abs(b.z-p.z)>.55) startDive(p,b.z-p.z,.42);
    this.onSound?.("save",p.side);
    if (this.duel) this.resolveDuel(false);
    else if (this.shot && Math.abs(b.z-p.z)>.72) {
      b.vx = dir*12;
      // Stronger keepers steer parries wider. The chasing players still
      // compete for the rebound in open play.
      b.vz = Math.sign(b.z-p.z)*(9+(p.attrs.gkHandling??70)*.07);
      b.lastTouchId = p.id;
      b.vy = 3;
      b.lastTouchSide = p.side;
      this.shot = false;
      this.bend = 0;
    } else this.take(p,true);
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
    if(this.destination && (this.destination.x-b.x)*b.vx+(this.destination.z-b.z)*b.vz<=0)
      this.destination=undefined;
    if (Math.abs(b.z)>SIDE-R) {
      this.destination=undefined;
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
    this.destination=undefined;
    const scoring = this.teams.home[0].attackSign*b.x>0?"home":"away";
    const goal = Math.abs(b.z)<GOAL_WIDTH/2-R && b.y<GOAL_HEIGHT-R;
    if (this.duel) { this.resolveDuel(goal && scoring===this.side); return; }
    if (goal) {
      this.recordGoal(scoring);
      this.side = scoring;
      this.phase="goal";
      this.startCelebration();
      this.onSound?.("goal",scoring);
    } else if (this.walls) {
      b.x=Math.sign(b.x)*(END-R); b.vx *= -.86;
      this.shot=false; this.bend=0;
    } else {
      if(this.shot){
        const shooter=this.players.find(p=>p.id===b.lastTouchId);
        if(shooter) react(shooter,"wide",b.z);
        this.shot=false;
      }
      this.take(this.teams[other(scoring)][0],true);
    }
  }

  private closest(side:Side,exclude?:Player,reserved?:Player) {
    const b=this.ball;
    const candidates=this.teams[side].slice(1).filter(p=>p!==exclude && p!==reserved)
      .sort((a,c)=>a.distTo(b.x,b.z)-c.distTo(b.x,b.z));
    return candidates.find(p=>!p.slideRecoverTimer)??candidates[0];
  }

  update(dt:number,input:InputIntent, rival?:InputIntent) {
    if (this.phase==="full") return;
    for(const p of this.players) if(p.shotReaction) advanceReaction(p,dt);
    this.control.update(dt,input.anyGameplay);
    const b = this.ball;
    b.prevX=b.x; b.prevZ=b.z;
    this.timer-=dt;
    if (!this.active) {
      if (this.timer>1e-8 && !input.skip && !rival?.skip) {
        if(this.celebratingGoal || (this.phase==="result" && this.lastGoal)){
          stepScoredBall(b,Math.min(dt,.25),hit=>this.netHits.push(hit),END,R);
          if(this.celebratingGoal) this.celebrate(dt);
        }
        return;
      }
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
    if(!this.duel) {
      const side=this.owner?.side ?? this.ball.lastTouchSide;
      const lane=Math.abs(b.z)>8 ? Math.sign(b.z) : 0;
      const decay=Math.exp(-dt/8);
      this.flankUse.home=this.flankUse.home*decay+(side==="home"?lane*dt:0);
      this.flankUse.away=this.flankUse.away*decay+(side==="away"?lane*dt:0);
    }
    this.lock-=dt;
    this.burst-=dt;
    this.secondBurst-=dt;
    const paired=this.versus && rival;
    const coop=this.coop;
    const one=input;
    const support=coop?.p2Leads ? one : rival;
    if (coop && rival) {
      if (coop.p2Leads) input=rival;
      if (!this.duel) coop.switchRunner(this.teams[this.user],this.selected,b,support!,"nearest");
    }
    const awayUser=other(this.user);
    if (paired && !this.duel && this.owner?.side!==awayUser && paired.switchPlayer)
      this.secondControlled=this.closest(awayUser,this.secondControlled);
    const auto=this.control.automatic;
    if (!auto && !this.duel && this.owner?.side!==this.user && input.switchPlayer)
      this.selected=this.closest(this.user,this.selected,coop?.runner);
    coop?.sync(this.selected,this.teams[this.user]);
    for (const p of this.players) {
      p.kickTimer=Math.max(0,p.kickTimer-dt);
      p.slideRecoverTimer=Math.max(0,p.slideRecoverTimer-dt);
      if(p.sliding && p.slideTimer<=dt && p!==this.owner){
        // A missed slide carries past the ball before the tucked knee
        // takes weight. A successful tackle keeps arcade control responsive.
        const agility=clamp((p.attrs.agility??p.attrs.pace??65)/100,0,1);
        p.slideRecoverMax=p.slideRecoverTimer=.39-.13*agility;
        p.sprinting=false;
        p.vx*=.28;
        p.vz*=.28;
      }
      p.slideTimer=Math.max(0,p.slideTimer-dt);
      p.sliding=p.slideTimer>0;
      if (p.isGK) advanceKeeperPose(p,dt);
    }
    const command=(side:Side)=>paired && side!==this.user ? paired : input;
    if (this.owner) this.carrier(this.owner,dt,command(this.owner.side),!auto && (this.versus || this.owner.side===this.user));
    else this.flight(dt,command(this.ball.lastTouchSide ?? this.user));
    if (!this.active) return;
    for (const side of ["home","away"] as const) {
      const teamInput=command(side);
      const keeper=this.teams[side][0];
      if (keeper!==this.owner && (!this.duel || keeper===this.keeper)) this.goalie(keeper,dt,teamInput,!auto && (this.versus || side===this.user));
      if (!this.active) return;
      if (this.duel) continue;
      const nearest=this.closest(side);
      const stop=this.owner && this.owner.side!==side && !this.handling &&
        (auto || (!this.versus && side!==this.user)) && (nearest.x-this.owner.x)*this.owner.attackSign<-.4
        ? stopDribble(this.teams[side],this.owner,END) : undefined;
      const chase=stop?.player ?? nearest;
      const pressing = (this.versus || side===this.user) && !auto && teamInput.doublePressHeld;
      const second = pressing ? this.closest(side,chase) : null;
      for (const p of this.teams[side]) {
        if (p.isGK || p===this.owner) continue;
        if(p.slideRecoverTimer>0){
          this.move(p,0,0,0,dt);
          continue;
        }
        const runner=coop?.runner===p;
        const input=coop && rival && side===this.user ? (coop.seat(p)==="P2" ? rival : one) : teamInput;
        const manual = !auto && (this.selected===p || this.secondControlled===p || runner);
        const secondSeat=coop ? coop.seat(p)==="P2" : side!==this.user;
        const defending = (this.owner?.side ?? this.receiver?.side)!==side;
        const speed = manual ? (input.sprint?12:9) : 9*(this.versus || side===this.user?1:this.difficulty);
        if (!this.handling && manual && input.tackle && (secondSeat ? this.secondBurst : this.burst)<=0 && defending) {
          const d=p.distTo(b.x,b.z)||1;
          p.slideDirX=(b.x-p.x)/d; p.slideDirZ=(b.z-p.z)/d;
          const across=p.slideDirX*Math.cos(p.facing)-p.slideDirZ*Math.sin(p.facing);
          p.slideFoot=Math.abs(across)>.1 ? Math.sign(across) : p.preferredFoot==="L"?-1:1;
          p.slideExitPhase=1;
          p.slideTimer=p.slideDuration=.35; p.sliding=true;
          if (secondSeat) this.secondBurst=.95; else this.burst=.95;
        }
        if (this.handling && defending) {
          if(manual && Math.hypot(input.moveX,input.moveZ)>.12) this.move(p,input.moveX,input.moveZ,speed,dt);
          else if(p.shotReaction && p.shotReaction.age<.55){
            this.move(p,0,0,0,dt);
            p.facing=Math.atan2(b.x-p.x,b.z-p.z);
          } else this.support(p,true,dt);
          continue;
        }
        else if (p.sliding) this.move(p,p.slideDirX,p.slideDirZ,16,dt);
        else if (manual && !(defending && input.passHeld) &&
          (Math.hypot(input.moveX,input.moveZ)>.12 || p!==this.receiver))
          this.move(p,input.moveX,input.moveZ,speed,dt);
        else if (p===this.receiver && this.destination)
          this.go(p,this.destination.x,this.destination.z,speed,dt);
        else if (stop?.player===p) this.go(p,stop.x,stop.z,speed,dt);
        else if ((defending && (p===chase || p===second || (manual && input.passHeld))) || p===this.receiver)
          this.go(p,b.x+.14*b.vx,b.z+.14*b.vz,speed,dt);
        else {
          this.support(p,defending,dt);
        }
        if (this.handling || p.kickTimer>0 || b.y>1.3 || p.distTo(b.x,b.z)>(p.sliding?1.55:1.04)) continue;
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
