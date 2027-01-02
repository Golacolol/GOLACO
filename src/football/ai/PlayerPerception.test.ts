import { betterBoxPass } from "./BoxDecision";
import { receivingStep } from "../players/Footwork";
import { centralRelease, shoulderRelease, redirectReach, bylineTarget, flightContact, penetrationTarget, redirectChance } from "./ChanceCreation";
import { placedCurl, driveWindow, reboundFinish, finishHeight, finishChoice, shootingWindow } from "./Finishing";
import { boxCarry, breakaway, exposedFinish } from "./BoxCarry";
import { coordinateRuns, runTarget } from "./OffBallRuns";
import { settleContact } from "../players/PlayerMovement";
import { matchPlan, playStyleProfile } from "./PlayStyle";
import { centralCutback, deepReset, flankOutlet, wideCarry, wideRelease, crossingWindow, takeOn } from "./WingPlay";
import { diagonalAim, farSideOffer, switchOption } from "./SwitchPlay";
import { buildUpDelay, midfieldPocket, midfieldDwell, playmaker } from "./Midfield";
import { receiveStance } from "./ReceiveModel";
import { clearCutback, boxOutlet, boxMeeting, holdBoxSupport, secondWave, centralSupport, boxApproach, boxTargetScore, crossDelivery } from "./BoxMovement";
import { passingLaneQuality } from "./PassingAI";
import { aerialDeliveryVector, passKickVector } from "../ball/PassModel";
import { kickBall, shapeFlight, stepBall } from "../ball/BallPhysics";
import { clearanceContact, rescueWindow, shotBlock } from "../players/EmergencyDefence";
import { it, expect } from "vitest";
import { Player } from "../players/Player";
import { Ball } from "../ball/Ball";
import { BALL_RADIUS, HALF_LENGTH, HALF_WIDTH } from "../constants";
import { updateAttention } from "../players/OffBallMotion";
import { stepDribble } from "../ball/DribbleModel";
import { Partnerships, extraPass, combinationOutlet, combinationTarget, planCombination, RUN_WINDOW } from "./CombinationPlay";
import { reactionDelay, readPlay, scanReception, tendencies } from "./PlayerPerception";
import { updateTeamAI } from "./TeamAI";
import { interceptCandidate } from "./PassingAI";
import { looseBallRead } from "../players/LooseBallRead";
import { recoveryRun } from "./LooseBall";
import { assignCentreBacks, boxMarkTarget, markingStance, trackForward, observeRunner, pickUpRuns } from "./DefensiveAI";

function player(id:string,x:number,z:number,skill=70,slot="CM",side:"home"|"away"="home") {
  const p = new Player({id,name:id,displayName:id,shirtNumber:8,position:"CM",slot,side,overall:70,
    attrs:{pace:70,passing:70,longPassing:70,vision:skill,control:80,dribbling:70,shooting:60,
      finishing:65,shotPower:65,longShots:60,defending:65,strength:70,stamina:80,
      composure:skill,reactions:skill,defensiveAwareness:skill}});
  p.anchorX=p.x=x;
  p.anchorZ=p.z=z;
  return p;
}

it.each(["home","away"] as const)("drives through a clear lane before a %s midfielder is closed down",side=>{
  const dir=side==="home"?1:-1;
  const p=player("mid",dir*(HALF_LENGTH-25),0,90,"CM",side);
  Object.assign(p.attrs,{longShots:90,shotPower:86});
  p.facing=dir*Math.PI/2;
  const marker=player("marker",p.x+dir*2,4,70,"CB",side==="home"?"away":"home");
  expect(driveWindow(p,[],.65,.2)).toBe(true);
  expect(driveWindow(p,[],.2,.2)).toBe(false);
  marker.vz=-3;
  const choose=()=>driveWindow(p,[marker],.95,.23);
  expect(choose()).toBe(true);
  marker.z=.2;
  expect(choose()).toBe(false);
  marker.z=4;
  p.facing*=-1;
  expect(choose()).toBe(false);
  p.facing*=-1;
  p.attrs.longShots=38;
  expect(choose()).toBe(false);
});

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

it.each([-1,1])("covers a diagonal run earlier when the runner is visible, end %i",dir=>{
  const runner=player("runner",20*dir,2,75,"ST");
  const back=player("back",22*dir,2,90,"CB","away");
  back.attackSign=-dir;
  runner.vx=dir*5;
  runner.vz=3;
  const ball=new Ball();
  back.facing=dir*Math.PI/2;
  const blind=trackForward(back,runner,ball,22*dir);
  back.facing=-dir*Math.PI/2;
  const seen=trackForward(back,runner,ball,22*dir);
  expect(seen.x*dir).toBeGreaterThan(blind.x*dir);
  expect(seen.z).toBeGreaterThan(blind.z);
  runner.z=5;
  expect(markingStance(back,runner,ball).dirZ).toBeGreaterThan(0);
  runner.x=dir*26;
  expect(assignCentreBacks([back],[runner],22*dir,ball).size).toBe(0);
  expect(assignCentreBacks([back],[runner],22*dir,ball,{receiverId:runner.id}).size).toBe(1);
  expect(assignCentreBacks([back],[runner],22*dir,ball,{receiverId:runner.id,offside:new Set([runner.id])}).size).toBe(0);
});

it("stays with a winger through a brief check and releases the mark when the run dies",()=>{
  const carrier=player("passer",8,17), runner=player("wide",16,18,80,"RW");
  const marker=player("marker",19,17,86,"LB","away"), keeper=player("keeper",50,0,70,"GK","away");
  carrier.hasBall=true;
  const ball=Object.assign(new Ball(),{x:8,z:17,ownerId:carrier.id});
  const tick=()=>updateTeamAI([carrier,runner,marker,keeper],"away",ball,"home",1/60,new Set(),{autoClosers:false});
  runner.vx=6;
  tick();
  runner.vx=0;
  for(let i=0;i<12;i++) tick();
  expect(marker.trackedRunnerId).toBe(runner.id);
  for(let i=0;i<45;i++) tick();
  expect(marker.trackedRunnerId).toBeNull();
});

it("steps into a square pass only when able to arrive ahead of the receiver",()=>{
  const ball=Object.assign(new Ball(),{x:0,z:0,vz:12,y:.11});
  const receiver=player("target",0,12);
  const back=player("reader",2.15,6,96,"DM","away");
  const cut=()=>recoveryRun([back],ball,new Set(),null,1,0,1,{receiver,through:false});
  back.facing=Math.atan2(-2.15,-6);
  const seen=cut()!;
  expect(seen.player.id).toBe(back.id);
  back.facing+=Math.PI;
  expect(cut()!.z).toBeGreaterThan(seen.z);
  receiver.z=seen.z+1;

  expect(cut()).toBeNull();
  back.facing-=Math.PI;
  expect(cut()?.player.id).toBe(back.id);
  receiver.z=4;
  expect(cut()).toBeNull();
});

it("requires a reachable boot and ignores defenders already bypassed",()=>{
  const ball=Object.assign(new Ball(),{x:8,z:0,y:.12,vx:15});
  const late=player("late",2,0,99,"CB","away");
  const marker=player("marker",8,.81,95,"DM","away");
  marker.facing=Math.PI;
  expect(interceptCandidate(ball,[late,marker])?.id).toBe(marker.id);
  marker.facing=0;
  expect(interceptCandidate(ball,[marker])).toBeNull();
  marker.facing=Math.PI;
  marker.slideRecoverTimer=.12;
  expect(interceptCandidate(ball,[marker])).toBeNull();
  marker.slideRecoverTimer=0;
  const novice=player("novice",8,.81,26,"DM","away");
  novice.facing=Math.PI;
  expect(interceptCandidate(ball,[novice])).toBeNull();
  ball.y=1.6;
  expect(interceptCandidate(ball,[marker])).toBeNull();
});

it("switches attention from a marked runner to a pass arriving at the feet",()=>{
  const marker=player("marker",0,0,85,"CB","away");
  const runner=player("runner",3,0);
  const ball=Object.assign(new Ball(),{x:0,z:3});
  marker.trackedRunnerId=runner.id;
  marker.facing=0;
  const glance=()=>{
    marker.lookYaw=0;
    let peak=0;
    for(let i=0;i<60;i++) {
      updateAttention(marker,ball,null,[runner],false,i/60,1/60);
      peak=Math.max(peak,marker.lookYaw);
    }
    return peak;
  };
  expect(glance()).toBeGreaterThan(.15);
  ball.vz=-15;
  expect(glance()).toBeCloseTo(0);
});

it("rewards a set defender who reads the strike before extending a leg",()=>{
  const expert=player("expert",0,0,95), late=player("late",0,0,32);
  const hit=(p:Player)=>shotBlock(p,{x:.57,z:0},.3,0,-24,.2);
  expert.facing=late.facing=0;
  expect(hit(expert)?.extend).toBe(true);
  expect(hit(late)).toBeUndefined();
  expert.facing=Math.PI;
  expect(hit(expert)).toBeUndefined();
  expect(shotBlock(expert,{x:0,z:0},1,0,-28,.01)).toBeDefined();
});

it("makes a first-time clearance weaker when twisting or rushed",()=>{
  const p=player("expert",0,0,94), novice=player("late",0,0,32);
  p.facing=novice.facing=0;
  const b=new Ball();
  Object.assign(b,{x:.3,z:.4,vz:-16});
  const clear=(q:Player)=>clearanceContact(q,b,0,14,.8);
  const set=clear(p);
  expect(set.setup.right).toBe(true);
  expect(set.quality).toBeGreaterThan(clear(novice).quality);
  p.facing=Math.PI;
  expect(clear(p).quality).toBeLessThan(set.quality);
  expect(clear(p).setup.right).toBe(false);
  p.facing=0;
  b.vz=-3;
  expect(clear(p).quality).toBeGreaterThan(set.quality);
});

it("rejects a late lunge through the runner and rewards a clear side approach",()=>{
  const p=player("cover",0,-.7,95), carrier=player("forward",0,0);
  const b=new Ball();
  b.z=.6;
  p.facing=0;
  expect(rescueWindow(p,carrier,b)).toBe(0);
  p.x=-1.15;
  p.z=.6;
  p.facing=Math.PI/2;
  expect(rescueWindow(p,carrier,b)).toBeGreaterThan(.5);
  p.x=-.4;
  expect(rescueWindow(p,carrier,b)).toBe(0);
});

it.each(["home","away"] as const)("anticipates a visible parry without extra reach for %s",side=>{
  const dir=side==="home"?1:-1;
  const p=player("runner",39*dir,0,90,"ST",side);
  p.facing=dir*Math.PI/2;
  const b=Object.assign(new Ball(),{x:46*dir,z:0,vx:-8*dir,lastTouchSide:side==="home"?"away":"home"});
  const base=looseBallRead(p,b,0);
  const reach=looseBallRead(p,b,1).reach;
  b.parriedBy="keeper";
  expect(looseBallRead(p,b,0).delay).toBeLessThan(base.delay);
  expect(looseBallRead(p,b,1).reach).toBe(reach);
  p.facing*=-1;
  const blind=looseBallRead(p,b,0);
  b.parriedBy=null;
  expect(looseBallRead(p,b,0)).toEqual(blind);
});

it("reads the spill sooner when scanning and accelerates towards a reachable bounce",()=>{
  const sharp=player("sharp",0,0,96), slow=player("slow",0,0,34);
  const b=Object.assign(new Ball(),{x:0,z:3,y:1.8,vy:-2,vz:3});
  sharp.facing=slow.facing=0;
  const race=(team:Player[],age=0)=>recoveryRun(team,b,new Set(),null,1,0,1,undefined,age)!;
  expect(race([slow,sharp]).player.id).toBe(sharp.id);
  expect(race([sharp]).z).toBeGreaterThan(b.z);
  const delay=race([sharp]).delay;
  expect(delay).toBeLessThan(race([slow]).delay);
  sharp.facing=Math.PI;
  expect(race([sharp]).delay).toBeGreaterThan(delay);
  sharp.lookYaw=-Math.PI/2;
  expect(race([sharp]).delay).toBeLessThan(delay+.15);
  expect(race([sharp],.6).delay).toBe(0);
  sharp.facing=0;
  sharp.lookYaw=0;
  sharp.vz=-6;
  slow.vz=5;
  expect(race([sharp,slow],.5).player.id).toBe(slow.id);
});

