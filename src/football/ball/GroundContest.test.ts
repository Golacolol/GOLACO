import { contactResistance, movePlayer } from "../players/PlayerMovement";
import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import type { PlayerAttributes } from "../../data/schema";
import { Ball } from "./Ball";
import {
  facingDelta,
  groundContestWeight,
  overTurnLooseChance,
  resolveGroundDuel,
  tryDefenderDisturbance,
} from "./GroundContest";
import { receivingPressure, receivingStep, guideFirstTouch } from "../players/Footwork";
import { settleFirstTouch } from "./PossessionActor";
import { stepDribble } from "./DribbleModel";

const base: PlayerAttributes = {
  pace: 70,
  passing: 70,
  longPassing: 65,
  vision: 65,
  control: 70,
  dribbling: 70,
  shooting: 60,
  finishing: 55,
  shotPower: 60,
  longShots: 55,
  defending: 60,
  tackling: 60,
  strength: 70,
  stamina: 80,
  composure: 70,
  reactions: 70,
  balance: 70,
};

function make(
  id: string,
  side: "home" | "away",
  x: number,
  z: number,
  attrs: Partial<PlayerAttributes> = {},
): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 8,
    position: "CM",
    slot: "CM",
    side,
    attrs: { ...base, ...attrs },
    overall: 70,
  });
  p.x = x;
  p.z = z;
  return p;
}

describe("ground contests", () => {
  it("lets the stronger closer player win same-side claims", () => {
    const ball = new Ball();
    const near = make("a", "home", 0.4, 0, { control: 88, reactions: 85 });
    const far = make("b", "home", 1.6, 0, { control: 50 });
    expect(groundContestWeight(near, ball)).toBeGreaterThan(groundContestWeight(far, ball));
    const duel = resolveGroundDuel([near, far], ball, () => 0.5);
    expect(duel?.winner.id).toBe("a");
    expect(duel?.contested).toBe(false);
  });

  it("rolls a contested duel when both sides reach the ball", () => {
    const ball = new Ball();
    const home = make("h", "home", 0.5, 0);
    const away = make("a", "away", -0.5, 0);
    const homeWin = resolveGroundDuel([home, away], ball, () => 0.1);
    const awayWin = resolveGroundDuel([home, away], ball, () => 0.9);
    expect(homeWin?.contested).toBe(true);
    expect(awayWin?.contested).toBe(true);
    expect(homeWin?.winner.side).toBe("home");
    expect(awayWin?.winner.side).toBe("away");
  });

  it("lets a designated pass outlet beat a closer opponent", () => {
    const ball = new Ball();
    const outlet = make("fb", "home", 1.2, 0, { control: 60, reactions: 55 });
    const attacker = make("st", "away", 0.4, 0, { control: 80, reactions: 80 });
    const duel = resolveGroundDuel([outlet, attacker], ball, () => 0.5, 1, {
      favorSide: "home",
      favorBonus: 0.55,
      favorPlayerId: "fb",
      favorPlayerBonus: 1.55,
    });
    expect(duel?.winner.id).toBe("fb");
  });

  it("defender poke changes ball velocity without magnet steal", () => {
    const ball = new Ball();
    ball.x = 1;
    ball.z = 0;
    ball.vx = 4;
    ball.vz = 0;
    const carrier = make("c", "home", 0.3, 0, { control: 55, dribbling: 50 });
    carrier.vx = 4;
    carrier.facing = Math.PI / 2;
    const def = make("d", "away", 1.05, 0.1, { tackling: 85, defending: 82, strength: 80 });
    def.vx = -2;
    const before = { vx: ball.vx, vz: ball.vz };
    const result = tryDefenderDisturbance(ball, carrier, [def], 1.3, () => 0.01);
    expect(result === "poke" || result === "loose").toBe(true);
    expect(Math.hypot(ball.vx - before.vx, ball.vz - before.vz)).toBeGreaterThan(0.8);
  });
});

