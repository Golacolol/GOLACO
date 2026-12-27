import { Ball } from "../ball/Ball";
import { updateTeamAI } from "./TeamAI";
import { describe, expect, it } from "vitest";
import type { PlayerAttributes } from "../../data/schema";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import { Player } from "../players/Player";
import { applySetPieceShape, boxMovement, chooseCorner, deliveryMovement, releaseMarks, setPieceTarget, throwMovement } from "./SetPieceAI";
import { inPenaltyArea, inSixYardArea } from "../pitch/PitchZones";

const attrs: PlayerAttributes = {
  pace: 70, passing: 60, longPassing: 60, vision: 60, control: 60, dribbling: 60,
  shooting: 50, finishing: 50, shotPower: 55, longShots: 45, defending: 60, strength: 70, stamina: 80, composure: 70,
};

function make(id: string, slot: string, side: "home" | "away", shirtNumber = 8, ability: Partial<PlayerAttributes> = {}): Player {
  const p = new Player({
    id, name: id, displayName: id, shirtNumber,
    position: slot.includes("ST") ? "ST" : slot === "GK" ? "GK" : "CM",
    slot, side, attrs: {...attrs,...ability}, overall: 70,
  });
  return p;
}

describe("set pieces", () => {
  it("puts both teams into a corner shape around the right goal", () => {
    const taker = make("taker", "RM", "home");
    taker.x = HALF_LENGTH - 0.5;
    taker.z = HALF_WIDTH - 0.5;
    const st = make("st", "RST", "home");
    const cb = make("cb", "LCB", "home");
    const defGk = make("gk", "GK", "away");
    const defCb = make("dcb", "RCB", "away");
    const ctx = { kind: "CORNER" as const, takingSide: "home" as const, ballX: HALF_LENGTH - 0.45, ballZ: HALF_WIDTH - 0.42, takerId: taker.id };
    applySetPieceShape([taker, st, cb, defGk, defCb], ctx);
    expect(taker.x).toBeCloseTo(HALF_LENGTH - 0.5, 1);
    expect(st.distTo(HALF_LENGTH, 0)).toBeLessThan(cb.distTo(HALF_LENGTH, 0));
    expect(defGk.x).toBeGreaterThan(HALF_LENGTH - 3);
    expect(Math.abs(defGk.z)).toBeLessThan(1.5);
    expect(Math.abs(defCb.x)).toBeGreaterThan(30);
  });

  it("soft corner shape only sets desired marks so players must run into position", () => {
    const st = make("st", "RST", "home");
    st.x = 0;
    st.z = 0;
    const defCb = make("dcb", "RCB", "away");
    defCb.x = 10;
    defCb.z = 8;
    const ctx = {
      kind: "CORNER" as const,
      takingSide: "home" as const,
      ballX: HALF_LENGTH - 0.45,
      ballZ: HALF_WIDTH - 0.42,
      takerId: "taker",
    };
    applySetPieceShape([st, defCb], ctx, { soft: true });
    expect(st.x).toBe(0);
    expect(defCb.x).toBe(10);
    expect(Math.hypot(st.desiredX - st.x, st.desiredZ - st.z)).toBeGreaterThan(20);
    expect(Math.hypot(defCb.desiredX - defCb.x, defCb.desiredZ - defCb.z)).toBeGreaterThan(15);
  });

  it("builds a defensive wall on a shooting-range free kick", () => {
    const wall = make("cb", "LCB", "away");
    const ctx = { kind: "FREE_KICK" as const, takingSide: "home" as const, ballX: 24, ballZ: 4, takerId: "taker" };
    const spot = setPieceTarget(wall, ctx);
    const dist = Math.hypot(spot.x - 24, spot.z - 4);
    expect(dist).toBeGreaterThan(8);
    expect(dist).toBeLessThan(12);
    expect(spot.x).toBeGreaterThan(24);
  });

  it("only nudges the defending block toward a throw-in instead of teleporting the whole team", () => {
    const dcb = make("dcb", "RCB", "away");
    dcb.anchorX = 18;
    dcb.anchorZ = 6;
    dcb.x = 18;
    dcb.z = 6;
    const dst = make("st", "RST", "away");
    dst.anchorX = -14;
    dst.anchorZ = -5;
    dst.x = -14;
    dst.z = -5;
    const ctx = { kind: "THROW_IN" as const, takingSide: "home" as const, ballX: 8, ballZ: HALF_WIDTH - 0.4 };
    const cbSpot = setPieceTarget(dcb, ctx);
    const stSpot = setPieceTarget(dst, ctx);
    expect(Math.abs(cbSpot.x - dcb.anchorX)).toBeLessThan(8);
    expect(Math.abs(cbSpot.z - dcb.anchorZ)).toBeLessThan(8);
    expect(Math.abs(stSpot.x - dst.anchorX)).toBeLessThan(8);
    expect(Math.hypot(cbSpot.x - 8, cbSpot.z - ctx.ballZ)).toBeGreaterThan(12);
  });

  it("keeps opposition outside the box and behind the last defender on a goal kick", () => {
    const ballX = -HALF_LENGTH + 5.5;
    const ballZ = 4;
    const ctx = { kind: "GOAL_KICK" as const, takingSide: "home" as const, ballX, ballZ, takerId: "gk" };
    const takingCb = make("hcb", "LCB", "home");
    const oppGk = make("agk", "GK", "away");
    const oppCb = make("acb", "RCB", "away");
    const oppSt = make("ast", "RST", "away");
    const oppCm = make("acm", "LCM", "away");
    const lastDefX = ballX + 12;
    const boxEdge = -HALF_LENGTH + 16.5;

    for (const p of [oppGk, oppCb, oppSt, oppCm]) {
      const spot = setPieceTarget(p, ctx);
      expect(spot.x).toBeGreaterThan(boxEdge + 1);
      if (!p.isGK) expect(spot.x).toBeGreaterThanOrEqual(lastDefX + 1);
    }
    const takingSpot = setPieceTarget(takingCb, ctx);
    expect(takingSpot.x).toBeCloseTo(lastDefX, 0);
    const oppGkSpot = setPieceTarget(oppGk, ctx);
    expect(oppGkSpot.x).toBeGreaterThan(HALF_LENGTH - 3);
  });

  it("keeps free-kick attackers near the kick and builds a wall / offside line", () => {
    const ballX = HALF_LENGTH - 20;
    const ballZ = 6;
    const ctx = {
      kind: "FREE_KICK" as const,
      takingSide: "home" as const,
      ballX,
      ballZ,
      takerId: "taker",
      endsFlipped: false,
    };
    const attSt = make("st", "RST", "home");
    const attCm = make("cm", "LCM", "home");
    const defGk = make("gk", "GK", "away");
    const defCb = make("cb", "LCB", "away");
    const wall = make("wall", "RCM", "away");
    const attSpot = setPieceTarget(attSt, ctx);
    const cmSpot = setPieceTarget(attCm, ctx);
    const gkSpot = setPieceTarget(defGk, ctx);
    const cbSpot = setPieceTarget(defCb, ctx);
    const wallSpot = setPieceTarget(wall, ctx);
    expect(inPenaltyArea(attSpot.x, attSpot.z, "away")).toBe(false);
    expect(inSixYardArea(attSpot.x, attSpot.z, "away")).toBe(false);
    expect(inSixYardArea(cbSpot.x, cbSpot.z, "away")).toBe(false);
    expect(Math.abs(gkSpot.x)).toBeGreaterThan(HALF_LENGTH - 2);
    // Attackers should not abandon the kick for the far box edge.
    expect(Math.hypot(attSpot.x - ballX, attSpot.z - ballZ)).toBeLessThan(22);
    expect(Math.hypot(cmSpot.x - ballX, cmSpot.z - ballZ)).toBeLessThan(18);
    expect(Math.hypot(wallSpot.x - ballX, wallSpot.z - ballZ)).toBeGreaterThan(8);
    expect(Math.hypot(wallSpot.x - ballX, wallSpot.z - ballZ)).toBeLessThan(13);
  });

  it("keeps midfield free-kick attackers close to the ball instead of the box", () => {
    const ctx = {
      kind: "FREE_KICK" as const,
      takingSide: "home" as const,
      ballX: 0,
      ballZ: 4,
      takerId: "taker",
      endsFlipped: false,
    };
    const attSt = make("st", "RST", "home");
    const spot = setPieceTarget(attSt, ctx);
    expect(Math.abs(spot.x)).toBeLessThan(20);
    expect(Math.hypot(spot.x - 0, spot.z - 4)).toBeLessThan(18);
  });

  it("keeps everyone except GK and taker outside the box for a penalty", () => {
    const ballX = HALF_LENGTH - 11;
    const ctx = {
      kind: "PENALTY" as const,
      takingSide: "home" as const,
      ballX,
      ballZ: 0,
      takerId: "taker",
      endsFlipped: false,
    };
    const attSt = make("st", "RST", "home");
    const defCb = make("cb", "RCB", "away");
    const defGk = make("gk", "GK", "away");
    const attSpot = setPieceTarget(attSt, ctx);
    const cbSpot = setPieceTarget(defCb, ctx);
    const gkSpot = setPieceTarget(defGk, ctx);
    expect(inPenaltyArea(attSpot.x, attSpot.z, "away")).toBe(false);
    expect(inPenaltyArea(cbSpot.x, cbSpot.z, "away")).toBe(false);
    expect(Math.abs(gkSpot.x)).toBeGreaterThan(HALF_LENGTH - 1.5);
    // Both teams should hold the edge of the box, not flee deep.
    expect(Math.abs(attSpot.x)).toBeGreaterThan(HALF_LENGTH - 20);
    expect(Math.abs(cbSpot.x)).toBeGreaterThan(HALF_LENGTH - 20);
  });
});