it("times the burst to the winger's touch and holds the offside line",()=>{
  const wing=player("wing",40,15), runner=player("runner",35,0,95);
  runner.facing=0;
  wing.facing=Math.PI;
  const ready=boxApproach(runner,wing,"near",44,[]);
  expect(ready.burst).toBe(true);
  expect(ready.x).toBeLessThan(44);
  expect(boxApproach(runner,wing,"far",44,[]).z).toBeLessThan(0);
  expect(boxApproach(runner,wing,"late",44,[]).x).toBeLessThan(ready.x);
  const marker=player("marker",ready.x,ready.z-1);
  expect(boxApproach(runner,wing,"near",44,[marker]).z).toBeGreaterThan(ready.z);
  wing.facing=0;
  wing.firstTouchTimer=.32;
  runner.facing=Math.PI;
  expect(boxApproach(runner,wing,"near",44,[]).burst).toBe(false);
});

it("favours a runner who reads the cross and sees it coming",()=>{
  const wing=player("wing",40,15);
  const runner=player("expert",40,1,95), late=player("late",40,1,35);
  runner.facing=late.facing=0;
  const score=boxTargetScore(wing,runner,[],true).score;
  expect(score).toBeGreaterThan(boxTargetScore(wing,late,[],true).score);
  runner.facing=Math.PI;
  expect(boxTargetScore(wing,runner,[],true).score).toBeLessThan(score);
});

it.each([-1,1])("drops crosses onto a moving runner from wing %i",side=>{
  const wing=player("wing",40,16*side);
  const lift=[3.5,-5].map(z=>{
    const runner=player("runner",41,z*side,90);
    runner.vx=4;
    runner.desiredX=46;
    const {meet}=boxTargetScore(wing,runner,[],true);
    expect(meet.x).toBeGreaterThan(43);
    const kick=aerialDeliveryVector(wing.x,wing.z,.28,meet.x,meet.z,meet.time,1.9);
    const b=Object.assign(new Ball(),{x:wing.x,y:.28,z:wing.z});
    kickBall(b,kick.vx,kick.vz,kick.vy);
    shapeFlight(b,side*.9,wing.distTo(meet.x,meet.z));
    for(let i=0;i<Math.round(meet.time*60);i++) stepBall(b,1/60);
    expect(b.vy).toBeLessThan(0);
    expect(Math.abs(b.y-1.9)).toBeLessThan(.12);
    expect(Math.hypot(b.x-meet.x,b.z-meet.z)).toBeLessThan(.4);
    return kick.vy;
  });
  expect(lift[1]).toBeGreaterThan(lift[0]);
});

it("keeps the cutback low and anticipates a defender stepping across it",()=>{
  const wing=player("wing",45,16), runner=player("runner",41,0);
  const defender=player("back",40,8,85,"CB","away");
  const {meet}=boxTargetScore(wing,runner,[defender],false);
  const lane=()=>passingLaneQuality(wing,meet.x,meet.z,[defender],meet.time);
  expect(lane()).toBeGreaterThan(.61);
  defender.vx=5;
  expect(lane()).toBeLessThan(.61);
  expect(passKickVector(45,16,41,0,"short",false,true).vy).toBeLessThan(1.8);
});

it.each([-1,1])("peels outside the winger before sprinting through on flank %i",side=>{
  const back=player("back",5,16*side,90,"RB"), wing=player("wing",13,18*side,80,"RW");
  const opponents=[player("cb",31,0),player("gk",50,0)];
  back.facing=Math.PI/2;
  const play=planCombination(back,wing,opponents)!;
  expect(play.overlap).toBe(true);
  back.giveAndGoTimer=RUN_WINDOW;
  const start=combinationTarget(play,opponents,10);
  expect(start.z*side).toBeGreaterThan(16);
  expect(start.x).toBeLessThan(wing.x);
  back.z=play.channel;
  back.giveAndGoTimer=1.7;
  expect(combinationTarget(play,opponents,10).x).toBeGreaterThan(wing.x);
  back.facing=-Math.PI/2;
  back.energy.value=.5;
  expect(planCombination(back,wing,opponents)!.launchDelay).toBeGreaterThan(play.launchDelay);
  expect(planCombination(back,wing,[...opponents,player("marker",18,23*side)])).toBeNull();
});

it("only plays first time with open hips, a clean arrival and a clear moving lane",()=>{
  const a=player("a",0,0), b=player("b",0,10,95);
  const rivals=[player("cb",24,0),player("gk",50,0)];
  const play=planCombination(a,b,rivals)!;
  Object.assign(a,{giveAndGoTimer:2,x:6,vx:5});
  Object.assign(b,{hasBall:true,facing:2.5});
  play.cleanArrival=true;
  const outlet=(age=0)=>combinationOutlet(play,rivals,0,age,.15,true);
  expect(outlet()).toBe(a);
  b.facing=-.64;
  expect(outlet()).toBeUndefined();
  b.facing=2.5;
  Object.assign(b.attrs,{vision:45,passing:45,composure:45,control:45});
  expect(outlet()).toBeUndefined();
  expect(outlet(.6)).toBe(a);
  rivals.push(Object.assign(player("cover",6.6,5),{vx:-6}));
  expect(outlet(.6)).toBeUndefined();
});

it("uses the third runner when cover cuts off the one-two, then abandons an expired move",()=>{
  const a=player("passer",0,0), b=player("wall",0,10,90), c=player("third",6,17,88);
  const rivals=[player("cb",27,0),player("gk",50,0)];
  const play=planCombination(a,b,rivals,[a,b,c])!;
  expect(play.third?.player).toBe(c);
  Object.assign(a,{giveAndGoTimer:2,x:6,vx:5});
  Object.assign(b,{hasBall:true,facing:Math.PI/2});
  c.vx=4;
  rivals.push(player("cover",3.5,5));
  expect(combinationOutlet(play,rivals,0,.6,.12,true)).toBe(c);
  expect(combinationOutlet(play,rivals,0,1.6,.12,true)).toBeUndefined();
  c.stumble=.3;
  expect(combinationOutlet(play,rivals,0,.6,.12,true)).toBeUndefined();
});

it.each([1,-1])("finds an unmarked lane and holds it for several steps, direction %i",dir=>{
  const owner=player("cb",-10*dir,0,75,"CB");
  const p=player("mid",2*dir,0,92);
  owner.attackSign=p.attackSign=dir;
  const marker=player("screen",-4*dir,0,70,"ST","away");
  const us=[owner,p], them=[marker];
  const pocket=midfieldPocket(p,owner,p,us,them,16,.016)!;
  expect(Math.abs(pocket.z)).toBeGreaterThan(3);
  expect(passingLaneQuality(owner,pocket.x,pocket.z,them)).toBeGreaterThan(.6);
  p.pocket=pocket;
  marker.z=.3;
  expect(midfieldPocket(p,owner,p,us,them,16,.016)).toBe(pocket);
  expect(midfieldPocket(p,owner,p,us,them,0,.016)!.x*dir).toBeLessThan(0);
});

it("separates the holding and attacking midfielders in live team shape",()=>{
  const owner=player("carrier",0,0,70,"CB");
  owner.hasBall=true;
  owner.runScan=.2; // Test the supporting shape before the next channel run.
  const ball=new Ball();
  ball.ownerId=owner.id;
  const dm=player("dm",-8,5,80,"DM"), am=player("am",12,-4,80,"AM");
  const defence=[player("left",25,-10,70,"CB","away"),player("right",25,10,70,"CB","away")];
  updateTeamAI([owner,dm,am,...defence],"home",ball,"home",1/60,new Set());
  expect(dm.pocket?.x).toBeLessThan(0);
  expect(am.pocket?.x).toBeGreaterThan(5);
  expect(dm.desiredX).toBe(dm.pocket!.x);
  expect(am.desiredZ).toBe(am.pocket!.z);
  owner.runScan=0;
  updateTeamAI([owner,dm,am,...defence],"home",ball,"home",1/60,new Set());
  expect(am.supportRun?.kind).toBe("channel");
  expect(am.pocket).toBeUndefined();
});

it.each([-1,1])("opens the hips and takes the first stride away from shoulder %i",side=>{
  const mid=player("mid",0,0,95);
  const marker=player("marker",1.5,side*1.6,75,"DM","away");
  const b=new Ball();
  b.x=-3; b.vx=11;
  mid.reception=scanReception(mid,[marker],0,b);
  const aim={x:0,z:0,sprint:false,speedMul:1,accelMul:1};
  const stance=receiveStance(mid,b,aim,[marker])!;
  expect(stance.dirZ*side).toBeLessThan(0);
  expect(mid.reception.z*side).toBeLessThan(0);
  expect(stance.dirX).toBeLessThan(0);
  marker.z=-side*.9; marker.x=0;
  expect(receiveStance(mid,b,aim,[marker])!.dirZ*side).toBeGreaterThan(0);
});

it("releases an open runner earlier with vision and an open stance, preserving covered lanes",()=>{
  const expert=player("reader",0,0,95), novice=player("late",0,0,40);
  const runner=player("runner",14,0);
  runner.vx=5;
  expert.facing=novice.facing=Math.PI/2;
  const quick=midfieldDwell(expert,runner,[],2,0);
  expect(quick).toBeLessThan(midfieldDwell(novice,runner,[],2,0));
  expert.facing=-Math.PI/2;
  expect(midfieldDwell(expert,runner,[],2,0)).toBeGreaterThan(quick);
  expect(midfieldDwell(expert,runner,[player("block",7,0)],2,.8)).toBe(2);
  runner.vx=0; runner.x=0; runner.z=11;
  expect(midfieldDwell(expert,runner,[],2,.8)).toBeLessThan(midfieldDwell(expert,runner,[],2,0));
});

it.each([-1,1])("recognises the free flank and checks both ends of a diagonal, direction %i",dir=>{
  const p=player("director",0,10,95), q=player("wing",8*dir,-24,75,"LW");
  p.attackSign=q.attackSign=dir;
  p.attrs.longPassing=96;
  p.facing=Math.atan2(dir*8,-34);
  const them=[player("a",9*dir,12,70,"CM","away"),player("b",16*dir,9,70,"CB","away"),
    player("c",20*dir,7,70,"CB","away"),player("k",50*dir,0,70,"GK","away")];
  const choose=()=>switchOption(p,[p,q],them,[],.1,1.2);
  expect(choose()).toBe(q);
  expect(switchOption(p,[p,q],them,[q.id],0,1)).toBeUndefined();
  expect(switchOption(p,[p,q],them,[],.8,1)).toBeUndefined();
  p.facing+=Math.PI;
  expect(choose()).toBeUndefined();
  p.facing-=Math.PI;
  them.push(player("close",dir,7,60,"CM","away"));
  expect(choose()).toBeUndefined();
  them.pop();
  them.push(player("cover",q.x,q.z+1,60,"CB","away"));
  expect(choose()).toBeUndefined();
  them.pop();
  q.x=22*dir;
  expect(choose()).toBeUndefined();
  q.x=8*dir;
  Object.assign(p.attrs,{vision:35,longPassing:40});
  expect(choose()).toBeUndefined();
});

