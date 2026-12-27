import { headerElevation } from "../players/PoseMotion";
import { BALL_GRAVITY } from "../constants";
import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import type { PlayerAttributes } from "../../data/schema";
import {
  anticipateHeader,
  canMeetAerial,
  headerKickVector,
  headerLeverage,
  aerialContestReach,
  aerialContestScore,
  aerialTimingScore,
  pickAerialFlickTarget,
  preferKeeperPunch,
  resolveAerialDuel,
  shouldHeaderContest,
} from "./AerialContest";
import { updateBoxDuels } from "../players/BoxDuel";
import { movePlayer, separatePlayers } from "../players/PlayerMovement";
import { Ball } from "./Ball";

const base: PlayerAttributes = {
  pace: 70,
  passing: 60,
  longPassing: 60,
  vision: 60,
  control: 65,
  dribbling: 60,
  shooting: 55,
  finishing: 55,
  shotPower: 60,
  longShots: 50,
  defending: 50,
  strength: 70,
  stamina: 80,
  composure: 65,
  heading: 50,
  jumping: 50,
};

function make(
  id: string,
  x: number,
  z: number,
  opts?: { heading?: number; jumping?: number; heightScale?: number; slot?: string; side?: "home" | "away" },
): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 9,
    position: "ST",
    slot: opts?.slot ?? "ST",
    side: opts?.side ?? "home",
    attrs: {
      ...base,
      heading: opts?.heading ?? 50,
      jumping: opts?.jumping ?? 50,
    },
    overall: 70,
    appearance: { heightScale: opts?.heightScale ?? 1 },
  });
  p.x = x;
  p.z = z;
  return p;
}

describe("aerial contests", () => {
  it("gives taller / better jumpers more reach", () => {
    const short = make("short", 0, 0, { jumping: 40, heightScale: 0.92 });
    const tall = make("tall", 0, 0, { jumping: 90, heightScale: 1.12 });
    const a = aerialContestReach(short, 8);
    const b = aerialContestReach(tall, 8);
    expect(b.yMax).toBeGreaterThan(a.yMax);
    expect(b.reach).toBeGreaterThan(a.reach);
  });

  it("scores heading winners ahead of nearby poor headers", () => {
    const weak = make("weak", 0.4, 0, { heading: 35, jumping: 40 });
    const strong = make("strong", 0.55, 0.1, { heading: 88, jumping: 82 });
    expect(aerialContestScore(strong, 0, 0)).toBeGreaterThan(aerialContestScore(weak, 0, 0));
  });

  it("favours a descending ball in the timing window", () => {
    const p = make("h", 0, 0, { heading: 80, jumping: 80 });
    const rising = new Ball();
    rising.y = 1.85;
    rising.vy = 3.5;
    const falling = new Ball();
    falling.y = 1.85;
    falling.vy = -2.8;
    expect(aerialTimingScore(p, falling)).toBeGreaterThan(aerialTimingScore(p, rising));
  });

  it("picks a flick-on runner ahead of the ball", () => {
    const winner = make("w", 20, 0, { heading: 80 });
    const behind = make("back", 12, 2, { slot: "CM" });
    const ahead = make("run", 30, 3, { slot: "ST", heading: 70 });
    const pick = pickAerialFlickTarget(winner, [winner, behind, ahead], 20, 0);
    expect(pick?.id).toBe("run");
  });

  it("prefers a punch on crowded high crosses", () => {
    expect(
      preferKeeperPunch({ ballY: 2.2, ballSpeed: 14, handling: 0.55, inSix: false, traffic: 3 }),
    ).toBe(true);
    expect(
      preferKeeperPunch({ ballY: 1.2, ballSpeed: 6, handling: 0.85, inSix: true, traffic: 0 }),
    ).toBe(false);
  });

  it("rewards a timed jump in the header window", () => {
    const flat = make("flat", 0, 0, { heading: 75, jumping: 80 });
    const spring = make("spring", 0, 0, { heading: 75, jumping: 80 });
    spring.jumpDuration = 0.26;
    spring.jumpTimer = 0.15; // mid-hop peak
    const ball = new Ball();
    ball.y = 1.9;
    ball.vy = -2.5;
    expect(aerialTimingScore(spring, ball)).toBeGreaterThan(aerialTimingScore(flat, ball));
  });

  it("prefers a controlled collect over header spam", () => {
    expect(
      shouldHeaderContest({
        ballY: 1.55,
        ballVy: -2,
        ballSpeed: 7,
        contested: false,
        heading: 0.7,
        control: 0.65,
        incomingAerial: true,
      }),
    ).toBe(false);
    expect(
      shouldHeaderContest({
        ballY: 1.55,
        contested: false,
        heading: 0.7,
        control: 0.65,
        incomingAerial: true,
        headerCooldown: 1.2,
      }),
    ).toBe(false);
    expect(
      shouldHeaderContest({
        ballY: 2.3,
        ballVy: -1,
        ballSpeed: 12,
        contested: true,
        heading: 0.55,
        control: 0.5,
        incomingAerial: true,
      }),
    ).toBe(true);
  });

  it("lets height and jumping decide close cross-side duels", () => {
    const short = make("short", 0.3, 0, {
      heading: 70,
      jumping: 45,
      heightScale: 0.92,
      side: "home",
    });
    const tall = make("tall", 0.35, 0.05, {
      heading: 70,
      jumping: 88,
      heightScale: 1.12,
      side: "away",
    });
    tall.jumpDuration = 0.26;
    tall.jumpTimer = 0.14;
    const ball = new Ball();
    ball.y = 2.0;
    ball.vy = -2.2;
    // Deterministic: always pick the stronger side when rng is extreme.
    const duel = resolveAerialDuel([short, tall], ball, () => 0.99, 1, 1.1);
    expect(duel?.winner.id).toBe("tall");
    expect(duel?.contested).toBe(true);
  });
});

