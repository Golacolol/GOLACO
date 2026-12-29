import { describe, expect, it } from "vitest";
import { Player } from "./Player";
import type { PlayerAttributes } from "../../data/schema";
import { autoSelectPlayer, cyclePlayer, selectLivePlayer } from "./PlayerSelection";

const attrs: PlayerAttributes = {
  pace: 70,
  passing: 60,
  longPassing: 60,
  vision: 60,
  control: 65,
  dribbling: 55,
  shooting: 40,
  finishing: 40,
  shotPower: 55,
  longShots: 40,
  defending: 70,
  strength: 70,
  stamina: 80,
  composure: 70,
  heading: 50,
  jumping: 50,
  defensiveAwareness: 75,
};

function make(
  id: string,
  x: number,
  z: number,
  slot: string,
  extra?: Partial<PlayerAttributes>,
): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 6,
    position: slot.includes("ST") ? "ST" : slot.includes("CB") ? "CB" : "CM",
    slot,
    side: "home",
    attrs: { ...attrs, ...extra },
    overall: 70,
  });
  p.x = x;
  p.z = z;
  return p;
}

describe("autoSelectPlayer", () => {
  it("prefers a goal-side centre-back over a nearer attacker when defending", () => {
    const st = make("st", 2, 0, "ST");
    const cb = make("cb", -8, 1, "CB");
    // Ball near the striker; CB is goal-side of the threat.
    const pick = autoSelectPlayer([st, cb], "home", 4, 0, true, { possessingSide: "away" });
    expect(pick.id).toBe("cb");
  });

  it("leans to the better aerial contestant on lofted balls", () => {
    // Same role/distance — only aerial tools differ.
    const short = make("short", 2, 0, "CB", { heading: 35, jumping: 30 });
    const tall = new Player({
      id: "tall",
      name: "tall",
      displayName: "tall",
      shirtNumber: 5,
      position: "CB",
      slot: "CB",
      side: "home",
      attrs: { ...attrs, heading: 92, jumping: 94 },
      overall: 70,
      appearance: { heightScale: 1.16 },
    });
    tall.x = 2;
    tall.z = 0.2;
    const pick = autoSelectPlayer([short, tall], "home", 0, 0, true, {
      possessingSide: "away",
      aerial: true,
    });
    expect(pick.id).toBe("tall");
  });
});

it("swaps between the two nearest available players, including a keeper", () => {
  const far = make("far", 10, 0, "ST");
  const cb = make("cb", 2, 0, "CB");
  const keeper = make("keeper", 0, 1, "GK");
  const off = make("off", 0, 0, "CB");
  off.sentOff = true;
  const players = [far, cb, off, keeper];
  expect(cyclePlayer(players, "home", far, 0, 0)).toBe(keeper);
  expect(cyclePlayer(players, "home", keeper, 0, 0)).toBe(cb);
  expect(cyclePlayer(players, "home", cb, 0, 0)).toBe(keeper);
  expect(cyclePlayer(players, "home", keeper, 11, 0)).toBe(far);
  expect(cyclePlayer([cb, off], "home", cb, 0, 0)).toBe(cb);
});

it("cycles positions both ways or picks the nearest eligible player in each line", () => {
  const gk = make("gk",-45,0,"GK"), cb = make("cb",-8,0,"CB"), cm = make("cm",0,0,"CM");
  const st = make("st",5,0,"ST"), off = make("off",1,0,"ST");
  off.sentOff = true;
  const team = [st,off,cm,cb,gk];
  expect(cyclePlayer(team,"home",cm,0,0,-1,"role")).toBe(cb);
  expect(cyclePlayer(team,"home",cm,0,0,1,"role")).toBe(st);
  expect(cyclePlayer(team,"home",st,0,0,1,"position")).toBe(gk);
  expect(cyclePlayer(team,"home",gk,0,0,-1,"position")).toBe(st);
  expect(cyclePlayer(team,"home",cm,0,0,-1,"nearest")).toBe(st);
});

it("holds an even contest but switches for a clear interception or a recovering defender",()=>{
  const current=make("a",-2,0,"CB"), other=make("b",3,0,"CB");
  const ball={x:.6,z:0,vx:0,vz:0};
  const choose=()=>selectLivePlayer([other,current],current,ball,null,false);
  expect(choose()).toBe(current);
  ball.vx=11;
  expect(choose()).toBe(other);
  ball.vx=0;
  current.slideRecoverTimer=.4;
  expect(choose()).toBe(other);
  other.sentOff=true;
  expect(choose()).toBe(current);
});

it("hands a high cross to the far defender while keeping a low block with the near one",()=>{
  const near=make("near",0,0,"CB"), far=make("far",13,3,"CB");
  const ball={x:0,z:0,vx:16,vz:0};
  const team=[near,far];
  const contact={x:13,z:3,t:.86};
  expect(selectLivePlayer(team,near,ball,null,true,contact)).toBe(far);
  expect(selectLivePlayer(team,near,ball,null,true)).toBe(near);
  expect(selectLivePlayer(team,near,ball,null,false,contact)).toBe(near);
  expect(selectLivePlayer(team,near,ball,null,true,{...contact,t:.08})).toBe(near);
  far.sentOff=true;
  expect(selectLivePlayer(team,near,ball,null,true,contact)).toBe(near);
});

it("leaves control with the upright defender when the nearer one is getting up",()=>{
  const near=make("near",0,0,"CB"), other=make("other",1,0,"CB");
  near.getUpTimer=.5;
  expect(selectLivePlayer([near,other],near,{x:0,z:0,vx:0,vz:0},null,false)).toBe(other);
});