it("staggers the far full-back, keeps a runner onside and leads infield",()=>{
  const p=player("p",4,9), wide=player("wide",11,-21,90,"LW"), back=player("fb",-4,-17,70,"LB");
  const us=[p,wide,back];
  const high=farSideOffer(wide,p,us,15)!, low=farSideOffer(back,p,us,15)!;
  expect(high.x).toBeLessThan(15);
  expect(high.x).toBeGreaterThan(low.x);
  expect(high.z).toBeLessThan(low.z);
  wide.vx=5; wide.vz=-6; wide.z=-30;
  const aim=diagonalAim(p,wide);
  expect(aim.x).toBeGreaterThan(wide.x);
  expect(aim.z).toBeGreaterThan(-31);
});

it("distinguishes distributors, organisers and ball carriers with equal overall",()=>{
  const p=player("p",0,0,85), q=player("support",0,11);
  Object.assign(p.attrs,{vision:96,longPassing:97});
  expect(playmaker(p).distributor).toBeGreaterThan(.5);
  Object.assign(p.attrs,{passing:97,control:96,vision:70,longPassing:69});
  expect(playmaker(p).organiser).toBeGreaterThan(.5);
  const quick=midfieldDwell(p,q,[],1.6,0);
  Object.assign(p.attrs,{dribbling:99,agility:96,pace:91,passing:70});
  expect(playmaker(p).carrier).toBeGreaterThan(.5);
  expect(midfieldDwell(p,q,[],1.6,0)).toBeGreaterThan(quick);
});

it.each([1,-1])("reads the full-back's momentum and supporting cover on flank %i",side=>{
  const p=player("wing",28,side*21,94,"RW");
  p.facing=Math.PI/2;
  Object.assign(p.attrs,{pace:92,acceleration:92,dribbling:95,control:90,agility:90,crossing:88});
  const d=player("back",31,p.z,75,"LB","away");
  d.facing=-Math.PI/2;
  d.vz=-4*side;
  expect(takeOn(p,[d],.2,.7)?.outside).toBe(true);
  d.vz=4*side;
  expect(takeOn(p,[d],.2,.7)?.outside).toBe(false);
  const cover=player("cover",32,p.z-side*5,80,"CB","away");
  expect(takeOn(p,[d,cover],.2,.7)).toBeUndefined();
  p.facing=-Math.PI/2;
  expect(takeOn(p,[d],.2,.7)).toBeUndefined();
});

it("uses foot preference and individual ability when both routes are open",()=>{
  const p=player("wide",25,20,88,"RM");
  p.facing=Math.PI/2;
  Object.assign(p.attrs,{dribbling:90,control:90,pace:90,agility:90,finishing:90,crossing:90});
  const d=player("back",28,20,70,"LB","away");
  d.facing=-Math.PI/2;
  Object.assign(p,{preferredFoot:"R"});
  expect(takeOn(p,[d],.2,.9)?.outside).toBe(true);
  Object.assign(p,{preferredFoot:"L"});
  expect(takeOn(p,[d],.2,.9)?.outside).toBe(false);
  Object.assign(p.attrs,{dribbling:32,control:40,agility:38,pace:40,finishing:30});
  expect(takeOn(p,[d],.2,.9)).toBeUndefined();
});

it("aborts the delivery if a defender blocks the cross or the runner moves offside",()=>{
  const p=player("wide",35,22,90,"RW"), q=player("nine",42,1,80,"ST");
  const d=player("cover",45,12,70,"CB","away"), k=player("keeper",51,0,70,"GK","away");
  const choice=()=>crossingWindow(p,[p,q],[d,k],[]);
  expect(choice()).toBe(q);
  d.x=36; d.z=19;
  q.x=35;
  expect(choice()).toBeUndefined();
  q.x=42; d.z=12;
  expect(choice()).toBeUndefined();
});

it("requires a planted striker with a genuine shooting lane around cover",()=>{
  const p=player("forward",38,0,90,"ST");
  const k=player("keeper",51,2,80,"GK","away");
  const d=player("block",46,0,80,"CB","away");
  p.facing=Math.PI/2;
  expect(exposedFinish(p,[k,d],.6)).toBeLessThan(0);
  expect(exposedFinish(p,[k,d],.05)).toBeUndefined();
  d.x=39;
  expect(exposedFinish(p,[k,d],.6)).toBeUndefined();
  p.facing=-Math.PI/2;
  expect(exposedFinish(p,[k],.6)).toBeUndefined();
});

it.each([30,60,120])("reads a change of direction from the last visible stride at %i Hz",hz=>{
  const runner=player("wing",20,14,80,"RW");
  const ball=Object.assign(new Ball(),{x:10,z:14});
  function response(skill:number,blind=false){
    const back=player("back",22,14,skill,"LB","away");
    back.facing=-Math.PI/2;
    runner.vx=4; runner.vz=4;
    for(let i=0;i<hz;i++) observeRunner(back,runner,1/hz);
    if(blind) back.facing=Math.PI/2;
    runner.vz=-4;
    for(let i=0;i<hz/10;i++) observeRunner(back,runner,1/hz);
    const lateral=trackForward(back,runner,ball,22).z;
    const other=player("second",21,13,80,"ST");
    observeRunner(back,other,1/hz);
    expect(back.runnerMotion?.vz).toBe(0);
    expect(back.runnerMemory).toBe(0);
    observeRunner(back,undefined,1/hz);
    expect(back.runnerMotion).toBeUndefined();
    return lateral;
  }
  expect(response(94)).toBeLessThan(response(94,true));
  expect(response(94)).toBeLessThan(response(42));
});

it.each([-1,1])("spots a wide player starting to cut inside on flank %i",side=>{
  const runner=player("wing",18,17*side,85,"RW");
  runner.vx=1.6;runner.vz=-3*side;
  const ball=Object.assign(new Ball(),{x:11,z:10*side});
  const back=player("back",21,17*side,91,"LB","away");
  const check=()=>{
    const marks=new Map<Player,Player>();
    pickUpRuns(marks,[back],[runner],23,ball);
    return marks.get(back);
  };
  back.facing=Math.PI/2;
  expect(check()).toBeUndefined();
  back.facing=-Math.PI/2;
  expect(check()).toBe(runner);
  runner.vz=3*side;
  expect(check()).toBeUndefined();
  runner.vz=-3*side;
  back.getUpTimer=.2;
  expect(check()).toBeUndefined();
});

it("glances into a planned run before looking back for the delivery",()=>{
  const carrier=player("carrier",0,-5);
  const p=player("nine",10,0,88,"ST");
  p.facing=0;
  const ball=Object.assign(new Ball(),{x:0,z:-5});
  p.supportRun={kind:"channel",carrierId:carrier.id,x:19,z:6,remaining:2,delay:.25};
  updateAttention(p,ball,carrier,[],false,1,.1);
  expect(p.lookYaw).toBeGreaterThan(0);
  p.supportRun.delay=0;
  updateAttention(p,ball,carrier,[],false,1.2,.2);
  expect(p.lookYaw).toBeLessThan(0);
});

it("chases a loose ball until the whole ball crosses either touchline or end line", () => {
  for (const sign of [-1, 1]) {
    for (const axis of ["x", "z"] as const) {
      const limit = axis === "x" ? HALF_LENGTH : HALF_WIDTH;
      const ball = new Ball();
      const runner = player("recover", 10, 10);
      for (const over of [.07055, BALL_RADIUS, BALL_RADIUS + .001]) {
        ball[axis] = sign * (limit + over);
        const run = recoveryRun([runner], ball, new Set());
        if (over <= BALL_RADIUS) expect(run?.player).toBe(runner);
        else expect(run).toBeNull();
      }
    }
  }
});

it("reacts faster to a rebound coming into view than one running away",()=>{
  const p=player("forward",42,0,85,"ST");
  p.facing=0;
  const b=Object.assign(new Ball(),{x:42,z:1.5,vz:-5});
  const race=()=>recoveryRun([p],b,new Set(),null,1,0,1,undefined,0)!;
  const incoming=race();
  b.vz=5;
  expect(incoming.delay).toBeLessThan(race().delay);
  b.vz=-5;
  p.facing=Math.PI;
  expect(race().delay).toBeGreaterThan(incoming.delay+.1);
});

it("lets a moving runner beat a closer wrong-footed player to a stationary second ball",()=>{
  const late=player("late",43,0,36), moving=player("moving",40,0,94);
  late.facing=-Math.PI/2;
  late.vx=-4;
  moving.facing=Math.PI/2;
  moving.vx=6;
  const b=Object.assign(new Ball(),{x:45,z:0});
  const run=recoveryRun([late,moving],b,new Set(),null,1,0,1,undefined,0)!;
  expect(run.player).toBe(moving);
  expect(run.score).toBeLessThan(1);
});

it.each([-1,1])("chooses different flights for the same run and avoids driving through a defender on flank %i",side=>{
  const wing=player("wing",40,18*side,91,"RW"), runner=player("nine",42,3*side,90,"ST");
  wing.facing=side>0 ? Math.PI : 0;
  runner.vx=4;
  runner.desiredX=48;
  const back=player("back",42,11*side,85,"CB","away");
  const styles=(opponents:Player[],loft=false)=>Array.from({length:100},(_,i)=>
    crossDelivery(wing,runner,opponents,.15,i/100,loft).style);
  expect(new Set(styles([]))).toEqual(new Set(["driven","whipped","clipped","floated"]));
  expect(styles([back])).not.toContain("driven");
  expect(styles([],true)).not.toContain("driven");
  runner.z=-5*side;
  expect(styles([])).not.toContain("driven");
  const far=styles([]).filter(k=>k==="floated").length;
  runner.z=3*side;
  expect(styles([]).filter(k=>k==="floated").length).toBeLessThan(far);
});

it("changes the cross mix with hip angle, preferred foot and crossing ability",()=>{
  const wing=player("wing",39,18,85),runner=player("runner",42,3,88);
  const whipped=()=>Array.from({length:100},(_,i)=>crossDelivery(wing,runner,[],.2,i/100).style)
    .filter(k=>k==="whipped").length;
  Object.assign(wing,{preferredFoot:"L",facing:Math.PI});
  wing.attrs.crossing=96;
  const best=whipped();
  Object.assign(wing,{preferredFoot:"R"});
  expect(whipped()).toBeLessThan(best);
  Object.assign(wing,{preferredFoot:"L",facing:0});
  expect(whipped()).toBeLessThan(best);
  wing.facing=Math.PI;
  wing.attrs.crossing=35;
  expect(whipped()).toBeLessThan(best);
});

it("leads an alert late runner but checks the pass to a blind receiver",()=>{
  const wing=player("wing",48,14,88), late=player("late",38,0,92);
  late.vx=5;
  late.desiredX=44;
  late.facing=0;
  const open=boxTargetScore(wing,late,[],false);
  late.facing=Math.PI;
  const blind=boxTargetScore(wing,late,[],false);
  expect(open.meet.x).toBeGreaterThan(blind.meet.x+1);
  expect(open.score).toBeGreaterThan(blind.score);
});

it.each([30,60])("lands the three aerial styles at distinct heights and times at %i Hz",hz=>{
  const wing=player("wing",37,19,92), runner=player("runner",43,3,91);
  wing.facing=Math.PI;
  const flights=new Map<string,number>();
  for(let i=0;i<=99;i++) {
    const plan=crossDelivery(wing,runner,[],.12,i/100,true);
    if(flights.has(plan.style)) continue;
    const kick=aerialDeliveryVector(wing.x,wing.z,.28,plan.x,plan.z,plan.time,plan.height);
    const b=Object.assign(new Ball(),{x:wing.x,y:.28,z:wing.z});
    kickBall(b,kick.vx,kick.vz,kick.vy);
    shapeFlight(b,plan.spin,wing.distTo(plan.x,plan.z));
    for(let j=0;j<Math.round(plan.time*hz);j++) stepBall(b,1/hz);
    expect(b.vy).toBeLessThan(0);
    expect(Math.abs(b.y-plan.height)).toBeLessThan(.32);
    expect(Math.hypot(b.x-plan.x,b.z-plan.z)).toBeLessThan(.55);
    flights.set(plan.style,plan.time);
  }
  expect(flights.get("whipped")!).toBeLessThan(flights.get("clipped")!);
  expect(flights.get("clipped")!).toBeLessThan(flights.get("floated")!);
});

