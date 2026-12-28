import { beforeAll, expect, it } from "vitest";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { InputIntent } from "../football/controls/InputIntent";
import { Football } from "./Football";
import { Rooms, type Peer } from "./Room";
import { controls, Commands, displayFrame, VERSION, type Frame } from "./protocol";

let db:GameDatabase;
beforeAll(async()=>{db=await GameDatabase.load(new SaveManager(true));});
const plan={home:"plymouth_argyle_current",away:"barnsley_current",coop:false,seconds:180};
function client(server:Rooms) {
  const log:Record<string,unknown>[]=[];
  let reason="";
  const peer:Peer={send:m=>log.push(JSON.parse(JSON.stringify(m))),close:r=>{reason=r;}};
  const socket=server.connect(peer,0);
  return {
    log,disconnect:socket.disconnect,
    send:(msg:object,now=0)=>socket.message(JSON.stringify({version:VERSION,...msg}),now),
    get welcome(){return log.find(m=>m.type==="welcome")!;},
    get state(){return log.filter(m=>m.type==="state").at(-1) as unknown as Frame;},
    get closed(){return reason;},
  };
}
function pair(coop=false) {
  const rooms=new Rooms(db);
  const host=client(rooms),guest=client(rooms);
  host.send({type:"create",plan:{...plan,coop}});
  guest.send({type:"join",code:host.welcome.code});
  const room=rooms.rooms.get(String(host.welcome.code))!;
  host.send({type:"ready",epoch:0});
  rooms.step(0);
  expect(room.tick).toBe(0);
  guest.send({type:"ready",epoch:0});
  if(room.engine instanceof Football) throw Error("Expected Soccer");
  return {rooms,host,guest,room,engine:room.engine};
}
it.each([false,true])("routes two independent players into the same match (co-op %s)",coop=>{
  const {rooms,host,guest,room}=pair(coop);
  expect(guest.welcome.seat).toBe(1);
  const e=room.engine;
  if(e instanceof Football) throw Error("Expected Soccer");
  const p2=e.coop?.runner??e.secondControlled!;
  expect(p2.side).toBe(coop?"home":"away");
  expect(p2).not.toBe(e.selected);
  const initial=p2.z;
  for(let i=1;i<=27;i++){
    const now=i*1000/60;
    guest.send(controls(Object.assign(new InputIntent(),{moveZ:1}),i,0),now);
    host.send(controls(Object.assign(new InputIntent(),{moveZ:-1,skip:i===1}),i,0),now);
    rooms.step(now);
  }
  expect(e.selected.z).toBeLessThan(0);
  expect(p2.z).toBeGreaterThan(initial);
  expect(host.state).toEqual(guest.state);
  expect(host.state.ack).toEqual([27,27]);
  expect(host.log.filter(m=>m.type==="state")).toHaveLength(10);
  expect(JSON.stringify(guest.state)).not.toContain("token");
  expect(JSON.stringify(guest.state)).not.toContain("mesh");
});
it("rejects forged scores, a third player, stale sessions and a mismatched build",()=>{
  const {rooms,host,guest,room}=pair();
  guest.send({type:"state",epoch:0,score:{home:1,away:99}});
  if(room.engine instanceof Football) throw Error("Expected Soccer");
  expect(room.engine.score.away).toBe(0);
  const intruder=client(rooms);
  intruder.send({type:"join",code:host.welcome.code});
  expect(intruder.closed).toBeTruthy();
  const old=client(rooms);
  old.send({type:"join",code:host.welcome.code,version:"old"});
  expect(old.closed).toContain("Update");
  guest.disconnect(100);
  const stolen=client(rooms);
  stolen.send({type:"resume",code:host.welcome.code,token:"wrong"});
  expect(stolen.closed).toBeTruthy();
  rooms.step(30500);
  expect(rooms.rooms.size).toBe(0);
});
it("pauses on disconnect, rotates the seat secret and resumes from the same game",()=>{
  const {rooms,host,guest,room}=pair(true);
  for(let i=0;i<6;i++) rooms.step(i*16);
  guest.disconnect(100);
  rooms.step(500);
  expect(room.tick).toBe(6);
  const next=client(rooms);
  next.send({type:"resume",code:guest.welcome.code,token:guest.welcome.token},510);
  expect(next.welcome.seat).toBe(1);
  expect(next.welcome.token).not.toBe(guest.welcome.token);
  next.send({type:"ready",epoch:1},520);
  host.send({type:"ready",epoch:0},530);
  expect(room.running).toBe(false);
  host.send({type:"ready",epoch:1},540);
  expect(next.state.tick).toBe(6);
  expect(next.state.players).toEqual(guest.state.players);
  rooms.step(560);
  expect(room.tick).toBe(7);
  rooms.step(2600);
  expect(room.running).toBe(false);
});
it("uses a pass once, holds movement briefly and discards invalid input",()=>{
  const queue=new Commands();
  const tap=controls(Object.assign(new InputIntent(),{pass:true,passHold:.42,moveX:.7}),1,0);
  expect(queue.accept({...tap,x:2},10)).toBe(false);
  expect(queue.accept(tap,20)).toBe(true);
  expect(queue.accept(tap,30)).toBe(false);
  queue.accept({...tap,bits:0,pass:0,seq:2},40);
  expect(queue.read(50)).toMatchObject({pass:true,passHold:.42,moveX:.7});
  expect(queue.read(60)).toMatchObject({pass:false,moveX:.7});
  expect(queue.read(300).moveX).toBe(0);
});
it.each([30,80,150])("resolves a co-op Quick Forward pass under %i ms simulated RTT and jitter",rtt=>{
  const {host,guest,room,rooms}=pair(true);
  const e=room.engine;
  if(e instanceof Football) throw Error("Expected Soccer");
  const target=e.coop!.runner;
  const one=new InputIntent();
  one.skip=true;
  host.send(controls(one,1,0));
  rooms.step(0);
  const tap=controls(Object.assign(new InputIntent(),{quickPass:1}),2,0);
  let sent=false;
  const replica=pair(true).engine;
  const pending:{due:number;frame:Frame}[]=[];
  let last=0;
  for(let i=1;i<80;i++){
    const now=i*1000/60;
    if(!sent && now>=rtt/2+9){
      host.send(tap,now);host.send(tap,now+1);sent=true;
    }
    rooms.step(now);
    const f=guest.state;
    if(f.tick>last) {
      pending.push({due:now+rtt/2+(i%5)*3,frame:f});
      last=f.tick;
    }
    while(pending.length && pending[0].due<=now) {
      const {frame}=pending.shift()!;
      displayFrame(replica,frame,frame,1);
    }
    if(replica.owner?.id===target.id) break;
  }
  expect(e.owner).toBe(target);
  expect(e.coop!.seat(target)).toBe("P2");
  expect(replica.owner?.id).toBe(target.id);
  expect(replica.coop!.seat(replica.selected)).toBe("P2");
});
it.each([false,true])("delivers the final score even when one player exits immediately (co-op %s)",coop=>{
  const {rooms,host,guest,room}=pair(coop);
  const e=room.engine;
  if(e instanceof Football) throw Error("Expected Soccer");
  e.phase="play";e.half=2;e.elapsed=plan.seconds;e.score.home=2;
  rooms.step(16);
  expect(host.state.phase).toBe("full");
  host.send({type:"leave"},18);
  host.disconnect(20);
  expect(guest.log.at(-1)).toEqual(host.state);
  expect(guest.state.score.home).toBe(2);
  expect(guest.closed).toBe("");
});
it("reclaims a silent connection and ignores late packets from the old socket",()=>{
  const {rooms,host,guest,room}=pair();
  host.send({type:"ping",epoch:0},2100);
  rooms.step(2101);
  const next=client(rooms);
  next.send({type:"resume",code:guest.welcome.code,token:guest.welcome.token},2200);
  expect(next.welcome.seat).toBe(1);
  guest.send({type:"leave"},2300);
  guest.disconnect(2400);
  expect(room.ended).toBe(false);
  expect(room.running).toBe(false);
});
it("replicates the half-time switch and the shootout on a draw",()=>{
  const {rooms,room,guest,host}=pair();
  const e=room.engine;
  if(e instanceof Football) throw Error("Expected Soccer");
  const replica=pair().engine;
  e.phase="play";e.elapsed=90;
  for(let i=0;i<3;i++) rooms.step(16*i);
  expect(guest.state.phase).toBe("half");
  host.send(controls(Object.assign(new InputIntent(),{skip:true}),1,0),50);
  rooms.step(50);
  e.phase="play";e.elapsed=180;
  rooms.step(66);rooms.step(83);
  expect(guest.state).toEqual(host.state);
  displayFrame(replica,guest.state,guest.state,1);
  expect(replica.half).toBe(2);
  expect(replica.phase).toBe("duelReady");
  expect(replica.shootout).toBe(true);
  expect(replica.selected.id).toBe(e.selected.id);
  expect(replica.players[0].attackSign).toBe(e.players[0].attackSign);
});
it.each([false,true])("keeps both clients in sync for three minutes of open play (co-op %s)",coop=>{
  const {rooms,host,guest,room}=pair(coop);
  if(room.engine instanceof Football) throw Error("Expected Soccer");
  let bytes=0,frames=0;
  const one=new InputIntent(),two=new InputIntent();
  for(let i=1;i<=12000 && room.engine.elapsed<180;i++){
    const now=i*1000/60;
    if(i%2===0){
      one.moveX=Math.cos(i/90);two.moveZ=Math.sin(i/90);
      one.skip=two.skip=room.engine.phase!=="play";
      one.shoot=two.shoot=i%120===0;
      one.pass=two.pass=i%90===0;
      host.send(controls(one,i,0),now);
      guest.send(controls(two,i,0),now);
    }
    rooms.step(now);
    if(i%3===0){
      const packet=JSON.stringify(host.log.at(-1));
      if(packet!==JSON.stringify(guest.log.at(-1))) throw Error("Snapshot mismatch at "+i);
      bytes+=new TextEncoder().encode(packet).length;
      frames++;
    }
  }
  expect(room.engine.elapsed).toBeGreaterThanOrEqual(180);
  expect(room.engine.half).toBe(2);
  expect(guest.state.ack[1]).toBeGreaterThan(10790);
  console.log(coop?"Co-op":"Versus",frames,"frames,",bytes,"snapshot bytes per client");
},20000);
