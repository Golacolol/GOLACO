// SKIP_RESULTS_REFRESH=1 npx vite-node scripts/arcade-replay.ts
import {GameDatabase} from "../src/core/Database";
import {SaveManager} from "../src/core/SaveManager";
import {InputIntent} from "../src/football/controls/InputIntent";
import {Team} from "../src/football/teams/Team";
import {soccerLineup} from "../src/football/soccer/SoccerLineup";
import {END,SoccerEngine} from "../src/football/soccer/SoccerEngine";
import type {Player} from "../src/football/players/Player";
import {withSeededMathRandom} from "../src/football/simulation/MatchSimulationLab";

const db=await GameDatabase.load(new SaveManager(true));
const teams=[...db.teams.values()].filter(t=>t.teamType==="CURRENT_TEAM");
const input=new InputIntent();
const matches=[];
const totals:Record<string,number>={};
const hz=Number(process.env.ARCADE_HZ||60);
for(let m=0;m<24;m++){
  const seed=137+m*4099,home=teams[m],away=teams[3*m+7];
  const build=(side:"home"|"away")=>{
    const t=side==="home"?home:away,pool=db.getSquad(t.id);
    return new Team(t,{...db.getLineup(undefined,t.id),...soccerLineup(pool)},side,pool,pool).players;
  };
  const e=await withSeededMathRandom(seed+10000,()=>new SoccerEngine({home:build("home"),away:build("away")},"home",180,true,"NORMAL"));
  const stats={goals:0,shots:0,central:0,open:0,supported:0,lateSupport:0,passes:0,complete:0,through:0,received:0,cutbacks:0,cutbacksReceived:0,saves:0,homeFrames:0,awayFrames:0};
  // Observe actual releases and first touches, including those within the same tick.
  const entered=new Map<Player,number>();
  const hooks=e as unknown as {
    kick:(p:Player,shot:boolean,power:number,aim:number,q?:Player,through?:boolean,loft?:boolean)=>void;
    take:(p:Player,caught?:boolean)=>void;
  };
  const kick=hooks.kick.bind(e), take=hooks.take.bind(e);
  let pending:{q:Player;through:boolean;cutback:boolean}|undefined;
  const central=(p:Player)=>p.x*p.attackSign>=END-12 && Math.abs(p.z)<=6;
  hooks.kick=(...args)=>{
    const [p,shot,,,q,through=false]=args;
    if(shot){
      stats.shots++;
      if(central(p)){
        stats.central++;
        if(!e.players.some(r=>r.side!==p.side&&!r.isGK&&r.distTo(p.x,p.z)<3))stats.open++;
      }
      const support=e.teams[p.side].filter(r=>r!==p&&central(r));
      if(support.length)stats.supported++;
      if(support.some(r=>r.slot.endsWith("M") && e.elapsed-(entered.get(r)??-10)<1.5))stats.lateSupport++;
    }else if(q){
      stats.passes++;
      if(through)stats.through++;
      const cutback=p.x*p.attackSign>END-12 && Math.abs(p.z)>8 && central(q) && (p.x-q.x)*p.attackSign>0;
      if(cutback)stats.cutbacks++;
      pending={q,through,cutback};
    }
    kick(...args);
  };
  hooks.take=(...args)=>{
    if(pending?.q===args[0]){
      stats.complete++;
      if(pending.through)stats.received++;
      if(pending.cutback&&central(args[0]))stats.cutbacksReceived++;
    }
    pending=undefined;
    take(...args);
  };
  e.onSound=event=>{if(event==="save")stats.saves++};
  await withSeededMathRandom(seed,()=>{
    for(let i=0;i<420*hz && !e.shootout && e.phase!=="full";i++){
      for(const r of e.players){
        if(e.phase!=="play" || !central(r))entered.delete(r);
        else if(!entered.has(r))entered.set(r,e.elapsed);
      }
      if(e.phase!=="play")pending=undefined;
      else if(e.owner)stats[e.owner.side==="home"?"homeFrames":"awayFrames"]++;
      e.update(1/hz,input);
      if(!Number.isFinite(e.ball.x+e.ball.z+e.ball.y))throw Error("invalid ball");
    }
  });
  if(e.elapsed<179.99)throw Error("unfinished "+seed);
  stats.goals=e.score.home+e.score.away;
  matches.push({seed,home:home.id,away:away.id,score:[e.score.home,e.score.away],...stats});
  for(const [k,v] of Object.entries(stats))totals[k]=(totals[k]||0)+v;
}
console.log("ARCADE "+JSON.stringify({hz,totals,matches}));