it("steps into a cutback earlier when balanced and facing the delivery",()=>{
  const runner=player("late",39,0,90,"CM");
  const b=Object.assign(new Ball(),{x:45,z:9,vx:-9,vz:-14});
  const back=player("marker",40,-1,96,"DM","away");
  back.facing=Math.atan2(6,9);
  const open=boxMarkTarget(back,runner,b,true);
  expect(open.z).toBeGreaterThan(boxMarkTarget(back,runner,b,false).z);
  back.facing+=Math.PI;
  const turned=boxMarkTarget(back,runner,b,true);
  expect(turned.z).toBeLessThan(open.z);
  back.facing-=Math.PI;
  back.attrs.defensiveAwareness=back.attrs.reactions=back.attrs.concentration=36;
  expect(boxMarkTarget(back,runner,b,true).ready).toBeLessThan(open.ready);
  b.vx=9;
  b.vz=14;
  expect(boxMarkTarget(back,runner,b,true)).toEqual(boxMarkTarget(back,runner,b,false));
});

it("reads a reachable descending cross before the bounce without sending a grounded or manual marker",()=>{
  const runner=player("nine",44,-4,80,"ST");
  const back=player("cb",44,3,95,"CB","away");
  back.facing=0;
  const b=Object.assign(new Ball(),{x:44,z:7,y:3.4,vy:-2,vz:-13});
  const read=(wide:boolean,skip=new Set<string>())=>recoveryRun([back],b,skip,null,1,0,1,{receiver:runner,through:false,wide});
  const contact=read(true)!;
  expect(contact.player).toBe(back);
  expect(contact.z).toBeGreaterThan(1);
  const ground=read(false)!;
  expect(contact.z).toBeGreaterThan(ground.z+.5);
  expect(contact.score).toBeLessThan(ground.score);
  expect(read(true,new Set([back.id]))).toBeNull();
  back.headerCooldown=.6;
  expect(read(true)!.z).toBeCloseTo(ground.z);
});

it.each([-1,1])("waits for the cutback lane to open on flank %i",flank=>{
  const wing=player("wing",46,14*flank,90,"RW"), late=player("late",39,0,88);
  wing.facing=Math.atan2(-7,-wing.z);
  const screen=player("screen",42.5,7*flank,85,"DM","away");
  const choose=(age:number)=>wideRelease(wing,[wing,late],[screen],[],age,.18,.4);
  // A screen closes the ground lane but leaves room to loft over it.
  expect(choose(1)?.type).toBe("cross");
  screen.z=26;
  expect(choose(.05)).toBeUndefined();
  expect(choose(1)).toEqual({target:late,type:"short"});
  late.fallTime=.4;
  expect(choose(1)).toBeUndefined();
});

it("changes midfield tempo with pressure, cover and the late score without altering the formation",()=>{
  const p=player("cm",-8,0,89),q=player("outlet",3,0,80);
  p.facing=Math.PI/2;
  const base=playStyleProfile("possession");
  const chasing=matchPlan(base,.94,-1), protecting=matchPlan(base,.94,1);
  const delay=(style=base,pressure=.1)=>buildUpDelay(p,q,[],2,pressure,style);
  expect(delay(chasing)).toBeLessThan(delay());
  expect(delay(protecting)).toBeGreaterThan(delay());
  expect(delay(base,.9)).toBeLessThan(delay());
  expect(chasing.standOffBias).toBeLessThan(protecting.standOffBias);
  expect(matchPlan(base,.25,-1)).toBe(base);
  expect(base).toEqual(playStyleProfile("possession"));
  expect(buildUpDelay(p,q,[player("block",0,0)],2,.45,base)).toBe(2);
  p.facing=-Math.PI/2;
  expect(delay()).toBe(2);
});

it("times a curved run tighter to the line with the ball in sight",()=>{
  const p=player("nine",28,3,92),carrier=player("cm",21,3,85);
  p.supportRun={kind:"beyond",x:32,z:3,remaining:1,carrierId:carrier.id};
  carrier.facing=Math.PI/2;
  p.facing=-Math.PI/2;
  const aware=runTarget(p,32,carrier);
  p.facing=Math.PI/2;
  expect(runTarget(p,32,carrier).x).toBeLessThan(aware.x);
  expect(aware.x).toBeLessThan(32);
});

it("releases an early wall pass for a sprinting runner only when open and technically ready",()=>{
  const a=player("runner",0,0),b=player("wall",0,7,95);
  const rivals=[player("cb",20,0),player("gk",50,0)];
  const play=planCombination(a,b,rivals)!;
  Object.assign(a,{giveAndGoTimer:2,x:2,vx:5});
  Object.assign(b,{hasBall:true,facing:Math.atan2(2,-7)});
  const outlet=()=>combinationOutlet(play,rivals,0,.5,.12,true);
  expect(outlet()).toBe(a);
  b.attrs.control=b.attrs.vision=b.attrs.passing=40;
  expect(outlet()).toBeUndefined();
});

it("recovers shoulder compression continuously across refresh rates",()=>{
  const settle=(balance:number,hz:number)=>{
    const p=player("mid",0,0);
    p.attrs.balance=balance;
    p.contactLean=.24;
    for(let f=0;f<hz/5;f++) settleContact(p,1/hz);
    return p.contactLean;
  };
  expect(settle(90,30)).toBeCloseTo(settle(90,60),6);
  expect(settle(90,60)).toBeLessThan(settle(38,60));
});

it("finds an overlapping full-back against a narrow block and checks the moving cover",()=>{
  const passer=player("mid",13,4,92), wide=player("full",25,20,83,"RB");
  passer.facing=Math.PI/2;
  const rivals=[player("a",23,-3),player("b",28,1),player("gk",49,0)];
  const outlet=()=>flankOutlet(passer,[passer,wide],rivals,[],.7);
  expect(outlet()).toBe(wide);
  rivals.push(player("screen",25,25));
  rivals[3].vz=-7;
  expect(outlet()).toBeUndefined();
});

it("learns a reciprocal run cue without transferring it to substitutes or the next fixture",()=>{
  const a=player("a",0,0), b=player("b",0,10), c=player("c",0,10);
  const rivals=[player("cb",24,0,80,"CB","away"),player("gk",50,0,80,"GK","away")];
  const links=new Partnerships();
  const initial=planCombination(a,b,rivals)!;
  links.complete(a,b);
  const cue=links.anticipation(b,a);
  expect(cue).toBeGreaterThan(0);
  expect(planCombination(a,b,rivals,[],cue)!.launchDelay).toBeLessThan(initial.launchDelay);
  links.complete(b,a);
  expect(links.anticipation(a,b)).toBeGreaterThan(cue);
  links.complete(a,rivals[0]);
  expect(links.anticipation(a,rivals[0])).toBe(0);
  expect(links.anticipation(a,c)).toBe(0);
  expect(new Partnerships().anticipation(a,b)).toBe(0);
});

it.each([-1,1])("checks for a late arrival from an acute angle on flank %i",side=>{
  const wing=player("wide",47,9*side,92,"RW"), runner=player("ten",40,0,95);
  wing.facing=Math.atan2(-7,-wing.z);
  const choose=()=>wideRelease(wing,[wing,runner],[],[],1,.2,.4);
  expect(choose()).toEqual({target:runner,type:"short"});
  wing.x=41;
  expect(choose()).toBeUndefined();
});

it("keeps a last attack alive with a shot but passes around a screen earlier",()=>{
  const p=player("eight",28,0,90), q=player("ten",36,7);
  p.facing=q.facing=Math.PI/2;
  const cover=player("cb",34,0,80,"CB","away");
  const rivals=[cover,player("back",42,-8,80,"CB","away"),player("gk",51,0,80,"GK","away")];
  const choose=(time:number)=>extraPass(p,[p,q],rivals,[],time,0);
  expect(choose(.65)).toBe(q);
  expect(choose(.98)).toBeUndefined();
  cover.z=-6;
  expect(choose(.65)).toBeUndefined();
  cover.z=0;
  q.x=44;
  expect(choose(.65)).toBeUndefined();
});

it.each(["home","away"] as const)("reads a moving keeper before a close %s finish",side=>{
  const sign=side==="home"?1:-1;
  const p=player("nine",sign*(HALF_LENGTH-7),0,95,"ST",side);
  const k=player("keeper",p.x+sign*4,0,80,"GK",side==="home"?"away":"home");
  Object.assign(p.attrs,{finishing:92,shotPower:94});
  p.facing=sign*Math.PI/2;
  const b=Object.assign(new Ball(),{x:p.x+.4*sign,z:0});
  const choose=()=>finishChoice(p,b,k,.1,1,.88);
  k.vz=-3;
  expect(choose()).toBe("place");
  k.vz=0;
  expect(choose()).toBe("drive");
  k.x=p.x+sign*1.7;
  expect(choose()).toBe("snap");
});

it.each(["home","away"] as const)("bends a %s placement with the inside of the available foot",side=>{
  const p=player("forward",0,0,94,"ST",side);
  const target=2.7*p.attackSign;
  Object.assign(p,{preferredFoot:"R"});
  const curl=placedCurl(p,true,target,15,.96,.12);
  expect(curl).toBeGreaterThan(0);
  expect(placedCurl(p,false,-target,15,.96,.12)).toBeLessThan(curl);
  expect(placedCurl(p,false,target,15,.96,.12)).toBe(0);
  expect(placedCurl(p,true,target,6,.96,.12)).toBe(0);
  expect(placedCurl(p,true,target,15,.96,.72)).toBe(0);
  expect(placedCurl(p,true,target,15,.45,.12)).toBe(0);
});

it("uses individual technique when both a placed finish and a drive are viable",()=>{
  const p=player("forward",HALF_LENGTH-12,0,94,"ST");
  const k=player("keeper",HALF_LENGTH-1,0,80,"GK","away");
  const b=Object.assign(new Ball(),{x:p.x+.4,z:0});
  p.facing=Math.PI/2;
  const choose=()=>finishChoice(p,b,k,.12,.9,.8);
  Object.assign(p.technique,{placement:.5,drive:-.3});
  expect(choose()).toBe("place");
  Object.assign(p.technique,{placement:-.2,drive:.5});
  expect(choose()).toBe("drive");
  expect(finishChoice(p,b,k,.9,.3,.8)).toBe("snap");
});

it("varies the finish with keeper movement, balance and technique",()=>{
  const p=player("nine",41,0,94,"ST"), k=player("keeper",49,0,80,"GK","away");
  const b=Object.assign(new Ball(),{x:41.4,z:0});
  Object.assign(p.attrs,{finishing:92,shotPower:75});
  const choose=(alignment=1)=>finishChoice(p,b,k,.1,alignment,.8);
  expect(choose()).toBe("place");
  expect(choose(.25)).toBe("snap");
  p.attrs.shotPower=90;
  expect(choose()).toBe("place");
  p.attrs.shotPower=95;
  expect(choose()).toBe("drive");
  k.vz=2;
  expect(choose()).toBe("place");
  k.diveTimer=.4;
  expect(choose()).toBe("lift");
});

it.each([-1,1])("checks the trailer into the free pocket on flank %i",side=>{
  const wing=player("wide",47,13*side), runner=player("ten",35,0,92);
  wing.facing=side>0 ? Math.PI : 0;
  runner.facing=side>0 ? 0 : Math.PI;
  const base=boxApproach(runner,wing,"late",44,[]);
  const screen=player("six",base.x,base.z,80,"DM","away");
  const cover=player("four",base.x,base.z+3*side,80,"CB","away");
  const checked=boxApproach(runner,wing,"late",44,[screen,cover]);
  expect((checked.z-base.z)*side).toBeLessThan(-2);
  expect(checked.x).toBeCloseTo(base.x);
});