describe("dribble retain / over-turn", () => {
  it("does not teleport the ball onto the feet at a touch", () => {
    const ball = new Ball();
    ball.x = 0.9;
    ball.z = 0.2;
    ball.vx = 3;
    ball.vz = 0.5;
    const player = make("p", "home", 0, 0, { control: 80, dribbling: 80 });
    player.facing = Math.PI / 2;
    player.prevFacing = player.facing;
    player.vx = 5;
    player.touchTimer = 0;
    const before = { x: ball.x, z: ball.z };
    stepDribble(ball, player, { pressure: 0.1, dt: 1 / 60, magnetMul: 0.45, rng: () => 0.5 });
    const aheadX = player.x + Math.sin(player.facing) * 1.0;
    expect(Math.hypot(ball.x - aheadX, ball.z - player.z)).toBeGreaterThan(0.15);
    expect(Math.hypot(ball.x - before.x, ball.z - before.z)).toBeLessThan(1.1);
  });

  it("can spill on a sharp high-speed turn", () => {
    const player = make("p", "home", 0, 0, { control: 45, dribbling: 40, balance: 40 });
    player.vx = 8;
    player.prevFacing = 0;
    player.facing = 1.6;
    const chance = overTurnLooseChance(player, Math.abs(facingDelta(0, 1.6)) / (1 / 60), 0.55, 1.2);
    expect(chance).toBeGreaterThan(0.08);
  });
});

it.each([30,60,120])("keeps a straight unopposed sprint in stride at %i Hz", hz => {
  const player = make("carry","home",-30,0,{pace:85,dribbling:77,control:80});
  player.facing = player.prevFacing = Math.PI/2;
  player.sprinting = true;
  player.vx = 9;
  player.touchTimer = 0;
  const ball = new Ball();
  ball.x = player.x+1.3;
  ball.vx = 9;
  let pushes = 0, furthest = 0, closest = Infinity;
  for (let i=0;i<5*hz;i++) {
    player.x += 9/hz;
    const previous = ball.vx;
    expect(stepDribble(ball,player,{dt:1/hz,pressure:0,magnetMul:.5,rng:()=>.5})).toBe("keep");
    expect(ball.x-player.x).toBeGreaterThan(0);
    expect(ball.x-player.x).toBeLessThan(2.5);
    if (ball.vx > previous + 2) {
      pushes++;
      expect(ball.x-player.x).toBeLessThan(1.1);
    }
    furthest = Math.max(furthest,ball.x-player.x);
    closest = Math.min(closest,ball.x-player.x);
  }
  expect(pushes).toBeGreaterThan(5);
  expect(pushes).toBeLessThan(11);
  expect(furthest-closest).toBeGreaterThan(.8);
});

it("uses the protected foot and braces only against side or rear contact", async () => {
  const { contactResistance } = await import("../players/PlayerMovement");
  const { shieldPressure } = await import("./DribbleModel");
  const p = make("p","home",0,0);
  const marker = make("d","away",.9,0);
  p.facing = 0;
  p.hasBall = p.jockeying = true;
  expect(shieldPressure(p,[marker])).toBeGreaterThan(.9);
  expect(contactResistance(p,1,0)).toBeGreaterThan(contactResistance(p,0,1));
  const ball = new Ball();
  ball.z = .6;
  for (let i=0;i<15;i++) stepDribble(ball,p,{pressure:.4,dt:1/60,opponents:[marker],rng:()=>.5});
  expect(ball.x).toBeLessThan(-.15);
  marker.x = -.9;
  expect(shieldPressure(p,[marker])).toBeLessThan(-.9);
  p.sprinting = true;
  expect(shieldPressure(p,[marker])).toBe(0);
});

