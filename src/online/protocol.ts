import type { Player } from "../football/players/Player";
import type { Ball } from "../football/ball/Ball";
import { SHOT_CANCEL } from "../football/controls/ShotCharge";
import { InputIntent } from "../football/controls/InputIntent";
import type { SoccerEngine } from "../football/soccer/SoccerEngine";
import type { FixtureRecord } from "../data/schema";
import type { GameDatabase } from "../core/Database";

export const VERSION = "golaco-216.1";
export type MatchPlan = {sport?:"soccer"|"football";home:string; away:string; coop:boolean; seconds:number};
export type Seat = 0 | 1;
export function fixture(db:GameDatabase, plan:MatchPlan):FixtureRecord {
  return {id:"private",homeTeamId:plan.home,awayTeamId:plan.away,
    venueId:db.getTeam(plan.home).defaultStadiumId,competition:"Private friendly",
    date:"",time:"15:00",durationSeconds:plan.seconds};
}
export function validPlan(db:GameDatabase,p:MatchPlan) {
  return p && (p.sport===undefined || p.sport==="soccer" || p.sport==="football") && db.teams.has(p.home) && db.teams.has(p.away) && p.home!==p.away &&
    typeof p.coop==="boolean" && [180,300,600].includes(p.seconds);
}

const held=["sprint","passHeld","doublePressHeld","keeperCharge","independentAim","boost","jockey","secondaryPressHeld","throughHeld","shouldersHeld","shootHeld"] as const;
const edges=["pass","shoot","chip","cross","loftedPass","creativeShot","tackle","through","switchPlayer","skip","pull","attemptDive","shootPressed","standingTackle","skipCollection","celebrateA","celebrateB","celebrateX","celebrateY"] as const;
const flags=[...held,...edges];
export const EDGE_MASK=~((1<<held.length)-1);
export function controls(i:InputIntent, seq:number, epoch:number) {
  return {type:"input",seq,epoch,x:i.moveX,z:i.moveZ,aimX:i.aimX,aim:i.aimY,pass:Math.min(1.1,i.passHold),
    shot:Math.min(SHOT_CANCEL,i.shootHold),quick:i.quickPass,direction:i.switchDirection,bits:flags.reduce((n,k,b)=>n+(i[k]?1<<b:0),0)};
}
type Packet=ReturnType<typeof controls>;
export class Commands {
  private latest=new InputIntent();
  private received=-Infinity;
  private seq=0;
  ack=0;
  accept(p:Packet,now:number) {
    if(!Number.isSafeInteger(p.seq)||p.seq<=this.seq || ![p.x,p.z,p.aimX,p.aim,p.pass,p.shot].every(Number.isFinite) ||
      Math.hypot(p.x,p.z)>1.001 || Math.abs(p.aimX)>1 || Math.abs(p.aim)>1 || p.pass<0 || p.pass>1.1 || p.shot<0 || p.shot>SHOT_CANCEL ||
      !Number.isInteger(p.bits)||p.bits<0||p.bits>=2**flags.length||![-1,0,1].includes(p.quick)||![-1,0,1].includes(p.direction)) return false;
    const i=this.latest;
    this.seq=p.seq;
    this.received=now;
    i.moveX=p.x; i.moveZ=p.z; i.aimX=p.aimX; i.aimY=p.aim;
    if(!i.pass && !i.through) i.passHold=p.pass;
    if(!i.shoot) i.shootHold=p.shot;
    i.switchDirection=p.direction || i.switchDirection;
    i.quickPass=p.quick || i.quickPass;
    flags.forEach((k,b)=>{ i[k]=!!(p.bits & 1<<b) || (b>=held.length && i[k]); });
    return true;
  }
  read(now:number) {
    if(now-this.received>250) this.latest=new InputIntent();
    const i=this.latest;
    this.ack=this.seq;
    this.latest=Object.assign(new InputIntent(),i);
    for(const k of edges) this.latest[k]=false;
    this.latest.quickPass=0;
    this.latest.switchDirection=0;
    return i;
  }
}

