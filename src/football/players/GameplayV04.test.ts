import { watchBall, challengeStep, pokeTiming, slideLine, standingTackle } from "./DefensiveFootwork";
import { ballProtection, shieldSet, wantsShield } from "./Shield";
import { stagger, chasePull, tickDuel, updatePressPoses } from "./Duel";
import { kickingRight, prepareKick, strikeSetup, weakFootCost } from "./KickTechnique";
import { Ball } from "../ball/Ball";
import { carrySignature, stepDribble, shieldPressure } from "../ball/DribbleModel";
import { describe, expect, it } from "vitest";
import { computePressure } from "./PressureModel";
import { Player } from "./Player";
import type { PlayerAttributes } from "../../data/schema";
import {
  approachFromBehind,
  ballReachedFirst,
  buildTackleContext,
  isThroughOnGoal,
  resolveLooseBallSlide,
  resolveTackle,
  shouldAiAttemptTackle,
  shouldAiSlideTackle,
  slideContactQuality,
  tacklingStat,
} from "./TackleModel";
import { PlayerEnergy } from "./PlayerEnergy";
import { movePlayer, separatePlayers, contactResistance } from "./PlayerMovement";
import { resolveAttributes } from "./PlayerStats";
import type { PlayerRecord } from "../../data/schema";

const attrs = (over: Partial<PlayerAttributes> = {}): PlayerAttributes => ({
  pace: 70,
  passing: 70,
  longPassing: 70,
  vision: 70,
  control: 70,
  dribbling: 70,
  shooting: 70,
  finishing: 70,
  shotPower: 70,
  longShots: 70,
  defending: 70,
  tackling: 70,
  jumping: 70,
  strength: 70,
  stamina: 80,
  composure: 70,
  ...over,
});

function make(id: string, x: number, z: number, side: "home" | "away", over?: Partial<PlayerAttributes>, preferredFoot?: "L" | "R"): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 8,
    position: "CB",
    slot: "CB",
    side,
    preferredFoot,
    attrs: attrs(over),
    overall: 70,
  });
  p.x = x;
  p.z = z;
  return p;
}

describe("pressure model", () => {
  it("increases when defenders are nearby", () => {
    const carrier = make("c", 0, 0, "home");
    const far = computePressure(carrier, [make("d", 20, 0, "away")]);
    const near = computePressure(carrier, [make("d", 1.4, 0.2, "away", { defending: 82, pace: 80 })]);
    expect(near.value).toBeGreaterThan(far.value);
  });
});

describe("energy drain", () => {
  it("drains faster for ball-carrying sprint than walking without ball", () => {
    const walk = new PlayerEnergy(80);
    const sprintBall = new PlayerEnergy(80);
    for (let i = 0; i < 60; i++) {
      walk.update(0.05, 0.12);
      sprintBall.update(0.05, 1.25);
    }
    expect(sprintBall.value).toBeLessThan(walk.value);
  });

  it("drains much faster during a speed burst", () => {
    const sprint = new PlayerEnergy(80);
    const burst = new PlayerEnergy(80);
    for (let i = 0; i < 40; i++) {
      sprint.update(0.05, 0.9);
      burst.update(0.05, 4.8, 0.08);
    }
    expect(burst.value).toBeLessThan(sprint.value - 0.1);
  });

  it("recovers while not running at speed", () => {
    const energy = new PlayerEnergy(80);
    energy.value = 0.5;
    for (let i = 0; i < 40; i++) energy.update(0.05, 0.1);
    expect(energy.value).toBeGreaterThan(0.5);
  });

  it("recoups faster when nearly still than when jogging", () => {
    const still = new PlayerEnergy(80);
    const jog = new PlayerEnergy(80);
    still.value = 0.45;
    jog.value = 0.45;
    for (let i = 0; i < 50; i++) {
      still.update(0.05, 0.02);
      jog.update(0.05, 0.22);
    }
    expect(still.value).toBeGreaterThan(jog.value);
  });

  it("spend() cuts stamina for a slide commit", () => {
    const energy = new PlayerEnergy(80);
    energy.value = 0.7;
    energy.spend(0.09);
    expect(energy.value).toBeCloseTo(0.61, 5);
  });
});