it("needs more time to place a shot across the weaker foot",()=>{
  const p=player("nine",41,0,88,"ST"), k=player("keeper",49,0,80,"GK","away");
  Object.assign(p,{preferredFoot:"R",facing:Math.PI/2});
  Object.assign(p.attrs,{finishing:88,shotPower:75});
  const b=Object.assign(new Ball(),{x:41.4,z:-.46});
  const choose=(alignment:number)=>finishChoice(p,b,k,.1,alignment,.8);
  expect(choose(.75)).toBe("place");
  b.z=.46;
  expect(choose(.75)).toBe("normal");
  expect(choose(1)).toBe("place");
});

it.each([-1,1])("delivers early for a runner arriving during the flight on flank %i",side=>{
  const wing=player("wide",32,17*side,94,"RW"), nine=player("nine",32,1,92,"ST");
  const d=player("back",39,10*side,80,"CB","away"), k=player("keeper",51,0,80,"GK","away");
  wing.facing=Math.atan2(8,nine.z-wing.z);
  nine.vx=6;
  nine.desiredX=42;
  const choose=()=>wideRelease(wing,[wing,nine],[d,k],[],.45,.2,.65);
  expect(choose()?.type).toBe("cross");
  nine.vx=0;
  expect(choose()).toBeUndefined();
  nine.vx=6;
  d.x=33;
  d.z=14*side;
  expect(choose()).toBeUndefined();
});

it.each(["home","away"] as const)("holds width only while supported and clear for %s",side=>{
  const dir=side==="home"?1:-1;
  const wing=player("wide",21*dir,14*dir,80,"RW",side);
  const runner=player("runner",19*dir,0,80,"ST",side);
  const back=player("back",25*dir,8*dir,75,"LB",side==="home"?"away":"home");
  const carry=(age=.4)=>wideCarry(wing,[wing,runner],[back],age,.15);
  expect(carry()).toBeUndefined();
  runner.vx=4*dir;
  expect(carry()).toEqual({x:29*dir,z:15*dir});
  expect(carry(3)).toBeUndefined();
  back.vz=9*dir;
  expect(carry()).toBeUndefined();
});

it.each(["home","away"] as const)("takes a clear shooting window before recycling for %s",side=>{
  const dir=side==="home"?1:-1;
  const p=player("ten",31*dir,0,90,"AM",side);
  Object.assign(p.attrs,{longShots:90,shooting:90});
  p.facing=dir*Math.PI/2;
  const cover=player("back",39*dir,3,80,"CB",side==="home"?"away":"home");
  const choose=()=>shootingWindow(p,[cover],.6,.2);
  expect(choose()).toBe(true);
  cover.vz=-8;
  expect(choose()).toBe(false);
  cover.vz=0;
  p.facing=-dir*Math.PI/2;
  expect(choose()).toBe(false);
  p.facing=dir*Math.PI/2;
  p.attrs.longShots=30;
  expect(choose()).toBe(false);
});

it.each(["home","away"] as const)("releases an onside runner before the gap closes for %s",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const mid=player("mid",16*dir,0,92,"CM",side), nine=player("nine",28*dir,0,90,"ST",side);
  const back=player("cb",30*dir,3,83,"CB",other), keeper=player("gk",48*dir,0,85,"GK",other);
  mid.facing=nine.facing=dir*Math.PI/2;
  nine.vx=5*dir;
  const target=()=>penetrationTarget(mid,[mid,nine],[back,keeper],mid.x,.5,.2);
  expect(target()).toBe(nine);
  back.vz=-6;
  expect(target()).toBeUndefined();
  back.vz=0;
  back.x=27*dir;
  expect(target()).toBeUndefined();
});

it("tracks the curl to heading height without moving the live ball",()=>{
  const b=Object.assign(new Ball(),{x:38,z:13,y:3.6,vx:6,vz:-14,vy:1,spinY:.8});
  const runner=player("nine",42,2,86,"ST");
  const meet=flightContact(b,runner,1,.35)!;
  expect(b.x).toBe(38);
  const y=runner.height+.15*(runner.attrs.jumping??runner.attrs.strength)/100;
  for(let i=0;i<120 && b.y>y;i++) stepBall(b,1/120,1,.35);
  expect(Math.hypot(meet.x-b.x,meet.z-b.z)).toBeLessThan(.4);
});

it("refuses a blind or unreachable first-time finish",()=>{
  const nine=player("nine",43,0,85,"ST");
  const b=Object.assign(new Ball(),{x:43.3,z:.42,y:.2,vz:-12});
  nine.facing=Math.PI/2;
  expect(redirectChance(nine,b,[])).toBeDefined();
  b.z=1.38;
  expect(redirectChance(nine,b,[])).toBeUndefined();
  b.z=.42;
  nine.facing=-Math.PI/2;
  expect(redirectChance(nine,b,[])).toBeUndefined();
});

it.each(["home","away"] as const)("carries towards the byline only with support and room for %s",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const wing=player("wing",36*dir,16*dir,84,"RW",side);
  const nine=player("nine",33*dir,0,85,"ST",side), back=player("back",40*dir,8*dir,85,"LB",other);
  const carry=()=>bylineTarget(wing,[wing,nine],[back],.8,.2);
  expect(carry()).toBeUndefined();
  nine.vx=4*dir;
  expect(carry()).toEqual({x:44*dir,z:12.5*dir});
  back.z=15*dir;
  expect(carry()).toBeUndefined();
});

it("directs a cutback away from the keeper and holds off when cover closes every lane",()=>{
  const nine=player("nine",43,0,85,"ST");
  nine.facing=Math.PI/2;
  const b=Object.assign(new Ball(),{x:43.3,z:0,y:.2,vz:-12});
  const keeper=player("keeper",50,1.6,85,"GK","away");
  expect(redirectChance(nine,b,[keeper])).toBeLessThan(0);
  keeper.z=-1.6;
  expect(redirectChance(nine,b,[keeper])).toBeGreaterThan(0);
  const cover=player("cover",45,0,80,"CB","away");
  expect(redirectChance(nine,b,[keeper,cover])).toBeUndefined();
});

it.each(["home","away"] as const)("staggers central support while staying onside for %s",side=>{
  const dir=side==="home"?1:-1;
  const carrier=player("carrier",35*dir,0,90,"CM",side);
  const striker=player("nine",32*dir,4,90,"ST",side);
  const winger=player("wing",28*dir,-12,86,"LW",side);
  const lead=centralSupport(striker,carrier,1,false,45);
  const late=centralSupport(winger,carrier,-1,true,45);
  expect(lead.x*dir).toBeGreaterThan(late.x*dir);
  expect(late.x*dir).toBeGreaterThan(41);
  expect(late.x*dir).toBeLessThan(45);
  expect(lead.z*late.z).toBeLessThan(0);
  expect(lead.burst).toBe(true);
  striker.energy.value=.18;
  const checked=centralSupport(striker,carrier,1,false,39);
  expect(checked.x*dir).toBeLessThan(39);
  expect(checked.burst).toBe(false);
  carrier.x=26*dir;
  const checking=centralSupport(winger,carrier,-1,true,40);
  expect(checking.weight).toBeLessThan(late.weight);
  carrier.vx=6*dir;
  const driving=centralSupport(winger,carrier,-1,true,40);
  expect(driving.weight).toBeGreaterThan(checking.weight);
  expect(driving.x*dir).toBeGreaterThan(checking.x*dir);
  expect(driving.x*dir).toBeLessThan(40);
});

it.each(["home","away"] as const)("chooses a rising finish only with a covered angle and a clean plant for %s",side=>{
  const dir=side==="home"?1:-1;
  const p=player("nine",37*dir,2,92,"ST",side);
  Object.assign(p.attrs,{shooting:90,finishing:92,control:87});
  const k=player("keeper",45*dir,1,85,"GK",side==="home"?"away":"home");
  const b=Object.assign(new Ball(),{x:37.5*dir,z:2,y:.15});
  const choose=(pressure=.1,alignment=.96)=>finishHeight(p,b,k,.9,pressure,alignment);
  expect(choose()).toBeGreaterThan(.5);
  expect(choose(.7)).toBeUndefined();
  expect(choose(.1,.55)).toBeUndefined();
  k.z=-2;
  expect(choose()).toBeUndefined();
  k.z=1;
  k.x=51*dir;
  expect(choose()).toBeUndefined();
  k.x=45*dir;
  Object.assign(p.attrs,{finishing:42,composure:45,control:40,shooting:44});
  expect(choose()).toBeUndefined();
});

it.each([1,-1])("keeps a cutback option clear of a carrier drifting to flank %i",side=>{
  const p=player("runner",30,side*7,90,"ST");
  const carrier=player("carrier",36,side*5);
  const near=centralSupport(p,carrier,side,false,42);
  const far=centralSupport(p,carrier,-side,true,42);
  expect((near.z-carrier.z)*side).toBeGreaterThanOrEqual(3);
  expect(far.z*side).toBeLessThan(0);
  expect(near.x).toBeLessThan(42);
});

it("uses the contest radius for a first-time rebound and rejects a stretch beyond it",()=>{
  const p=player("runner",HALF_LENGTH-6,0,95,"ST");
  p.facing=Math.PI/2;
  const b=Object.assign(new Ball(),{x:p.x+redirectReach(p)-.005,z:0,y:.14,vx:-6,parriedBy:"gk"});
  const closing=reboundFinish(p,b,.4,0)!;
  b.vx=6;
  expect(closing.charge).toBeGreaterThan(reboundFinish(p,b,.4,0)!.charge);
  b.x+=.01;
  expect(reboundFinish(p,b,.4,0)).toBeUndefined();
});

it("clips beyond an advancing keeper more often than a keeper on the line",()=>{
  const wing=player("wing",39,16,90,"RW"), runner=player("runner",42,-4,88,"ST");
  const k=player("keeper",HALF_LENGTH,0,85,"GK","away");
  const mix=()=>Array.from({length:100},(_,i)=>crossDelivery(wing,runner,[k],.1,i/100).style);
  const line=mix();
  k.x-=6;
  const advanced=mix();
  expect(advanced.filter(s=>s==="clipped").length).toBeGreaterThan(line.filter(s=>s==="clipped").length);
  expect(advanced.filter(s=>s==="floated").length).toBeLessThan(line.filter(s=>s==="floated").length);
  expect(advanced).not.toContain("driven");
});

it.each([1,-1])("holds the goal-side shoulder until the cross descends from flank %i",flank=>{
  const runner=player("nine",44,0,85,"ST");
  const back=player("back",45,0,94,"CB","away");
  back.facing=flank>0?0:Math.PI;
  const b=Object.assign(new Ball(),{x:44,z:6*flank,y:4,vy:2,vz:-14*flank});
  const high=boxMarkTarget(back,runner,b,true);
  b.y=2;
  b.vy=-3;
  const low=boxMarkTarget(back,runner,b,true);
  expect(high.x).toBeGreaterThan(runner.x);
  expect(high.x).toBeGreaterThan(low.x);
  expect(high.z*flank).toBeLessThan(low.z*flank);
});

it("leads an attacking run without pulling a stationary target towards the keeper",()=>{
  const wing=player("wing",38,18,92,"RW"), nine=player("nine",38,3,91,"ST");
  wing.facing=Math.PI;
  nine.desiredX=38;
  const still=crossDelivery(wing,nine,[],0,.95,true);
  expect(still.x).toBe(nine.x);
  nine.vx=4;
  nine.desiredX=47;
  const lead=crossDelivery(wing,nine,[],0,.95,true);
  expect(lead.x).toBeGreaterThan(nine.x+4);
  expect(lead.x).toBeLessThanOrEqual(HALF_LENGTH-4.3);
});

