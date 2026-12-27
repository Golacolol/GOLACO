import { risksTrip } from "../players/TackleModel";
import { redirectReach, bylineTarget, flightContact, penetrationTarget, redirectChance } from "./ChanceCreation";
import { finishFollowThrough, placedCurl, driveWindow, reboundFinish, finishHeight, finishChoice, shootingWindow } from "./Finishing";
import { boxCarry, breakaway, exposedFinish } from "./BoxCarry";
import { coordinateRuns, runTarget } from "./OffBallRuns";
import { settleContact } from "../players/PlayerMovement";
import { matchPlan, playStyleProfile } from "./PlayStyle";
import { flankOutlet, wideCarry, wideRelease, crossingWindow, takeOn } from "./WingPlay";
import { diagonalAim, farSideOffer, switchOption } from "./SwitchPlay";
import { buildUpDelay, midfieldPocket, midfieldDwell, playmaker } from "./Midfield";
import { receiveStance } from "./ReceiveModel";
import { followThroughBall, cutbackRunner, secondWave, centralSupport, boxApproach, boxTargetScore, crossDelivery } from "./BoxMovement";
import { throughBallAim, passingLaneQuality } from "./PassingAI";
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

it.each(["home","away"] as const)("stages a %s second wave behind the forwards and checks the line",side=>{
  const dir=side==="home"?1:-1;
  const eight=player("eight",26*dir,0,90,"CM",side);
  const wing=player("wing",30*dir,10,85,"RW",side);
  const near=player("near",43*dir,5,85,"ST",side);
  const far=player("far",42*dir,-5,85,"LW",side);
  const read=(line:number,markers:Player[]=[])=>secondWave(eight,wing,near,far,line,markers);
  expect(read(45).x*dir).toBeLessThan(36);
  wing.x=39*dir;
  const late=read(45);
  expect(late.x*dir).toBeGreaterThan(36);
  expect(late.x*dir).toBeLessThan(far.x*dir);
  expect(late.burst).toBe(true);
  expect(read(35).x*dir).toBeLessThan(35);
  const marker=player("screen",late.x,0,85,"CB",side==="home"?"away":"home");
  expect(Math.abs(read(45,[marker]).z)).toBeGreaterThan(3);
  eight.energy.value=.18;
  expect(read(45).burst).toBe(false);
});

it.each(["home","away"] as const)("brakes relative to a %s winger beyond the line",side=>{
  const dir=side==="home"?1:-1;
  const runner=player("runner",33*dir,0,90,"ST",side);
  const wing=player("wide",37*dir,14,85,"RW",side);
  runner.vx=6*dir;
  const target=()=>boxApproach(runner,wing,"near",37.5,[]).x*dir;
  const stationary=target();
  wing.vx=6*dir;
  expect(target()).toBeGreaterThan(stationary);
  expect(target()).toBeLessThan(37.5);
});

it.each([-1,1])("plays an early cutback only to a runner who can reach the box on flank %i",sign=>{
  const wing=player("wing",43,14*sign,92,"RW"), runner=player("eight",31,0,90,"CM");
  wing.facing=Math.atan2(-12,-wing.z);
  runner.facing=Math.atan2(12,wing.z);
  runner.desiredX=39;
  const release=()=>wideRelease(wing,[wing,runner],[],[],1,.15,.4);
  expect(release()?.type).not.toBe("short");
  runner.vx=7;
  expect(release()).toEqual({target:runner,type:"short"});
  runner.desiredX=32;
  expect(release()?.type).not.toBe("short");
});

it("sends one midfielder beyond the edge while preserving the pivot",()=>{
  const p=player("carrier",38,0,90,"ST");
  p.hasBall=true;
  const near=player("nine",43,5,85,"ST"), far=player("wing",42,-6,85,"LW");
  const mid=player("eight",29,1,92,"CM"), pivot=player("pivot",25,-1,90,"DM");
  const back=player("back",45,10,90,"CB","away"), keeper=player("keeper",51,1,90,"GK","away");
  const ball=Object.assign(new Ball(),{x:38,z:0,ownerId:p.id});
  updateTeamAI([p,near,far,mid,pivot,back,keeper],"home",ball,"home",1/60,new Set([p.id]));
  expect(mid.desiredX).toBeGreaterThan(36);
  expect(mid.desiredX).toBeLessThan(near.desiredX);
  expect(pivot.desiredX).toBeLessThan(36);
});