describe("slide tackling", () => {
  it("estimates tackle timing and aerial ability separately when omitted", () => {
    const record = {
      id: "p",
      name: "p",
      displayName: "p",
      shirtNumber: 5,
      primaryPosition: "CB",
      secondaryPositions: [],
      pace: 60,
      passing: 60,
      longPassing: 60,
      vision: 60,
      control: 60,
      dribbling: 50,
      shooting: 40,
      finishing: 40,
      shotPower: 50,
      longShots: 40,
      defending: 82,
      strength: 78,
      stamina: 80,
      composure: 70,
    } as unknown as PlayerRecord;
    const resolved = resolveAttributes(record);
    expect(resolved.tackling).toBe(79);
    expect(resolved.jumping).toBe(70);
    expect(resolveAttributes({...record, jumping:99}).tackling).toBe(resolved.tackling);
  });

  it("can win possession on a close timed challenge on the ball", () => {
    const def = make("def", 0, 0, "away", { tackling: 90, defending: 88, strength: 86, jumping: 80 });
    const att = make("att", 0.7, 0, "home", { control: 55, dribbling: 50, composure: 50 });
    att.facing = Math.PI / 2;
    att.vx = 6;
    def.vx = 8;
    const ball = { x: 0.45, z: 0 };
    const ctx = buildTackleContext(def, att, ball, 0.8, true);
    expect(ctx.ballFirst).toBe(true);
    def.attrs.jumping = 1;
    expect(buildTackleContext(def, att, ball, 0.8, true)).toEqual(ctx);
    const outcomes = Array.from({ length: 50 }, () => resolveTackle(ctx));
    expect(outcomes.some((o) => o === "CLEAN_WIN" || o === "KNOCKED_LOOSE")).toBe(true);
  });

  it("fouls when catching the player from behind before the ball", () => {
    const def = make("def", -1.2, 0, "away", { tackling: 45, defending: 40 });
    const att = make("att", 0, 0, "home", { control: 80, dribbling: 80 });
    att.facing = Math.PI / 2; // facing +X
    def.facing = Math.PI / 2;
    def.vx = 11;
    const ball = { x: 1.1, z: 0 }; // ball ahead of attacker; defender hits body first
    expect(approachFromBehind(def, att)).toBeGreaterThan(0.4);
    expect(ballReachedFirst(def, att, ball)).toBe(false);
    const ctx = buildTackleContext(def, att, ball, 0.3, false);
    ctx.fromBehind = 0.85;
    ctx.ballFirst = false;
    ctx.throughOnGoal = true;
    ctx.distance = 0.7;
    ctx.slideSpeed = 12;
    const outcomes = Array.from({ length: 40 }, () => resolveTackle(ctx));
    expect(outcomes.some((o) => o === "FOUL" || o === "YELLOW_CARD" || o === "RED_CARD")).toBe(true);
  });

  it("can book a yellow for a reckless clip without DOGSO", () => {
    const def = make("def", -1.0, 0, "away", { tackling: 28, defending: 25, strength: 25, jumping: 25 });
    const att = make("att", 0, 0, "home", { control: 80, dribbling: 80 });
    att.facing = Math.PI / 2;
    def.facing = Math.PI / 2;
    def.vx = 14;
    const ctx = buildTackleContext(def, att, { x: 1.1, z: 0 }, 0.2, false);
    // Behind enough to book, shy of the hard red thresholds.
    ctx.fromBehind = 0.62;
    ctx.ballFirst = false;
    ctx.throughOnGoal = false;
    ctx.distance = 0.65;
    ctx.ballDistance = 1.25;
    ctx.slideSpeed = 14;
    const outcomes = Array.from({ length: 80 }, () => resolveTackle(ctx));
    expect(outcomes.some((o) => o === "YELLOW_CARD")).toBe(true);
  });

  it("penalises a fast body-first trip but allows a ball-first slide",()=>{
    const d=make("def",0,0,"away"), a=make("att",0,.75,"home");
    d.facing=0;
    d.vz=8;
    a.facing=Math.PI/2;
    const impact=buildTackleContext(d,a,{x:1.2,z:.75},.3,false);
    expect(resolveTackle(impact)).toBe("FOUL");
    expect(["FOUL","YELLOW_CARD","RED_CARD"]).not.toContain(resolveTackle({...impact,ballFirst:true}));
  });

  it("misses when still out of contact range", () => {
    const def = make("def", 0, 0, "away", { tackling: 40 });
    const att = make("att", 2.5, 0, "home");
    const ctx = buildTackleContext(def, att, { x: 2.5, z: 0 }, 0.1, false);
    ctx.distance = 2.5;
    ctx.ballDistance = 2.5;
    expect(resolveTackle(ctx)).toBe("MISS");
  });

  it("can claim a loose ball on a slide intercept", () => {
    const def = make("def", 0, 0, "away", { tackling: 85, jumping: 80, control: 75 });
    const outcomes = Array.from({ length: 40 }, () => resolveLooseBallSlide(def, { x: 0.6, z: 0.1, vx: 10, vz: 0 }, true));
    expect(outcomes.some((o) => o === "CLEAN_WIN" || o === "KNOCKED_LOOSE")).toBe(true);
  });

  it("does not let AI spam tackles on cooldown", () => {
    expect(shouldAiAttemptTackle(1.0, 0.9, 3, 0.5)).toBe(false);
    expect(shouldAiAttemptTackle(2.5, 0.9, 3, 0)).toBe(false);
  });

  it("AI avoids casual from-behind slides but may commit when through on goal", () => {
    const casual = shouldAiSlideTackle({
      distance: 2,
      ballDistance: 2,
      pressure: 0.7,
      possessionTime: 2,
      cooldown: 0,
      recoverTimer: 0,
      energy: 0.8,
      fromBehind: 0.8,
      throughOnGoal: false,
      ballLoose: false,
      tackling: 75,
      defensiveRole: true,
      defending: true,
      rng: () => 0.1,
    });
    expect(casual.attempt).toBe(false);

    const lastDitch = shouldAiSlideTackle({
      distance: 2.2,
      ballDistance: 2,
      pressure: 0.9,
      possessionTime: 1,
      cooldown: 0,
      recoverTimer: 0,
      energy: 0.8,
      fromBehind: 0.4,
      throughOnGoal: true,
      ballLoose: false,
      tackling: 80,
      defensiveRole: true,
      defending: true,
      rng: () => 0.05,
    });
    expect(lastDitch.attempt).toBe(true);
  });

  it("does not slide when attacking or as a forward for a loose ball", () => {
    const attacking = shouldAiSlideTackle({
      distance: 1.5,
      ballDistance: 1.5,
      pressure: 0.9,
      possessionTime: 2,
      cooldown: 0,
      recoverTimer: 0,
      energy: 0.9,
      fromBehind: 0.1,
      throughOnGoal: false,
      ballLoose: false,
      tackling: 85,
      defensiveRole: true,
      defending: false,
      rng: () => 0,
    });
    expect(attacking.attempt).toBe(false);

    const forwardLoose = shouldAiSlideTackle({
      distance: 1.2,
      ballDistance: 1.2,
      pressure: 0.5,
      possessionTime: 1,
      cooldown: 0,
      recoverTimer: 0,
      energy: 0.9,
      fromBehind: 0,
      throughOnGoal: false,
      ballLoose: true,
      tackling: 80,
      defensiveRole: false,
      defending: true,
      opponentPassInFlight: true,
      rng: () => 0,
    });
    expect(forwardLoose.attempt).toBe(false);
  });

  it("detects through-on-goal when the attacker is clear and the defender trails", () => {
    const att = make("att", -35, 0, "home");
    att.attackSign = -1; // attacking toward -X (away goal for home with ends?)
    // home attackSign defaults +1 → opp goal at +HALF_LENGTH. Put attacker near +goal with defender behind.
    const attacker = make("a", 40, 2, "home");
    attacker.vx = 6;
    const defender = make("d", 32, 2, "away");
    expect(isThroughOnGoal(attacker, defender)).toBe(true);
  });

  it("exposes tacklingStat helper", () => {
    const p = make("t", 0, 0, "home", { tackling: 91, defending: 70 });
    expect(tacklingStat(p)).toBe(91);
  });

  it("blocks movement while recovering from a missed slide", () => {
    const p = make("r", 0, 0, "home");
    p.slideRecoverTimer = 1;
    p.vx = 5;
    movePlayer(p, 0.05, 1, 0, true, false);
    expect(p.slideRecoverTimer).toBeLessThan(1);
    expect(p.speed).toBeLessThan(5);
  });
});

