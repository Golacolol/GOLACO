import {expect,it} from "vitest";
import {Player} from "../players/Player";
import type {PlayerAttributes} from "../../data/schema";
import {attackingPass,clearance,placeShot,runLane} from "./ArcadeAttack";
import {END} from "./SoccerEngine";

function player(slot:string,x:number,z:number,dir:number) {
  const p=new Player({id:slot,name:slot,displayName:slot,slot,shirtNumber:1,side:"home",
    position:slot==="GK"?"GK":"ST",overall:80,
    attrs:{finishing:82,control:80,composure:84,balance:75,stamina:80} as PlayerAttributes});
  Object.assign(p,{attackSign:dir,x:x*dir,z:z*dir,facing:dir*Math.PI/2});
  return p;
}

it.each([1,-1])("coordinates diagonal, far and late arrivals in direction %i",dir=>{
  const carrier=player("RM",26,12,dir);
  const target=(slot:string)=>runLane(player(slot,15,0,dir),carrier,26,END);
  expect(target("ST")).toEqual({x:30*dir,z:3*dir});
  expect(target("LM")).toEqual({x:29*dir,z:-5*dir});
  expect(target("CM")).toEqual({x:25*dir,z:-1.2*dir});
  expect(target("LCB")).toBeUndefined();
  expect(target("LST")!.z).not.toBe(target("RST")!.z);
  expect(target("LCM")!.x*dir).toBeLessThan(target("RCM")!.x*dir);
});

it.each([1,-1])("leads a runner but rejects a moving interception in direction %i",dir=>{
  const p=player("CM",5,0,dir),q=player("ST",16,0,dir);
  const keeper=player("GK",34,0,dir),marker=player("CB",12,3,dir);
  const pass=()=>attackingPass(p,[p,q],[keeper,marker],END);
  expect(pass()).toBeUndefined();
  q.vx=8*dir;
  expect(pass()?.through).toBe(true);
  expect(pass()!.point.x*dir).toBeGreaterThan(q.x*dir);
  marker.vz=-9*dir;
  expect(clearance(p,q,[marker],.5)).toBeLessThan(1);
  expect(pass()).toBeUndefined();
});

it.each([1,-1])("finds a central cutback and aims away from the keeper in direction %i",dir=>{
  const p=player("RM",31,11,dir),q=player("CM",25,1,dir),keeper=player("GK",34,2,dir);
  const choice=attackingPass(p,[p,q],[keeper],END);
  expect(choice?.through).toBe(false);
  expect(choice!.point.x*dir).toBeLessThan(p.x*dir);
  expect(placeShot(q,[keeper],END,0)*dir).toBeLessThan(0);
  keeper.z*=-1;
  expect(placeShot(q,[keeper],END,0)*dir).toBeGreaterThan(0);
});