it.each(["home","away"] as const)("prepares a %s shot in stride only with a settled touch and open lane",side=>{
  const dir=side==="home"?1:-1;
  const p=player("eight",40*dir,0,90,"CM",side);
  Object.assign(p.attrs,{finishing:90,shooting:90});
  p.facing=dir*Math.PI/2;
  const cover=player("cover",46*dir,3,80,"CB",side==="home"?"away":"home");
  const ready=()=>shootingWindow(p,[cover],.22,.2);
  expect(ready()).toBe(false);
  p.vx=4*dir;
  expect(ready()).toBe(true);
  p.firstTouchTimer=.15;
  expect(ready()).toBe(false);
  p.firstTouchTimer=0;
  cover.z=0;
  expect(ready()).toBe(false);
});

it.each(["home","away"] as const)("uses a shorter %s entry touch only when the path is safe",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("runner",34*dir,0,85,"ST",side);
  p.vx=5*dir;
  const cover=[-2.7,0,2.7].map((z,i)=>player("cover"+i,39*dir,z,80,"CB",other));
  const touch=()=>boxCarry(p,cover,1);
  expect(touch()!.x*dir).toBeGreaterThan(36);
  expect(touch()!.x*dir).toBeLessThan(37);
  p.firstTouchTimer=.2;
  expect(touch()).toBeNull();
  p.firstTouchTimer=0;
  cover[1].x=35*dir;
  expect(touch()).toBeNull();
});

it.each(["home","away"] as const)("holds the %s lead run onside as the carrier accelerates",side=>{
  const dir=side==="home"?1:-1;
  const p=player("forward",33*dir,4,88,"ST",side);
  const mid=player("carrier",31*dir,0,88,"CM",side);
  p.vx=5*dir;
  const depth=(late:boolean)=>centralSupport(p,mid,1,late,38).x*dir;
  const held=depth(false), trailer=depth(true);
  mid.vx=6*dir;
  expect(depth(false)).toBeGreaterThan(held);
  expect(depth(false)).toBeLessThan(38);
  expect(depth(true)).toBeCloseTo(trailer);
});

it.each(["home","away"] as const)("keeps pace on a clear %s finish but respects keeper coverage",side=>{
  const dir=side==="home"?1:-1;
  const p=player("nine",41*dir,0,90,"ST",side);
  const k=player("keeper",50*dir,0,80,"GK",side==="home"?"away":"home");
  const b=Object.assign(new Ball(),{x:41.5*dir,z:0});
  const pace=()=>finishFollowThrough(p,b,k,2.8,.95,.15);
  expect(pace()).toBeGreaterThan(0);
  k.z=2;
  expect(pace()).toBe(0);
  k.z=0;
  k.vx=-4*dir;
  expect(pace()).toBe(0);
  k.vx=0;
  expect(finishFollowThrough(p,b,k,2.8,.95,.6)).toBe(0);
});

it.each(["home","away"] as const)("leads a %s diagonal rather than the abandoned wide run",side=>{
  const dir=side==="home"?1:-1;
  const mid=player("passer",21*dir,0,92,"CM",side);
  const nine=player("forward",32*dir,8*dir,92,"ST",side);
  const other=side==="home"?"away":"home";
  const back=player("back",34*dir,12*dir,80,"CB",other);
  const keeper=player("keeper",49*dir,0,80,"GK",other);
  nine.supportRun={carrierId:mid.id,kind:"channel",x:39*dir,z:13*dir,remaining:1};
  nine.desiredZ=0;
  nine.vx=6*dir;
  nine.vz=-4*dir;
  mid.facing=nine.facing=dir*Math.PI/2;
  const aim=throughBallAim(mid,nine,[back,keeper]);
  expect(aim.x*dir).toBeGreaterThan(36);
  expect(aim.z*dir).toBeGreaterThan(0);
  expect(aim.z*dir).toBeLessThan(7);
  const pick=()=>penetrationTarget(mid,[mid,nine],[back,keeper],mid.x,.6,.1);
  expect(pick()).toBe(nine);
  back.x=31*dir;
  expect(pick()).toBeUndefined();
});

it.each([-1,1])("accepts a cutback on flank %i only when the runner reaches the central lane",sign=>{
  const wing=player("wing",46,12*sign,94,"RW");
  const nine=player("nine",40,-8*sign,94,"ST");
  wing.facing=Math.atan2(-6,-20*sign);
  nine.facing=Math.PI/2;
  nine.desiredZ=0;
  nine.vz=4*sign;
  const pass=()=>wideRelease(wing,[wing,nine],[],[],1,.1,.4);
  expect(cutbackRunner(wing,nine)).toBe(true);
  expect(pass()).toEqual({target:nine,type:"short"});
  nine.vz=-4*sign;
  expect(cutbackRunner(wing,nine)).toBe(false);
  expect(pass()?.type).not.toBe("short");
});