describe("speed burst", () => {
  it("makes the player faster and drains energy harder than a normal sprint", () => {
    const sprint = make("s", 0, 0, "home");
    const burst = make("b", 0, 0, "home");
    for (let i = 0; i < 20; i++) {
      movePlayer(sprint, 0.05, 1, 0, true, false);
      movePlayer(burst, 0.05, 1, 0, true, false, { boost: true });
    }
    expect(burst.speed).toBeGreaterThan(sprint.speed);
    expect(burst.boosting).toBe(true);
    expect(burst.energy.value).toBeLessThan(sprint.energy.value);
  });
});

describe("repeated sprint efforts", () => {
  it.each([30,60,120])("forces a held sprint down to a jog and recovers at rest (%i Hz)", hz => {
    const runner = make("runner",-49,0,"home");
    runner.facing = Math.PI/2;
    let peak = 0;
    for (let i=0;i<hz*11;i++) {
      movePlayer(runner,1/hz,1,0,true,false);
      peak = Math.max(peak, runner.speed);
    }
    expect(peak).toBeGreaterThan(8);
    expect(runner.speed).toBeLessThan(peak*.75);
    expect(runner.sprinting).toBe(false);
    expect(runner.energy.canSprint).toBe(false);
    for (let i=0;i<hz*10;i++) movePlayer(runner,1/hz,0,0,false,false);
    expect(runner.energy.canSprint).toBe(true);
    expect(runner.energy.sprintReserve).toBeLessThan(1);
    expect(runner.energy.value).toBeLessThan(1);
    expect(runner.energy.value).toBeCloseTo(runner.energy.capacity);
    movePlayer(runner,1/hz,1,0,true,false);
    expect(runner.sprinting).toBe(true);
  });

  it("cuts off a continuous boost and does not charge a stationary player",()=>{
    const p = make("boost",-40,0,"home");
    for(let i=0;i<100;i++) movePlayer(p,.05,0,0,true,false,{boost:true});
    expect(p.energy.sprintReserve).toBe(1);
    for(let i=0;i<100;i++) movePlayer(p,.05,1,0,true,false,{boost:true});
    expect(p.boosting).toBe(false);
    expect(p.sprinting).toBe(false);
    expect(p.energy.canSprint).toBe(false);
  });
});

describe("individual movement at equal pace", () => {
  it.each([30, 60, 120])("varies launch and cuts without changing sustained pace at %i Hz", hz => {
    const quick = make("quick",0,0,"home",{strength:45, balance:70});
    const strong = make("strong",0,0,"home",{strength:95, balance:70});
    expect(quick.style.cadence).toBeGreaterThan(strong.style.cadence);
    for (let i=0; i<2*hz; i++) {
      for (const p of [quick,strong]) movePlayer(p,1/hz,0,1,true,false);
      if (i===Math.floor(hz/4)) expect(quick.speed).toBeGreaterThan(strong.speed);
    }
    expect(quick.speed).toBeCloseTo(strong.speed,1);
    for (const p of [quick,strong]) movePlayer(p,1/hz,1,0,true,false);
    expect(quick.facing).toBeGreaterThan(strong.facing);
    expect(quick.vx).toBeGreaterThan(strong.vx);
  });

  it.each([30,60,120])("shortens the first steps of an explosive starter at %i Hz", hz => {
    // Match cadence at cruise by holding the agility/acceleration average constant.
    const starter = make("starter",0,0,"home",{pace:78,acceleration:94,agility:62});
    const runner = make("runner",0,0,"home",{pace:78,acceleration:62,agility:94});
    for (const p of [starter,runner]) {
      p.facing = 0;
      p.vz = 3.2;
      p.stride.advance(p,1/hz);
    }
    expect(starter.stride.rate).toBeGreaterThan(runner.stride.rate);
    for (const p of [starter,runner]) {
      p.vz = 8;
      p.stride.advance(p,1/hz);
    }
    expect(starter.stride.rate).toBeCloseTo(runner.stride.rate,6);
  });

  it.each([-1,1])("quickens the feet across a bend and releases the outside boot on side %i", side => {
    const cut = (rating:number) => {
      const p = make("wing",0,0,"home",{agility:rating,balance:rating,pace:80});
      p.vz = 7;
      p.facing = 0;
      p.stride.advance(p,1/60);
      const straight = p.stride.rate;
      p.facing = side*Math.PI/4;
      p.stride.advance(p,1/60);
      const extra = p.stride.rate-straight;
      movePlayer(p,1/60,side,0,true,false);
      expect(p.plant?.foot).toBe(-side);
      return {extra,duration:p.plant!.duration};
    };
    const agile = cut(95), heavy = cut(52);
    expect(heavy.extra).toBeGreaterThan(0);
    expect(agile.extra).toBeGreaterThan(heavy.extra);
    expect(agile.duration).toBeLessThan(heavy.duration);
  });

  it("keeps a composed dribbler more upright with shorter intervals between running touches", () => {
    const composed = make("mid",0,0,"home",{control:93,dribbling:90,composure:95,vision:92});
    const direct = make("direct",0,0,"home");
    expect(composed.style.forwardLean).toBeLessThan(direct.style.forwardLean);
    for (const p of [composed,direct]) {
      Object.assign(p,{vz:7,facing:0,sprinting:true,hasBall:true});
      const ball = new Ball();
      ball.reset(0,.7);
      ball.vz = 7;
      expect(stepDribble(ball,p,{pressure:0,dt:1/60,rng:()=>.5})).toBe("keep");
      expect(p.touchTimer).toBeGreaterThan(0);
    }
    expect(composed.touchTimer).toBeLessThan(direct.touchTimer);
  });
});

