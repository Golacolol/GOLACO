import { InputIntent } from "../football/controls/InputIntent";
import { controls, VERSION } from "./protocol";
import type { FootballFrame } from "./Football";

// Two independent connections use the deployed game's origin and normal input packets.
// Only run on explicit request, and release each room before starting the next one.
export function checkFootball(url:string,coop:boolean):Promise<string> {
  return new Promise((resolve,reject)=>{
    const sockets:WebSocket[]=[];
    const pending=new Map<number,{seat:number;raw:string}>();
    const mode=coop?"Co-op":"Versus";
    let settled=false,started=0,count=0,moved=false,roster="";
    let timer=setTimeout(()=>finish("Server did not wake in time"),95000);
    function finish(error?:string){
      if(settled) return;
      settled=true;
      clearTimeout(timer);
      for(const ws of sockets){
        if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify({type:"leave"}));
        ws.close();
      }
      if(error) reject(new Error(mode+" · "+error));
      else resolve(mode+" · "+count+" matching frames · "+((performance.now()-started)/1000).toFixed(1)+" s");
    }
    function connect(seat:number,code?:string){
      const ws=new WebSocket(url);
      sockets.push(ws);
      const send=(packet:object)=>ws.send(JSON.stringify(packet));
      ws.onopen=()=>send(seat?{type:"join",code,version:VERSION}:
        {type:"create",version:VERSION,plan:{sport:"football",home:"plymouth_argyle_current",away:"barnsley_current",seconds:180,coop}});
      ws.onclose=event=>finish(event.reason||"Connection closed");
      ws.onerror=()=>finish("Connection failed");
      ws.onmessage=event=>{
        if(settled) return;
        try {
          const msg=JSON.parse(event.data);
          if(msg.type==="welcome"){
            const ids=JSON.stringify(msg.roster);
            if(msg.version!==VERSION || msg.seat!==seat || msg.roster.length!==22 ||
              msg.plan.coop!==coop || (seat && roster!==ids)) return finish("Unexpected fixture");
            roster=ids;
            if(!seat) connect(1,msg.code);
            send({type:"ready",epoch:0});
          }
          if(msg.type==="status" && msg.epoch>0) return finish("Room paused");
          if(msg.type!=="state") return;
          const f:FootballFrame=msg;
          if(!started){
            started=performance.now();
            clearTimeout(timer);
            timer=setTimeout(()=>finish("Match stalled"),20000);
          }
          if(f.players.length!==22 || (coop ? f.runner<0 || f.runner>=11 || f.runner===f.selected :
              f.second<0 || (f.second<11)===(f.selected<11))) return finish("Incorrect player assignments");
          const input=new InputIntent();
          input.moveX=seat?(coop ? .6 : -.6):.7;
          input.moveZ=seat?-.25:.25;
          input.pass=f.tick%60===15;
          input.passHold=input.pass ? .3 : 0;
          send(controls(input,f.tick+1,f.epoch));
          const other=pending.get(f.tick);
          if(!other){ pending.set(f.tick,{seat,raw:event.data});return; }
          if(other.seat===seat || other.raw!==event.data || f.tick!==count*3) return finish("Match states diverged");
          pending.delete(f.tick);
          if(f.phase==="PLAYING" && Math.hypot(f.ball[0],f.ball[2])>.2) moved=true;
          if(++count===101) finish(moved && f.ack[0]>0 && f.ack[1]>0?undefined:"Could not confirm both inputs and ball movement");
        } catch { finish("Invalid room response"); }
      };
    }
    try { connect(0); } catch { finish("Invalid service address"); }
  });
}