it.each(["home","away"] as const)("releases an open %s midfielder between the lines before pressure arrives",side=>{
  const dir=side==="home"?1:-1;
  const owner=player("carrier",25*dir,0,91,"CM",side);
  const mid=player("support",30*dir,8,90,"AM",side);
  const marker=player("marker",27*dir,-3,80,"DM",side==="home"?"away":"home");
  const offer=midfieldPocket(mid,owner,mid,[owner,mid],[marker],34,.016)!;
  expect(offer.x*dir).toBeGreaterThan(25);
  expect(offer.x*dir).toBeLessThan(34);
  owner.facing=dir*Math.PI/2;
  mid.x=37*dir;
  const early=midfieldDwell(owner,mid,[marker],2,0);
  owner.facing=-dir*Math.PI/2;
  expect(early).toBeLessThan(midfieldDwell(owner,mid,[marker],2,0));
  marker.x=mid.x; marker.z=mid.z;
  expect(midfieldDwell(owner,mid,[marker],2,0)).toBe(2);
});

it.each(["home","away"] as const)("shapes a %s finish around a set keeper from the edge of the box",side=>{
  const dir=side==="home"?1:-1;
  const p=player("forward",dir*(HALF_LENGTH-18),0,90,"ST",side);
  const k=player("keeper",dir*(HALF_LENGTH-2),0,80,"GK",side==="home"?"away":"home");
  Object.assign(p,{preferredFoot:"R"});
  p.facing=dir*Math.PI/2;
  Object.assign(p.attrs,{finishing:80,shotPower:84});
  Object.assign(p.technique,{drive:0,placement:0});
  const b=Object.assign(new Ball(),{x:p.x+.4*dir,z:-.42*dir});
  const choose=()=>finishChoice(p,b,k,.12,.95,.86*dir);
  expect(choose()).toBe("place");
  k.z=2.4*dir;
  expect(choose()).toBe("drive");
  k.z=0;
  p.technique.drive=.5;
  expect(choose()).toBe("drive");
});

it.each([1,-1])("keeps the attacking midfielder ahead of a deep final-third carrier, direction %i",dir=>{
  const owner=player("wing",32*dir,10,85,"W");
  const ten=player("ten",39*dir,0,94,"AM");
  owner.attackSign=ten.attackSign=dir;
  const offer=midfieldPocket(ten,owner,ten,[owner,ten],[],42,.016)!;
  expect(offer.x*dir).toBeGreaterThan(HALF_LENGTH-16.5);
  const checked=midfieldPocket(ten,owner,ten,[owner,ten],[],36,.016)!;
  expect(checked.x*dir).toBeLessThan(36);
});

it.each([1,-1])("accelerates a trailing runner before a stationary carrier releases, direction %i",dir=>{
  const p=player("runner",18*dir,7,90,"ST");
  const carrier=player("carrier",25*dir,0,90);
  p.attackSign=carrier.attackSign=dir;
  const run=centralSupport(p,carrier,1,false,32);
  expect(run.burst).toBe(true);
  expect(run.x*dir).toBeLessThan(32);
  p.x=27*dir;
  expect(centralSupport(p,carrier,1,false,32).burst).toBe(false);
});

it.each([1,-1])("offers a ground cutback from the inside channel on flank %i",sign=>{
  const wing=player("wing",41,8.5*sign,90,"RW");
  const runner=player("runner",38,0,90,"AM");
  wing.facing=Math.atan2(-3,-wing.z);
  const screen=player("marker",39.5,14*sign,80,"CB","away");
  const choose=()=>wideRelease(wing,[wing,runner],[screen],[],1,.2,.5);
  expect(choose()).toEqual({target:runner,type:"short"});
  screen.z=wing.z/2;
  expect(choose()).toBeUndefined();
});

it.each(["home","away"] as const)("keeps the %s square option running behind a moving ball",side=>{
  const dir=side==="home"?1:-1;
  const p=player("runner",34*dir,-4,90,"ST",side);
  const carrier=player("wing",36*dir,3,90,"RW",side);
  p.vx=carrier.vx=6*dir;
  const run=centralSupport(p,carrier,-1,false,36.4);
  expect(run.burst).toBe(true);
  expect(run.x*dir).toBeLessThan(36.4);
  carrier.vx=0;
  expect(centralSupport(p,carrier,-1,false,36.4).burst).toBe(false);
});

it.each([-1,1])("reads the winger's movement before choosing a run on flank %i",sign=>{
  const wing=player("wing",21,20*sign,90,"RW");
  const back=player("back",17,19*sign,90,"RB");
  back.facing=Math.PI/2;
  const run=(vz:number)=>{
    back.supportRun=null;
    wing.runScan=0;
    wing.vz=vz;
    coordinateRuns([wing,back],[],wing,new Set(),39,1/60);
    return (back as Player).supportRun?.kind;
  };
  expect(run(-5*sign)).toBe("overlap");
  expect(run(5*sign)).toBe("underlap");
});

it.each(["home","away"] as const)("releases a sprinting %s runner before the line closes",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const mid=player("mid",19*dir,0,90,"CM",side), nine=player("nine",29*dir,0,90,"ST",side);
  const back=player("back",30*dir,4,80,"CB",other), keeper=player("keeper",49*dir,0,80,"GK",other);
  mid.facing=nine.facing=dir*Math.PI/2;
  const release=()=>penetrationTarget(mid,[mid,nine],[back,keeper],mid.x,.11,.2);
  nine.vx=3*dir;
  expect(release()).toBeUndefined();
  nine.vx=6*dir;
  expect(release()).toBe(nine);
  back.x=28*dir;
  expect(release()).toBeUndefined();
});

it("waits for support at 29 metres unless closed down",()=>{
  const p=player("mid",HALF_LENGTH-29,0,90);
  Object.assign(p.attrs,{longShots:90,shotPower:86});
  p.facing=Math.PI/2;
  expect(driveWindow(p,[],.8,.2)).toBe(false);
  expect(driveWindow(p,[],1.6,.2)).toBe(true);
  const marker=player("marker",p.x+3,4,80,"CB","away");
  marker.vz=-4;
  expect(driveWindow(p,[marker],.8,.2)).toBe(true);
});

it.each(["home","away"] as const)("anticipates a keeper charging at a %s forward",side=>{
  const dir=side==="home"?1:-1;
  const p=player("nine",dir*(HALF_LENGTH-13),0,90,"ST",side);
  const k=player("keeper",p.x+dir*8.5,0,85,"GK",side==="home"?"away":"home");
  p.vx=5*dir;
  expect(breakaway(p,[k],1)?.carry).toBe(true);
  k.vx=-6*dir;
  expect(breakaway(p,[k],1)?.carry).toBe(false);
  k.x=p.x+dir*6;
  expect(breakaway(p,[k],1)?.committed).toBe(true);
});

it("passes up a clear long shot for a central runner with room to shoot",()=>{
  const mid=player("eight",27,0,90), runner=player("ten",38,4,90,"AM");
  const opponents=[player("cb",42,-8,85,"CB","away"),player("keeper",50,0,85,"GK","away")];
  mid.facing=runner.facing=Math.PI/2;
  const choose=()=>extraPass(mid,[mid,runner],opponents,[],.7,0);
  expect(choose()).toBeUndefined();
  runner.vx=4;
  expect(choose()).toBe(runner);
  opponents[0].x=37;
  expect(choose()).toBeUndefined();
});

it.each([-1,1])("uses the closest cutback runner ahead of the distant winger on flank %i",side=>{
  const mid=player("eight",27,-4*side,90), wing=player("wing",24,-27*side,80,"LW");
  const carrier=player("carrier",32,0,90,"AM"), nine=player("nine",34,5*side,90,"ST");
  const cb=player("back",43,-9,80,"CB","away"), k=player("keeper",51,0,80,"GK","away");
  carrier.hasBall=true;
  const b=Object.assign(new Ball(),{x:32,z:0,ownerId:carrier.id});
  updateTeamAI([mid,wing,carrier,nine,cb,k],"home",b,"home",1/60,new Set([carrier.id]));
  expect(mid.desiredX).toBeGreaterThan(36);
  expect(mid.desiredZ*side).toBeLessThan(0);
  expect(nine.desiredZ*side).toBeGreaterThan(0);
});

it("continues a forward drive only when the next touch stays clear",()=>{
  const p=player("forward",HALF_LENGTH-27,0,90,"ST");
  expect(boxCarry(p,[],1)).toBeNull();
  p.vx=5;
  expect(boxCarry(p,[],1)?.x).toBeGreaterThan(p.x+4);
  const marker=player("marker",p.x+1,0,85,"CB","away");
  expect(boxCarry(p,[marker],1)).toBeNull();
});

it.each(["home","away"] as const)("leads a %s runner between the centre backs despite a deeper full-back",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const mid=player("mid",23*dir,2,90,"CM",side), nine=player("nine",33*dir,1,88,"ST",side);
  const cover=player("cover",41*dir,15,80,"RB",other), keeper=player("keeper",50*dir,0,80,"GK",other);
  mid.facing=nine.facing=dir*Math.PI/2;
  nine.vx=6*dir;
  const release=()=>centralRelease(mid,[mid,nine],[cover,keeper],mid.x,.6,.2);
  const ball=release()!;
  expect(ball.runner).toBe(nine);
  expect(ball.x*dir).toBeGreaterThan(36);
  expect(ball.x*dir).toBeLessThan(cover.x*dir);
  expect(Math.abs(ball.z)).toBeLessThan(7);
  cover.x=31*dir;
  expect(release()).toBeUndefined();
  cover.x=41*dir;
  keeper.x=ball.x+2*dir;
  expect(release()).toBeUndefined();
  keeper.x=50*dir;
  const screen=player("screen",28*dir,1.5,80,"CB",other);
  expect(centralRelease(mid,[mid,nine],[screen,cover,keeper],mid.x,.6,.2)).toBeUndefined();
  nine.vx=0;
  expect(release()).toBeUndefined();
});

it.each(["home","away"] as const)("weights a diagonal for a level %s runner but rejects a ball straight into feet",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const mid=player("mid",34*dir,11,88,"RW",side), nine=player("nine",34*dir,1,88,"ST",side);
  const cover=player("cover",37*dir,-9,80,"RB",other), keeper=player("keeper",50*dir,0,80,"GK",other);
  mid.facing=Math.atan2(5*dir,-10);
  nine.facing=dir*Math.PI/2;
  nine.vx=6*dir;
  const release=()=>centralRelease(mid,[mid,nine],[cover,keeper],mid.x,.6,.2);
  const aim=release()!;
  expect(aim.runner).toBe(nine);
  expect(aim.x*dir).toBeGreaterThan(37);
  expect(Math.abs(aim.z)).toBeLessThan(7);
  mid.z=2;
  expect(release()).toBeUndefined();
});

it.each(["home","away"] as const)("avoids a long %s reset near goal but preserves a short square ball and pull-back",side=>{
  const dir=side==="home"?1:-1;
  const p=player("wing",46*dir,10,85,"RW",side);
  expect(deepReset(p,{x:30*dir,z:-8})).toBe(true);
  expect(deepReset(p,{x:39*dir,z:1})).toBe(false);
  expect(deepReset(p,{x:46*dir,z:-3})).toBe(false);
});

it.each(["home","away"] as const)("leads a trailing %s runner only when gaining on the carrier",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const wing=player("wing",36*dir,13,87,"RW",side), runner=player("mid",33.5*dir,1,88,"CM",side);
  const cover=player("cover",34*dir,-9,80,"LB",other), k=player("keeper",50*dir,0,80,"GK",other);
  wing.facing=Math.atan2(5*dir,-12);
  runner.facing=dir*Math.PI/2;
  runner.vx=6*dir;
  const release=()=>centralRelease(wing,[wing,runner],[cover,k],wing.x,.7,.2);
  expect(release()?.runner).toBe(runner);
  expect(release()!.x*dir).toBeGreaterThan(39);
  wing.vx=6*dir;
  expect(release()).toBeUndefined();
});