describe("foot selection and compensation", () => {
  it.each(["L","R"] as const)("uses %s centrally but reaches across with the available boot", foot => {
    const p = make("player",0,0,"home",{},foot);
    const right = foot === "R";
    for (const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
      p.facing = yaw;
      const side = right ? -1 : 1;
      const ball = (d:number) => ({x:side*d*Math.cos(yaw),z:-side*d*Math.sin(yaw)});
      expect(kickingRight(p,ball(.25),1,0)).toBe(right);
      expect(kickingRight(p,ball(.25),1,0,true)).toBe(!right);
      expect(kickingRight(p,ball(.55),1,0)).toBe(!right);
    }
  });

  it.each([true,false])("rewards technique on the weaker side, shot %s", shot => {
    const p = make("player",0,0,"home",{},"L");
    const expert = make("expert",0,0,"home",{passing:95,finishing:95,control:95,composure:95},"L");
    expect(weakFootCost(p,false,shot,1)).toBe(0);
    expect(weakFootCost(make("unknown",0,0,"home"),true,shot,1)).toBe(0);
    const cost = weakFootCost(p,true,shot,0);
    expect(weakFootCost(expert,true,shot,0)).toBeLessThan(cost);
    p.energy.spend(.5);
    expect(weakFootCost(p,true,shot,1)).toBeGreaterThan(cost);
  });
});

describe("running duels",()=>{
  it("keeps a fair shoulder challenge playable and recovers balance",()=>{
    const p=make("carrier",0,0,"home"), d=make("marker",.7,0,"away");
    Object.assign(p,{hasBall:true,facing:0,vz:6});
    Object.assign(d,{vx:-4,vz:6});
    separatePlayers([p,d],true);
    expect(p.challenge?.kind).toBe("shoulder");
    expect(p.stumble).toBeGreaterThan(0);
    expect(p.vz).toBeGreaterThan(4);
    expect(p.hasBall).toBe(true);
    tickDuel(p,.5,true);
    expect(p.challenge).toBeNull();
    expect(p.stumble).toBe(0);
    expect(p.stumbleWeight).toBe(0);
  });
  it("uses balance, reactions and fatigue to recover from equal contact",()=>{
    function recovery(rating:number,tired=false){
      const p=make("p",0,0,"home",{balance:rating,agility:rating,reactions:rating});
      const d=make("d",.7,0,"away");
      Object.assign(p,{hasBall:true,facing:0,vz:6});
      Object.assign(d,{vx:-5,vz:6});
      if(tired) p.energy.spend(.7);
      separatePlayers([p,d],true);
      expect(p.stumble).toBeGreaterThan(0);
      return p.stumble;
    }
    expect(recovery(90)).toBeLessThan(recovery(45));
    expect(recovery(90)).toBeLessThan(recovery(90,true));
  });
  it("allows the stronger planted carrier to unbalance an overcommitted defender",()=>{
    const p=make("p",0,0,"home",{strength:95,balance:95});
    const d=make("d",.7,0,"away",{strength:40,balance:40});
    Object.assign(p,{hasBall:true,jockeying:true,shieldTime:.22,shieldSide:1,facing:0});
    Object.assign(d,{vx:-4,facing:0,vz:3});
    separatePlayers([d,p],true);
    expect(p.hasBall).toBe(true);
    expect(d.stumble).toBeGreaterThan(p.stumble);
  });
  it("a beaten defender can reach once but cannot tether the runner",()=>{
    const p=make("carrier",0,0,"home"), d=make("marker",-.6,-.5,"away");
    Object.assign(p,{hasBall:true,sprinting:true,vz:8});
    Object.assign(d,{facing:0,vz:5});
    expect(chasePull(p,[d],()=>0)).toBe(d);
    expect(d.reachSide).toBe(1);
    expect(p.challenge?.kind).toBe("pull");
    expect(p.vz).toBeLessThan(8);
    expect(chasePull(p,[d],()=>0)).toBeNull();
    tickDuel(p,.4,true);
    tickDuel(d,.4,true);
    expect(p.challenge).toBeNull();
    expect(d.reachTime).toBe(0);
  });
});

it.each(["short","shot"] as const)("mirrors %s contact and rewards balanced preferred-foot strikes",kind=>{
  for(const side of [-1,1]){
    const p=make("a",0,0,"home",{},side===1?"R":"L");
    p.facing=0;
    const clean=strikeSetup(p,{x:side*.16,z:.5},0,12,kind,0);
    expect(clean.right).toBe(side===1);
    expect(clean.plantX*side).toBeCloseTo(-.15);
    const weak=strikeSetup(p,{x:-side*.51,z:.5},0,12,kind,0);
    expect(weak.cost).toBeGreaterThan(clean.cost);
    p.vx=7*side;
    const moving=strikeSetup(p,{x:side*.16,z:.5},0,12,kind,0);
    expect(moving.cost).toBeGreaterThan(clean.cost);
    expect(moving.recovery).toBeGreaterThan(clean.recovery);
  }
});

it("uses the player's range-specific skill to compensate for awkward strikes",()=>{
  const p=make("a",0,0,"home",{finishing:95,longShots:40,passing:40,longPassing:95},"R");
  p.facing=0;
  p.vx=6;
  const hit=(d:number,kind:"short"|"long"|"shot")=>strikeSetup(p,{x:.2,z:.5},0,d,kind,0);
  expect(hit(8,"shot").cost).toBeLessThan(hit(30,"shot").cost);
  expect(hit(8,"short").cost).toBeGreaterThan(hit(30,"long").cost);
});

