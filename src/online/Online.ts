import { checkFootball } from "./ConnectionCheck";
import * as THREE from "three";
import { GameDatabase } from "../core/Database";
import { SaveManager } from "../core/SaveManager";
import { InputManager } from "../football/controls/InputManager";
import { TouchControls } from "../football/controls/TouchControls";
import { SoccerMatch } from "../football/soccer/SoccerMatch";
import { FootballView } from "./FootballView";
import type { FootballFrame } from "./Football";
import { EDGE_MASK, controls, displayFrame, fixture, validPlan, VERSION, type Frame, type MatchPlan, type Seat } from "./protocol";

export function endpoint(value:string) {
  const url=new URL(value);
  const local=url.protocol==="ws:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  if((!local && url.protocol!=="wss:") || url.username || url.password || url.search || url.hash)
    throw Error("Use a secure WebSocket address.");
  return url.href;
}

type State=Frame|FootballFrame;
export class Frames {
  previous?:State;
  latest?:State;
  received=0;
  push(frame:State,now:number) {
    if(this.latest && (frame.epoch<this.latest.epoch ||
        (frame.epoch===this.latest.epoch && frame.tick<=this.latest.tick))) return;
    this.previous=this.latest?.epoch===frame.epoch ? this.latest : frame;
    this.latest=frame;
    this.received=now;
  }
  paint(match:SoccerMatch|FootballView,now:number) {
    const a=this.previous,b=this.latest;
    if(!a || !b) return;
    const t=Math.max(0,Math.min(1,(now-this.received)/50));
    if("sport" in a && "sport" in b && match instanceof FootballView) match.engine.display(a,b,t);
    else if(!("sport" in a) && !("sport" in b) && match instanceof SoccerMatch) displayFrame(match.engine,a,b,t);
  }
}