describe("meeting a cross",()=>{
  it("reads an approaching delivery and carries momentum through take-off",()=>{
    const p=make("runner",0,0,{jumping:85});
    p.vx=4;
    const ball=Object.assign(new Ball(),{x:2.24,y:3.08,z:0,vx:-12,vy:-5});
    anticipateHeader(p,ball);
    expect(p.jumpTimer).toBeGreaterThan(0);
    movePlayer(p,.1,-1,0,true,false);
    expect(p.x).toBeCloseTo(.4);
    p.jumpTimer=0;
    anticipateHeader(p,ball);
    expect(p.jumpTimer).toBe(0);
  });

  it("a high cross clears a late or descending jumper, even with high heading",()=>{
    const p=make("target",0,0,{jumping:90,heading:95});
    const ball=Object.assign(new Ball(),{x:.32,z:0,y:2.28,vy:-3,vx:-12});
    expect(canMeetAerial(p,ball,12)).toBe(false);
    p.jumpDuration=.5;
    p.jumpTimer=.3;
    expect(canMeetAerial(p,ball,12)).toBe(true);
    p.jumpTimer=.05;
    expect(canMeetAerial(p,ball,12)).toBe(false);
    p.jumpTimer=.3;
    ball.x=1.7;
    expect(canMeetAerial(p,ball,12)).toBe(false);
  });

  it.each([1,-1])("rewards attacking the delivery and facing the target, direction %s",dir=>{
    const p=make("forward",0,0,{heading:90,jumping:85});
    p.jumpTimer=.3;
    p.jumpDuration=.5;
    p.facing=dir*Math.PI/2;
    p.vx=dir*4;
    const b=Object.assign(new Ball(),{x:dir*.36,z:0,y:2.2,vx:-dir*10,vy:-4});
    const score=aerialContestScore(p,b.x,b.z,b);
    const strike=()=>headerKickVector(p,"goal",dir*6,0,b,true);
    const square=strike();
    expect(square.lift).toBeLessThan(0);
    p.facing*=-1;
    p.vx*=-1;
    expect(aerialContestScore(p,b.x,b.z,b)).toBeLessThan(score);
    expect(strike().power).toBeLessThan(square.power);
    expect(strike().error).toBeGreaterThan(square.error);
  });

  it("rewards balance and composure under pressure without increasing jump height",()=>{
    const p=make("defender",0,0);
    const b=Object.assign(new Ball(),{x:0,z:.35,y:1.8,vy:-2});
    const clear=()=>headerKickVector(p,"clear",0,25,b,true);
    const reach=aerialContestReach(p,9);
    p.attrs.balance=p.attrs.composure=30;
    const rushed=clear();
    p.attrs.balance=p.attrs.composure=92;
    expect(clear().error).toBeLessThan(rushed.error);
    expect(clear().power).toBeGreaterThan(rushed.power);
    expect(aerialContestReach(p,9).yMax).toBe(reach.yMax);
  });
});