it.each(["home","away"] as const)("spots a central %s cutback but respects a closing keeper and screen",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("wing",46*dir,12*dir,90,"RW",side), q=player("ten",41*dir,0,86,"AM",side);
  const k=player("keeper",51*dir,0,80,"GK",other), cb=player("cover",43.5*dir,6*dir,80,"CB",other);
  p.facing=Math.atan2(-5*dir,-12*dir);
  const pass=()=>centralCutback(p,[p,q],[k],[],.6,.2);
  expect(pass()).toBe(q);
  expect(centralCutback(p,[p,q],[k],[q.id],.6,.2)).toBeUndefined();
  expect(centralCutback(p,[p,q],[k,cb],[],.6,.2)).toBeUndefined();
  k.x=cb.x; k.z=cb.z;
  expect(pass()).toBeUndefined();
  k.x=51*dir;
  q.x=34*dir;
  expect(pass()).toBeUndefined();
});

it.each(["home","away"] as const)("sends one fresh %s midfielder to a free pocket behind the carrier",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("wing",44*dir,11*dir,90,"RW",side), q=player("eight",33*dir,0,86,"CM",side);
  const cb=player("marker",40*dir,0,80,"CB",other), cf=player("nine",41*dir,3*dir,80,"ST",side);
  const wave=()=>secondWave(p,[q],[p,q,cf],[cb],44);
  expect(wave()?.runner).toBe(q);
  expect(wave()!.x*dir).toBeGreaterThan(36);
  expect(wave()!.x*dir).toBeLessThan(44);
  expect(wave()!.z*dir).toBe(-3);
  q.giveAndGoTimer=.5;
  expect(wave()).toBeUndefined();
  q.giveAndGoTimer=0;
  q.energy.value=.2;
  expect(wave()).toBeUndefined();
});

it.each(["home","away"] as const)("times the %s run at box entry and finds the trailer on the move",side=>{
  const d=side==="home"?1:-1;
  const p=player("wing",36*d,11*d,90,"RW",side), q=player("eight",32*d,0,86,"CM",side);
  p.vx=6*d;
  q.vx=5*d;
  const nine=player("nine",40*d,2*d,85,"ST",side);
  const layered=secondWave(p,[q],[p,q,nine],[],42);
  expect(layered?.runner).toBe(q);
  expect(nine.distTo(layered!.x,layered!.z)).toBeGreaterThanOrEqual(3.4);
  q.vx=0;
  expect(secondWave(p,[q],[p,q,nine],[],42)).toBeUndefined();
  q.vx=5*d;
  nine.x=38*d;
  nine.z=0;
  expect(secondWave(p,[q],[p,q,nine],[],42)).toBeUndefined();
  expect(secondWave(p,[q],[p,q],[],36)).toBeUndefined();
  const wave=secondWave(p,[q],[p,q],[],39);
  expect(wave?.runner).toBe(q);
  expect(wave!.x*d).toBeLessThanOrEqual(38);
  p.z=0;
  q.x=26*d;
  expect(secondWave(p,[q],[p,q],[],39)).toBeUndefined();
  q.x=32*d;
  const lateral=secondWave(p,[q],[p,q],[],39);
  expect(Math.abs(lateral!.z)).toBe(5);
  p.z=11*d;
  p.x=39*d;
  p.facing=Math.atan2(d,0);
  q.x=36.8*d;
  expect(centralCutback(p,[p,q],[],[],.5,.1)).toBe(q);
  expect(centralCutback(p,[p,q],[],[],.5,.95)).toBeUndefined();
});

it.each(["home","away"] as const)("keeps a %s trailer available without crowding the carrier or crossing the line",side=>{
  const d=side==="home"?1:-1;
  const p=player("wing",42*d,10*d,85,"RW",side);
  const q=player("eight",36.2*d,1*d,83,"CM",side);
  const hold=()=>holdBoxSupport(q,p,40,[p,q],[]);
  const target=hold()!;
  expect(target.x*d).toBeGreaterThan(36);
  expect(target.x*d).toBeLessThan(40);
  expect(p.distTo(target.x,target.z)).toBeGreaterThanOrEqual(4);
  const marker=player("marker",target.x,target.z,80,"CB",side==="home"?"away":"home");
  expect(holdBoxSupport(q,p,40,[p,q],[marker])).toBeUndefined();
  expect(holdBoxSupport(q,p,36,[p,q],[])).toBeUndefined();
  p.x=31*d;
  expect(hold()).toBeUndefined();
});

it.each(["home","away"] as const)("brings the %s trailer towards the spot while preserving the offside margin",side=>{
  const d=side==="home"?1:-1;
  const wing=player("wing",40*d,14*d,90,"RW",side);
  const runner=player("ten",36*d,0,90,"AM",side);
  wing.facing=d>0 ? Math.PI : 0;
  runner.facing=d>0 ? 0 : Math.PI;
  const early=boxApproach(runner,wing,"late",48,[]);
  wing.x=49*d;
  const late=boxApproach(runner,wing,"late",48,[]);
  expect((late.x-early.x)*d).toBeGreaterThan(.5);
  expect(late.x*d).toBeLessThan(boxApproach(runner,wing,"near",48,[]).x*d);
  expect(boxApproach(runner,wing,"late",40,[]).x*d).toBeLessThan(40);
});

it.each([-1,1])("leads an inward cutback by at most one stride on flank %i",flank=>{
  const wing=player("wing",46,14*flank), runner=player("ten",40,6*flank);
  runner.vz=-flank;
  runner.desiredZ=5*flank;
  const inside=boxMeeting(wing,runner,false,.6);
  const loft=boxMeeting(wing,runner,true,.6);
  // Isolate the extra lead from the normal velocity projection.
  runner.vz=0;
  const checking=boxMeeting(wing,runner,false,1);
  expect(Math.abs(checking.z-runner.z)).toBeGreaterThan(0);
  expect(Math.abs(checking.z-runner.z)).toBeLessThanOrEqual(.85+1e-9);
  runner.vz=-flank;
  runner.desiredZ=7*flank;
  const outside=boxMeeting(wing,runner,false,.6);
  expect((outside.z-inside.z)*flank).toBeGreaterThan(0);
  expect(Math.abs(inside.z)).toBeGreaterThanOrEqual(4);
  expect(Math.abs(inside.z-loft.z)).toBeLessThan(.85);
  runner.vz=0;
  expect(boxMeeting(wing,runner,false,.6).z).toBe(runner.z);
});

it.each(["home","away"] as const)("brings the %s far full-back inside while the near back covers the winger",side=>{
  const dir=side==="home"?-1:1;
  const near=player("near",dir*27,22,85,"RB",side);
  const far=player("far",dir*27,-22,85,"LB",side);
  const winger=player("wing",dir*39,24,85,"RW",side==="home"?"away":"home");
  winger.hasBall=true;
  const b=new Ball();
  b.reset(winger.x,winger.z);
  const update=()=>updateTeamAI([near,far,winger],side,b,winger.side,1/60,new Set(),{autoClosers:false});
  update();
  expect(far.desiredZ).toBeGreaterThan(-12);
  expect(near.desiredZ).toBeGreaterThan(17);
  expect(far.desiredX*dir).toBeGreaterThan(36);
  expect(far.vz).toBeGreaterThan(0);
  b.z=winger.z=-24;
  update();
  expect(near.desiredZ).toBeLessThan(12);
  expect(far.desiredZ).toBeLessThan(-17);
});

it("offers one short passing angle under pressure without cancelling a forward run",()=>{
  const owner=player("owner",6,0), mid=player("mid",-2,-10), nine=player("nine",16,0,80,"ST");
  const marker=player("marker",7,1,80,"CB","away");
  owner.hasBall=true;
  owner.firstTouchTimer=.2;
  owner.receiveStep={...receivingStep(owner,{x:6,z:.25,vx:0,vz:-9},.7),duration:.2};
  nine.supportRun={kind:"channel",x:25,z:7,carrierId:owner.id,remaining:1.6};
  const team=[owner,mid,nine];
  coordinateRuns(team,[marker],owner,new Set(),32,1/60);
  expect(mid.supportRun).toMatchObject({kind:"check",x:2,z:-6});
  expect(nine.supportRun?.kind).toBe("channel");
  coordinateRuns(team,[marker],null,new Set(),32,1/60);
  expect(mid.supportRun).toBeNull();
});

it.each(["home","away"] as const)("waits for a settled forward-facing %s carrier before an early channel run",side=>{
  const dir=side==="home"?1:-1;
  const carrier=player("carrier",-15*dir,0,84,"DM",side);
  const runner=player("runner",-2*dir,4,86,"AM",side);
  const marker=player("marker",-14*dir,0,70,"ST",side==="home"?"away":"home");
  runner.facing=dir*Math.PI/2;
  carrier.hasBall=true;
  const scan=(opponents:Player[])=>{
    carrier.runScan=0;
    coordinateRuns([carrier,runner],opponents,carrier,new Set(),25,1/60);
    return runner.supportRun?.kind;
  };
  carrier.facing=-dir*Math.PI/2;
  expect(scan([])).toBeUndefined();
  carrier.facing=dir*Math.PI/2;
  carrier.firstTouchTimer=.12;
  expect(scan([])).toBeUndefined();
  carrier.firstTouchTimer=0;
  expect(scan([marker])).toBeUndefined();
  expect(scan([])).toBe("channel");
});

it.each(["home","away"] as const)("shows for a %s cutback on the open side of a recovering defender",side=>{
  const d=side==="home"?1:-1;
  const wing=player("wing",47*d,5*d,90,"RW",side);
  const mid=player("eight",34*d,0,86,"CM",side);
  const cb=player("cover",42.5*d,d,80,"CB",side==="home"?"away":"home");
  cb.vx=5*d;
  const wave=secondWave(wing,[mid],[wing,mid],[cb],48)!;
  expect(wave.runner).toBe(mid);
  expect(passingLaneQuality(wing,wave.x,-3*d,[cb],.45)).toBeLessThan(.1);
  expect(passingLaneQuality(wing,wave.x,wave.z,[cb],.45)).toBeGreaterThan(.8);
  expect(wave.z*d).toBe(3);
  cb.sentOff=true;
  expect(secondWave(wing,[mid],[wing,mid],[cb],48)?.z).toBe(0);
});

it.each([-1,1])("bends a marked channel run once without resetting its clock, side %i",side=>{
  const owner=player("owner",0,0), runner=player("nine",10,side*6,88,"ST");
  const defender=player("cover",20,side*6,80,"CB","away");
  runner.supportRun={kind:"channel",carrierId:owner.id,x:20,z:side*6,remaining:1.4,scanIn:.3};
  const run=runner.supportRun;
  coordinateRuns([owner,runner],[defender],owner,new Set(),26,.05);
  expect(runner.supportRun).toBe(run);
  expect(run.adjusted).toBe(true);
  expect(Math.abs(run.z-side*6)).toBeGreaterThan(2);
  expect(run.remaining).toBeCloseTo(1.35);
  defender.z=run.z;
  owner.runScan=1;
  coordinateRuns([owner,runner],[defender],owner,new Set(),26,.05);
  expect(runner.supportRun).toBeNull();
});