it("spreads a five-player wall on both ends, keeps runners onside and excludes dismissals", () => {
  const slots = ["GK","LB","LCB","RCB","RB","LCM","RCM","LM","RM","LST","RST"];
  for (const endsFlipped of [false,true]) for (const z of [-8,0,8]) {
    const dir = endsFlipped ? -1 : 1;
    const players = (["home","away"] as const).flatMap(side=>slots.map(slot=>{
      const p=make(side+slot,slot,side);
      p.attackSign=(side==="home"?dir:-dir) as 1|-1;
      return p;
    }));
    const ballX=dir*(HALF_LENGTH-20);
    const ctx={kind:"FREE_KICK" as const, takingSide:"home" as const, ballX, ballZ:z, endsFlipped, takerId:"homeLM"};
    players.find(p=>p.id==="awayRM")!.sentOff=true;
    const marks=applySetPieceShape(players,ctx);
    expect(marks.has("awayRM")).toBe(false);
    const opponents=players.filter(p=>p.side==="away"&&!p.sentOff);
    const wall=opponents.filter(p=>p.distTo(ballX,z)<9.6);
    expect(wall).toHaveLength(5);
    for(const p of opponents) expect(p.distTo(ballX,z)).toBeGreaterThanOrEqual(9.15);
    const line=opponents.map(p=>p.x*dir).sort((a,b)=>b-a)[1];
    for(const p of players.filter(p=>p.side==="home")) {
      expect(p.x*dir).toBeLessThanOrEqual(line);
      for (const q of wall) expect(p.distTo(q.x,q.z)).toBeGreaterThan(1);
    }
    for(const p of wall) {
      const nearest=Math.min(...wall.filter(q=>q!==p).map(q=>p.distTo(q.x,q.z)));
      expect(nearest).toBeCloseTo(.68);
    }
  }
});