it("protects the ball against a marker directly behind and needs time to change shoulders",async()=>{
  const {braceStrength}=await import("../players/Shield");
  const {shieldPressure}=await import("./DribbleModel");
  const p=make("p","home",0,0);
  const d=make("d","away",0,-.86);
  Object.assign(p,{facing:0,hasBall:true,jockeying:true});
  expect(Math.abs(shieldPressure(p,[d]))).toBeGreaterThan(.9);
  const initial=braceStrength(p,1,0);
  p.shieldSide=1;
  p.shieldTime=.2;
  expect(braceStrength(p,1,0)).toBeGreaterThan(initial);
  expect(braceStrength(p,-1,0)).toBeLessThan(initial);
  expect(braceStrength(p,0,1)).toBe(0);
  p.stumble=.2;
  expect(braceStrength(p,1,0)).toBe(0);
});

it("charges for shielding, limits repeated protection and rewards elite technique at speed",async()=>{
  const { movePlayer, contactResistance } = await import("../players/PlayerMovement");
  const { wantsShield } = await import("../players/Shield");
  const { shieldPressure } = await import("./DribbleModel");
  const defender = make("cb","home",0,0,{strength:95,defending:95,dribbling:57});
  const technician = make("ten","home",0,0,{strength:62,dribbling:98,balance:97,control:99});
  const ordinary = make("mid","home",0,0);
  const marker = make("marker","away",.91,0);
  for (const p of [defender,technician,ordinary]) {
    p.facing=0;
    p.hasBall=true;
    expect(shieldPressure(p,[marker])).toBe(0);
    expect(wantsShield(p,[marker])).toBe(true);
    p.jockeying=true;
  }
  expect(contactResistance(defender,1,0)).toBeGreaterThan(contactResistance(ordinary,1,0));
  defender.shieldSide=technician.shieldSide=1;
  for(let i=0;i<27;i++) for(const p of [defender,technician,ordinary])
    movePlayer(p,1/60,0,1,false,true,{hasBall:true});
  expect(technician.speed).toBeGreaterThan(defender.speed+1.5);
  expect(defender.energy.value).toBeLessThan(ordinary.energy.value);
  for(let i=0;i<25;i++) movePlayer(defender,1/60,0,1,false,true,{hasBall:true});
  expect(defender.shieldCooldown).toBeGreaterThan(0);
  marker.z=defender.z;
  expect(wantsShield(defender,[marker])).toBe(false);
  expect(shieldPressure(defender,[marker])).toBe(0);
});

it.each([30,60,120])("cushions a sprint touch on braking without snapping back at %i Hz",hz=>{
  const p=make("brake","home",0,0);
  p.facing=p.prevFacing=Math.PI/2;
  p.runningTouch=true;
  p.touchTimer=.25;
  const ball=new Ball();
  ball.x=1.78;
  ball.vx=13;
  for(let i=0;i<hz;i++) {
    const last=ball.x;
    expect(stepDribble(ball,p,{dt:1/hz,pressure:0,magnetMul:.55,rng:()=>.5})).toBe("keep");
    expect(Math.abs(ball.x-last)).toBeLessThan(6.01/hz);
    expect(ball.x).toBeGreaterThan(.35);
    expect(ball.x).toBeLessThan(1.8);
  }
  expect(ball.x).toBeLessThan(.8);
});

it.each([30,60,120])("keeps a turning sprint on the leading foot at %i Hz",hz=>{
  const p=make("turn","home",0,0);
  p.sprinting=true;
  p.facing=Math.PI/2;
  const ball=new Ball();
  ball.x=.75;
  ball.vx=8;
  for(let i=0;i<2*hz;i++) {
    p.prevFacing=p.facing;
    p.facing-=1.5/hz;
    const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
    p.vx=8*fx; p.vz=8*fz;
    p.x+=p.vx/hz; p.z+=p.vz/hz;
    expect(stepDribble(ball,p,{dt:1/hz,pressure:0,rng:()=>.9})).toBe("keep");
    const dx=ball.x-p.x, dz=ball.z-p.z;
    expect(dx*fx+dz*fz).toBeGreaterThan(.25);
    expect(Math.abs(dx*fz-dz*fx)).toBeLessThan(.7);
    expect(Math.hypot(dx,dz)).toBeLessThan(1.9);
  }
});

