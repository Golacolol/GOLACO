import { expect,it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { displayFrame,snapshot } from "../../online/protocol";
import { InputIntent } from "../controls/InputIntent";
import { Player,type Side } from "../players/Player";
import { END,SoccerEngine } from "./SoccerEngine";

function match(){
  const team=(side:Side)=>Array.from({length:7},(_,i)=>{
    const id=side+i;
    return new Player({id,displayName:id,name:id,side,shirtNumber:i+1,slot:i?"ST":"GK",
      position:i?"ST":"GK",overall:78,attrs:{pace:80,stamina:82} as PlayerAttributes});
  });
  return new SoccerEngine({home:team("home"),away:team("away")},"home",180,false,"NORMAL");
}

function score(e:SoccerEngine,own=false){
  e.phase="play";
  e.owner=null;
  const scorer=e.teams[own?"away":"home"][4];
  scorer.x=END-10;
  e.ball.reset(END-.08,0);
  e.ball.vx=18;
  e.ball.lastTouchId=scorer.id;
  e["flight"](1/60,new InputIntent());
  return scorer;
}

it.each([30,60,120])("celebrates for five seconds before the other side kicks off at %i Hz",hz=>{
  const e=match(),idle=new InputIntent();
  e.elapsed=89.99;
  const scorer=score(e);
  expect(e.timer).toBe(5);
  expect(scorer.celebrationSlot).toBe(0);
  expect(e.players.filter(p=>p.celebrating)).toHaveLength(3);
  const replica=match();
  const initial=snapshot(e,0,0,[]);
  for(let i=1;i<5*hz;i++) e.update(1/hz,idle);
  expect(e.phase).toBe("goal");
  expect(e.elapsed).toBe(89.99);
  expect(e.netHits.map(h=>h.panel)).toEqual(["back"]);
  expect(e.ball.y).toBeCloseTo(.21);
  expect(scorer.celebrationKind).toBe("ears");
  expect(Math.abs(scorer.z)).toBeGreaterThan(4);
  const end=snapshot(e,300,0,[]);
  displayFrame(replica,initial,end,1);
  expect(replica.players.filter(p=>p.celebrating)).toHaveLength(3);
  expect(replica.netHits).toEqual(e.netHits);
  e.update(1/hz,idle);
  expect(e.phase).toBe("ready");
  expect(e.owner?.side).toBe("away");
  expect(e.players.some(p=>p.celebrating)).toBe(false);
  displayFrame(replica,end,snapshot(e,301,0,[]),1);
  expect(replica.players.some(p=>p.celebrating)).toBe(false);
  e.update(1,idle);
  e.update(.02,idle);
  expect(e.phase).toBe("half");
});

it("lets either player skip and never celebrates with the own-goal scorer",()=>{
  const e=match();
  expect(score(e,true).celebrating).toBe(false);
  e.update(.1,new InputIntent(),Object.assign(new InputIntent(),{skip:true}));
  expect(e.phase).toBe("ready");
  expect(e.score.home).toBe(1);
});

it("retains shootout pacing but celebrates a match penalty",()=>{
  const e=match();
  e.startDuel("away");
  e["resolveDuel"](true);
  expect(e.timer).toBe(5);
  e.update(5,new InputIntent());
  expect(e.owner?.side).toBe("home");
  e.shootout=true;
  e.startDuel("home");
  e["resolveDuel"](true);
  expect(e.timer).toBe(1.6);
  expect(e.players.some(p=>p.celebrating)).toBe(false);
});

it("stops a denied duel taker, shows the reaction remotely and clears it at kick-off",()=>{
  const e=match(), remote=match(), idle=new InputIntent();
  e.startDuel("home");
  const p=e.owner!;
  const before=snapshot(e,0,0,[]);
  e["kick"](p,true,.8,0);
  e["resolveDuel"](false);
  e.update(.6,idle);
  expect(p.speed).toBe(0);
  expect(p.shotReaction?.kind).toBe("penalty");
  displayFrame(remote,before,snapshot(e,36,0,[]),1);
  expect(remote.players.find(q=>q.id===p.id)?.shotReaction?.age).toBeCloseTo(.6);
  e.update(1.1,idle);
  expect(p.shotReaction).toBeUndefined();
});

it("cycles scorer poses and gives the two followers distinct gestures locally and online",()=>{
  const e=match(), remote=match(), poses=new Set();
  for(let i=0;i<8;i++){
    const scorer=score(e);
    const before=snapshot(e,0,0,[]);
    for(let j=0;j<180;j++) e.update(1/60,new InputIntent());
    poses.add(scorer.celebrationKind);
    const group=e.players.filter(p=>p.celebrating).sort((a,b)=>a.celebrationSlot-b.celebrationSlot);
    expect(group.slice(1).map(p=>p.celebrationKind)).toEqual(["cheer","punch"]);
    displayFrame(remote,before,snapshot(e,180,0,[]),1);
    for(const p of group) expect(remote.players.find(q=>q.id===p.id)?.celebrationKind).toBe(p.celebrationKind);
  }
  expect(poses.size).toBe(8);
});

it("carries a missed slide through recovery on both the pitch and the remote view",()=>{
  const e=match(),guest=match(),input=new InputIntent();
  e.phase="play";
  const p=e.teams.away[3];
  Object.assign(p,{x:-14,z:10,vx:12,sliding:true,slideFoot:-1,slideTimer:.01,slideDuration:.35});
  const before=snapshot(e,0,0,[]);
  e.update(1/60,input);
  expect(p.sliding).toBe(false);
  expect(p.slideRecoverTimer).toBeGreaterThan(.2);
  expect(p.speed).toBeLessThan(4);
  const after=snapshot(e,1,0,[]);
  displayFrame(guest,before,after,1);
  expect(guest.teams.away[3].slideFoot).toBe(-1);
  expect(guest.teams.away[3].slideRecoverTimer).toBeCloseTo(p.slideRecoverTimer,3);
  for(let i=0;i<26;i++) e.update(1/60,input);
  expect(p.slideRecoverTimer).toBe(0);
});

it("keeps a first-time pass available after winning a slide",()=>{
  const e=match(),p=e.teams.home[4];
  e.phase="play";
  Object.assign(p,{sliding:true,slideDuration:.35,slideTimer:.21,vx:8});
  e["take"](p);
  expect(p.slideExitPhase).toBeCloseTo(.4);
  expect(p.sliding).toBe(false);
  expect(p.slideRecoverTimer).toBeGreaterThan(0);
  e["carrier"](p,1/60,Object.assign(new InputIntent(),{pass:true,moveX:1}),true);
  expect(p.slideRecoverTimer).toBe(0);
  expect(e.owner).toBeNull();
  expect(e.ball.lastTouchId).toBe(p.id);
});
