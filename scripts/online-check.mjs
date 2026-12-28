// Exercise the bundled service and real WebSocket framing entirely in memory.
import { duplexPair } from "node:stream";
import { once } from "node:events";
import assert from "node:assert/strict";
import WebSocket from "ws";
process.argv.push("--check");
process.env.ONLINE_ORIGINS="http://localhost:5173";
const { server, timer, http }=await import("../online.local/server.mjs");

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
  const ws=new WebSocket("ws://localhost/online",{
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
  const health=await request("/healthz");
  assert.match(health,/HTTP\/1.1 200/);
  assert.equal(JSON.parse(health.split("\r\n\r\n")[1].split("\r\n").find(s=>s.startsWith("{"))).version,"golaco-216.1");
  assert.match(await request("/rooms"),/HTTP\/1.1 404/);
  console.log("Room health and private routes checked");
  for(const sport of ["soccer","football"]) for(const coop of [false,true]){
    const a=connect(),b=connect();
    await Promise.all([a.open,b.open]);
    a.send({type:"create",plan:{sport,home:"plymouth_argyle_current",away:"barnsley_current",seconds:180,coop}});
    const {code}=await a.read("welcome");
    b.send({type:"join",code});
    assert.equal((await b.read("welcome")).seat,1);
    for(const player of [a,b]) player.send({type:"ready",epoch:0});
    for(let i=0;i<4;i++){
      const state=await a.read("state");
      assert.deepEqual(state,await b.read("state"));
      assert.equal(state.tick,i*3);
      if(i===3) console.log(sport,coop?"Co-op":"Versus",Buffer.byteLength(JSON.stringify(state)),"bytes at tick 9");
    }
    a.send({type:"leave"});
  }
} finally {
  clearInterval(timer);
  for(const ws of [...clients,...server.clients]) ws.terminate();
  server.close();
}