describe("defensive footwork",()=>{
  it("shuffles facing play, with faster reactions and reversals for an agile defender",()=>{
    const shuffle=(rating:number)=>{
      const p=make("cb",0,0,"home",{agility:rating,defensiveAwareness:rating,balance:rating,reactions:rating});
      p.facing=0;
      p.vx=-2;
      const ball={x:0,z:7};
      for(let i=0;i<12;i++) movePlayer(p,1/60,1,0,false,true,{facingHints:[watchBall(p,ball)]});
      expect(Math.abs(p.facing)).toBeLessThan(.1);
      return p.vx;
    };
    expect(shuffle(95)).toBeGreaterThan(shuffle(45));
  });

  it("backpedals slower than advancing without turning away",()=>{
    const step=(dir:number)=>{
      const p=make("cb",0,0,"home");
      p.facing=0;
      for(let i=0;i<40;i++) movePlayer(p,1/60,0,dir,false,true,{facingHints:[watchBall(p,{x:0,z:8})]});
      expect(p.facing).toBeCloseTo(0);
      return p.vz*dir;
    };
    expect(step(-1)).toBeLessThan(step(1));
  });

  it.each([-1,1])("respects the planted leg and sprint momentum on side %i",side=>{
    const p=make("cb",0,0,"home");
    p.facing=0;
    const target={x:side,z:.15};
    const free=challengeStep(p,target);
    expect(free.side).toBe(side);
    const settled=slideLine(p,target,free);
    p.plant={x:0,z:0,foot:side,cut:1,load:1,duration:.15,age:.07};
    expect(challengeStep(p,target).ready).toBeLessThan(free.ready);
    p.vz=8;
    const moving=challengeStep(p,target);
    expect(moving.recovery).toBeGreaterThan(free.recovery);
    const line=slideLine(p,target,moving);
    expect(line.x*side).toBeGreaterThan(0);
    expect(line.z).toBeGreaterThan(settled.z);
  });
});

describe("arm use under pressure",()=>{
  it.each([-1,1])("braces on the pressing side and releases without a foul (%i)",side=>{
    const p=make("runner",0,0,"home"),d=make("defender",side*.93,0,"away");
    Object.assign(p,{hasBall:true,facing:0,vz:4});
    Object.assign(d,{facing:Math.PI,vz:3});
    for(let i=0;i<18;i++) updatePressPoses([p,d],p,1/60);
    expect(p.pressPose!.side*side).toBeGreaterThan(.9);
    expect(p.pressPose!.weight).toBeGreaterThan(.5);
    expect(d.pressPose!.weight).toBeGreaterThan(.35);
    expect(p.challenge).toBeNull();
    expect(d.reachTime).toBe(0);
    expect(p.vz).toBe(4);
    d.x=6;
    for(let i=0;i<35;i++) updatePressPoses([p,d],p,1/60);
    expect(p.pressPose).toBeUndefined();
    expect(d.pressPose).toBeUndefined();
  });

  it("takes longer to recover when committed across a timed exit",()=>{
    function recover(vz:number) {
      const p=make("runner",-.1,.8,"home");
      const d=make("back",0,0,"away");
      Object.assign(p,{hasBall:true,vx:4,facing:Math.PI/2});
      p.skillMove={kind:"stepover",age:.7,duration:1,quality:.9,foot:1,fx:1,fz:0,
        exitX:.6,exitZ:.8,automatic:false,turn:{brake:.8,drive:.9,disguise:.9,timing:1}};
      Object.assign(d,{vx:-1,vz,facing:-Math.PI/2});
      updatePressPoses([p,d],p,1/60);
      p.x=.08;
      updatePressPoses([p,d],p,1/60);
      return d.pressPose!.recovering;
    }
    expect(recover(-3)).toBeGreaterThan(recover(3));
  });

  it("only checks the stride when overtaken and lets an alert defender turn sooner",()=>{
    function turn(rating:number){
      const p=make("runner",-.1,.8,"home");
      const d=make("back",0,0,"away",{agility:rating,balance:rating,reactions:rating,defensiveAwareness:rating});
      Object.assign(p,{hasBall:true,vx:6,facing:Math.PI/2});
      Object.assign(d,{vx:-3,facing:-Math.PI/2});
      updatePressPoses([p,d],p,1/60);
      expect(d.pressPose!.recovering).toBe(0);
      p.x=.08;
      updatePressPoses([p,d],p,1/60);
      const time=d.pressPose!.recovering;
      expect(time).toBeGreaterThan(0);
      updatePressPoses([p,d],p,1/60);
      expect(d.pressPose!.recovering).toBeLessThan(time);
      updatePressPoses([p,d],null,1/60);
      expect(d.pressPose).toBeUndefined();
      updatePressPoses([p,d],p,1/60);
      expect(d.pressPose!.recovering).toBe(0);
      return time;
    }
    expect(turn(92)).toBeLessThan(turn(42));
  });
});