const round=(n:number)=>Math.round(n*1000)/1000;
export function snapshot(e:SoccerEngine,tick:number,epoch:number,ack:number[]) {
  const index=(p:typeof e.owner|undefined)=>p?e.players.indexOf(p):-1;
  const b=e.ball;
  return {type:"state",tick,epoch,ack,phase:e.phase,timer:round(e.timer),elapsed:round(e.elapsed),half:e.half,
    score:{...e.score},penalties:{...e.penalties},shootout:e.shootout,side:e.side,lastGoal:e.lastGoal,
    netHits:e.netHits.length ? e.netHits.slice() : undefined,
    celebration:e.celebratingGoal ? e.players.map(p=>p.celebrationSlot) : undefined,
    goals:e.goals.map(g=>({...g})),charge:e.charge,passCharge:e.passCharge,
    owner:index(e.owner),selected:index(e.selected),second:index(e.secondControlled),
    runner:index(e.coop?.runner),p2Leads:e.coop?.p2Leads??false,
    ...motion(e.players,b)};
}
export function motion(players:Player[],b:Ball) {
  const carry=players.find(p=>p.keeperCarry && p.hasBall)?.keeperCarry;
  return {
    carry:carry ? {...carry} : undefined,
    slides:players.some(p=>p.sliding || p.slideRecoverTimer) ? players.map(p=>
      p.sliding || p.slideRecoverTimer ? {foot:p.slideFoot,remaining:round(p.slideRecoverTimer),
        duration:round(p.slideRecoverMax),exit:round(p.slideExitPhase),trip:p.tripSide,style:p.slideStyle} : null) : undefined,
    reactions:players.some(p=>p.shotReaction) ? players.map(p=>p.shotReaction && {...p.shotReaction}) : undefined,
    ball:[b.x,b.y,b.z,b.vx,b.vy,b.vz].map(round),touch:b.lastTouchSide,
    players:players.map(p=>[p.x,p.z,p.vx,p.vz,p.facing,p.y,p.kickTimer,p.kickDuration,
      p.strikeEffort,p.slideTimer,p.slideDirX,p.slideDirZ,p.diveTimer,p.diveDuration,p.diveDirZ,
      p.getUpTimer,p.attackSign,p.strikeKind==="pass"?1:p.strikeKind==="loft"?2:0,
      p.saveHeight,p.saveSide,p.getUpDuration,Number(p.sprinting),Number(p.keeperAtFeet)].map(round))};
}
export type Frame=ReturnType<typeof snapshot>;
export function displayFrame(e:SoccerEngine,a:Frame,b:Frame,t:number) {
  if(a.phase!==b.phase || a.half!==b.half || b.tick-a.tick>9) t=1;
  e.phase=b.phase; e.elapsed=b.elapsed; e.half=b.half; e.timer=b.timer;
  e.score=b.score; e.penalties=b.penalties; e.shootout=b.shootout; e.side=b.side; e.lastGoal=b.lastGoal;
  e.netHits=b.netHits ?? [];
  e.charge=b.charge; e.passCharge=b.passCharge;
  if(e.goals.length!==b.goals.length) e.goals.splice(0,e.goals.length,...b.goals);
  e.owner=e.players[b.owner]??null;
  e.ball.ownerId=e.owner?.id??null;
  e.selected=e.players[b.selected];
  e.secondControlled=e.players[b.second];
  if(e.coop) { e.coop.runner=e.players[b.runner]; e.coop.p2Leads=b.p2Leads; }
  applyMotion(e.players,e.ball,e.owner,a,b,t);
  if(b.celebration || a.celebration || e.players.some(p=>p.celebrating)){
    e.players.forEach((p,i)=>p.celebrationSlot=b.celebration?.[i] ?? -1);
    e.poseCelebration();
  }
}
type Motion=ReturnType<typeof motion>;
export function applyMotion(players:Player[],ball:Ball,owner:Player|null,a:Motion,b:Motion,t:number) {
  const mix=(x:number,y:number)=>x+(y-x)*t;
  ball.lastTouchSide=b.touch;
  [ball.x,ball.y,ball.z,ball.vx,ball.vy,ball.vz]=b.ball.map((v,i)=>mix(a.ball[i],v));
  players.forEach((p,i)=>{
    const start=a.players[i], end=b.players[i];
    p.prevFacing=p.facing;
    p.x=mix(start[0],end[0]); p.z=mix(start[1],end[1]);
    p.vx=end[2]; p.vz=end[3];
    const turn=end[4]-start[4];
    p.facing=start[4]+Math.atan2(Math.sin(turn),Math.cos(turn))*t;
    p.y=end[5]; p.kickTimer=end[6]; p.kickDuration=end[7]; p.strikeEffort=end[8];
    p.slideTimer=end[9]; p.sliding=p.slideTimer>0; p.slideDuration=.35;
    const slide=b.slides?.[i];
    p.slideFoot=slide?.foot??1;
    p.slideRecoverTimer=slide?.remaining??0;
    p.slideRecoverMax=slide?.duration??0;
    p.slideExitPhase=slide?.exit??1;
    p.tripSide=slide?.trip??0;
    p.slideStyle=slide?.style??"straight";
    p.slideDirX=end[10]; p.slideDirZ=end[11]; p.diveTimer=end[12]; p.diveDuration=end[13];
    p.diveDirZ=end[14]; p.getUpTimer=end[15]; p.attackSign=end[16] as 1|-1;
    p.strikeKind=end[17]===1?"pass":end[17]===2?"loft":"shot";
    p.saveHeight=end[18]; p.saveSide=end[19]; p.getUpDuration=end[20];
    p.sprinting=!!end[21]; p.keeperAtFeet=!!end[22];
    p.keeperCarry=p===owner ? b.carry : undefined;
    p.shotReaction=b.reactions?.[i] ?? undefined;
    p.hasBall=p===owner;
  });
}
