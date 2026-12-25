import { expect, it } from "vitest";
import { BALL_RADIUS } from "../constants";
import { Player } from "../players/Player";
import { Ball } from "./Ball";
import { bodyReadSince, readBodyPass, receiveBodyDrop, cushionPass, dropToFeet } from "./BodyControl";

function setup(skill=85) {
  const p=new Player({id:"8",name:"Receiver",displayName:"Receiver",shirtNumber:8,
    side:"home",slot:"CM",position:"CM",preferredFoot:"L",overall:skill,
    attrs:{pace:78,passing:72,longPassing:60,vision:75,control:skill,dribbling:70,
      shooting:70,finishing:70,shotPower:83,longShots:65,defending:40,strength:70,
      stamina:80,composure:skill,agility:skill,balance:skill,reactions:skill}});
  p.x=p.z=p.facing=0;
  const b=Object.assign(new Ball(),{x:0,z:.33,y:1.34*p.appearance.heightScale,vz:-10,vy:-2});
  return {p,b};
}

it("reads the flight without claiming an unreachable or deflected pass",()=>{
  const {p,b}=setup();
  b.z=2; b.y=1.97;
  expect(readBodyPass(p,b)?.lead).toBeGreaterThan(0);
  expect(b.z).toBe(2);
  b.vz=7;
  expect(readBodyPass(p,b)).toBeUndefined();
  b.z=-.4;
  expect(readBodyPass(p,b)).toBeUndefined();
});

it("rewards a prepared, balanced reception and penalises pressure and side-on contact",()=>{
  const {p,b}=setup();
  const touch=()=>cushionPass(p,b,readBodyPass(p,b)!, .22,0);
  const clean=touch();
  expect(clean.quality).toBeGreaterThan(cushionPass(p,b,clean,0,0).quality);
  expect(clean.quality).toBeGreaterThan(cushionPass(p,b,clean,.22,.8).quality);
  p.facing=1.2;
  expect(touch().quality).toBeLessThan(clean.quality);
  const weak=setup(35);
  const heavy=cushionPass(weak.p,weak.b,readBodyPass(weak.p,weak.b)!,.22,0);
  expect(heavy.vz).toBeGreaterThan(clean.vz);
  expect(heavy.duration).toBeGreaterThan(clean.duration);
});

it.each([.94,1.34])("brings a %sm ball down continuously at different frame rates",height=>{
  const {p,b}=setup();
  b.y=height*p.appearance.heightScale;
  const read=readBodyPass(p,b)!;
  expect(read.kind).toBe(height<1.1?"thigh":"chest");
  expect(read.right).toBe(false);
  const touch=cushionPass(p,b,read,.2,0);
  const copy={...b}, other={...touch};
  expect(dropToFeet(b,touch,1/60)).toBe(false);
  expect(b.y).toBeLessThan(copy.y);
  expect(b.y).toBeGreaterThan(.7);
  for(let i=0;i<60;i++) dropToFeet(b,touch,1/60);
  dropToFeet(copy,other,1);
  expect(b.y).toBe(BALL_RADIUS);
  expect(b.z).toBeCloseTo(copy.z,6);
});

it.each([.94,1.34])("directs the body drop from %sm to either boot without steering the released ball",height=>{
  for(const side of [-1,1]){
    const {p,b}=setup();
    b.y=height*p.appearance.heightScale;
    const read=readBodyPass(p,b)!;
    const touch=cushionPass(p,b,read,.2,0,{x:side,z:0});
    const late=cushionPass(p,b,read,0,0,{x:side,z:0});
    expect(touch.turn*side).toBeGreaterThan(late.turn*side);
    expect(touch.vx*side).toBeGreaterThan(0);
    const vx=touch.vx;
    dropToFeet(b,touch,touch.duration*.5);
    p.vx=-5*side;
    dropToFeet(b,touch,touch.duration);
    expect(b.x).toBeCloseTo(vx*touch.duration,6);
    p.firstTouchTimer=.15;
    expect(receiveBodyDrop(p,b,touch,0)?.foot).toBe(side);
    p.x+=side*3;
    expect(receiveBodyDrop(p,b,touch,0)).toBeUndefined();
  }
});

it("chooses the free thigh centrally and penalises lifting the loaded leg",()=>{
  const {p,b}=setup();
  b.y=.93*p.appearance.heightScale;
  p.stride.support={x:-.1,z:0,load:1,cut:0,foot:-1};
  expect(readBodyPass(p,b)?.right).toBe(true);
  b.x=-.17;
  const read=readBodyPass(p,b)!;
  expect(read.right).toBe(false);
  const loaded=cushionPass(p,b,read,.2,0);
  p.stride.support=undefined;
  expect(cushionPass(p,b,read,.2,0).quality).toBeGreaterThan(loaded.quality);
});

it("resets preparation on a change of thigh or late deflection",()=>{
  const {p,b}=setup();
  b.y=.93*p.appearance.heightScale;
  const read=readBodyPass(p,b)!;
  const prior={...read,since:1};
  expect(bodyReadSince(prior,read,1.2)).toBe(1);
  expect(bodyReadSince(prior,{...read,right:!read.right},1.2)).toBe(1.2);
  expect(bodyReadSince(prior,{...read,across:.32},1.2)).toBe(1.2);
});

it("retains more of the crossing velocity on a rushed body touch",()=>{
  const {p,b}=setup();
  b.vx=8;
  const read=readBodyPass(p,b)!;
  const clean=cushionPass(p,b,read,.2,0);
  const rushed=cushionPass(p,b,read,0,.85);
  expect(rushed.vx).toBeGreaterThan(clean.vx);
  expect(rushed.duration).toBeGreaterThan(clean.duration);
  b.vx=0;b.vz=8;b.vy=0;
  expect(readBodyPass(p,b)).toBeUndefined();
});