it("moves receivers and markers during the run-up while the wall stays planted", () => {
  const slots = ["GK","LB","LCB","RCB","RB","LCM","RCM","LM","RM","LST","RST"];
  const players = (["home","away"] as const).flatMap(side=>slots.map((slot,i)=>{
    return make(side+slot,slot,side,i+1);
  }));
  const ball = new Ball();
  ball.x=HALF_LENGTH-20;
  ball.z=3;
  const ctx={kind:"FREE_KICK" as const,takingSide:"home" as const,ballX:ball.x,ballZ:ball.z,takerId:"homeLM"};
  const marks=applySetPieceShape(players,ctx);
  const moving = new Set<string>();
  for (let i=0;i<120;i++) {
    for (const side of ["home","away"] as const) {
      updateTeamAI(players,side,ball,"home",1/60,new Set([ctx.takerId]),{
        setPiece:{...ctx,marks,setupTime:i/60},
      });
    }
    for (const p of players) {
      const m=marks.get(p.id);
      if (!m) continue;
      if (m.wall) expect(p.distTo(m.x,m.z)).toBeLessThan(.01);
      if (p.side==="away") expect(p.distTo(ball.x,ball.z)).toBeGreaterThanOrEqual(9.15);
      if (p.distTo(m.x,m.z)>.2) moving.add(p.side);
    }
  }
  expect(moving).toEqual(new Set(["home","away"]));
});