it.each([-1,1])("uses the exit foot for a close lateral cut to side %i",side=>{
  const p=make("carrier","home",0,0,{dribbling:96,control:96,balance:96});
  p.jockeying=p.hasBall=true;
  p.facing=p.prevFacing=0;
  p.vz=2;
  movePlayer(p,1/60,side,0,false,true);
  p.touchTimer=0;
  p.dribbleFoot=-side;
  const ball=new Ball();
  ball.reset(0,.34);
  stepDribble(ball,p,{pressure:0,dt:1/60,rng:()=>.5});
  expect(ball.x*side).toBeGreaterThan(.04);
  expect(p.dribbleFoot).toBe(-side);
  expect(p.touchAge).toBe(0);
});

it.each([30,60,120])("gives a technical runner shorter, more frequent touches at equal pace at %i Hz",hz=>{
  function carry(skill:number) {
    const p=make("runner","home",0,0,{pace:88,control:skill,dribbling:skill,agility:skill,balance:skill});
    p.sprinting=p.hasBall=true;
    p.vz=8;
    p.facing=p.prevFacing=0;
    p.touchTimer=0;
    const ball=new Ball();
    ball.reset(0,.7);
    ball.vz=8;
    let touches=0,furthest=0;
    for(let frame=0;frame<4*hz;frame++){
      p.z+=p.vz/hz;
      expect(stepDribble(ball,p,{pressure:0,dt:1/hz,rng:()=>.5})).toBe("keep");
      if(p.touchAge===0) touches++;
      expect(ball.z-p.z).toBeGreaterThan(.1);
      furthest=Math.max(furthest,ball.z-p.z);
    }
    return {touches,furthest};
  }
  const precise=carry(96),heavy=carry(48);
  expect(precise.touches).toBeGreaterThan(heavy.touches);
  expect(precise.furthest).toBeLessThan(heavy.furthest-.1);
});

it("cushions a driven pass without jumping position and rewards composure under pressure",()=>{
  function trap(composure:number,pressure:number){
    const p=make("receiver","home",0,0,{control:83,balance:78,composure});
    p.facing=0;
    const b=new Ball();
    b.reset(.2,.43);
    b.vz=-16;
    const step=receivingStep(p,b,pressure);
    const touch=settleFirstTouch(b,{control:p.attrs.control,strength:70,energy:1,pressure,
      aerial:false,groundStep:step,approachAlignment:1,rng:()=>.72});
    expect([b.x,b.z]).toEqual([.2,.43]);
    return {speed:Math.hypot(b.vx,b.vz),time:touch.firstTouchTimer*step.durationScale};
  }
  expect(trap(95,0)).toEqual(trap(40,0));
  const calm=trap(95,.85),rushed=trap(40,.85);
  expect(calm.speed).toBeLessThan(rushed.speed);
  expect(calm.time).toBeLessThan(rushed.time);
});

it.each([-1,1])("uses the reachable boot and recovers faster with better technique, side %i",side=>{
  const ball=Object.assign(new Ball(),{x:side*.3,z:.44,y:.11});
  const carrier=make("c","away",0,1);
  const poke=(rating:number)=>{
    const p=make("d","home",0,0,{balance:rating,tackling:rating,reactions:rating,agility:rating});
    p.facing=0;
    expect(tryDefenderDisturbance(ball,carrier,[p],1,()=>0)).not.toBe("none");
    expect(ball).toMatchObject({restartTouchId:p.id,restartSide:p.side,lastTouchId:null,lastTouchSide:null});
    expect(p.kickSwingRight).toBe(side>0);
    expect(p.pokeAcross).toBeCloseTo(side*.3);
    return p.pokeTimer;
  };
  expect(poke(95)).toBeLessThan(poke(55));
});

