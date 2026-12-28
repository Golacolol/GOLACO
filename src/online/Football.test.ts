import { beforeAll, expect, it } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { InputIntent } from "../football/controls/InputIntent";
import { withSeededMathRandom } from "../football/simulation/MatchSimulationLab";
import { Football, type FootballFrame } from "./Football";
import { Rooms } from "./Room";
import { Commands, controls, VERSION, type MatchPlan } from "./protocol";

let db:GameDatabase;
beforeAll(async()=>{db=await GameDatabase.load(new SaveManager(true));});
const plan:MatchPlan={sport:"football",home:"plymouth_argyle_current",away:"barnsley_current",seconds:180,coop:false};

it.each([false,true])("runs both seats through half time and full time (co-op %s)",coop=>withSeededMathRandom(216,()=>{
  const rooms=new Rooms(db);
  const frames:string[]=[];
  const connect=(index:number)=>{
    const peer=rooms.connect({
      send(packet){if("tick" in packet) frames[index]=JSON.stringify(packet);},
      close(reason){throw Error(reason);},
    },0);
    return (msg:object,now=0)=>peer.message(JSON.stringify({version:VERSION,...msg}),now);
  };
  const host=connect(0),guest=connect(1);
  host({type:"create",plan:{...plan,coop}});
  const room=[...rooms.rooms.values()][0];
  guest({type:"join",code:room.code});
  expect(room.roster.length).toBe(22);
  const e=room.engine;
  if(!(e instanceof Football)) throw Error("Wrong game");
  const replica=new Football(db,{...plan,coop});
  expect(e.match.stadium).toBeUndefined();
  expect(e.match.gameplayMode).toBe("REAL");
  expect((e.match.coop?.runner??e.match.secondControlled)?.side).toBe(coop?"home":"away");
  host({type:"ready",epoch:0});guest({type:"ready",epoch:0});
  const a=new InputIntent(),b=new InputIntent();
  let bytes=0,last="",count=0,interval=false;
  for(let i=1;i<=30000 && room.running;i++){
    const now=i*1000/60;
    if(i%2===0){
      a.pass=b.pass=i%80===0;a.shoot=b.shoot=i%120===0;
      a.moveX=.7;b.moveX=-.7;b.moveZ=.25;
      host(controls(a,i,0),now);guest(controls(b,i,0),now);
    }
    rooms.step(now);
    if(last===frames[0]) continue;
    if(frames[0]!==frames[1]) throw Error("Frames diverged at tick "+i);
    last=frames[0];bytes+=new TextEncoder().encode(last).length;count++;
    const state:FootballFrame=JSON.parse(last);
    if(state.phase==="HALF_TIME") interval=true;
    replica.display(state,state,1);
    if(replica.match.controlled.id!==e.match.controlled.id || replica.match.clock.display()!==e.match.clock.display())
      throw Error("Replica diverged at tick "+i);
  }
  expect(interval).toBe(true);
  expect(replica.phase).toBe("full");
  expect(replica.match.clock.period).toBe(2);
  expect(replica.match.homeScore).toBe(e.match.homeScore);
  expect(replica.match.awayScore).toBe(e.match.awayScore);
  expect(JSON.parse(last).ack[1]).toBeGreaterThan(10800);
  console.log(coop?"Football Co-op":"Football Versus",count,"frames",bytes,"bytes per browser");
}),90000);

it("keeps the same players indexed through bookings, dismissals and possession changes",()=>{
  const server=new Football(db,plan),view=new Football(db,plan);
  const p=server.players[4];p.yellowCards=1;p.sentOff=true;
  const state=JSON.parse(JSON.stringify(server.snapshot(9,0,[3,3])));
  view.display(state,state,1);
  expect(view.match.allPlayers()).toHaveLength(21);
  expect(view.players[4]).toMatchObject({id:p.id,sentOff:true,yellowCards:1});
  expect(view.players[21].id).toBe(server.players[21].id);
});

it("keeps full Football charge times and consumes a standing challenge only once",()=>{
  const queue=new Commands();
  const input=Object.assign(new InputIntent(),{shootHold:1.15,passHold:1.1,standingTackle:true,jockey:true});
  expect(queue.accept(controls(input,1,0),10)).toBe(true);
  expect(queue.read(20)).toMatchObject({shootHold:1.15,passHold:1.1,standingTackle:true,jockey:true});
  expect(queue.read(30)).toMatchObject({standingTackle:false,jockey:true});
});