it("favours the box while varying delivery and rerolling repeated routines",()=>{
  const rolls=Array.from({length:100},(_,i)=>chooseCorner(50,undefined,()=>(i+.5)/100));
  expect(rolls.filter(s=>s==="short")).toHaveLength(18);
  expect(rolls.filter(s=>s==="edge")).toHaveLength(8);
  expect(rolls.filter(s=>s==="near_post" || s==="centre" || s==="far_post")).toHaveLength(74);
  const repeat=[.1,.99];
  expect(chooseCorner(50,"short",()=>repeat.shift()!)).toBe("far_post");
});

it.each([-1,1])("pairs three throw options with distinct markers who track a change of direction on flank %i",flank=>{
  const runners=["LM","CM","ST"].map(slot=>make("a"+slot,slot,"home"));
  const markers=["RB","CM","CB","LB"].map(slot=>make("d"+slot,slot,"away"));
  const players=[...runners,...markers];
  const ctx={kind:"THROW_IN" as const,takingSide:"home" as const,ballX:8,ballZ:flank*HALF_WIDTH};
  const marks=applySetPieceShape(players,ctx);
  const paired=markers.filter(p=>marks.get(p.id)?.runnerId);
  expect(new Set(paired.map(p=>marks.get(p.id)?.runnerId)).size).toBe(3);
  for(const marker of paired){
    const base=marks.get(marker.id)!;
    const q=runners.find(r=>r.id===base.runnerId)!;
    const before=throwMovement(marker,ctx,players,base);
    q.x+=2;
    q.z-=flank;
    const after=throwMovement(marker,ctx,players,base);
    expect(after.x-before.x).toBeCloseTo(2);
    expect(after.z*flank).toBeLessThan(q.z*flank);
    expect(after.x).toBeGreaterThan(q.x);
    expect(Math.hypot(after.x-ctx.ballX,after.z-ctx.ballZ)).toBeGreaterThan(2);
  }
});

