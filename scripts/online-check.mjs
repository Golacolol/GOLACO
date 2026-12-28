// Default to in-memory sockets. Only an explicit --live URL contacts Render.
import { duplexPair } from "node:stream";
import { once } from "node:events";
import assert from "node:assert/strict";
import WebSocket from "ws";
const live=process.argv.includes("--live");
const endpoint=live?process.argv[process.argv.indexOf("--live")+1]:"ws://localhost/online";
if(live && !/^wss:\/\/[a-z0-9-]+\.onrender\.com\/online$/.test(endpoint??""))
  throw Error("Supply the Render room URL wss://<assigned-host>.onrender.com/online");
process.argv.push("--check");
process.env.ONLINE_ORIGINS="http://localhost:5173";
const { server, timer, http }=live?{}:await import("../online.local/server.mjs");

async function request(path){
  const [a,b]=duplexPair();
  http.emit("connection",b);
  a.write("GET "+path+" HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  let result="";
  for await(const chunk of a) result+=chunk.toString();
  return result;
}
const clients=[];
function connect(){
  const ws=new WebSocket(endpoint,live?{origin:"https://golaco.lol",handshakeTimeout:90000}:{
    origin:"http://localhost:5173",
    createConnection(){
      const [a,b]=duplexPair();
      http.emit("connection",b);
      return a;
    }
  });
  clients.push(ws);
  const packets=[];
  ws.on("message",data=>packets.push(JSON.parse(data)));
  return {
    open:once(ws,"open"),
    send:msg=>ws.send(JSON.stringify({version:"golaco-216.1",...msg})),
    async read(type){
      const signal=AbortSignal.timeout(5000);
      while(!packets.some(p=>p.type===type)) await once(ws,"message",{signal});
      return packets.splice(packets.findIndex(p=>p.type===type),1)[0];
    }
  };
}
try {
  if(live){
    const url=new URL(endpoint);
    const response=await fetch("https://"+url.host+"/healthz",{signal:AbortSignal.timeout(100000),redirect:"error"});
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{ok:true,version:"golaco-216.1"});
    console.log("Live Render health check passed",url.host);
  } else {
    const health=await request("/healthz");
    assert.match(health,/HTTP\/1.1 200/);
    assert.equal(JSON.parse(health.split("\r\n\r\n")[1].split("\r\n").find(s=>s.startsWith("{"))).version,"golaco-216.1");
    assert.match(await request("/rooms"),/HTTP\/1.1 404/);
    console.log("Room health and private routes checked");
  }
  for(const sport of live?["football"]:["soccer","football"]) for(const coop of [false,true]){
    const a=connect(),b=connect();
    await Promise.all([a.open,b.open]);
    a.send({type:"create",plan:{sport,home:"plymouth_argyle_current",away:"barnsley_current",seconds:180,coop}});
    const {code,roster,seat}=await a.read("welcome");
    assert.equal(seat,0);
    assert.equal(roster.length,sport==="football"?22:14);
    b.send({type:"join",code});
    const guest=await b.read("welcome");
    assert.equal(guest.seat,1);
    assert.deepEqual(guest.roster,roster);
    assert.equal(guest.plan.coop,coop);
    for(const player of [a,b]) player.send({type:"ready",epoch:0});
    const count=sport==="football"?101:4;
    let last,bytes=0,moved=false;
    const started=performance.now();
    for(let i=0;i<count;i++){
      const state=await a.read("state");
      assert.deepEqual(state,await b.read("state"));
      assert.equal(state.tick,i*3);
      bytes+=Buffer.byteLength(JSON.stringify(state));
      last=state;
      if(sport==="football"){
        assert.equal(state.players.length,22);
        if(state.phase==="PLAYING" && Math.hypot(state.ball[0],state.ball[2])>.2) moved=true;
        if(!coop) assert.ok(state.second>=0 && (state.selected<11)!==(state.second<11));
        if(coop) assert.ok(state.runner>=0 && state.runner!==state.selected);
        const packet={type:"input",epoch:0,seq:i+1,aimX:0,aim:0,pass:.3,shot:0,quick:0,direction:0,bits:i%20===5?1<<11:0};
        a.send({...packet,x:.7,z:.25});
        b.send({...packet,x:coop ? .6 : -.6,z:-.25});
      }
    }
    if(sport==="football") assert.ok(moved && last.ack.every(n=>n>0) && last.ack.length===2);
    console.log(live?"Render":"Memory",sport,coop?"Co-op":"Versus",
      {frames:count,bytes,ms:Math.round(performance.now()-started),ack:last.ack,score:last.score});
    a.send({type:"leave"});
  }
} finally {
  clearInterval(timer);
  for(const ws of clients) live ? ws.close() : ws.terminate();
  if(server){for(const ws of server.clients) ws.terminate();server.close();}
}
