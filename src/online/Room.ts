import { Football } from "./Football";
import type { GameDatabase } from "../core/Database";
import { SoccerEngine } from "../football/soccer/SoccerEngine";
import { soccerLineup } from "../football/soccer/SoccerLineup";
import { Team } from "../football/teams/Team";
import { Commands, controls, fixture, snapshot, validPlan, VERSION, type MatchPlan, type Seat } from "./protocol";

export interface Peer {
  send(message:object):void;
  close(reason:string):void;
}
type Member={peer?:Peer;token:string;ready:boolean;last:number;commands:Commands};
const seats=[0,1] as const;
const secret=()=>crypto.randomUUID().replaceAll("-","");

function makeEngine(db:GameDatabase,plan:MatchPlan) {
  const match=fixture(db,plan);
  const seven=(side:"home"|"away")=>{
    const id=plan[side],pool=db.getSquad(id);
    return new Team(db.getTeam(id),{...db.getLineup(undefined,id),...soccerLineup(pool)},side,pool,pool).players;
  };
  return new SoccerEngine({home:seven("home"),away:seven("away")},"home",plan.seconds,false,
    "NORMAL",match.venueId,!plan.coop,plan.coop);
}

class Room {
  readonly members:Member[]=[];
  readonly engine:SoccerEngine|Football;
  readonly roster:string[];
  epoch=0;
  tick=0;
  running=false;
  ended=false;
  constructor(db:GameDatabase, readonly plan:MatchPlan, readonly code:string,readonly created:number) {
    this.engine=plan.sport==="football"?new Football(db,plan):makeEngine(db,plan);
    this.roster=this.engine.players.map(p=>p.id);
  }
  send(message:object) {for(const m of this.members) m.peer?.send(message);}
  status() {
    this.send({type:"status",epoch:this.epoch,running:this.running,
      seats:seats.map(i=>!this.members[i]?.peer?"waiting":this.members[i].ready?"ready":"connected")});
  }
  attach(peer:Peer,now:number,token?:string) {
    const seat=token ? this.members.findIndex(m=>m.token===token && (!m.peer || now-m.last>2000) && now-m.last<=30_000) : this.members.length;
    if(seat<0 || seat>1 || this.ended || this.engine.phase==="full") return;
    const stale=this.members[seat]?.peer;
    if(stale) { this.pause(); stale.close("Seat reconnected"); }
    const member={peer,ready:false,last:now,token:secret(),commands:new Commands()};
    this.members[seat]=member;
    peer.send({type:"welcome",seat,token:member.token,code:this.code,plan:this.plan,roster:this.roster,version:VERSION});
    this.status();
    return seat as Seat;
  }
  pause() {
    this.running=false;
    this.epoch++;
    for(const m of this.members){m.ready=false;m.commands=new Commands();}
    this.status();
  }
  receive(seat:Seat,msg:ReturnType<typeof controls>,now:number) {
    const m=this.members[seat];
    if(msg.epoch!==this.epoch) return;
    m.last=now;
    if(msg.type==="ping") m.peer?.send({type:"pong"});
    if(msg.type==="pause" && (this.running || m.ready)) this.pause();
    if(msg.type==="ready" && !this.running && this.engine.phase!=="full" && !m.ready) {
      m.ready=true;
      this.running=seats.every(i=>this.members[i]?.peer && this.members[i].ready);
      this.status();
      if(this.running) this.broadcast();
    }
    if(msg.type==="input" && this.running) m.commands.accept(msg,now);
  }
  broadcast(){
    const ack=this.members.map(m=>m.commands.ack);
    this.send(this.engine instanceof Football ? this.engine.snapshot(this.tick,this.epoch,ack)
      : snapshot(this.engine,this.tick,this.epoch,ack));
  }
  step(now:number) {
    if(now-this.created>30*60_000 || (this.members.length<2 && now-this.created>300_000) ||
        this.members.some(m=>now-m.last>30_000)) return this.end("Room expired");
    if(!this.running) return;
    if(this.members.some(m=>now-m.last>2000)) return this.pause();
    this.engine.update(1/60,this.members[0].commands.read(now),this.members[1].commands.read(now));
    this.tick++;
    if(this.tick%3===0 || this.engine.phase==="full") this.broadcast();
    if(this.engine.phase==="full") this.running=false;
  }
  end(reason:string) {
    this.ended=true;
    for(const m of this.members) m.peer?.close(reason);
  }
}

export class Rooms {
  readonly rooms=new Map<string,Room>();
  constructor(private db:GameDatabase,private limit=32) {}
  connect(peer:Peer,opened:number) {
    let room:Room|undefined,seat:Seat=0,windowStart=opened,count=0,closed=false;
    const reject=(reason:string)=>{closed=true;peer.close(reason);};
    return {
      message:(raw:string,now:number)=>{
        if(closed) return;
        if(now-windowStart>=1000){count=0;windowStart=now;}
        if(++count>100 || raw.length>2048) return reject("Message limit");
        let msg;
        try {msg=JSON.parse(raw);}catch{return reject("Invalid message");}
        if(!msg || typeof msg.type!=="string") return reject("Invalid message");
        if(room) {
          if(room.members[seat].peer!==peer || room.ended) return;
          if(room.engine.phase==="full") return;
          if(msg.type==="leave") return room.end("Player left");
          return room.receive(seat,msg,now);
        }
        if(msg.version!==VERSION) return reject("Update the game and try again");
        let target:Room|undefined;
        if(msg.type==="create") {
          if(this.rooms.size>=this.limit || !validPlan(this.db,msg.plan)) return reject("Room unavailable");
          const {home,away,seconds,coop,sport}=msg.plan;
          const code=secret().slice(0,12).toUpperCase();
          target=new Room(this.db,{home,away,seconds,coop,sport},code,now);
          this.rooms.set(code,target);
        } else if(msg.type==="join" || msg.type==="resume") {
          if(msg.type==="resume" && !msg.token) return reject("Invalid seat");
          target=this.rooms.get(msg.code);
        }
        const assigned=target?.attach(peer,now,msg.type==="resume"?msg.token:undefined);
        if(!target || assigned===undefined) return reject("Room missing, full or expired");
        room=target;seat=assigned;
      },
      disconnect:(now:number)=>{
        closed=true;
        if(!room || room.ended || room.members[seat].peer!==peer) return;
        const m=room.members[seat];
        m.peer=undefined;m.last=now;
        if(room.engine.phase!=="full") room.pause();
      },
    };
  }
  step(now:number){
    for(const [code,room] of this.rooms) {
      if(!room.ended) room.step(now);
      if(room.ended) this.rooms.delete(code);
    }
  }
}