describe("individual heading technique",()=>{
  it.each([30,60,120])("sets before jumping and reads the flight earlier with better awareness at %i Hz",hz=>{
    const launch=(rating:number)=>{
      const p=make("runner",5,0,{jumping:80});
      p.attrs.attackingAwareness=p.attrs.reactions=rating;
      const ball=new Ball();
      const height=p.height+headerElevation(p,true);
      let loaded=false;
      for(let i=0;i<=hz*.4;i++){
        const t=.4-i/hz;
        Object.assign(ball,{x:p.x+10*t,vx:-10,z:0,y:height+7*t-.5*BALL_GRAVITY*t*t,vy:-7+BALL_GRAVITY*t});
        anticipateHeader(p,ball);
        if (p.headerLoad>.1) loaded=true;
        if (p.jumpTimer>0){
          expect(loaded).toBe(true);
          expect(p.headerLoad).toBe(0);
          return t;
        }
      }
      throw new Error("missed approaching cross");
    };
    expect(launch(95)).toBeGreaterThan(launch(35));
  });

  it.each([-1,1])("takes off from the planted boot and retains lift in flight on side %i",side=>{
    const p=make("jumper",0,0,{jumping:90});
    p.stride.support={foot:side,x:.14*side,z:0,load:1,cut:0};
    const ball=Object.assign(new Ball(),{x:1.5,z:0,y:3.04,vy:-5,vx:-11});
    anticipateHeader(p,ball);
    expect(p.headerLeap?.lead).toBe(-side);
    p.jumpTimer=.6*p.jumpDuration;
    const peak=headerElevation(p);
    expect(peak).toBeGreaterThan(.3);
    p.energy.value=.1;
    expect(headerElevation(p)).toBe(peak);
  });

  it("loses lift and takes longer to land when reaching backwards",()=>{
    const jump=(z:number)=>{
      const p=make("jumper",0,0,{jumping:85});
      p.facing=0;
      anticipateHeader(p,Object.assign(new Ball(),{x:0,z,y:3.05,vy:-5}));
      expect(p.jumpTimer).toBeGreaterThan(0);
      return p;
    };
    const balanced=jump(.2), stretched=jump(-.78);
    expect(stretched.headerLeap!.peak).toBeLessThan(balanced.headerLeap!.peak);
    expect(stretched.jumpRecovery).toBeGreaterThan(balanced.jumpRecovery);
  });

  it.each([-1,1])("rewards getting across a delivery from flank %i without contact at distance",side=>{
    const a=make("a",0,-.34*side), b=make("b",0,.34*side,{side:"away"});
    a.facing=b.facing=Math.PI/2;
    const ball=Object.assign(new Ball(),{x:0,z:0,y:1.8,vz:12*side,vy:-3});
    expect(resolveAerialDuel([b,a],ball,()=>.55)?.winner).toBe(a);
    ball.vz*=-1;
    expect(resolveAerialDuel([a,b],ball,()=>.45)?.winner).toBe(b);
    expect(headerLeverage(a,b,ball).brace*headerLeverage(b,a,ball).brace).toBeLessThan(0);
    b.z=3;
    expect(headerLeverage(a,b,ball)).toEqual({bonus:0,brace:0});
  });

  it("carries more of the cross through a glancing header than a square one",()=>{
    const p=make("striker",0,0,{heading:70});
    p.facing=Math.PI/2;
    const ball=Object.assign(new Ball(),{x:.2,z:0,y:1.8,vz:-15,vy:-2});
    const hit=()=>headerKickVector(p,"goal",7,0,ball,true);
    const clean=hit();
    ball.z=.63;
    const edge=hit();
    expect(edge.vz).toBeLessThan(clean.vz);
    expect(edge.error).toBeGreaterThan(clean.error);
    expect(edge.power).toBeLessThan(clean.power);
  });
});

it("stays grounded when a driven cross passes beyond the reachable shoulder",()=>{
  const p=make("runner",0,0,{heading:85,jumping:85,heightScale:1.05});
  p.vx=-.52;
  p.vz=-3.53;
  const ball=Object.assign(new Ball(),{x:1.39,z:1.74,y:2.68,vx:-2.2,vz:-19.2,vy:-4.22,spinX:.23,spinY:-.2});
  anticipateHeader(p,ball);
  expect(p.jumpTimer).toBe(0);
  ball.x=.4;
  anticipateHeader(p,ball);
  expect(p.jumpTimer).toBeGreaterThan(0);
});