describe("plant and release",()=>{
  it.each(["L","R"] as const)("releases off the free foot or sets for the preferred %s boot",foot=>{
    const p=make("kicker",0,0,"home",{},foot);
    const side=foot==="R"?1:-1;
    p.facing=0;
    p.vz=4;
    p.stride.support={x:.13*side,z:.09,load:.95,cut:0,foot:side};
    const ball={x:0,z:.48};
    const snap=strikeSetup(p,ball,0,13,"shot",0,true);
    expect(snap.right).toBe(foot==="L");
    expect(snap.plantX).toBeCloseTo(.13*side);
    expect(snap.plantZ).toBeCloseTo(.09);
    prepareKick(p,ball,0,13,true,.3);
    expect(p.kickPreparation?.right).toBe(foot==="R");
    expect(p.kickPreparation?.load).toBe(1);
    const forced=strikeSetup(p,{x:-.54*side,z:.5},0,13,"shot",0);
    expect(forced.right).toBe(foot==="L");
    expect(forced.cost).toBeGreaterThan(strikeSetup(p,ball,0,13,"shot",0).cost);
    prepareKick(p,{x:-.54*side,z:.5},0,13,true,1/60);
    expect(p.kickPreparation?.load).toBeLessThan(.15);
    p.strike(.35,"shot",1,forced);
    expect(p.kickPreparation).toBeUndefined();
    expect(p.kickSwingRight).toBe(forced.right);
  });

  it.each(["short","shot"] as const)("uses less backswing with closed hips on a %s",kind=>{
    const p=make("kicker",0,0,"home",{},"R");
    p.facing=0;
    const ball={x:.16,z:.48};
    const square=strikeSetup(p,ball,0,14,kind,.2);
    const reverse=strikeSetup(p,ball,0,-14,kind,.2);
    expect(reverse.quality).toBeLessThan(square.quality);
    expect(reverse.backlift).toBeLessThan(square.backlift);
    expect(reverse.recovery).toBeGreaterThan(square.recovery);
  });

  it("requires more technique to redirect a driven pass first time",()=>{
    function redirect(rating:number,vx:number){
      const p=make("mid",0,0,"home",{control:rating,passing:rating,balance:rating},"R");
      p.facing=0;
      return strikeSetup(p,{x:.12,z:.44,vx,vz:0},0,11,"short",.4,true);
    }
    expect(redirect(50,18).cost).toBeGreaterThan(redirect(50,2).cost);
    expect(redirect(90,18).cost).toBeLessThan(redirect(50,18).cost);
    expect(redirect(90,18).backlift).toBeLessThan(redirect(90,2).backlift);
  });
});

describe("defensive weight transfer and timing",()=>{
  it.each([30,60,120])("brakes on the outside foot then releases it at %i Hz",hz=>{
    for(const side of [-1,1]){
      const p=make("cb",0,0,"home");
      p.facing=0;
      p.vx=2.5*side;
      const shuffle=()=>movePlayer(p,1/hz,-side,0,false,true,{facingHints:[watchBall(p,{x:0,z:9})]});
      shuffle();
      expect(p.plant).toMatchObject({defensive:true,foot:side});
      const anchor=p.plant!.x;
      shuffle();
      expect(p.plant!.x).toBe(anchor);
      expect(challengeStep(p,{x:p.x,z:p.z+.55}).side).toBe(-side);
      for(let i=2;i<hz*.5;i++) shuffle();
      expect(p.plant).toBeUndefined();
      expect(p.vx*side).toBeLessThan(0);
    }
  });

  it("reads the exposed touch and reacts to a cut across the boot",()=>{
    const d=make("cb",0,0,"home",{reactions:95,defensiveAwareness:95});
    const c=make("st",0,1.5,"away");
    const b={x:0,z:.5,vx:0,vz:-3};
    const open=pokeTiming(d,c,b);
    c.z=.8;
    expect(pokeTiming(d,c,b)).toBeLessThan(open);
    b.vz=3;
    expect(pokeTiming(d,c,b)).toBeLessThan(pokeTiming(d,c,{...b,vz:-3}));
    b.vx=6;
    const read=pokeTiming(d,c,b);
    const slow=make("cb2",0,0,"home",{reactions:40,defensiveAwareness:40});
    expect(pokeTiming(slow,c,b)).toBeLessThan(read);
  });

  it("rewards a straight extended boot over a cramped or glancing slide",()=>{
    const clean=slideContactQuality(.9,.84,1,.9,0);
    expect(clean).toBeGreaterThan(slideContactQuality(.9,.84,.12,.9,0));
    expect(clean).toBeGreaterThan(slideContactQuality(.9,.84,1,.9,.62));
    expect(clean).toBeGreaterThan(slideContactQuality(.9,.84,1,0,0));
  });
});