it.each([1,-1])("moves off a screen for a square ball without overtaking the carrier at end %i",dir=>{
  const carrier=player("carrier",36*dir,0,90);
  const runner=player("runner",32*dir,5,90,"ST");
  carrier.attackSign=runner.attackSign=dir;
  carrier.vx=6*dir;
  const free=centralSupport(runner,carrier,1,false,36);
  const screen=player("screen",free.x+.12*dir,free.z*.76,80,"CB","away");
  const checked=centralSupport(runner,carrier,1,false,36,[screen]);
  expect(checked.x*dir).toBeLessThan(36);
  expect(checked.x*dir).toBeLessThan(free.x*dir-1);
  expect(passingLaneQuality(carrier,checked.x,checked.z,[screen])).toBeGreaterThan(
    passingLaneQuality(carrier,free.x,free.z,[screen]));
});

it.each([1,-1])("sends the first runner early on a break and staggers the trailer at end %i",dir=>{
  const carrier=player("carrier",17*dir,2,90);
  const forward=player("runner",14*dir,5,90,"ST");
  carrier.attackSign=forward.attackSign=dir;
  carrier.vx=6*dir;
  const lead=centralSupport(forward,carrier,1,false,28);
  const late=centralSupport(forward,carrier,-1,true,28);
  expect(lead.burst).toBe(true);
  expect(lead.weight).toBeGreaterThan(late.weight);
  expect(lead.x*dir).toBeLessThan(28);
  carrier.vx=-6*dir;
  expect(centralSupport(forward,carrier,1,false,28).burst).toBe(false);
});

it.each([1,-1])("checks the square option before reaching the box at end %i",dir=>{
  const carrier=player("carrier",32*dir,0,90);
  const runner=player("runner",27*dir,6,90,"CM");
  carrier.attackSign=runner.attackSign=dir;
  carrier.vx=6*dir;
  const marker=player("screen",35*dir,6,80,"CB","away");
  const support=centralSupport(runner,carrier,1,true,42,[marker]);
  expect(support.x*dir).toBeLessThan(36);
  expect(support.x*dir).toBeGreaterThan(32);
  expect(support.z).toBeGreaterThan(3);
  expect(marker.distTo(support.x,support.z)).toBeGreaterThan(1.8);
  expect(passingLaneQuality(carrier,support.x,support.z,[marker])).toBeGreaterThan(.7);
  expect(support.burst).toBe(true);
});

it.each([1,-1])("checks short when the defence screens the first runner on a break (%i)",dir=>{
  const carrier=player("carrier",33*dir,0,90);
  const runner=player("nine",28*dir,6,90,"ST");
  carrier.attackSign=runner.attackSign=dir;
  carrier.vx=6*dir;
  const screen=[4,7,10].map(z=>player("back"+z,36*dir,z,80,"CB","away"));
  const offer=centralSupport(runner,carrier,1,false,43,screen);
  expect(offer.x*dir).toBeLessThan(34);
  expect(offer.x*dir).toBeGreaterThan(32);
  expect(offer.z).toBeGreaterThan(3);
  expect(offer.burst).toBe(true);
  expect(passingLaneQuality(carrier,offer.x,offer.z,screen)).toBeGreaterThan(.7);
});

it.each([[1,1],[1,-1],[-1,1],[-1,-1]])("checks into a clear square lane at end %i flank %i",(dir,side)=>{
  const carrier=player("carrier",35*dir,0,90,"ST");
  const eight=player("eight",31*dir,7*side,87);
  const screen=player("screen",33*dir,3.5*side,80,"CB","away");
  carrier.attackSign=eight.attackSign=dir;
  carrier.vx=eight.vx=6*dir;
  const rivals=[screen];
  expect(passingLaneQuality(carrier,eight.x,eight.z,rivals)).toBeLessThan(.1);
  const outlet=boxOutlet(carrier,[eight],[carrier,eight],rivals,39)!;
  expect(outlet.runner).toBe(eight);
  expect(outlet.x*dir).toBeLessThan(39);
  expect(outlet.z*side).toBeGreaterThan(3);
  expect(passingLaneQuality(carrier,outlet.x,outlet.z,rivals)).toBeGreaterThan(.6);
  eight.x=34*dir;
  eight.z=4*side;
  const level=boxOutlet(carrier,[eight],[carrier,eight],[],39)!;
  expect(level.z).toBe(eight.z);
  expect(level.x*dir).toBeGreaterThan(eight.x*dir);
  expect(level.x*dir).toBeLessThan(39);
  eight.vx=0;
  expect(boxOutlet(carrier,[eight],[carrier,eight],[],39)).toBeUndefined();
});

it.each([[1,1],[1,-1],[-1,1],[-1,-1]])("offers a playable cutback behind a wide carrier at end %i flank %i",(dir,side)=>{
  const carrier=player("carrier",44*dir,11*side,90,"RW");
  const mid=player("eight",36*dir,2*side,88);
  const near=player("near",45*dir,4*side,80,"ST");
  const screen=player("screen",40*dir,6.5*side,82,"CB","away");
  carrier.attackSign=mid.attackSign=dir;
  carrier.vx=5*dir;
  const offer=boxOutlet(carrier,[mid],[carrier,mid,near],[screen],44)!;
  expect(offer.x*dir).toBeGreaterThan(36);
  expect(offer.x*dir).toBeLessThan(42);
  expect(Math.abs(offer.z)).toBeLessThan(7);
  expect(near.distTo(offer.x,offer.z)).toBeGreaterThan(3);
  Object.assign(mid,{x:offer.x,z:offer.z});
  carrier.facing=Math.atan2(mid.x-carrier.x,mid.z-carrier.z);
  expect(centralCutback(carrier,[carrier,mid,near],[screen],[],1,.15)).toBe(mid);
});

it.each([[1,1],[-1,1],[1,-1],[-1,-1]])("compares a finish with a square ball and a cutback at end %i flank %i",(dir,flank)=>{
  const p=player("carrier",44*dir,6*flank,88,"ST");
  const mate=player("runner",44*dir,-3*flank,88,"ST");
  const gk=player("keeper",47*dir,4*flank,88,"GK","away");
  const cover=player("cover",48*dir,15*flank,85,"CB","away");
  p.attackSign=mate.attackSign=dir;
  p.facing=flank>0 ? Math.PI : 0;
  const choose=()=>betterBoxPass(p,[p,mate],[gk,cover],[],p.x,1,.1);
  expect(choose()?.runner).toBe(mate);
  // A keeper diving across the ball's path can claim the pass.
  gk.x=p.x+3*dir;
  gk.z=-2*flank;
  gk.vx=-6*dir;
  expect(choose()).toBeUndefined();
  gk.vx=0;
  gk.x=49*dir;
  gk.z=5*flank;
  p.z=0;
  expect(choose()).toBeUndefined();
  p.z=12*flank;
  mate.x=40*dir;
  mate.z=0;
  expect(choose()?.runner).toBe(mate);
  cover.x=42*dir;
  cover.z=6*flank;
  expect(choose()).toBeUndefined();
  cover.z=17*flank;
  cover.x=39*dir;
  mate.x=45*dir;
  expect(choose()).toBeUndefined();
  mate.x=40*dir;
  p.firstTouchTimer=.3;
  expect(choose()).toBeUndefined();
});

it.each([-1,1])("steps inside a screen without abandoning a reachable lane on flank %i",side=>{
  const carrier=player("carrier",35,0,90,"ST");
  const runner=player("runner",31,12*side,85,"RW");
  const marker=player("marker",32,9*side,80,"CB","away");
  carrier.vx=6;
  runner.vx=7;
  const offer=boxOutlet(carrier,[runner],[carrier,runner],[marker],42)!;
  expect(passingLaneQuality(carrier,runner.x,runner.z,[marker])).toBeLessThan(.3);
  expect(Math.abs(offer.z-runner.z)).toBeLessThanOrEqual(2.1);
  expect(offer.z*side).toBeLessThan(12);
  expect(passingLaneQuality(carrier,offer.x,offer.z,[marker])).toBeGreaterThan(.6);
});

it.each([1,-1])("keeps a checking midfielder behind the winger at reception at end %i",dir=>{
  const wing=player("wing",44*dir,13);
  const mid=player("mid",39*dir,0,90,"CM");
  wing.attackSign=mid.attackSign=dir;
  mid.vx=7*dir;
  mid.facing=Math.atan2(wing.x-mid.x,wing.z-mid.z);
  mid.desiredX=41*dir;
  const check=boxMeeting(wing,mid,false,.8);
  expect(check.x*dir).toBeCloseTo(41);
  mid.desiredX=45*dir;
  expect(boxMeeting(wing,mid,false,.8).x*dir).toBeGreaterThan(42);
});

it.each([1,-1])("plays early only when the trailer is arriving and the winger is settled at end %i",dir=>{
  const wing=player("wing",45*dir,12,90,"RW");
  const mid=player("mid",38*dir,0,90,"CM");
  wing.attackSign=mid.attackSign=dir;
  wing.facing=Math.atan2(-4*dir,-12);
  mid.desiredX=42*dir;
  mid.facing=Math.atan2(7*dir,12);
  const gk=player("gk",49*dir,8,85,"GK","away");
  const choose=()=>betterBoxPass(wing,[wing,mid],[gk],[],wing.x,.14,.1,wing.z);
  expect(choose()).toBeUndefined();
  mid.vx=6*dir;
  const option=choose();
  expect(option?.runner).toBe(mid);
  expect(option!.meet.x*dir).toBeGreaterThan(38);
  expect(option!.meet.x*dir).toBeLessThanOrEqual(42);
  wing.firstTouchTimer=.05;
  expect(choose()).toBeUndefined();
});

it("checks moving cover from the actual ball position before a cutback",()=>{
  const defender=player("back",46,8,85,"CB","away");
  const meet={x:40,z:0,time:.8};
  expect(clearCutback({x:45,z:12},meet,[defender])).toBe(true);
  defender.vx=-6;
  expect(clearCutback({x:45,z:12},meet,[defender])).toBe(false);
  expect(clearCutback({x:43,z:12},meet,[defender])).toBe(true);
});

it.each(["home","away"] as const)("reads the closing window for a %s channel run without forcing a pass",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("mid",7*dir,0,90,"CM",side), q=player("nine",19*dir,0,90,"ST",side);
  const k=player("keeper",50*dir,0,80,"GK",other), cb=player("back",22*dir,7,80,"CB",other);
  p.facing=q.facing=dir*Math.PI/2;
  q.vx=4*dir;
  q.supportRun={kind:"channel",carrierId:p.id,x:26*dir,z:-5,remaining:1.5};
  const release=(age=.35,pressure=.1)=>shoulderRelease(p,[p,q],[cb,k],p.x,age,pressure);
  expect(release()).toBeUndefined();
  cb.vx=-4*dir;
  expect(release()!.x*dir).toBeGreaterThan(22);
  expect(release(.04)).toBeUndefined();
  expect(release(.35,.8)).toBeUndefined();
  p.firstTouchTimer=.3;
  expect(release()).toBeUndefined();
  p.firstTouchTimer=0;
  cb.z=-2;
  expect(release()).toBeUndefined();
  cb.z=7;
  cb.x=18.9*dir;
  expect(release()).toBeUndefined();
  cb.x=20*dir;
  q.vx=0;
  expect(release()).toBeUndefined();
  q.vz=-2;
  const slip=release()!;
  expect(slip.z).toBeLessThan(0);
  k.x=slip.x+dir*2;
  k.z=slip.z;
  expect(release()).toBeUndefined();
});

it("recognises a spontaneous sprint behind the line but leaves a checking runner alone",()=>{
  const p=player("mid",8,0,90), q=player("forward",20,2,88,"ST");
  const k=player("keeper",49,0,88,"GK","away"), back=player("back",21,8,80,"CB","away");
  p.facing=q.facing=Math.PI/2;
  const release=()=>shoulderRelease(p,[p,q],[back,k],p.x,.4,.15);
  q.vx=2;
  expect(release()).toBeUndefined();
  q.vx=5;
  expect(release()?.runner).toBe(q);
  q.supportRun={carrierId:p.id,kind:"check",x:17,z:0,remaining:.8};
  expect(release()).toBeUndefined();
});