it("cannot poke backwards, from the ground or at chest height",()=>{
  const ball=Object.assign(new Ball(),{x:0,z:.5,y:.11});
  const carrier=make("c","away",0,1);
  const p=make("d","home",0,0,{tackling:99});
  for(const [facing,fallTime,y] of [[Math.PI,0,.11],[0,.2,.11],[0,0,1.2]] as const){
    Object.assign(p,{facing,fallTime});
    ball.y=y;
    expect(tryDefenderDisturbance(ball,carrier,[p],1,()=>0)).toBe("none");
    expect(p.pokeTimer).toBe(0);
  }
});

describe("close dribbling",()=>{
  function carrier(rating=80){
    const p=make("carrier","home",0,0,{control:rating,dribbling:rating,balance:rating,agility:rating});
    Object.assign(p,{hasBall:true,jockeying:true,vz:3,facing:0,prevFacing:0,touchTimer:0});
    const b=Object.assign(new Ball(),{z:.39,vz:3});
    return {p,b};
  }
  it("keeps the defender as last touch until the carrier touches the ball again",()=>{
    const {p,b}=carrier();
    Object.assign(b,{lastTouchSide:"away",lastTouchId:"defender"});
    p.ballControlLockout=.2;
    const opts={dt:1/60,pressure:0,rng:()=>.5};
    stepDribble(b,p,opts);
    expect(b).toMatchObject({restartSide:"away",lastTouchSide:"away",lastTouchId:"defender"});
    p.ballControlLockout=0;
    stepDribble(b,p,opts);
    expect(b).toMatchObject({restartTouchId:p.id,restartSide:p.side,lastTouchSide:"away",lastTouchId:"defender"});
    // Even a pass by the previous side supersedes the intervening poke.
    b.lastTouchSide="away";
    expect(b.restartSide).toBe("away");
  });
  it("lets the ball keep its line between contacts even when the hips turn",()=>{
    const {p,b}=carrier();
    p.touchTimer=.09;
    p.facing=Math.PI/2;
    p.prevFacing=p.facing;
    stepDribble(b,p,{dt:1/60,pressure:0,rng:()=>.5});
    expect(b.x).toBe(0);
    expect(b.z).toBeGreaterThan(.39);
    expect(p.touchAge).toBe(Infinity);
  });
  it("does not retrieve an out-of-reach sprint touch with Close",()=>{
    const {p,b}=carrier();
    p.runningTouch=true;
    b.z=1.4;
    b.vz=6;
    for(let i=0;i<30;i++){
      const result=stepDribble(b,p,{dt:1/60,pressure:0,rng:()=>.5});
      expect(b.vz).toBeGreaterThan(0);
      expect(p.touchAge).toBe(Infinity);
      if(result==="loose") return;
    }
    throw new Error("Unreachable ball remained attached");
  });
  it.each([30,60,120])("loads the support leg and carries through mirrored turns at %i Hz",hz=>{
    function turn(side:number,rating:number,facing=0){
      const {p,b}=carrier(rating);
      p.facing=facing;
      let touches=0, lead=0, speed=0;
      for(let i=0;i<hz;i++){
        p.prevFacing=p.facing;
        movePlayer(p,1/hz,side,0,false,true);
        const before=b.x;
        expect(stepDribble(b,p,{dt:1/hz,pressure:0,rng:()=>.5})).toBe("keep");
        if(!i){
          expect(p.plant?.foot).toBe(-side);
          expect(p.stride.contactFoot).toBe(side);
          expect(b.x*side).toBeGreaterThan(0);
        }
        if (p.touchAge===0) touches++;
        if(i===Math.round(hz*.13)) speed=p.vx*side;
        expect(Math.abs(b.x-before)).toBeLessThan(9/hz);
        if (i>hz*.5) lead=Math.max(lead,p.distTo(b.x,b.z));
      }
      return {touches,lead,speed};
    }
    const expert=turn(1,95), novice=turn(1,48);
    expect(turn(-1,95)).toEqual(expert);
    expect(expert.speed).toBeGreaterThan(novice.speed);
    expect(expert.touches).toBeGreaterThan(novice.touches);
    expect(expert.lead).toBeLessThan(novice.lead);
    expect(turn(1,80,.88).speed).toBeGreaterThan(turn(1,80,-.4).speed);
  });
});