it.each(["home","away"] as const)("threads a short %s diagonal only through a clear gap",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("mid",30*dir,6,94,"CM",side);
  const q=player("nine",33*dir,0,90,"ST",side);
  q.vx=6*dir;
  q.facing=dir*Math.PI/2;
  p.facing=Math.atan2(8*dir,-6);
  const back=player("cover",35*dir,-4,82,"CB",other);
  const keeper=player("keeper",50*dir,0,85,"GK",other);
  const choose=()=>penetrationTarget(p,[p,q],[back,keeper],p.x,.25,.15,true);
  expect(choose()).toBe(q);
  back.z=2.5;
  expect(choose()).toBeUndefined();
  back.z=-4;
  q.vx=0;
  expect(choose()).toBeUndefined();
});

it.each(["home","away"] as const)("finds a %s central pocket when the deepest defender is on the far flank",side=>{
  const dir=side==="home"?1:-1, other=side==="home"?"away":"home";
  const p=player("wing",33*dir,12,90,"RW",side);
  const q=player("nine",34*dir,1,90,"ST",side);
  q.vx=5*dir;
  q.facing=dir*Math.PI/2;
  p.facing=Math.atan2(6*dir,-11);
  const back=player("cover",44*dir,-14,82,"CB",other);
  const keeper=player("keeper",50*dir,0,85,"GK",other);
  const choose=()=>penetrationTarget(p,[p,q],[back,keeper],p.x,.5,.15,true);
  expect(choose()).toBe(q);
  back.x=37*dir;
  back.z=6;
  expect(choose()).toBeUndefined();
  back.x=32*dir;
  expect(choose()).toBeUndefined();
});

it.each(["home","away"] as const)("follows a %s through ball without crowding the return lane",side=>{
  const dir=side==="home"?1:-1;
  const p=player("eight",32*dir,6,90,"CM",side);
  const nine=player("nine",40*dir,0,90,"ST",side);
  const run=()=>followThroughBall(p,nine,40,[p,nine]);
  expect(run()).toBeUndefined();
  p.followPass={x:29*dir,z:7,remaining:1,through:true};
  const target=run()!;
  expect(target.x*dir).toBeGreaterThan(36);
  expect(target.x*dir).toBeLessThan(40);
  expect(target.burst).toBe(true);
  const wing=player("wing",target.x,target.z,80,"RW",side);
  expect(followThroughBall(p,nine,40,[p,nine,wing])).toBeUndefined();
  p.energy.value=.2;
  expect(run()).toBeUndefined();
});

it.each(["home","away"] as const)("lets a %s carrier lead the second wave past trailing forwards",side=>{
  const dir=side==="home"?1:-1;
  const mid=player("eight",31*dir,0,90,"CM",side);
  const carrier=player("nine",40*dir,0,90,"ST",side);
  const a=player("a",36*dir,6,80,"RW",side), b=player("b",35*dir,-6,80,"LW",side);
  mid.vx=carrier.vx=6*dir;
  const run=secondWave(mid,carrier,a,b,40,[]);
  expect(run.x*dir).toBeGreaterThan(36);
  expect(run.x*dir).toBeLessThan(40);
  expect(run.burst).toBe(true);
});

it.each([-1,1])("anticipates a shielding leg but allows the exposed ball in direction %i",dir=>{
  const cover=player("defender",40*dir,0,80,"CB");
  const p=player("runner",41.6*dir,0,85,"ST");
  p.vx=4*dir;
  const aim={x:dir,z:0};
  expect(risksTrip(cover,p,{x:42.2*dir,z:0},aim)).toBe(true);
  expect(risksTrip(cover,p,{x:41*dir,z:0},aim)).toBe(false);
  p.z=1.2;
  expect(risksTrip(cover,p,{x:42.2*dir,z:0},aim)).toBe(false);
});

it("distinguishes an alert defender reading a marginal touch from a late read",()=>{
  const p=player("carrier",41.5,0), b={x:41.85,z:0};
  expect(risksTrip(player("alert",40,0,95),p,b,{x:1,z:0})).toBe(true);
  expect(risksTrip(player("late",40,0,40),p,b,{x:1,z:0})).toBe(false);
});

it.each([-1,1])("continues the late run when the carrier checks inside the area in direction %i",dir=>{
  const side=dir===1?"home":"away";
  const p=player("eight",35.5*dir,6,92,"CM",side);
  const carrier=player("nine",38.5*dir,0,90,"ST",side);
  p.vx=3*dir;
  const run=centralSupport(p,carrier,1,true,38.5);
  expect(run.x*dir).toBeGreaterThan(36.5);
  expect(run.x*dir).toBeLessThan(38.5);
  expect(run.burst).toBe(true);
  p.energy.value=.2;
  expect(centralSupport(p,carrier,1,true,38.5).burst).toBe(false);
});
