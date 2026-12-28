import { createServer } from "node:http";
import { VERSION } from "../src/online/protocol";
import { WebSocketServer, WebSocket } from "ws";
import { GameDatabase } from "../src/core/Database";
import { SaveManager } from "../src/core/SaveManager";
import { Rooms } from "../src/online/Room";

const db=await GameDatabase.load(new SaveManager(true));
const limit=Number(process.env.ONLINE_ROOMS || 4);
if(!Number.isInteger(limit) || limit<1 || limit>32) throw Error("ONLINE_ROOMS must be 1 to 32");
const rooms=new Rooms(db,limit);
const origins=new Set((process.env.ONLINE_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173").split(",").map(s=>s.trim()));
const options={host:process.env.ONLINE_HOST || "127.0.0.1",port:Number(process.env.PORT || 8787),path:"/online"};
const check=process.argv.includes("--check");
export const http=createServer((req,res)=>{
  if(req.method!=="GET" || req.url!=="/healthz") return res.writeHead(404).end();
  res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});
  res.end(JSON.stringify({ok:true,version:VERSION}));
});
export const server=new WebSocketServer({server:http,path:options.path,maxPayload:2048,perMessageDeflate:false,
  verifyClient:({origin})=>origins.has(origin)});
if(!check) http.listen(options.port,options.host,()=>console.log("GOLAÇO private rooms",options));
server.on("connection",socket=>{
  socket.on("error",()=>socket.terminate());
  if(server.clients.size>80) return socket.close(1013,"Busy");
  const client=rooms.connect({
    send(message) {
      if(socket.readyState!==WebSocket.OPEN) return;
      if(socket.bufferedAmount>262144) return socket.terminate();
      if(socket.bufferedAmount>65536 && message.type==="state" && message.phase!=="full") return;
      socket.send(JSON.stringify(message));
    },
    close(reason){socket.close(4000,reason);},
  },performance.now());
  const deadline=setTimeout(()=>socket.terminate(),8000);
  socket.on("message",(data,binary)=>{
    clearTimeout(deadline);
    if(binary) return socket.close(1003);
    client.message(data.toString(),performance.now());
  });
  socket.on("close",()=>{clearTimeout(deadline);client.disconnect(performance.now());});
});
let last=performance.now(),remainder=0;
export const timer=setInterval(()=>{
  const now=performance.now();
  remainder+=Math.min(100,now-last);
  last=now;
  while(remainder>=1000/60) {
    rooms.step(now);
    remainder-=1000/60;
  }
},8);