it("recovers sooner after meeting the ball than reaching after it",()=>{
  const poke=(vz:number)=>{
    const d=make("d","home",0,0);
    const c=make("c","away",0,1.15);
    d.facing=0;
    const ball=Object.assign(new Ball(),{x:0,z:.45,y:.11,vz});
    expect(tryDefenderDisturbance(ball,c,[d],1,()=>0)).not.toBe("none");
    return d.kickTimer;
  };
  expect(poke(-4)).toBeLessThan(poke(4));
});

it.each([-1,1])("matches the ball deflection to the defender's contact on side %i",side=>{
  const tackle=(strength:number, x:number)=>{
    const p=make("d","home",0,0,{strength,agility:80,reactions:80,tackling:80});
    p.facing=0;
    const ball=Object.assign(new Ball(),{x:side*x,z:.61,y:.11});
    expect(tryDefenderDisturbance(ball,make("c","away",0,1.3),[p],1,()=>0)).not.toBe("none");
    return {style:p.pokeStyle,angle:side*ball.vx/ball.vz,speed:Math.hypot(ball.vx,ball.vz)};
  };
  const hook=tackle(48,.38),jab=tackle(80,.38),brace=tackle(98,.38);
  expect([hook.style,jab.style,brace.style]).toEqual(["hook","jab","brace"]);
  expect(hook.angle).toBeGreaterThan(jab.angle);
  expect(brace.speed).toBeGreaterThan(jab.speed);
});

it.each([30,60,120])("carries a following pass farther in space than under pressure at %i Hz",hz=>{
  const travel=(pressure:number,dir:number)=>{
    const p=make("receiver","home",0,0,{pace:95,acceleration:95,control:76});
    Object.assign(p,{facing:dir*Math.PI/2,vx:dir*6,hasBall:true,touchTimer:0});
    const b=Object.assign(new Ball(),{x:dir*.32,z:0,vx:dir*10,y:.11});
    const step=receivingStep(p,b,pressure);
    settleFirstTouch(b,{control:76,strength:70,energy:1,pressure,aerial:false,
      groundStep:step,approachAlignment:step.stride,rng:()=>.5});
    p.firstTouchTimer=.1;
    p.receiveStep={...step,duration:.1};
    for(let i=0;i<hz/10;i++){
      p.x+=p.vx/hz;
      const receive=guideFirstTouch(p,p.receiveStep,1/hz);
      expect(stepDribble(b,p,{pressure,receive,dt:1/hz})).toBe("keep");
      p.firstTouchTimer-=1/hz;
    }
    return (b.x-p.x)*dir;
  };
  const open=travel(0,1);
  expect(open).toBeCloseTo(travel(0,-1));
  expect(open).toBeGreaterThan(travel(.95,1));
  expect(open).toBeLessThan(1.5);
});

it.each([-1,1])("rolls a reversal away from pressure on side %i and braces only on the protected side",side=>{
  const p=make("trap","home",0,0);
  p.hasBall=true;
  p.facing=0;
  const marker=make("press","away",side*1.15,0);
  const pressure=receivingPressure(p,[marker]);
  const contact=receivingStep(p,{x:0,z:.32,vx:0,vz:-12},.8,{x:0,z:-1},undefined,pressure);
  p.receiveStep={...contact,duration:.2};
  p.firstTouchTimer=.2;
  movePlayer(p,1/60,0,-1,false,false);
  const exit=guideFirstTouch(p,p.receiveStep,1/60,{moveX:0,moveZ:-1,sprint:false,boost:false,jockey:false});
  expect(p.facing*side).toBeLessThan(0);
  expect(exit.x*side).toBeLessThan(-.7);
  expect(contactResistance(p,side,0)).toBeGreaterThan(contactResistance(p,-side,0));
  expect(Math.hypot(exit.x,exit.z)).toBeCloseTo(1);
  marker.sentOff=true;
  expect(receivingPressure(p,[marker])).toBe(0);
});