describe("penalty-area shoulder duels",()=>{
  const cross=()=>Object.assign(new Ball(),{x:44,y:2,z:0,vz:-10,vy:-3});
  function pair(){
    const a=make("attacker",43.62,0,{heading:80,jumping:85});
    const b=make("marker",44.38,0,{side:"away",heading:80,jumping:85});
    a.facing=b.facing=0;
    return {a,b,ball:cross()};
  }

  it.each([30,60,120])("rewards an established shoulder over a late jump at %i Hz",hz=>{
    const {a,b,ball}=pair();
    b.facing=Math.PI/2;
    for(let i=0;i<hz/2;i++) updateBoxDuels([b,a],ball,1/hz);
    expect(a.boxContact!.brace).toBeGreaterThan(b.boxContact!.brace);
    expect(a.boxContact!.strain).toBeLessThan(b.boxContact!.strain);
    const held=headerLeverage(a,b,ball).bonus;
    const brace=a.boxContact!.brace;
    a.jumpTimer=.3;
    updateBoxDuels([a,b],ball,1/hz);
    expect(a.boxContact!.brace).toBe(brace);
    a.boxContact=undefined;
    updateBoxDuels([b,a],ball,1/hz);
    expect(a.boxContact!.brace).toBe(0);
    expect(headerLeverage(a,b,ball).bonus).toBeLessThan(held);
  });

  it("changes contact resistance and precision without moving the ball or extending reach",()=>{
    const {a,b,ball}=pair();
    Object.assign(a.attrs,{strength:95,balance:94,attackingAwareness:92});
    Object.assign(b.attrs,{strength:42,balance:38,defensiveAwareness:41});
    b.energy.value=.3;
    a.x=43.7; b.x=44.3;
    for(let i=0;i<30;i++) updateBoxDuels([a,b],ball,1/60);
    const pressure=headerKickVector(b,"clear",30,2,ball,true);
    expect(b.boxContact!.strain).toBeGreaterThan(a.boxContact!.strain);
    separatePlayers([a,b],true);
    expect(43.7-a.x).toBeLessThan(b.x-44.3);
    const reach=aerialContestReach(b,10);
    updateBoxDuels([a,b],ball,1/60,true,new Set([a.id]));
    expect(b.boxContact).toBeUndefined();
    expect(headerKickVector(b,"clear",30,2,ball,true).error).toBeLessThan(pressure.error);
    expect(aerialContestReach(b,10)).toEqual(reach);
    expect(ball.x).toBe(44);
  });

  it("reduces spring under pressure and absorbs the landing without prolonging the leap",()=>{
    const {a,b,ball}=pair();
    const open=make("open",a.x,0,{heading:80,jumping:85});
    a.vx=open.vx=4;
    open.facing=a.facing;
    Object.assign(ball,{x:a.x+2.24,y:3.08,vx:-12,vy:-5,vz:0});
    for(let i=0;i<12;i++) updateBoxDuels([a,b],ball,1/60);
    anticipateHeader(a,ball);
    anticipateHeader(open,ball);
    expect(a.jumpTimer).toBeGreaterThan(0);
    expect(a.jumpTimer).toBe(open.jumpTimer);
    expect(a.headerLeap!.peak).toBeLessThan(open.headerLeap!.peak);
    expect(a.jumpRecovery).toBeGreaterThan(open.jumpRecovery);
  });

  it("pairs only the nearest available rival and releases outside the box",()=>{
    const {a,b,ball}=pair();
    const other=make("other",42.7,0,{side:"away"});
    updateBoxDuels([other,b,a],ball,1/60);
    expect(a.boxContact?.rivalId).toBe(b.id);
    expect(other.boxContact).toBeUndefined();
    b.sliding=true;
    updateBoxDuels([a,b,other],ball,1/60);
    expect(a.boxContact?.rivalId).toBe(other.id);
    expect(b.boxContact).toBeUndefined();
    a.x=15; other.x=15.8;
    updateBoxDuels([a,b,other],ball,1/60,true);
    expect(a.boxContact).toBeUndefined();
    expect(other.boxContact).toBeUndefined();
  });
});
