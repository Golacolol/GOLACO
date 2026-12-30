import { Scene } from "three";
import type { GameDatabase } from "../core/Database";
import { EventBus } from "../core/EventBus";
import { Match, type MatchOptions } from "../football/Match";
import { MatchCamera } from "../football/camera/MatchCamera";
import { localDefaults } from "../football/controls/LocalPlayers";
import type { InputIntent } from "../football/controls/InputIntent";
import { applyMotion, motion, fixture, type MatchPlan } from "./protocol";

export class Football {
  readonly match:Match;
  readonly players;
  constructor(db:GameDatabase,plan:MatchPlan,scene?:Scene,graphicsPreset?:MatchOptions["graphicsPreset"]) {
    const m=this.match=new Match(scene??new Scene(),new MatchCamera(16/9),db,{
      fixture:fixture(db,plan), graphicsPreset,headless:!scene, userSide:"home", autoplay:false, teamControl:true,
      gameplayMode:"REAL",matchLevel:"NORMAL",weather:"MILD",timeOfDay:"DAY",
    },new EventBus());
    m.enableLocal({...localDefaults,players:2,coop:plan.coop,secondSubs:false},
      {manualSwap:false,switchMode:"nearest",userOwnRuns:false,autoSubs:false});
    this.players=[...m.home.players,...m.away.players];
    m.startPlay();
  }
  get phase():Match["state"]|"full"{return this.match.state==="FULL_TIME"?"full":this.match.state;}
  update(dt:number,one:InputIntent,two:InputIntent) {
    if(this.match.coop) this.match.updateCoop(dt,one,two);
    else this.match.updateVersus(dt,one,two);
  }
  get attacking(){return this.side==="home";}
  collecting=false;
  private side:"home"|"away"="home";
  snapshot(tick:number,epoch:number,ack:number[]) {
    const m=this.match;
    const index=(p:typeof m.possessing|undefined)=>p?this.players.indexOf(p):-1;
    const side=m.state==="KICK_OFF"?m.kickoffSide:m.restartSide??m.possessing?.side??m.ball.lastTouchSide??m.userSide;
    return {type:"state",sport:"football" as const,tick,epoch,ack,phase:this.phase,
      half:m.clock.period,elapsed:m.clock.elapsed,injury:[m.clock.foulInjury1,m.clock.foulInjury2],
      shot:m.shotTarget,charge:m.shootCharge,collecting:m.canSkipCollection,toast:m.cameraToast,toastTime:m.cameraToastT,
      score:{home:m.homeScore,away:m.awayScore},side,owner:index(m.possessing),
      selected:index(m.controlled),second:index(m.secondControlled),runner:index(m.coop?.runner),
      p2Leads:m.coop?.p2Leads??false, ...motion(this.players,m.ball),
      // Only send additional pose data while a challenge is in progress.
      challenges:this.players.some(inChallenge) ? this.players.map(p=>inChallenge(p) ? {
        lean:p.contactLean,pitch:p.contactPitch,brace:p.headerBrace,load:p.headerLoad,
        jump:p.jumpTimer,duration:p.jumpDuration,leap:p.headerLeap,landing:p.landing,
        recover:p.jumpRecovery,kind:p.headerKind,turn:p.headerTurn,follow:p.headerFollow,
        poke:p.pokeTimer,pokeDuration:p.pokeDuration,across:p.pokeAcross,forward:p.pokeForward,
        style:p.pokeStyle,right:p.kickSwingRight,recoil:p.blockRecoil
      } as const : null) : undefined,
      details:this.players.map(p=>[Math.round(p.energy.value*100),p.yellowCards,Number(p.sentOff),
        Math.round(p.fallTime*100),Math.round(p.slideDuration*100),Number(p.celebrating),
        poses.indexOf(p.celebrationKind),Math.round(p.celebrationPoseTime*100)])};
  }
  other?:Match["controlled"];
  display(a:FootballFrame,b:FootballFrame,t:number) {
    const m=this.match, players=this.players;
    if(a.phase!==b.phase || a.half!==b.half || b.tick-a.tick>9) t=1;
    m.state=b.phase==="full"?"FULL_TIME":b.phase;
    m.clock.period=b.half;m.clock.elapsed=b.elapsed;
    [m.clock.foulInjury1,m.clock.foulInjury2]=b.injury;
    m.shotTarget=b.shot;m.shootCharge=b.charge;
    this.collecting=b.collecting;m.cameraToast=b.toast;m.cameraToastT=b.toastTime;
    m.homeScore=b.score.home;m.awayScore=b.score.away;
    m.controlled=players[b.selected];
    m.userSide=m.controlled.side;
    this.other=players[b.second];
    if(m.coop){m.coop.runner=players[b.runner];m.coop.p2Leads=b.p2Leads;}
    this.side=b.side;
    m.possessing=players[b.owner]??null;
    m.ball.ownerId=m.possessing?.id??null;
    applyMotion(players,m.ball,m.possessing,a,b,t);
    players.forEach((p,i)=>{
      const d=b.details[i];
      const c=b.challenges?.[i];
      p.contactLean=c?.lean??0;
      p.contactPitch=c?.pitch??0;
      p.headerBrace=c?.brace??0;
      p.headerLoad=c?.load??0;
      p.jumpTimer=c?.jump??0;
      p.jumpDuration=c?.duration??0;
      p.headerLeap=c?.leap;
      p.landing=c?.landing;
      p.jumpRecovery=c?.recover??0;
      p.headerKind=c?.kind;
      p.headerTurn=c?.turn??0;
      p.headerFollow=c?.follow??0;
      p.pokeTimer=c?.poke??0;
      if(c?.poke){
        p.pokeDuration=c.pokeDuration;
        p.pokeAcross=c.across;
        p.pokeForward=c.forward;
        p.pokeStyle=c.style;
        p.kickSwingRight=c.right;
        p.blockRecoil=c.recoil;
      }
      p.energy.value=d[0]/100;p.yellowCards=d[1];p.sentOff=!!d[2];
      if(p.mesh) p.mesh.visible=!p.sentOff;
      p.fallTime=d[3]/100;p.slideDuration=d[4]/100;
      p.celebrating=!!d[5];p.celebrationKind=poses[d[6]]??"none";p.celebrationPoseTime=d[7]/100;
    });
  }
}
function inChallenge(p:Match["controlled"]) {
  return p.jumpTimer || p.jumpRecovery || p.headerFollow || p.headerLoad || p.pokeTimer ||
    Math.abs(p.headerBrace)>.04 || Math.abs(p.contactLean)>.01 || Math.abs(p.contactPitch)>.01;
}
const poses=["none","salute","chest","retrieve","arms","slide","jump","team","point","knee","ears","sky","punch","bow","cheer"] as const;
export type FootballFrame=ReturnType<Football["snapshot"]>;
