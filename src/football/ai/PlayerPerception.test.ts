import { it, expect } from "vitest";
import { Player } from "../players/Player";
import { Ball } from "../ball/Ball";
import { HALF_WIDTH } from "../constants";
import { stepDribble } from "../ball/DribbleModel";
import { planCombination } from "./CombinationPlay";
import { reactionDelay, readPlay, scanReception, tendencies } from "./PlayerPerception";
import { updateTeamAI } from "./TeamAI";
import { trackForward } from "./DefensiveAI";

function player(id:string,x:number,z:number,skill=70,slot="CM",side:"home"|"away"="home") {
  const p = new Player({id,name:id,displayName:id,shirtNumber:8,position:"CM",slot,side,overall:70,
    attrs:{pace:70,passing:70,longPassing:70,vision:skill,control:80,dribbling:70,shooting:60,
      finishing:65,shotPower:65,longShots:60,defending:65,strength:70,stamina:80,
      composure:skill,reactions:skill,defensiveAwareness:skill}});
  p.anchorX=p.x=x;
  p.anchorZ=p.z=z;
  return p;
}

it("reads moving pressure sooner and acts faster after scanning",()=>{
  const expert=player("reader",0,0,94), novice=player("late",0,0,38);
  expect(readPlay(expert).interval).toBeLessThan(readPlay(novice).interval);
  expect(reactionDelay(expert,.6,true)).toBeLessThan(reactionDelay(expert,.6,false));
  expect(reactionDelay(expert,.6,false)).toBeLessThan(reactionDelay(novice,.6,false));
  const runner=player("runner",20,0);
  runner.vx=5;
  expect(trackForward(player("a",22,0,94,"CB","away"),runner,new Ball(),22).x)
    .toBeGreaterThan(trackForward(player("b",22,0,38,"CB","away"),runner,new Ball(),22).x);
});

it.each([-1,1])("takes a controlled touch away from pressure on side %i",side=>{
  const p=player("receiver",0,0,90);
  const marker=player("marker",1.6,side*1.1,70,"CB","away");
  const receive=scanReception(p,[marker],2);
  expect(receive.z*side).toBeLessThan(0);
  p.touchTimer=0;
  const ball=new Ball();
  stepDribble(ball,p,{receive,dt:1/60,pressure:.25,rng:()=>.5});
  expect(ball.z*side).toBeLessThan(0);
  expect(p.distTo(ball.x,ball.z)).toBeLessThan(1.2);
  p.z=side*(HALF_WIDTH-.6);
  expect(scanReception(p,[],3).z*side).toBeLessThanOrEqual(0);
});

it("distinguishes creative, technical, physical and finishing strengths at equal overall",()=>{
  const p=player("player",0,0);
  Object.assign(p.attrs,{passing:95,vision:95,longPassing:95});
  expect(tendencies(p).creator).toBeGreaterThan(.6);
  Object.assign(p.attrs,{passing:55,vision:55,longPassing:55,control:98,dribbling:96});
  expect(tendencies(p).dribbler).toBeGreaterThan(.7);
  Object.assign(p.attrs,{control:64,dribbling:60,heading:98,strength:96,finishing:96});
  expect(tendencies(p).target).toBeGreaterThan(.8);
  expect(tendencies(p).poacher).toBeGreaterThan(.8);
});

it("sends a third player into an open channel while respecting the offside line",()=>{
  const runner=player("one",8,-6), receiver=player("two",10,1), third=player("three",14,10);
  const rivals=[player("back",19,-3,70,"CB","away"),player("gk",50,0,70,"GK","away")];
  const team=[runner,receiver,third];
  const play=planCombination(runner,receiver,rivals,team)!;
  expect(play.third?.player.id).toBe(third.id);
  runner.giveAndGoTimer=2;
  const ball=Object.assign(new Ball(),{x:9,lastTouchSide:"home" as const});
  updateTeamAI([...team,...rivals],"home",ball,null,1/60,new Set([receiver.id]),{activeDelivery:true,combination:play});
  expect(third.desiredX).toBeGreaterThan(third.x);
  expect(third.desiredX).toBeLessThan(19);
  expect(Math.abs(third.desiredZ-play.channel)).toBeGreaterThan(7);
  third.x=21;
  expect(planCombination(runner,receiver,rivals,team)?.third).toBeUndefined();
});

it("keeps the first stride clear of a defender crossing the receiving lane",()=>{
  const receiver=player("receiver",0,0,94);
  const marker=player("marker",1.2,-2,70,"CB","away");
  marker.vz=4/readPlay(receiver).horizon;
  const open=scanReception(receiver,[],0);
  const guarded=scanReception(receiver,[marker],0);
  expect(guarded.x).toBeLessThan(open.x);
  expect(guarded.lead).toBeLessThan(open.lead);
});