describe("shielding and recovery steps",()=>{
  it.each([-1,1])("reads an approaching shoulder on side %i without bracing against a parallel run",side=>{
    const p=make("p",0,0,"home",{reactions:95,composure:95,control:95});
    const d=make("d",1.52*side,0,"away");
    Object.assign(p,{hasBall:true,jockeying:true,facing:0,vz:2});
    Object.assign(d,{vx:-2.7*side,vz:2});
    expect(wantsShield(p,[d])).toBe(true);
    const ready=shieldPressure(p,[d])*side;
    expect(ready).toBeGreaterThan(.5);
    Object.assign(p.attrs,{reactions:42,composure:42,control:42});
    expect(wantsShield(p,[d])).toBe(false);
    expect(shieldPressure(p,[d])*side).toBeLessThan(ready);
    d.vx=0;
    expect(shieldPressure(p,[d])).toBe(0);
    d.vx=side*3;
    expect(wantsShield(p,[d])).toBe(false);
  });

  it("rewards setting the far foot before contact without protecting a near-side touch",()=>{
    const p=make("p",0,0,"home"),d=make("d",.73,0,"away");
    Object.assign(p,{hasBall:true,jockeying:true,facing:0,shieldSide:1,shieldTime:.02});
    p.stride.support={foot:-1,x:-.14,z:0,load:1,cut:0};
    const safe={x:-.35,z:.32};
    const late=ballProtection(p,d,safe);
    p.shieldTime=.25;
    const early=ballProtection(p,d,safe);
    expect(early).toBeGreaterThan(late);
    p.stride.support.x=.14;
    expect(ballProtection(p,d,safe)).toBeLessThan(early);
    expect(ballProtection(p,d,{x:.33,z:.35})).toBe(0);
  });

  it("rewards an in-stride shoulder over lunging past the carrier",()=>{
    const d=make("d",0,0,"away",{defensiveAwareness:92,reactions:94});
    Object.assign(d,{vx:2.4,vz:4,facing:0});
    const timed=contactResistance(d,1,0);
    d.vx=5;
    expect(contactResistance(d,1,0)).toBeLessThan(timed);
    d.vx=2.4;
    Object.assign(d.attrs,{defensiveAwareness:40,reactions:45});
    expect(contactResistance(d,1,0)).toBeLessThan(timed);
  });

  it.each([-1,1])("rides a running impact better than a sideways drift on side %i",side=>{
    const runner=make("p",0,0,"home"), drifting=make("q",0,0,"home");
    Object.assign(runner,{facing:0,vz:5});
    Object.assign(drifting,{facing:0,vx:-4*side,vz:3});
    for(const p of [runner,drifting]) stagger(p,5,side);
    expect(runner.speed).toBeGreaterThan(drifting.speed);
    expect(runner.catchPhase).toBeLessThan(drifting.catchPhase);
    expect(runner.stumbleDuration).toBeLessThan(drifting.stumbleDuration);
  });

  it.each([30,60,120])("restores the counter-step as the recovery boot loads at %i Hz",hz=>{
    const p=make("p",0,0,"home");
    p.facing=0;
    stagger(p,6,1);
    tickDuel(p,p.stumbleDuration*(p.catchPhase+.14),true);
    expect(p.balanceStep!.load).toBeGreaterThan(.9);
    const resistance=contactResistance(p,1,0);
    const q=make("q",0,0,"home");
    Object.assign(q,{facing:0,stumble:p.stumble,stumbleSide:1,stumbleWeight:p.stumbleWeight});
    expect(resistance).toBeGreaterThan(contactResistance(q,1,0));
    for(const player of [p,q]) movePlayer(player,1/hz,1,0,false,false);
    expect(p.vx).toBeGreaterThan(q.vx);
    p.fallTime=.4;
    tickDuel(p,1/hz,true);
    expect(p.balanceStep).toBeUndefined();
    expect(p.stumbleWeight).toBe(0);
  });

  it.each([-1,1])("protects the far boot against a challenge from side %i",side=>{
    const p=make("p",0,0,"home"),d=make("d",.82*side,0,"away");
    Object.assign(p,{hasBall:true,jockeying:true,facing:0,shieldSide:side,shieldTime:.25});
    const safe={x:-.3*side,z:.35}, exposed={x:.3*side,z:.35};
    expect(ballProtection(p,d,safe)).toBeGreaterThan(.4);
    expect(ballProtection(p,d,exposed)).toBe(0);
    expect(buildTackleContext(d,p,safe,0,true).ballExposure)
      .toBeLessThan(buildTackleContext(d,p,exposed,0,true).ballExposure);
    const b=new Ball();
    b.reset(0,.42);
    stepDribble(b,p,{dt:1/60,pressure:.2,opponents:[d],rng:()=>.5});
    expect(p.stride.contactFoot).toBe(-side);
    expect(b.vx*side).toBeLessThan(0);
  });

  it("weights the actual support position and gives the same result in either collision order",()=>{
    function duel(foot:number,reverse=false) {
      const p=make("p",0,0,"home"), d=make("d",.7,0,"away");
      Object.assign(p,{hasBall:true,vz:6,facing:0});
      Object.assign(d,{vx:-5,vz:6,facing:0});
      p.stride.support={foot,x:foot*.14,z:0,load:1,cut:0};
      separatePlayers(reverse?[d,p]:[p,d],true);
      return [p.stumble,p.stumbleWeight,Math.abs(p.vx),p.catchPhase];
    }
    const supported=duel(-1);
    expect(supported).toEqual(duel(-1,true));
    const crossed=duel(1);
    supported.forEach((n,i)=>expect(n).toBeLessThan(crossed[i]));
  });

  it.each([30,60,120])("sets the opposite boot then restores touch and movement at %i Hz",hz=>{
    const p=make("p",0,0,"home");
    stagger(p,5,1);
    const peak=p.stumbleWeight;
    tickDuel(p,.1*p.stumbleDuration,true);
    expect(p.stumbleWeight).toBe(peak);
    let caught=false;
    for(let i=0;i<hz;i++){
      const last=p.stumbleWeight;
      tickDuel(p,1/hz,true);
      expect(p.stumbleWeight).toBeLessThanOrEqual(last);
      if(p.balanceStep?.load){
        expect(p.balanceStep.foot).toBe(-1);
        caught=true;
      }
    }
    expect(caught).toBe(true);
    expect(p.balanceStep).toBeUndefined();
    expect(p.stumbleWeight).toBe(0);
  });

  it("takes longer to regain a stance against pressure from the other shoulder",()=>{
    const p=make("p",0,0,"home"),d=make("d",-.85,0,"away");
    const b=new Ball();
    b.reset(0,.4);
    Object.assign(p,{hasBall:true,jockeying:true,shieldTime:.25,shieldSide:1,facing:0});
    const ready=shieldSet(p);
    const touch=()=>stepDribble(b,p,{dt:1/60,pressure:.2,opponents:[d],rng:()=>.5});
    for(let i=0;i<4;i++) touch();
    expect(shieldSet(p)).toBeLessThan(ready*.5);
    for(let i=0;i<16;i++) touch();
    expect(p.shieldSide).toBeLessThan(-.9);
    expect(shieldSet(p)).toBeGreaterThan(.85);
  });
});

