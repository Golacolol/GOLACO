import { expect, it } from "vitest";
import { BALL_RADIUS } from "../constants";
import { Player } from "../players/Player";
import { Ball } from "./Ball";
import { readBodyPass, cushionPass, dropToFeet } from "./BodyControl";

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