export async function startOnline(canvas:HTMLCanvasElement,ui:HTMLElement) {
  const db=await GameDatabase.load(new SaveManager(true));
  const prefs=new SaveManager().data.settings;
  const defaultURL=import.meta.env.VITE_ONLINE_URL || (import.meta.env.DEV?"ws://127.0.0.1:8787/online":
    location.origin==="https://golaco.lol"?"wss://golaco-rooms.onrender.com/online":"");
  ui.innerHTML=`<section class="online-room">
    <div class="online-card">
      <header>GOLAÇO · ONLINE TRIAL</header>
      <h1>Private friendly</h1>
      <div data-setup>
        <p>Two devices · No league or record changes</p>
        <details data-options><summary>Room service settings</summary>
        <label>Room service<input data-url type="url" placeholder="wss://…/online" autocomplete="off"></label>
        <p data-note>Use the same trusted room service on both devices.</p>
        <button data-check>Test 11 v 11 Versus and Co-op</button></details>
        <div class="online-fields">
          <label>Game<select data-sport><option value="football">Football · 11 v 11</option><option value="soccer">Soccer · 7 v 7</option></select></label>
          <label>Home · P1<select data-home></select></label>
          <label>Away<select data-away></select></label>
          <label>Play<select data-mode><option value="versus">Versus</option><option value="coop">Co-op · Home</option></select></label>
          <label>Match length<select data-length><option value="180">3 minutes</option><option value="300">5 minutes</option><option value="600">10 minutes</option></select></label>
        </div>
        <button data-create>Create match</button>
        <div class="online-join"><input data-code placeholder="Invite code" aria-label="Invite code" autocomplete="off" maxlength="16"><button data-join>Join match</button></div>
      </div>
      <div data-wait hidden>
        <strong data-fixture></strong>
        <p data-seat></p>
        <button data-copy title="Copy invite code"></button>
        <p data-pair></p>
        <button data-ready>Ready</button>
        <p data-help></p>
      </div>
      <p data-status role="status"></p>
      <a href="?">Back to menu</a>
    </div>
  </section>
  <button class="online-pause" hidden>Pause</button>`;
  const el=<T extends HTMLElement=HTMLElement>(key:string)=>ui.querySelector<T>("[data-"+key+"]")!;
  const lobby=ui.querySelector<HTMLElement>(".online-room")!;
  const pause=ui.querySelector<HTMLButtonElement>(".online-pause")!;
  const ready=el<HTMLButtonElement>("ready");
  const service=el<HTMLInputElement>("url");
  service.value=defaultURL;
  el<HTMLDetailsElement>("options").open=!defaultURL;
  if(!defaultURL) el("note").textContent="No public service configured. Both players need the same private room server.";
  const home=el<HTMLSelectElement>("home"),away=el<HTMLSelectElement>("away");
  for(const team of [...db.teams.values()].sort((a,b)=>a.name.localeCompare(b.name))){
    for(const select of [home,away]) select.add(new Option(team.name,team.id));
  }
  home.value="plymouth_argyle_current";
  away.value="barnsley_current";
  const status=(text:string)=>{el("status").textContent=text;};
  let socket:WebSocket|undefined, plan:MatchPlan, seat:Seat, code="",token="",address="";
  let epoch=0,seq=0,running=false,finished=false,stopped=false,until=0,lastPacket=0;
  let match:SoccerMatch|FootballView|undefined,input:InputManager|undefined,touch:TouchControls|undefined;
  let renderer:THREE.WebGLRenderer;
  const frames=new Frames();
  const scene=new THREE.Scene();
  function send(value:object) {
    if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify(value));
  }
  function resize(){
    renderer?.setSize(innerWidth,innerHeight);
    match?.setAspect(innerWidth/innerHeight);
  }
  function showLobby() {
    running=false;
    lobby.hidden=false;
    pause.hidden=true;
    ready.disabled=true;
    touch?.sync(false,false);
    input?.dispose();
    input=undefined;
  }
  function stop(reason:string) {
    stopped=true;
    showLobby();
    socket?.close();
    el("wait").hidden=true;
    el("setup").hidden=true;
    status(reason);
  }
  function welcome(msg:{plan:MatchPlan;seat:Seat;version:string;code:string;token:string;roster:string[]}) {
    if(msg.version!==VERSION || !validPlan(db,msg.plan) || ![0,1].includes(msg.seat))
      throw Error("Incompatible room");
    plan=msg.plan;seat=msg.seat;code=msg.code;token=msg.token;until=0;
    if(!match) {
      renderer=new THREE.WebGLRenderer({canvas,antialias:true});
      renderer.localClippingEnabled=true;
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.shadowMap.enabled=prefs.graphicsPreset!=="LOW";
      renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      match=plan.sport==="football"?new FootballView(scene,ui,db,plan,prefs,seat):new SoccerMatch(scene,ui,db,fixture(db,plan),{...prefs,matchLevel:"NORMAL",soccerWalls:true},
        "home",false,new Map(),"auto",{homeChoice:"auto",awayChoice:"auto"},plan.coop);
      renderer.toneMappingExposure=match.env.exposure;
      match.onMenu=()=>location.assign("?");
      match.onRematch=()=>location.reload();
      const replay=match.hud.querySelector(".soccer-finish button");
      if(replay) replay.textContent="New room";
      touch=new TouchControls(ui,canvas);
      touch.setMirrored(prefs.mirrorTouchControls);
      touch.sync(false,false);
      resize();
      window.addEventListener("resize",resize);
    }
    if(JSON.stringify(match.engine.players.map(p=>p.id))!==JSON.stringify(msg.roster))
      throw Error("Roster mismatch");
    el("setup").hidden=true;
    el("wait").hidden=false;
    el("fixture").textContent=db.getTeam(plan.home).name+" v "+db.getTeam(plan.away).name;
    el("seat").textContent=(plan.sport==="football"?"Football · ":"Soccer · ")+(plan.coop?"Co-op":"Versus")+" · "+plan.seconds/60+" min · "+
      (seat===0?"P1 · Home · Cyan":"P2 · "+(plan.coop?"Home":"Away")+" · Orange");
    el("copy").textContent=code;
    el("help").textContent="Both players must be ready. Use your usual controls."+
      (plan.coop?" Quick Forward passes to your partner.":"");
    status("Share the code privately. Tap it to copy.");
  }
  function receive(raw:string) {
    const msg=JSON.parse(raw);
    lastPacket=performance.now();
    if(msg.type==="welcome") return welcome(msg);
    if(!match) return;
    if(msg.type==="status"){
      epoch=msg.epoch;
      if(!msg.running) {
        showLobby();
        ready.disabled=msg.seats[seat]==="ready";
        ready.textContent=ready.disabled?"Ready ✓":"Ready";
        el("pair").textContent="P1 "+msg.seats[0]+" · P2 "+msg.seats[1];
        if(epoch) status("Match paused. Both players must confirm to continue.");
      } else {
        running=true;
        lobby.hidden=true;
        pause.hidden=matchMedia("(pointer: coarse)").matches;
        input=new InputManager();
        input.keyboard.setBindings(prefs.keyBindings);
      }
    } else if(msg.type==="state" && running && msg.epoch===epoch) {
      if(msg.players?.length!==match.engine.players.length || (msg.sport==="football")!==(match instanceof FootballView))
        throw Error("Incompatible snapshot");
      frames.push(msg,lastPacket);
    }
  }
  function connect(request:object) {
    const ws=new WebSocket(address);
    socket=ws;
    lastPacket=performance.now();
    ws.onopen=()=>{if(socket===ws && !stopped) send({...request,version:VERSION});};
    ws.onmessage=e=>{
      if(socket!==ws || stopped || finished) return;
      try {receive(e.data);}
      catch {stop("Cannot load this match. Check the game version and WebGL support.");}
    };
    ws.onclose=e=>{
      if(stopped || finished || socket!==ws) return;
      if(!token) {
        socket=undefined;
        status(e.reason || "Could not connect. Check the room service address.");
        return;
      }
      if(e.code===4000 || e.code===1013) return stop(e.reason || "Room closed");
      showLobby();
      until ||= performance.now()+25000;
      if(performance.now()>=until) return stop("Connection lost. Start a new room.");
      status("Reconnecting to your seat…");
      setTimeout(()=>{if(!stopped) connect({type:"resume",token,code});},1000);
    };
  }
  const check=el<HTMLButtonElement>("check");
  check.onclick=async()=>{
    if(socket || check.disabled) return;
    let url:string;
    try { url=endpoint(service.value.trim()); }
    catch { status("Enter a valid secure room service address.");return; }
    const actions=[check,el<HTMLButtonElement>("create"),el<HTMLButtonElement>("join"),service];
    actions.forEach(b=>b.disabled=true);
    const results:string[]=[];
    try {
      for(const coop of [false,true]){
        status([...results,"Testing "+(coop?"Co-op":"Versus")+"…"].join(" / "));
        results.push(await checkFootball(url,coop));
      }
      status(results.join(" / "));
    } catch(error){status([...results,String(error)].join(" / "));}
    finally {actions.forEach(b=>b.disabled=false);}
  };
  function start(join:boolean) {
    if(socket) return;
    const invite=el<HTMLInputElement>("code").value.replace(/[ -]/g,"").toUpperCase();
    if(join && !/^[A-F0-9]{12}$/.test(invite)) return status("Enter the 12-character invite code.");
    if(!join && home.value===away.value) return status("Choose two different teams.");
    try {
      address=endpoint(service.value.trim());
      status("Connecting… An idle service may take a minute to start.");
      connect(join?{type:"join",code:invite}:{type:"create",plan:{sport:el<HTMLSelectElement>("sport").value,home:home.value,away:away.value,
        coop:el<HTMLSelectElement>("mode").value==="coop",seconds:Number(el<HTMLSelectElement>("length").value)}});
    } catch {status("Enter a valid secure room service address.");}
  }
  el("create").onclick=()=>start(false);
  el("join").onclick=()=>start(true);
  el("copy").onclick=async()=>{
    try {await navigator.clipboard.writeText(code);status("Invite code copied.");}
    catch {status("Share this code manually · "+code);}
  };
  ready.onclick=()=>{ready.disabled=true;send({type:"ready",epoch});};
  pause.onclick=()=>send({type:"pause",epoch});
  window.addEventListener("pageshow",event=>{if(event.persisted && stopped) location.reload();});
  window.addEventListener("pagehide",()=>{stopped=true;send({type:"leave"});socket?.close();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden) send({type:"pause",epoch});});
  setInterval(()=>{
    if(!socket || stopped || finished) return;
    if(performance.now()-lastPacket>(token?10000:90000)) socket.close();
    else if(!running) send({type:"ping",epoch});
  },2000);
  let last=performance.now(),sent=-Infinity;
  function frame(now:number) {
    if(stopped || finished) return;
    requestAnimationFrame(frame);
    const dt=Math.max(0,Math.min(.08,(now-last)/1000));
    last=now;
    if(!match || !running || !input || !touch || frames.latest?.epoch!==epoch) return;
    const e=match.engine;
    frames.paint(match,now);
    const touchScreen=matchMedia("(pointer: coarse)").matches;
    const football=match instanceof FootballView?match.engine:undefined;
    touch.setTapContext(football?.phase==="GOAL_CELEBRATION"?"goal":football?.collecting?"collection":null);
    touch.sync(e.phase!=="full",seat===1 && !plan.coop?e.attacking:!e.attacking,true,
      !touchScreen,touchScreen,null,match instanceof SoccerMatch?(match.engine.duel?"duel":"play"):null);
    const intent=input.update(dt,touch,football?.collecting);
    if(intent.pause) send({type:"pause",epoch});
    const packet=controls(intent,seq+1,epoch);
    if((now-sent>=1000/30 || (packet.bits & EDGE_MASK)!==0 || packet.quick) && socket && socket.bufferedAmount<8192) {
      send(packet);seq++;sent=now;
    }
    match.renderOnline(dt,intent);
    renderer.render(scene,match.camera);
    if(e.phase==="full") {
      finished=true;
      pause.hidden=true;
      input.dispose();
      socket?.close();
    }
  }
  requestAnimationFrame(frame);
}