describe("timed restart runs",()=>{
  const slots=["GK","LB","LCB","RCB","RB","LCM","RCM","LM","RM","LST","RST"];
  function setup(kind:"CORNER"|"FREE_KICK",dir:number,flank:number) {
    const players=(["home","away"] as const).flatMap(side=>slots.map((slot,i)=>{
      const p=make(side+slot,slot,side,i+1);
      p.attackSign=side==="home"?dir:-dir;
      return p;
    }));
    const ctx={kind,takingSide:"home" as const,takerId:"homeLM",endsFlipped:dir<0,
      ballX:dir*(HALF_LENGTH-(kind==="CORNER" ? .45 : 21)),ballZ:flank*(kind==="CORNER"?HALF_WIDTH-.45:6)};
    const marks=applySetPieceShape(players,ctx);
    return {players,ctx:{...ctx,marks},marks};
  }

  it.each(["CORNER","FREE_KICK"] as const)("keeps four separate runs, markers and spare cover at %s",kind=>{
    for(const dir of [-1,1]) for(const flank of [-1,1]){
      const {players,ctx,marks}=setup(kind,dir,flank);
      const runs=players.filter(p=>marks.get(p.id)?.lane);
      const markers=players.filter(p=>marks.get(p.id)?.runnerId);
      expect(runs).toHaveLength(4);
      expect(markers.map(p=>marks.get(p.id)!.runnerId).sort()).toEqual(runs.map(p=>p.id).sort());
      expect(markers.every(p=>p.side==="away" && !p.isGK && !marks.get(p.id)?.wall)).toBe(true);
      const land={x:dir*(HALF_LENGTH-8),z:0};
      const delivery={...ctx,phase:"delivery" as const,deliveryAge:.95};
      const targets=new Map(runs.map(p=>{
        const m=marks.get(p.id)!;
        return [m.lane,deliveryMovement(p,delivery,players,m,land)];
      }));
      expect(targets.get("near")!.z*flank).toBeGreaterThan(4);
      expect(targets.get("far")!.z*flank).toBeLessThan(-4);
      expect(targets.get("edge")!.x*dir).toBeLessThan(HALF_LENGTH-15);
      const spare=players.find(p=>p.side==="away"&&!p.isGK&&!marks.get(p.id)?.runnerId&&!marks.get(p.id)?.wall)!;
      expect(deliveryMovement(spare,delivery,players,marks.get(spare.id)!,land)).toEqual({x:spare.x,z:spare.z});
    }
  });

  it.each([30,60,120])("tracks runners through the free-kick wind-up and contests the drifting cross at %i Hz",hz=>{
    const {players,ctx,marks}=setup("FREE_KICK",1,-1);
    const ball=new Ball();
    ball.reset(ctx.ballX,ctx.ballZ);
    const skip=new Set([ctx.takerId]);
    const markers=players.filter(p=>marks.get(p.id)?.runnerId);
    for(let i=0;i<hz;i++){
      for(const side of ["home","away"] as const){
        updateTeamAI(players,side,ball,"home",1/hz,skip,{
          setPiece:{...ctx,setupTime:i/hz,releaseIn:1-i/hz},
        });
      }
      for(const p of markers) expect(p.trackedRunnerId).toBe(marks.get(p.id)!.runnerId);
    }
    // Give one defender a reachable header before the bounce. The old
    // landing estimate is ten metres away on the wrong side.
    const ready=markers[0];
    Object.assign(ready,{x:44.4,z:0,vx:0,vz:0,facing:Math.PI});
    const released=releaseMarks(players,marks);
    Object.assign(ball,{x:44,z:-3,y:2.8,vy:-3,vz:10,lastTouchSide:"home"});
    const result=updateTeamAI(players,"away",ball,null,1/hz,skip,{
      activeDelivery:true,setPiece:{...ctx,marks:released,phase:"delivery",deliveryAge:.6,landing:{x:39,z:-10}},
    });
    const first=players.find(p=>p.id===result.primaryPursuerId)!;
    expect(first.id).toBe(ready.id);
    expect(Math.abs(first.desiredZ)).toBeLessThan(3);
    const following=markers.map(p=>p.trackedRunnerId).filter(Boolean);
    expect(new Set(following).size).toBe(following.length);
  });

  it("checks away before breaking and starts the flight from the actual release position",()=>{
    const {players,ctx,marks}=setup("CORNER",1,1);
    const p=players.find(q=>marks.get(q.id)?.lane==="near")!;
    const base=marks.get(p.id)!;
    const check=boxMovement(p,{...ctx,setupTime:1,releaseIn:.8},players,base);
    const burst=boxMovement(p,{...ctx,setupTime:1.8,releaseIn:0},players,base);
    expect(check.x).toBeLessThan(burst.x-1);
    expect(burst.x).toBeLessThanOrEqual(base.x);
    p.x-=4;
    const start=releaseMarks(players,marks).get(p.id)!;
    expect(start.x).toBe(p.x);
    expect(base.x).toBeGreaterThan(start.x);
    expect(deliveryMovement(p,{...ctx,deliveryAge:0},players,start,{x:42,z:0})).toEqual({x:p.x,z:p.z});
  });

  it("rewards anticipation and fresh legs when the cross arrives early",()=>{
    const run=(skill:number,energy:number)=>{
      const p=make("st","ST","home",9,{attackingAwareness:skill,reactions:skill,agility:skill,acceleration:skill});
      p.energy.value=energy;
      return deliveryMovement(p,{kind:"CORNER",takingSide:"home",ballX:52,ballZ:33,deliveryAge:.23},
        [p],{lane:"near",x:40,z:4},{x:45,z:0}).x;
    };
    expect(run(95,1)).toBeGreaterThan(run(40,1)+2);
    expect(run(95,1)).toBeGreaterThan(run(95,.2));
  });

  it("reads a visible runner sooner than a blind-side run or an unfocused marker",()=>{
    const runner=make("st","ST","home");
    runner.x=39; runner.z=2; runner.vz=3;
    const follow=(skill:number,facing:number)=>{
      const p=make("cb","CB","away",4,{defensiveAwareness:skill,concentration:skill,reactions:skill});
      p.x=39; p.z=0; p.facing=facing;
      return deliveryMovement(p,{kind:"FREE_KICK",takingSide:"home",ballX:29,ballZ:12,deliveryAge:.22},
        [p,runner],{x:p.x,z:p.z,runnerId:runner.id},{x:44,z:1}).z;
    };
    expect(follow(95,0)).toBeGreaterThan(follow(95,Math.PI));
    expect(follow(95,0)).toBeGreaterThan(follow(35,0));
  });
});