describe("individual carrying technique",()=>{
  it.each([30,60,120])("mirrors the first close touch for either preferred foot at %i Hz",hz=>{
    const touch=(foot:"L"|"R",x=0)=>{
      const p=make("wing",0,0,"home",{},foot);
      Object.assign(p,{facing:0,hasBall:true,jockeying:true,vz:2,touchTimer:0});
      const ball=new Ball();
      ball.reset(x,.42);
      expect(stepDribble(ball,p,{dt:1/hz,pressure:0,rng:()=>.5})).toBe("keep");
      return {foot:p.stride.contactFoot,x:ball.x};
    };
    const l=touch("L"),r=touch("R");
    expect(l.foot).toBe(-1);
    expect(r.foot).toBe(1);
    expect(l.x).toBeLessThan(0);
    expect(l.x).toBeCloseTo(-r.x,6);
    expect(touch("L",.24).foot).toBe(1);
  });

  it("shortens touches across the hips, with less foot bias on a cut",()=>{
    const p=make("wing",0,0,"home",{dribbling:90,control:91},"R");
    p.facing=0;
    p.vz=7;
    const straight=carrySignature(p);
    p.vz=0;
    p.vx=7;
    const cut=carrySignature(p);
    expect(cut.compact).toBeGreaterThan(straight.compact);
    expect(cut.bias).toBe(0);
    expect(straight.bias).toBeGreaterThan(0);
  });

  it("breaks a swing tie without kicking with a loaded foot",()=>{
    const p=make("wing",0,0,"home",{},"L");
    p.stride.phase=.16;
    expect(p.stride.boot(p,0)).toBe(-1);
    p.stride.support={foot:-1,x:0,z:0,load:.8,cut:0};
    expect(p.stride.boot(p,0)).toBe(1);
  });
});

describe("passing and striking signatures",()=>{
  it.each(["short","shot"] as const)("mirrors the support leg and swing room for a %s",kind=>{
    const release=(side:number,open:boolean)=>{
      const p=make("player",0,0,"home",{},side>0?"R":"L");
      p.facing=0;
      return strikeSetup(p,{x:side*.04,z:.48},side*(open?-9:9),8,kind,.15);
    };
    const left=release(-1,true), right=release(1,true);
    expect(left.plantX).toBeCloseTo(-right.plantX,6);
    expect(left.sweep).toBeCloseTo(right.sweep,6);
    expect(left.sweep).toBeGreaterThan(.5);
    for (const side of [-1,1]) {
      const closed=release(side,false);
      expect(closed.freedom).toBeLessThan(right.freedom);
      expect(closed.cost).toBeGreaterThan(right.cost);
      expect(closed.backlift).toBeLessThan(right.backlift);
    }
  });

  it("shortens a quick distributor's action and keeps snap shots compact",()=>{
    const hit=(longPassing:number,shotPower:number,first=false)=>{
      const p=make("player",0,0,"home",{longPassing,shotPower,longShots:shotPower},"R");
      p.facing=0;
      const ball={x:.16,z:.48};
      prepareKick(p,ball,0,12,false,.08);
      const pass=strikeSetup(p,ball,0,12,"short",0);
      return {pass,load:p.kickPreparation!.load,shot:strikeSetup(p,ball,0,12,"shot",0,first)};
    };
    const quick=hit(50,55), power=hit(95,95), snap=hit(95,95,true);
    expect(quick.load).toBeGreaterThan(power.load);
    expect(quick.pass.recovery).toBeLessThan(power.pass.recovery);
    expect(quick.shot.backlift).toBeLessThan(power.shot.backlift);
    expect(snap.shot.backlift).toBeLessThan(power.shot.backlift);
  });
});

describe("individual defensive signatures",()=>{
  it("changes routine slide frequency without suppressing emergency challenges",()=>{
    const attempts=(commitment:number, throughOnGoal:boolean)=>{
      let count=0;
      for(let i=0;i<100;i++) {
        const decision=shouldAiSlideTackle({
          distance:1.6,ballDistance:1.3,pressure:.8,possessionTime:1.2,cooldown:0,
          recoverTimer:0,energy:.9,fromBehind:0,throughOnGoal,ballLoose:false,
          tackling:80,aggression:75,commitment,rng:()=>(i+.5)/100,
        });
        if(decision.attempt) count++;
      }
      return count;
    };
    expect(attempts(.5,false)).toBeLessThan(attempts(1.2,false));
    expect(attempts(.5,true)).toBeGreaterThan(0);
    expect(attempts(.5,true)).toEqual(attempts(1.2,true));
  });

  it.each([30,60,120])("uses shorter, quicker shuffle steps at %i Hz",hz=>{
    const shuffle=(strength:number)=>{
      const p=make("cb",0,0,"home",{strength,agility:78,reactions:78});
      Object.assign(p,{jockeying:true,vx:2,facing:0});
      for(let i=0;i<hz/2;i++) p.stride.advance(p,1/hz);
      return p.stride.rate;
    };
    expect(shuffle(50)).toBeGreaterThan(shuffle(98));
  });

  it.each([-1,1])("uses the free boot and loses reach when caught leaning away on side %i",side=>{
    const p=make("cb",0,0,"home");
    p.facing=0;
    Object.assign(p,{jockeying:true,vx:side*3});
    p.stride.phase=0;
    expect(challengeStep(p,{x:0,z:.6}).side).toBe(side);
    p.stride.phase=.5;
    expect(challengeStep(p,{x:0,z:.6}).side).toBe(-side);
    Object.assign(p,{jockeying:false,vx:0});
    p.stride.support={foot:side,load:.9,x:0,z:0,cut:0};
    expect(challengeStep(p,{x:0,z:.6}).side).toBe(-side);
    const target={x:-side*.42,z:.65};
    const balanced=challengeStep(p,target);
    expect(standingTackle(p,balanced,.25)).toBe("hook");
    expect(standingTackle(p,balanced,-.3)).toBe("jab");
    p.carryX=side;
    const leaning=challengeStep(p,target);
    expect(leaning.ready).toBeLessThan(balanced.ready);
    expect(leaning.recovery).toBeGreaterThan(balanced.recovery);
  });
});

it("separates coincident opponents along the approach without reversing the outcome by squad order",()=>{
  const resolve=(reverse:boolean)=>{
    const a=make("a",0,0,"home"), b=make("b",0,0,"away");
    a.vz=3; b.vz=-2;
    separatePlayers(reverse?[b,a]:[a,b],true);
    expect(a.z).toBeLessThan(0);
    expect(b.z).toBeGreaterThan(0);
    expect(a.vz-b.vz).toBeLessThan(1);
    return [a.x,a.z,a.vz,b.x,b.z,b.vz];
  };
  expect(resolve(false)).toEqual(resolve(true));
});
