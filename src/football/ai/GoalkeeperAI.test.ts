import { aerialDeliveryVector } from "../ball/PassModel";
import { crossDelivery } from "./BoxMovement";
import { crossContact, startClaimJump } from "./KeeperCross";
import { shotFlight } from "./KeeperRead";
import { gloveExtension, keeperBrake, keeperFootwork } from "../players/KeeperFootwork";
import { breakAim, counterOutlet, distributionRead, releaseTime, throwRange } from "./KeeperDistribution";
import { advanceKeeperPose, keeperUpright, startDive } from "../players/PoseMotion";
import { describe, expect, it } from "vitest";
import { Player } from "../players/Player";
import { Ball } from "../ball/Ball";
import type { PlayerAttributes } from "../../data/schema";
import { BALL_GRAVITY, GOAL_WIDTH, HALF_LENGTH, HALF_WIDTH } from "../constants";
import {
  chooseGoalKickLongTarget,
  chooseKeeperOutlet,
  decideKeeperDistribution,
  goalKickAimPoint,
  longGoalKick,
  goalkeeperTarget,
  keeperAngleStand,
  keeperHandReleaseVector,
  keeperOutletAimPoint,
  keeperPassDelivery,
  keeperPuntAim,
  keeperRestartReady,
  keeperDiveReach,
  keeperPlantDelay,
  keeperSaveKind,
  parryBall,
  KEEPER_DISTRIBUTE_MAX,
  updateGoalkeeper,
} from "../ai/GoalkeeperAI";

import { planRestart } from "../Restarts";
import { hitGoalFrame, inGoal, outOfPitch, kickBall, shapeFlight, stepBall } from "../ball/BallPhysics";
import { inPenaltyArea, inSixYardArea } from "../pitch/PitchZones";
import { movePlayer } from "../players/PlayerMovement";
import { TOUCHLINE_SAFE_MARGIN } from "../ThrowIn";

const attrs: PlayerAttributes = {
  pace: 50, passing: 55, longPassing: 60, vision: 58, control: 50, dribbling: 30,
  shooting: 20, finishing: 18, shotPower: 50, longShots: 20, defending: 22, strength: 70, stamina: 64, composure: 76,
  gkHandling: 78, gkPositioning: 76, gkReflexes: 80,
};

function outfield(id: string, side: "home" | "away", x: number, z: number, slot = "CB"): Player {
  const p = new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: 5,
    position: "CB",
    slot,
    side,
    attrs,
    overall: 70,
  });
  p.x = x;
  p.z = z;
  p.anchorX = x;
  p.anchorZ = z;
  return p;
}

function gk(side: "home" | "away" = "home", ratings: Partial<PlayerAttributes> = {}): Player {
  const p = new Player({
    id: "gk",
    name: "M. Cooper",
    displayName: "M. Cooper",
    shirtNumber: 1,
    position: "GK",
    slot: "GK",
    side,
    attrs: {...attrs,...ratings},
    overall: 74,
  });
  p.x = side === "home" ? -HALF_LENGTH + 0.8 : HALF_LENGTH - 0.8;
  p.z = 0;
  p.facing = side === "home" ? Math.PI / 2 : -Math.PI / 2;
  return p;
}

describe("goalkeeper set-piece holds", () => {
  it("stays on the line for a penalty until the shot is struck", () => {
    const keeper = gk("away");
    const ball = new Ball();
    ball.x = HALF_LENGTH - 11;
    ball.z = 0;
    ball.ownerId = "taker";
    ball.lastTouchSide = "home";
    const aim = goalkeeperTarget(keeper, ball, 1, { holdLine: true });
    expect(aim.rush).toBe(false);
    expect(aim.x).toBeGreaterThan(HALF_LENGTH - 2);
    expect(Math.abs(aim.z)).toBeLessThan(1.5);
  });

  it("does not charge a planted free-kick ball", () => {
    const keeper = gk("away");
    const ball = new Ball();
    ball.x = HALF_LENGTH - 20;
    ball.z = 4;
    ball.ownerId = "taker";
    ball.lastTouchSide = "home";
    const aim = goalkeeperTarget(keeper, ball, 1, { setPieceHold: true });
    expect(aim.rush).toBe(false);
    expect(aim.x).toBeGreaterThan(HALF_LENGTH - 3);
  });
});

describe("goalkeeper box claims", () => {
  it("comes off the line toward a loose ball in the six-yard box", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 3.2;
    ball.z = 1.2;
    ball.ownerId = null;
    expect(inSixYardArea(ball.x, ball.z, "home")).toBe(true);
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.rush).toBe(true);
    expect(aim.x).toBeGreaterThan(keeper.x + 0.4);
  });

  it("claims a slow loose ball in the box into the hands", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 2.2;
    keeper.z = 0.4;
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 4.5;
    ball.z = 0.8;
    ball.vx = -1.2;
    ball.vz = 0;
    ball.y = 0.35;
    ball.ownerId = null;
    ball.lastTouchSide = "away";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    let claimed: ReturnType<typeof updateGoalkeeper> = null;
    for (let i = 0; i < 45 && !claimed; i++) {
      claimed = updateGoalkeeper(keeper, ball, 0.05);
    }
    expect(claimed).toBe("hold");
    expect(ball.ownerId).toBe(keeper.id);
  });

  it("does not vacuum a distant loose ball in the box from one frame away", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 1.4;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 5.6;
    ball.z = 2.4;
    ball.vx = -2.2;
    ball.vz = -0.4;
    ball.y = 0.32;
    ball.ownerId = null;
    ball.lastTouchSide = "away";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    expect(keeper.distTo(ball.x, ball.z)).toBeGreaterThan(3.5);
    expect(updateGoalkeeper(keeper, ball, 0.016)).toBeNull();
    expect(ball.ownerId).toBeNull();
  });

  it("shuffles toward a wide ball to cut the angle", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 1.2;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 22;
    ball.z = 16;
    ball.ownerId = "w";
    ball.lastTouchSide = "away";
    const startZ = keeper.z;
    for (let i = 0; i < 30; i++) updateGoalkeeper(keeper, ball, 0.05);
    expect(keeper.z).toBeGreaterThan(startZ + 0.8);
    expect(keeper.x).toBeGreaterThan(-HALF_LENGTH + 1.5);
  });

  it("closes down an attacker on the ball inside the penalty area", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 10;
    ball.z = 2;
    ball.ownerId = "att";
    ball.lastTouchSide = "away";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    const line = goalkeeperTarget(keeper, new Ball());
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.x).toBeGreaterThan(line.x);
    expect(Math.abs(aim.x - ball.x)).toBeLessThan(Math.abs(line.x - ball.x));
  });

  it("closes the angle on a through ball without leaving the box for a short rush", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 12;
    ball.z = 3;
    ball.vx = -4;
    ball.vz = 0;
    ball.ownerId = "st";
    ball.lastTouchSide = "away";
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.x).toBeGreaterThan(keeper.x + 1);
    expect(aim.x).toBeLessThanOrEqual(-HALF_LENGTH + 16.2);
    expect(Math.abs(aim.z - ball.z)).toBeLessThan(4);
  });

  it("may step slightly beyond the box only on a long clear through-ball", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 32;
    ball.z = 2;
    ball.vx = -8;
    ball.vz = 0;
    ball.ownerId = "st";
    ball.lastTouchSide = "away";
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.x).toBeGreaterThan(keeper.x);
    expect(aim.x).toBeLessThan(-HALF_LENGTH + 22);
  });

  it("stays nearer the goal line when the ball is in midfield", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = 0;
    ball.z = 8;
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.rush).toBe(false);
    expect(aim.x).toBeLessThan(-HALF_LENGTH + 3);
    // Distant ball: stay near the centre of the goal, not dragged wide.
    expect(Math.abs(aim.z)).toBeLessThan(1.6);
  });

  it("cuts the angle toward a wide threat by stepping off the line", () => {
    const goalX = -HALF_LENGTH + 0.55;
    const onLine = keeperAngleStand(-HALF_LENGTH + 18, 14, goalX, 1, 0.6);
    const stepped = keeperAngleStand(-HALF_LENGTH + 18, 14, goalX, 1, 4.2);
    expect(Math.abs(stepped.z)).toBeGreaterThan(Math.abs(onLine.z) + 1.2);
    expect(stepped.z).toBeGreaterThan(1.5);
    expect(Math.abs(stepped.z)).toBeLessThan(GOAL_WIDTH / 2 + 0.8);

    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 18;
    ball.z = 14;
    const aim = goalkeeperTarget(keeper, ball);
    expect(aim.z).toBeGreaterThan(1.2);
    expect(aim.x).toBeGreaterThan(goalX + 0.8);
  });

  it("holds central when the ball is central", () => {
    const keeper = gk("home");
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 28;
    ball.z = 0.4;
    const aim = goalkeeperTarget(keeper, ball);
    expect(Math.abs(aim.z)).toBeLessThan(1.1);
  });
});

describe("player turning", () => {
  it("does not spin on the spot when the remaining travel is tiny", () => {
    const p = gk("home");
    p.facing = Math.PI / 2;
    p.x = 0;
    p.z = 0;
    const before = p.facing;
    for (let i = 0; i < 20; i++) movePlayer(p, 0.05, 0.04, -0.03, false, false);
    expect(Math.abs(p.facing - before)).toBeLessThan(0.12);
  });
});

describe("goalkeeper distribution", () => {
  it("does not recatch the ball after it is already in his hands", () => {
    const keeper = gk("home");
    keeper.hasBall = true;
    const ball = new Ball();
    ball.x = keeper.x;
    ball.z = keeper.z;
    ball.ownerId = keeper.id;
    expect(updateGoalkeeper(keeper, ball, 0.016)).toBeNull();
  });

  it("chooses hand roll / throw for short calm releases", () => {
    expect(keeperPassDelivery(10, 0.2)).toBe("roll");
    expect(keeperPassDelivery(20, 0.3)).toBe("throw");
    expect(keeperPassDelivery(32, 0.4)).toBe("kick");
  });

  it("rolls and throws reach typical outlet distances under pitch friction", () => {
    const travel = (delivery: "roll" | "throw", dist: number) => {
      const impulse = keeperHandReleaseVector(0, 0, dist, 0, delivery, 0.75);
      const ball = new Ball();
      ball.x = 0;
      ball.y = 0.28;
      ball.z = 0;
      kickBall(ball, impulse.vx, impulse.vz, impulse.vy);
      let closest = Infinity;
      for (let i = 0; i < 240; i++) {
        stepBall(ball, 1 / 60);
        closest = Math.min(closest, Math.abs(ball.x - dist));
        if (ball.x > dist + 4 && Math.hypot(ball.vx, ball.vz) < 1.5) break;
      }
      return closest;
    };
    // Old caps died ~8–12 m short; allow a couple metres of miss for bounce/roll.
    expect(travel("roll", 12)).toBeLessThan(3.5);
    expect(travel("throw", 22)).toBeLessThan(4.5);
  });

  it("aims outlet releases inbound of the touchline", () => {
    const fb = outfield("rb", "home", -HALF_LENGTH + 22, HALF_WIDTH - 1.5, "RB");
    const aim = keeperOutletAimPoint(fb);
    expect(Math.abs(aim.z)).toBeLessThanOrEqual(HALF_WIDTH - TOUCHLINE_SAFE_MARGIN - 1);
  });

  it("prefers a safer CB over a full-back hugging the touchline", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 18, 6, "CB");
    const rb = outfield("rb", "home", -HALF_LENGTH + 22, HALF_WIDTH - 1.2, "RB");
    const chosen = chooseKeeperOutlet(keeper, [keeper, cb, rb], []);
    expect(chosen?.id).toBe("cb");
  });

  it("passes to an available teammate instead of holding forever", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 18, 8);
    const decided = decideKeeperDistribution({
      gk: keeper,
      teammates: [keeper, cb],
      opponents: [],
      possessionTime: 1.1,
      pressure: 0.2,
      rng: () => 0.9,
    });
    expect(decided.action).toBe("pass");
    if (decided.action === "pass") {
      expect(decided.target.id).toBe("cb");
      expect(["throw", "roll", "kick"]).toContain(decided.delivery);
    }
  });

  it("prefers a pass over a long punt when an outlet is on", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 18, 8);
    const decided = decideKeeperDistribution({
      gk: keeper,
      teammates: [keeper, cb],
      opponents: [],
      possessionTime: 1.1,
      pressure: 0.2,
      rng: () => 0.01,
    });
    expect(decided.action).toBe("pass");
    if (decided.action === "pass") expect(decided.delivery).toBe("throw");
  });

  it("punts upfield when no outlet is on and always distributes within 5 seconds", () => {
    expect(KEEPER_DISTRIBUTE_MAX).toBe(5);
    const keeper = gk("home");
    const decided = decideKeeperDistribution({
      gk: keeper,
      teammates: [keeper],
      opponents: [],
      possessionTime: KEEPER_DISTRIBUTE_MAX,
      pressure: 0.1,
      rng: () => 0.5,
    });
    expect(decided.action).toBe("punt");
    if (decided.action === "punt") {
      expect(decided.x).toBeGreaterThan(keeper.x + 40);
      expect(Math.abs(decided.z)).toBeGreaterThan(8);
    }
  });

  it("aims long clearances toward a free teammate when one is available", () => {
    const keeper = gk("home");
    const st = outfield("st", "home", -HALF_LENGTH + 48, 10, "RST");
    const aim = keeperPuntAim(keeper, [keeper, st], () => 0.5, []);
    expect(aim.targetId).toBe("st");
    expect(aim.x).toBeGreaterThan(keeper.x + 20);
    expect(Math.abs(aim.z - st.z)).toBeLessThan(14);
  });

  it("does not return the ball to the defender who just passed it in", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 18, 8);
    const decided = decideKeeperDistribution({
      gk: keeper,
      teammates: [keeper, cb],
      opponents: [],
      possessionTime: KEEPER_DISTRIBUTE_MAX,
      pressure: 0.1,
      skipIds: ["cb"],
    });
    expect(decided.action).toBe("punt");
  });

  it("prefers the more open defender over a marked or crowded one", () => {
    const keeper = gk("home");
    const marked = outfield("cb", "home", -HALF_LENGTH + 16, 6, "LCB");
    const open = outfield("rb", "home", -HALF_LENGTH + 22, -16, "RB");
    const marker = outfield("st", "away", marked.x + 1.2, marked.z, "RST");
    const outlet = chooseKeeperOutlet(keeper, [keeper, marked, open], [marker]);
    expect(outlet?.id).toBe("rb");
  });

  it("prefers an open full-back over a centre-back when building from the back", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 16, 4, "RCB");
    const lb = outfield("lb", "home", -HALF_LENGTH + 20, 18, "LB");
    const outlet = chooseKeeperOutlet(keeper, [keeper, cb, lb], []);
    expect(outlet?.id).toBe("lb");
  });

  it("does not pass into a cluster immediately in front of the keeper", () => {
    const keeper = gk("home");
    const a = outfield("a", "home", -HALF_LENGTH + 14, -1.5, "LCB");
    const b = outfield("b", "home", -HALF_LENGTH + 14.5, 0.2, "RCB");
    const c = outfield("c", "home", -HALF_LENGTH + 15, 1.8, "RCM");
    const open = outfield("rb", "home", -HALF_LENGTH + 20, 16, "RB");
    const outlet = chooseKeeperOutlet(keeper, [keeper, a, b, c, open], []);
    expect(outlet?.id).toBe("rb");
  });

  it("waits for teammates to recover their shape before distributing", () => {
    const keeper = gk("home");
    const cb = outfield("cb", "home", -HALF_LENGTH + 18, 8);
    cb.anchorX = -HALF_LENGTH + 16;
    cb.x = 8;
    expect(keeperRestartReady([keeper, cb], keeper)).toBe(false);
    const decided = decideKeeperDistribution({
      gk: keeper,
      teammates: [keeper, cb],
      opponents: [],
      possessionTime: 1.4,
      pressure: 0.15,
      rng: () => 0,
    });
    expect(decided.action).toBe("wait");
  });

  it("does not recatch a teammate's outgoing pass in the box", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 10;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = keeper.x + 0.4;
    ball.z = 0;
    ball.vx = 8;
    ball.vz = 0;
    ball.ownerId = null;
    ball.lastTouchId = "cb";
    ball.lastTouchSide = "home";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    expect(inSixYardArea(ball.x, ball.z, "home")).toBe(false);
    expect(updateGoalkeeper(keeper, ball, 0.016)).toBeNull();
  });

  it("does not claim a teammate back-pass rolling toward goal outside the six-yard", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 10;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = -HALF_LENGTH + 12;
    ball.z = 1;
    ball.vx = -7;
    ball.vz = 0;
    ball.ownerId = null;
    ball.lastTouchId = "cb";
    ball.lastTouchSide = "home";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    expect(inSixYardArea(ball.x, ball.z, "home")).toBe(false);
    expect(updateGoalkeeper(keeper, ball, 0.016)).toBeNull();
  });

  it.each(["home","away"] as const)("distinguishes a %s deflection from a deliberate back-pass",side=>{
    const run=(incomingShot:boolean)=>{
      const k=gk(side,{gkHandling:91,gkReflexes:90});
      k.x=k.ownGoalX()+8*k.attackSign;
      const b=Object.assign(new Ball(),{x:k.x+.45*k.attackSign,z:.08,y:.9,
        vx:-9*k.attackSign,vy:0,vz:0,lastTouchSide:side,lastTouchId:"cb"});
      return updateGoalkeeper(k,b,1/60,1,{incomingShot});
    };
    expect(run(false)).toBeNull();
    expect(run(true)).toBe("hold");
  });

  it("parries strong shots instead of catching them", () => {
    expect(keeperSaveKind(18, 0.78, true, 1.0)).toBe("parry");
    expect(keeperSaveKind(16, 0.78, false, 1.2)).toBe("parry");
    expect(keeperSaveKind(6, 0.78, true, 1.0, { reflexes: 0.8, diving: 0.8 })).toBe("hold");
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 2;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = keeper.x + 0.6;
    ball.z = 0;
    ball.vx = -18;
    ball.vz = 0;
    ball.ownerId = null;
    ball.lastTouchId = "st";
    ball.lastTouchSide = "away";
    expect(inPenaltyArea(ball.x, ball.z, "home")).toBe(true);
    expect(updateGoalkeeper(keeper, ball, 0.016)).toBe("parry");
    expect(ball.ownerId).toBeNull();
    expect(ball.vx).toBeGreaterThan(0);
  });

  it("scales dive reach and hold bias from tuning", () => {
    expect(keeperDiveReach(0.8, 0.8, 1.2)).toBeGreaterThan(keeperDiveReach(0.8, 0.8, 1));
    // Mid-pace shot: arcade-style hold bias claims, low bias tips away.
    expect(
      keeperSaveKind(10.5, 0.78, true, 1.1, {
        reflexes: 0.8,
        diving: 0.75,
        holdBiasMul: 1.2,
      }),
    ).toBe("hold");
    expect(
      keeperSaveKind(10.5, 0.78, true, 1.1, {
        reflexes: 0.8,
        diving: 0.75,
        holdBiasMul: 0.75,
      }),
    ).toBe("parry");
  });

  it("does not re-dive every frame on a moderate ball in the box", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 2.2;
    keeper.z = 0;
    const ball = new Ball();
    ball.x = keeper.x + 1.1;
    ball.z = 1.2;
    ball.vx = -11;
    ball.vz = -0.4;
    ball.y = 0.55;
    ball.ownerId = null;
    ball.lastTouchId = "st";
    ball.lastTouchSide = "away";
    let diveArms = 0;
    let prev = 0;
    for (let i = 0; i < 24; i++) {
      updateGoalkeeper(keeper, ball, 1 / 60, 1, { incomingShot: false });
      if (keeper.diveTimer > prev + 0.08) diveArms += 1;
      prev = keeper.diveTimer;
      keeper.diveTimer = Math.max(0, keeper.diveTimer - 1 / 60);
      ball.x += ball.vx * (1 / 60);
      ball.z += ball.vz * (1 / 60);
    }
    expect(diveArms).toBeLessThanOrEqual(1);
  });

  it("aims outlet releases near the full-back's feet, not far ahead", () => {
    const rb = outfield("rb", "home", -HALF_LENGTH + 18, 18, "RB");
    const aim = keeperOutletAimPoint(rb);
    expect(aim.x).toBeGreaterThan(rb.x);
    expect(aim.x - rb.x).toBeLessThan(1.2);
    expect(Math.abs(aim.z)).toBeLessThan(Math.abs(rb.z));
  });

  it("accepts a close CB after a rush claim as a roll outlet", () => {
    const keeper = gk("home");
    keeper.x = -HALF_LENGTH + 10;
    const cb = outfield("cb", "home", -HALF_LENGTH + 17, 5, "CB");
    expect(keeper.distTo(cb.x, cb.z)).toBeLessThan(10);
    expect(chooseKeeperOutlet(keeper, [keeper, cb], [])?.id).toBe("cb");
  });

  it("caps elite dive reach so gloves cannot flail across the six", () => {
    expect(keeperDiveReach(0.95, 0.95, 1.22)).toBeLessThanOrEqual(2.55);
    expect(keeperDiveReach(0.78, 0.8, 1)).toBeLessThan(2.5);
  });
});

describe("goal kick long delivery", () => {
  it("prefers a striker over a nearby full-back for long goal kicks", () => {
    const keeper = gk("home");
    const rb = outfield("rb", "home", -HALF_LENGTH + 22, 18, "RB");
    const st = outfield("st", "home", 8, 4, "LST");
    const target = chooseGoalKickLongTarget(keeper, [keeper, rb, st]);
    expect(target?.id).toBe("st");
  });

  it("caps long goal kicks near real kick length toward the striker", () => {
    const keeper = gk("home");
    const st = outfield("st", "home", 8, 6, "RST");
    const aim = goalKickAimPoint(keeper, st, true, 0);
    const reach = Math.hypot(aim.x - keeper.x, aim.z - keeper.z);
    expect(aim.x).toBeGreaterThan(keeper.x + 35);
    expect(reach).toBeLessThanOrEqual(55.5);
    expect(Math.abs(aim.z)).toBeLessThan(12);

  });

  it("chooses a free midfielder over a tightly marked striker", () => {
    const keeper=gk();
    const st=outfield("st","home",2,5,"ST");
    const mid=outfield("mid","home",-7,-11,"CM");
    const marker=outfield("marker","away",2,5);
    expect(chooseGoalKickLongTarget(keeper,[keeper,st,mid],1,0,[marker])).toBe(mid);
  });

  it.each([30,60,120])("drops a long goal kick near the target at %i Hz", hz => {
    for(const dir of [-1,1]) {
      const fromX = (-HALF_LENGTH + 5.5)*dir;
      const toX = fromX + dir*48;
      const kick = longGoalKick(fromX,9,toX,4,1.03,.35);
      const ball = new Ball();
      ball.reset(fromX,9);
      kickBall(ball,kick.vx,kick.vz,kick.vy);
      let peak=0;
      for (let i=0;i<3*hz;i++) {
        stepBall(ball,1/hz,1.03,.35);
        peak=Math.max(peak,ball.y);
        if (ball.y<=.111) break;
      }
      expect(peak).toBeGreaterThan(5);
      expect(peak).toBeLessThan(10);
      expect(Math.hypot(ball.x-toX,ball.z-4)).toBeLessThan(1.5);
    }
  });
});

it("tracks a driven shot without parrying it four metres before contact", () => {
  const keeper = gk("home");
  keeper.x = -HALF_LENGTH + 2;
  keeper.z = 0;
  const ball = new Ball();
  ball.x = keeper.x + 4;
  ball.vx = -27;
  ball.lastTouchSide = "away";
  expect(updateGoalkeeper(keeper, ball, 1 / 60, 1, { incomingShot: true })).toBeNull();
  expect(ball.vx).toBe(-27);
  expect(ball.ownerId).toBeNull();
});

it("reads a drive before committing to a dive and resets between shots", () => {
  const keeper = gk();
  const ball = new Ball();
  keeper.x = -HALF_LENGTH + 2;
  ball.x = keeper.x + 5;
  ball.vx = -25;
  ball.z = 2.3;
  updateGoalkeeper(keeper, ball, 1 / 60, 1, { incomingShot: true });
  expect(keeper.diveTimer).toBe(0);
  keeper.keeperReadTime = .26;
  updateGoalkeeper(keeper, ball, 1 / 60, 1, { incomingShot: true });
  expect(keeper.diveTimer).toBeGreaterThan(0);
  expect(keeper.diveDirZ).toBeGreaterThan(0);
  updateGoalkeeper(keeper, ball, 1 / 60, 1, { incomingShot: false });
  expect(keeper.keeperReadTime).toBe(0);
});

it("holds the near post for a wide carrier and steps out for a central one", () => {
  const keeper = gk("home");
  const ball = new Ball();
  ball.ownerId = "striker";
  ball.lastTouchSide = "away";
  ball.x = -HALF_LENGTH + 12;
  ball.z = 14;
  const wide = goalkeeperTarget(keeper,ball);
  ball.z = 0;
  const central = goalkeeperTarget(keeper,ball);
  expect(wide.x).toBeLessThan(central.x);
  expect(wide.z).toBeGreaterThan(1);
  expect(wide.z).toBeLessThan(4.5);
  expect(central.z).toBeCloseTo(0);
});

it.each(["home", "away"] as const)("lets a stretched %s parry travel outside the post for a corner", side => {
  const keeper = gk(side);
  const dir = keeper.attackSign;
  keeper.x = keeper.ownGoalX() + dir * 2;
  keeper.z = 1.6;
  const ball = new Ball();
  ball.x = keeper.x + dir * .35;
  ball.z = 3.05;
  ball.vx = -dir * 22;
  ball.y = 1;
  ball.lastTouchSide = side === "home" ? "away" : "home";
  keeper.diveTimer = .4;
  keeper.diveDuration = .7;
  keeper.diveDirZ = 1;
  expect(updateGoalkeeper(keeper, ball, 1/60, 1, { incomingShot: true })).toBe("parry");
  for (let i=0;i<60 && !outOfPitch(ball);i++) {
    const { x,y,z } = ball;
    stepBall(ball,1/60);
    hitGoalFrame(ball,x,y,z,1/60);
  }
  expect(inGoal(ball,side)).toBe(false);
  expect(outOfPitch(ball)).toBe(side+"-line");
  const restart = planRestart(outOfPitch(ball)!,ball.lastTouchSide,ball.x,ball.z);
  expect(restart.type).toBe("CORNER");
  expect(restart.takingSide).not.toBe(side);
});

it("can get fingertips under a rising drive and lift it over the bar", () => {
  const keeper = gk();
  const ball = new Ball();
  ball.x = keeper.ownGoalX() + 1.5;
  ball.y = 2.25;
  ball.vx = -22;
  parryBall(keeper,ball,.8);
  for (let i=0;i<45 && !outOfPitch(ball);i++) stepBall(ball,1/60);
  expect(outOfPitch(ball)).toBe("home-line");
  expect(ball.y).toBeGreaterThan(2.6);
});

it("finishes a dive on the turf and recovers before another dive", () => {
  const keeper = gk();
  startDive(keeper,1,.6);
  advanceKeeperPose(keeper,.61);
  expect(keeperUpright(keeper)).toBeLessThan(.1);
  expect(keeper.keeperGrounded).toBe(true);
  startDive(keeper,-1,.7);
  expect(keeper.diveTimer).toBe(0);
  advanceKeeperPose(keeper,keeper.getUpTimer/2);
  expect(keeperUpright(keeper)).toBeCloseTo(.55,1);
  advanceKeeperPose(keeper,keeper.getUpTimer);
  expect(keeper.keeperGrounded).toBe(false);
  expect(keeperUpright(keeper)).toBe(1);
});

it.each(["home","away"] as const)("recovers the %s goal after a wide parry and a distant second shot", side=>{
  const keeper = gk(side);
  const sign = keeper.attackSign;
  const goal = keeper.ownGoalX();
  const ball = new Ball();
  keeper.x = goal + sign*5;
  keeper.z = 3.2;
  Object.assign(ball,{x:keeper.x,z:4.3,y:.9,vx:-sign*20});
  parryBall(keeper,ball);
  expect(keeper.keeperReset).toBeGreaterThan(0);
  advanceKeeperPose(keeper,2);
  keeper.kickTimer = 0;
  Object.assign(ball,{x:goal+sign*21,z:2,vx:-sign*20,vz:0,vy:0,lastTouchId:"st",
    lastTouchSide:side==="home"?"away":"home"});
  for(let i=0;i<40;i++) updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
  expect(Math.abs(keeper.x-goal)).toBeLessThan(3);
  expect(Math.abs(keeper.z)).toBeLessThan(3);
});

it.each(["home","away"] as const)("only attacks reachable corners in the %s goalmouth", side=>{
  const keeper = gk(side);
  const sign = keeper.attackSign;
  const goal = keeper.ownGoalX();
  const ball = new Ball();
  Object.assign(ball,{x:goal+sign*9,z:12,y:3,vx:sign*2,vz:-15,vy:1});
  const far = goalkeeperTarget(keeper,ball,1,{corner:true,traffic:2});
  expect(far.rush).toBe(false);
  expect(Math.abs(far.x-goal)).toBeLessThan(1.5);
  expect(Math.abs(far.z)).toBeLessThan(1.5);
  Object.assign(ball,{x:goal+sign*2,z:4,y:2.9,vx:0,vz:-11,vy:-1});
  const near = goalkeeperTarget(keeper,ball,1,{corner:true});
  expect(near.rush).toBe(true);
  expect(Math.abs(near.z)).toBeLessThan(2);
});

it.each(["home","away"] as const)("narrows the central angle only when exposed, %s", side => {
  const keeper = gk(side);
  const ball = Object.assign(new Ball(),{ownerId:"nine",lastTouchSide:side==="home"?"away" as const:"home" as const,
    x:keeper.ownGoalX()+keeper.attackSign*15,z:1});
  const covered = goalkeeperTarget(keeper,ball);
  const isolated = goalkeeperTarget(keeper,ball,1,{exposed:true});
  expect((isolated.x-covered.x)*keeper.attackSign).toBeGreaterThan(3);
  expect(isolated.rush).toBe(true);
  ball.z = 18;
  expect(goalkeeperTarget(keeper,ball,1,{exposed:true}).x).toBeCloseTo(goalkeeperTarget(keeper,ball).x);
});

it.each([-1,1])("palms a square save away from a runner on flank %i", flank => {
  const keeper = gk();
  const ball = Object.assign(new Ball(), {x:keeper.x,y:1,z:0,vx:-21,vz:0});
  keeper.z = 0;
  const forward = outfield("runner","away",ball.x+3,4*flank,"ST");
  parryBall(keeper,ball,1.5,false,[forward]);
  expect(ball.vz*flank).toBeLessThan(0);
});

it.each(["home","away"] as const)("cushions an unpressured low block and collects the second ball for %s",side=>{
  const k=gk(side);
  const b=Object.assign(new Ball(),{x:k.x+.45*k.attackSign,z:.1,y:.6,vx:-16*k.attackSign});
  parryBall(k,b);
  expect(Math.hypot(b.vx,b.vz)).toBeLessThan(4);
  expect(updateGoalkeeper(k,b,1/60)).toBeNull();
  for (let i=0;i<60 && !b.ownerId;i++) {
    k.kickTimer=Math.max(0,k.kickTimer-1/60);
    stepBall(b,1/60);
    updateGoalkeeper(k,b,1/60);
  }
  expect(b.ownerId).toBe(k.id);
  expect(k.keeperReset).toBe(0);
});

it("keeps a low save wide under pressure and holds the line if beaten to the loose ball",()=>{
  const k=gk();
  const forward=outfield("runner","away",k.x+3,0,"ST");
  const b=Object.assign(new Ball(),{x:k.x+.5,z:0,y:.6,vx:-16});
  parryBall(k,b,1.5,false,[forward]);
  expect(Math.abs(b.vz)).toBeGreaterThan(6);
  expect(b.vy).toBeLessThan(1.35+16*.07);
  Object.assign(b,{x:k.x+3,vx:0,vz:0,vy:0});
  k.kickTimer=0;
  expect(goalkeeperTarget(k,b,1,{opponents:[forward]}).rush).toBe(false);
  expect(goalkeeperTarget(k,b,1,{opponents:[]}).rush).toBe(true);
});

it("recovers position while the gloves are still unavailable after a standing save",()=>{
  const keeper = gk();
  keeper.x += 4;
  keeper.keeperReset = 1.5;
  keeper.kickTimer = .3;
  const start = keeper.x;
  const ball = Object.assign(new Ball(),{x:keeper.x+1,z:6,vz:10,lastTouchId:keeper.id});
  for (let i=0;i<10;i++) expect(updateGoalkeeper(keeper,ball,1/60)).toBeNull();
  expect(keeper.x).toBeLessThan(start-.1);
  expect(ball.ownerId).toBeNull();
});

it.each(["home","away"] as const)("holds the angle during a fast dribble at the %s end",side=>{
  const keeper=gk(side);
  const dir=keeper.attackSign, line=keeper.ownGoalX();
  keeper.x=line+dir*6;
  keeper.z=0;
  keeper.keeperReset=.4;
  const b=Object.assign(new Ball(),{ownerId:"nine",lastTouchId:"nine",lastTouchSide:side==="home"?"away":"home",
    x:line+dir*9,z:2,vx:-dir*12,y:.11});
  for (const depth of [14,11,9,7]) {
    b.x=line+depth*dir;
    const aim=goalkeeperTarget(keeper,b,1,{exposed:true});
    expect(aim.rush).toBe(true);
    expect((aim.x-keeper.x)*dir).toBeGreaterThanOrEqual(-.001);
    expect(aim.z).toBeGreaterThan(0);
  }
  b.x=line+14*dir;
  for(let i=0;i<20;i++) updateGoalkeeper(keeper,b,1/60,1,{exposed:true});
  expect((keeper.x-line)*dir).toBeGreaterThan(6.2);
  expect(keeper.z).toBeGreaterThan(0);
});

it.each(["home","away"] as const)("limits a manual %s rush to the box and respects restart holds", side => {
  const keeper = gk(side);
  const ball = new Ball();
  ball.ownerId = "opponent";
  ball.lastTouchSide = side === "home" ? "away" : "home";
  ball.x = 0;
  ball.z = 28;
  const aim = goalkeeperTarget(keeper,ball,1,{manualCharge:true});
  expect(aim.rush).toBe(true);
  expect(inPenaltyArea(aim.x,aim.z,side)).toBe(true);
  expect(Math.abs(aim.x)).toBeCloseTo(HALF_LENGTH - 16.2);
  expect(goalkeeperTarget(keeper,ball).rush).toBe(false);
  expect(goalkeeperTarget(keeper,ball,1,{manualCharge:true,holdLine:true}).rush).toBe(false);
  expect(goalkeeperTarget(keeper,ball,1,{manualCharge:true,setPieceHold:true}).rush).toBe(false);
});

describe.each(["home", "away"] as const)("second chances at the %s end", side => {
  const other = side === "home" ? "away" : "home";

  it("recovers across the line after a parry before closing the new striker", () => {
    const keeper = gk(side);
    const line = keeper.ownGoalX(), dir = keeper.attackSign;
    keeper.x = line + dir * 6;
    keeper.z = 3.3;
    const ball = Object.assign(new Ball(), { x: keeper.x, z: 4.2, vx: -dir * 18, y: 1 });
    parryBall(keeper, ball);
    advanceKeeperPose(keeper, 2);
    keeper.kickTimer = 0;
    Object.assign(ball, { x: line + dir * 11, z: -6, y: .11, vx: 0, vz: 0, vy: 0,
      ownerId: "second", lastTouchSide: other, lastTouchId: "second" });
    const opts = { exposed: true, steering: { x: 0, z: 0, sprint: false, grip: 1 } };
    const target = goalkeeperTarget(keeper, ball, 1, opts);
    expect(target.rush).toBe(false);
    expect(Math.abs(target.x - line)).toBeLessThan(2.5);
    expect(target.z).toBeLessThan(-1);
    for (let i = 0; i < 54; i++) updateGoalkeeper(keeper, ball, 1/60, 1, opts);
    expect(keeper.z).toBeLessThan(0);
    expect(Math.abs(keeper.x - line)).toBeLessThan(4);
    for (let i = 0; i < 75; i++) updateGoalkeeper(keeper, ball, 1/60, 1, opts);
    expect(goalkeeperTarget(keeper, ball, 1, opts).rush).toBe(true);
    expect(keeper.z).toBeLessThan(-1);
  });

  it("can retreat while distributing but cannot immediately catch the release", () => {
    const keeper = gk(side);
    const line = keeper.ownGoalX(), dir = keeper.attackSign;
    keeper.x = line + dir * 7;
    keeper.z = 4;
    keeper.kickTimer = .72;
    const ball = Object.assign(new Ball(), { x: keeper.x + dir * .4, z: 4, y: .35,
      lastTouchId: keeper.id, lastTouchSide: side, vx: dir * 8 });
    for (let i = 0; i < 20; i++) {
      expect(updateGoalkeeper(keeper, ball, 1/60)).toBeNull();
      stepBall(ball, 1/60);
    }
    expect(Math.abs(keeper.x - line)).toBeLessThan(6.6);
    expect(keeper.z).toBeLessThan(3.8);
    expect(ball.ownerId).toBeNull();
  });

  it("covers a square pass to the far side without chasing the ball out", () => {
    const keeper = gk(side);
    const x = keeper.ownGoalX() + keeper.attackSign * 9;
    const ball = Object.assign(new Ball(), { x, z: 1, vz: -16, lastTouchSide: other });
    const receiver = outfield("second", other, x, -4, "ST");
    const target = goalkeeperTarget(keeper, ball, 1, { opponents: [receiver] });
    expect(target.rush).toBe(false);
    expect(target.z).toBeLessThan(0);
    expect(Math.abs(target.x - keeper.ownGoalX())).toBeLessThan(2);
  });

  it("allows deliberate manual steering against the recovery direction", () => {
    const keeper = gk(side);
    keeper.keeperReset = 1;
    const ball = Object.assign(new Ball(), { x: keeper.x + keeper.attackSign * 10,
      z: -7, ownerId: "second", lastTouchSide: other });
    for (let i = 0; i < 20; i++) updateGoalkeeper(keeper, ball, 1/60, 1, {
      steering: { x: 0, z: 1, sprint: false, grip: 1 },
    });
    expect(keeper.z).toBeGreaterThan(.3);
  });
});

it("takes time to plant against lateral momentum, with a quicker reset for good reflexes", () => {
  expect(keeperPlantDelay(4,2,.6)).toBe(0);
  expect(keeperPlantDelay(0,-2,.6)).toBe(0);
  expect(keeperPlantDelay(4,-2,.9)).toBeGreaterThan(0);
  expect(keeperPlantDelay(4,-2,.9)).toBeLessThan(keeperPlantDelay(4,-2,.4));
});

describe("keeper catch calibration", () => {
  it("extends dive reach and adjusts free-kick cover depth independently", () => {
    const ball = new Ball();
    ball.reset(-22, 6);
    const depths = [50,70,90].map(gkPositioning => {
      const k = gk("home", {gkPositioning});
      return goalkeeperTarget(k,ball,1,{setPieceHold:true}).x;
    });
    const reach = [.5,.7,.9].map(v => keeperDiveReach(v,.7));
    for (const values of [depths,reach]) {
      expect(values[0]).toBeLessThan(values[1]);
      expect(values[1]).toBeLessThan(values[2]);
    }
  });
  it("cushions a well-set central strike but palms a much harder drive",()=>{
    const opts={reflexes:.8,ballY:1,holdBiasMul:.94};
    expect(keeperSaveKind(18.5,.8,true,.6,opts)).toBe("hold");
    expect(keeperSaveKind(24,.8,true,.6,opts)).toBe("parry");
  });

  it.each(["home","away"] as const)("drops onto a low blocked rebound at the %s end",side=>{
    const k=gk(side);
    const b=new Ball();
    b.reset(k.x+.6*k.attackSign,0);
    b.vx=-16*k.attackSign;
    parryBall(k,b);
    expect(updateGoalkeeper(k,b,1/60)).toBeNull();
    k.kickTimer=0;
    b.x=k.x+.7*k.attackSign;
    b.z=.8;
    b.y=.32;
    expect(updateGoalkeeper(k,b,1/60)).toBe("hold");
    expect(k.smothering).toBe(true);
    expect(b.ownerId).toBe(k.id);
    expect(b.parriedBy).toBeNull();
  });

  it("rewards handling and reflexes independently on matched shots", () => {
    const count = (handling:number, reflexes:number) =>
      Array.from({length:101}, (_,i) => 12 + i/10).filter(speed =>
        keeperSaveKind(speed, handling, true, .6, {reflexes, ballY:1, holdBiasMul:.94}) === "hold").length;
    for (const values of [[.5,.7,.9].map(v=>count(v,.7)), [.5,.7,.9].map(v=>count(.7,v))]) {
      expect(values[2]).toBeGreaterThan(values[1]);
      expect(values[1]).toBeGreaterThan(values[0]);
    }
    expect(keeperSaveKind(16,.78,true,.6,{ballY:1, holdBiasMul:.94})).toBe("hold");
    expect(keeperSaveKind(16,.78,true,1.7,{ballY:1, holdBiasMul:.94})).toBe("parry");
  });
  it.each(["home","away"] as const)("dives forward over a loose ball and recovers on %s", side => {
    const k = gk(side);
    k.x = -k.attackSign*(HALF_LENGTH-4);
    k.z = 0;
    const b = new Ball();
    b.reset(k.x + 1.68*k.attackSign,0);
    b.vx = -3*k.attackSign;
    b.lastTouchSide = side === "home" ? "away" : "home";
    expect(updateGoalkeeper(k,b,1/60)).toBe("hold");
    expect(k.smothering).toBe(true);
    expect(k.keeperGrounded).toBe(true);
    expect(b.ownerId).toBe(k.id);
    k.hasBall = true;
    advanceKeeperPose(k,k.diveDuration);
    expect(keeperUpright(k)).toBeLessThan(.1);
    advanceKeeperPose(k,1.5);
    expect(k.smothering).toBe(false);
    expect(k.keeperGrounded).toBe(false);
  });
});

describe("keeper footwork", () => {
  it.each(["home","away"] as const)("rewards setting square to a drive at the %s end", side => {
    function attempt(turn:number) {
      const keeper=gk(side);
      keeper.facing+=turn;
      const ball=new Ball();
      ball.x=keeper.x+.42*keeper.attackSign;
      ball.y=1.05;
      ball.vx=-18.5*keeper.attackSign;
      return updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    }
    expect(attempt(0)).toBe("hold");
    expect(attempt(Math.PI/2)).toBe("parry");
  });

  it("gets a stronger push from a balanced launch than from a reversal", () => {
    function launch(vz:number, rating:number) {
      const keeper=gk("home",{agility:rating,balance:rating,gkDiving:rating});
      keeper.keeperReadTime=.5;
      keeper.vz=vz;
      const ball=Object.assign(new Ball(),{x:keeper.x+4.5,z:2,y:1.3,vx:-24});
      updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
      expect(keeper.diveTimer).toBeGreaterThan(0);
      return keeper.vz;
    }
    expect(launch(0,90)).toBeGreaterThan(launch(-4,90));
    expect(launch(0,90)).toBeGreaterThan(launch(0,45));
  });

  it("uses balance and agility to get up sooner after landing", () => {
    function rise(rating:number) {
      const keeper=gk("home",{balance:rating,agility:rating});
      startDive(keeper,1,.6);
      advanceKeeperPose(keeper,.6);
      const duration=keeper.getUpTimer;
      advanceKeeperPose(keeper,.86);
      expect(keeper.keeperGrounded).toBe(false);
      return duration;
    }
    expect(rise(90)).toBeLessThan(rise(40));
  });
});

it.each(["home","away"] as const)("resets the %s keeper when a striker cuts across the top of the box",side=>{
  const k=gk(side), sign=k.attackSign, goal=k.ownGoalX();
  const nine=outfield("nine",side==="home"?"away":"home",goal+16*sign,1,"ST");
  Object.assign(nine,{vx:-6*sign,vz:0,facing:-sign*Math.PI/2});
  const b=Object.assign(new Ball(),{x:nine.x,z:1,ownerId:nine.id,lastTouchSide:nine.side,
    lastTouchId:nine.id,vx:-9*sign,vz:0});
  const opts={opponents:[nine],exposed:true};
  const approach=goalkeeperTarget(k,b,1,opts);
  expect(approach.rush).toBe(true);
  k.x=approach.x;
  k.z=approach.z;
  // Previous touch is still travelling forwards as the runner opens up.
  Object.assign(nine,{vx:0,vz:-5,facing:Math.PI});
  const turn=goalkeeperTarget(k,b,1,opts);
  expect(turn.rush).toBe(false);
  expect((turn.x-goal)*sign).toBeLessThan(4);
  for (let i=0;i<55;i++) {
    nine.z-=5/60;
    b.z=nine.z;
    updateGoalkeeper(k,b,1/60,1,opts);
  }
  expect((k.x-goal)*sign).toBeLessThan(4.4);
  expect(k.z).toBeLessThan(0);
  expect(Math.abs(k.z)).toBeLessThan(1.6);
  expect(goalkeeperTarget(k,b,1,{...opts,manualCharge:true}).rush).toBe(true);
});

it.each(["home","away"] as const)("sweeps a winnable %s loose ball but respects a closer runner",side=>{
  const k=gk(side), dir=k.attackSign, goal=k.ownGoalX();
  k.x=goal+5*dir;
  const other=side==="home"?"away":"home";
  const b=Object.assign(new Ball(),{x:goal+17*dir,z:2,y:.11,vx:-3*dir,lastTouchSide:other,lastTouchId:"9"});
  const runner=outfield("9",other,goal+32*dir,3,"ST");
  const aim=goalkeeperTarget(k,b,1,{opponents:[runner]});
  expect(aim.rush).toBe(true);
  expect((aim.x-goal)*dir).toBeGreaterThan(10);
  expect((aim.x-goal)*dir).toBeLessThanOrEqual(16);
  runner.x=b.x;
  expect(goalkeeperTarget(k,b,1,{opponents:[runner]}).rush).toBe(false);
  expect(goalkeeperTarget(k,b,1,{opponents:[],defenders:[runner]}).rush).toBe(false);
});

it.each([-.53,.53])("uses the near boot on a hard low shot at offset %s",z=>{
  const k=gk();
  const b=Object.assign(new Ball(),{x:k.x+.36,z,y:.19,vx:-23,lastTouchSide:"away" as const});
  expect(updateGoalkeeper(k,b,1/60,1,{incomingShot:true})).toBe("parry");
  expect(k.saveAction).toBe("foot");
  expect(k.diveTimer).toBe(0);
  expect(b.vx).toBeGreaterThan(0);
  expect(b.vz*z).toBeGreaterThan(0);
  expect(b.ownerId).toBeNull();
});

it.each([.18,.83])("punches a contested high cross at offset %s without diving",z=>{
  const k=gk();
  const b=Object.assign(new Ball(),{x:k.x+.24,z,y:2.18,vx:-2,vy:-2,vz:9,lastTouchSide:"away" as const});
  expect(updateGoalkeeper(k,b,1/60,1,{traffic:3,corner:true})).toBe("parry");
  expect(k.saveAction).toBe(z<.6?"doublePunch":"punch");
  expect(k.diveTimer).toBe(0);
  expect(b.vx).toBeGreaterThan(9);
  expect(b.vy).toBeGreaterThan(3);
});

it("holds a covering position for a distant midfield pass",()=>{
  const k=gk();
  const b=Object.assign(new Ball(),{x:k.ownGoalX()+36,z:4,vx:-6,lastTouchSide:"away" as const});
  const aim=goalkeeperTarget(k,b,1,{opponents:[]});
  expect(aim.rush).toBe(false);
  expect(aim.x-k.ownGoalX()).toBeLessThan(6);
});

it("smothers a heavy rounding touch but cannot catch it behind the keeper",()=>{
  const k=gk();
  k.x=k.ownGoalX()+5;
  const runner=outfield("nine","away",k.x+1.65,0,"ST");
  runner.skillMove={kind:"cut",roundSide:1,quality:.7,foot:-1,age:.35,duration:.72,
    fx:-1,fz:0,exitX:-.4,exitZ:.9,automatic:true};
  const b=Object.assign(new Ball(),{x:k.x-.5,z:.55,y:.11,ownerId:runner.id,
    lastTouchId:runner.id,lastTouchSide:runner.side,vz:3});
  expect(updateGoalkeeper(k,b,1/60,1,{opponents:[runner]})).toBeNull();
  b.x=k.x+.74;
  b.z=.25;
  expect(updateGoalkeeper(k,b,1/60,1,{opponents:[runner]})).toBe("hold");
  expect(k.smothering).toBe(true);
});

describe("reading a through ball",()=>{
  const pass={runnerId:"runner"};
  const options={sweepPass:pass,opponents:[],defenders:[]};
  function race(side:"home"|"away",start=5,depth=29,speed=14) {
    const keeper=gk(side,{gkPositioning:94,reactions:92,gkReflexes:90,pace:82,acceleration:86});
    const dir=keeper.attackSign, line=keeper.ownGoalX();
    keeper.x=line+dir*start;
    const ball=Object.assign(new Ball(),{x:line+dir*depth,y:.11,z:1,vx:-dir*speed,
      lastTouchSide:side==="home" ? "away" as const : "home" as const,lastTouchId:"passer"});
    return {keeper,ball,line,dir};
  }
  it.each(["home","away"] as const)("sprints from %s goal before the ball reaches 24m and gathers inside",side=>{
    const {keeper,ball,line,dir}=race(side);
    let launch=0;
    for(let i=0;i<150;i++) {
      const result=updateGoalkeeper(keeper,ball,1/60,1,options);
      if (!launch && keeper.sprinting) launch=(ball.x-line)*dir;
      if (result) {
        expect(result).toBe("hold");
        expect(inPenaltyArea(ball.x,ball.z,side)).toBe(true);
        break;
      }
      stepBall(ball,1/60);
    }
    expect(launch).toBeGreaterThan(24);
    expect(ball.ownerId).toBe(keeper.id);
    expect((keeper.x-line)*dir).toBeGreaterThan(9);
  });
  it.each(["home","away"] as const)("clears outside the %s box only at boot contact",side=>{
    const {keeper,ball,line,dir}=race(side,12,31,11);
    let result:ReturnType<typeof updateGoalkeeper>=null;
    for(let i=0;i<120 && !result;i++) {
      result=updateGoalkeeper(keeper,ball,1/60,1,options);
      if (!result) stepBall(ball,1/60);
    }
    expect(result).toBe("clear");
    expect((ball.x-line)*dir).toBeGreaterThan(16.5);
    expect(keeper.distTo(ball.x,ball.z)).toBeLessThanOrEqual(1);
    expect(ball.ownerId).toBeNull();
    expect(ball.vx*dir).toBeGreaterThan(10);
    expect(ball.vz).toBeGreaterThan(0);
    expect(ball.lastTouchId).toBe(keeper.id);
  });
  it.each(["home","away"] as const)("abandons a rush if a %s player reaches the pass earlier",side=>{
    const {keeper,ball}=race("home");
    for(let i=0;i<12;i++) updateGoalkeeper(keeper,ball,1/60,1,options);
    expect(keeper.sweepRead?.committed).toBe(true);
    const player=outfield("runner",side,ball.x-3,1);
    const crowded=side==="home" ? {...options,defenders:[player]} : {...options,opponents:[player]};
    updateGoalkeeper(keeper,ball,1/60,1,crowded);
    expect(keeper.sweepRead?.committed).toBe(false);
    expect(goalkeeperTarget(keeper,ball,1,crowded).rush).toBe(false);
  });
  it("reads later with poor anticipation, fatigue or a turn to make",()=>{
    function launch(change:(k:Player)=>void) {
      const {keeper,ball}=race("home");
      change(keeper);
      for(let i=1;i<=45;i++) {
        updateGoalkeeper(keeper,ball,1/60,1,options);
        if (keeper.sweepRead?.committed) return i;
        stepBall(ball,1/60);
      }
      throw new Error("keeper never came out");
    }
    const ready=launch(()=>{});
    expect(launch(k=>{k.facing=-Math.PI/2})).toBeGreaterThan(ready);
    expect(launch(k=>{k.energy.value=.35})).toBeGreaterThan(ready);
    expect(launch(k=>Object.assign(k.attrs,{gkPositioning:40,reactions:35,gkReflexes:42}))).toBeGreaterThan(ready);
  });
  it("respects a manual rush and resets the read on a shot",()=>{
    const {keeper,ball}=race("home");
    expect(goalkeeperTarget(keeper,ball,1,{...options,manualCharge:true}).rush).toBe(true);
    updateGoalkeeper(keeper,ball,1/60,1,options);
    expect(keeper.sweepRead).toBeDefined();
    updateGoalkeeper(keeper,ball,1/60,1,{...options,incomingShot:true});
    expect(keeper.sweepRead).toBeUndefined();
    expect(keeper.sprinting).toBe(false);
  });
});

it.each(["home","away"] as const)("angles a dipping %s rebound down with a set wrist",side=>{
  const save=(handling:number)=>{
    const k=gk(side,{gkHandling:handling,gkReflexes:90});
    const b=Object.assign(new Ball(),{x:k.x+.55*k.attackSign,z:.36,y:.65,
      vx:-23*k.attackSign,vz:0,vy:-8,spinX:-.32});
    parryBall(k,b,1.5);
    expect(b.parriedBy).toBe(k.id);
    expect(b.spinX).toBeCloseTo(-.08);
    return b.vy;
  };
  expect(save(88)).toBeLessThan(save(48));
});

describe("coming for crosses",()=>{
  function delivery(side:"home"|"away",depth:number,flank:number,skill=91) {
    const k=gk(side,{gkHandling:skill,gkPositioning:skill,jumping:skill,
      reactions:skill,gkReflexes:skill,pace:skill,agility:skill,balance:skill});
    const b=Object.assign(new Ball(),{x:k.ownGoalX()+depth*k.attackSign,z:flank*10,
      vx:0,vz:-flank*10,y:2.4,vy:8,lastTouchSide:side==="home"?"away" as const:"home" as const});
    return {k,b};
  }
  it.each(["home","away"] as const)("commits to a clear hanging cross beyond the %s six-yard box",side=>{
    const {k,b}=delivery(side,7.8,1,92);
    k.crossReadAge=.2;
    Object.assign(b,{z:12,vz:-9,vy:9});
    expect(goalkeeperTarget(k,b,1,{corner:true}).rush).toBe(false);
    expect(goalkeeperTarget(k,b,1,{cross:true,traffic:2}).rush).toBe(false);
    expect(goalkeeperTarget(k,b,1,{cross:true}).rush).toBe(true);
    let result:ReturnType<typeof updateGoalkeeper>=null;
    for(let i=0;i<115 && !result;i++){
      result=updateGoalkeeper(k,b,1/60,1,{cross:true});
      if(!result) stepBall(b,1/60);
    }
    expect(result).toBe("hold");
  });
  it.each(["home","away"] as const)("takes a %s preparation step only for a cross towards the six",side=>{
    const {k,b}=delivery(side,10,1);
    k.crossReadAge=.3;
    Object.assign(b,{z:10,vz:-10,vx:-5*k.attackSign,y:1.6,vy:2});
    const cover=()=>goalkeeperTarget(k,b,1,{cross:true});
    const inward=cover();
    b.vx=0;
    const square=cover();
    expect(inward.rush).toBe(false);
    expect((inward.x-square.x)*k.attackSign).toBeGreaterThan(.3);
  });
  it.each(["home","away"] as const)("keeps the %s keeper committed through one late challenge",side=>{
    const {k,b}=delivery(side,7.4,1,77);
    k.x=k.ownGoalX()+6.35*k.attackSign;
    k.vx=3*k.attackSign;
    k.crossReadAge=.65;
    Object.assign(b,{z:1.5,vz:-9,y:2.32,vy:-1.2});
    const target=()=>goalkeeperTarget(k,b,1,{cross:true,traffic:1});
    expect(target().claimTime).toBeDefined();
    k.vx=-1*k.attackSign;
    expect(target().claimTime).toBeUndefined();
  });
  it.each([30,60])("reads whipped, clipped and floated service at %i Hz",hz=>{
    for (const side of ["home","away"] as const) for(const flank of [-1,1]) {
      const other=side==="home"?"away":"home";
      const wing=outfield("wing",other,41*(side==="home"?-1:1),19*flank,"RW");
      const runner=outfield("runner",other,49*(side==="home"?-1:1),0,"ST");
      wing.facing=Math.atan2(runner.x-wing.x,-wing.z);
      const styles=new Set<string>();
      for(let i=0;i<100;i++) {
        const plan=crossDelivery(wing,runner,[],.12,i/100,true);
        if(styles.has(plan.style)) continue;
        styles.add(plan.style);
        const {k,b}=delivery(side,3,flank);
        Object.assign(b,{x:wing.x,z:wing.z,y:.28});
        const kick=aerialDeliveryVector(b.x,b.z,b.y,plan.x,plan.z,plan.time,plan.height);
        kickBall(b,kick.vx,kick.vz,kick.vy);
        shapeFlight(b,plan.spin,wing.distTo(plan.x,plan.z));
        let result:ReturnType<typeof updateGoalkeeper>=null;
        for(let f=0;f<2*hz && b.bounceAge===Infinity && !result;f++){
          result=updateGoalkeeper(k,b,1/hz,1,{cross:true,opponents:[runner]});
          if(!result) stepBall(b,1/hz);
        }
        if (plan.style==="whipped") {
          expect(result).toBe("parry");
          expect(k.saveAction).toMatch(/punch/i);
          expect(b.vx*k.attackSign).toBeGreaterThan(0);
        } else {
          expect(result).toBe("hold");
          expect(k.claimJump?.caught).toBeDefined();
        }
      }
      expect(styles.size).toBe(3);
    }
  });
  it.each(["home","away"] as const)("checks the %s keeper's route before committing to a short flight",side=>{
    const {k,b}=delivery(side,5.4,1);
    Object.assign(b,{y:2.9,vy:.85,z:7});
    k.facing=0;
    k.crossReadAge=.5;
    const blocker=outfield("block",side,k.x+2*k.attackSign,0);
    const target=()=>goalkeeperTarget(k,b,1,{cross:true,defenders:[blocker]});
    expect(target().rush).toBe(false);
    blocker.vz=7;
    expect(target().rush).toBe(true);
  });
  it("plants before jumping when momentum carries the keeper away from the cross",()=>{
    const k=gk();
    k.vz=-4;
    startClaimJump(k,2.4,.23,k.x,1.32);
    expect(k.claimJump).toBeUndefined();
    k.vz=4;
    startClaimJump(k,2.4,.23,k.x,1.32);
    expect(k.claimJump).toBeDefined();
  });
  it.each([30,60])("lets an uncontested cross reach both hands at %i Hz but punches under pressure",hz=>{
    const {k,b}=delivery("home",1,1);
    k.facing=0;
    Object.assign(b,{y:2.1,z:1.07,vy:-1,vz:-9});
    expect(crossContact(k,b,{cross:true,traffic:2})).toBe("punch");
    expect(crossContact(k,b,{cross:true})).toBe("wait");
    expect(updateGoalkeeper(k,b,1/hz,1,{cross:true})).toBeNull();
    let save:ReturnType<typeof updateGoalkeeper>=null;
    for(let i=0;i<5 && !save;i++){
      stepBall(b,1/hz);
      save=updateGoalkeeper(k,b,1/hz,1,{cross:true});
    }
    expect(save).toBe("hold");
  });
  it("cushions a fast overhead ball only with a timed jump and space for both hands",()=>{
    const {k,b}=delivery("home",1,1,90);
    k.facing=0;
    k.claimJump={age:.3,duration:.6,lift:.45,side:1};
    k.y=.45;
    Object.assign(b,{x:k.x+.12,z:k.z+.12,y:2.68,vy:-7,vz:-19});
    expect(crossContact(k,b,{cross:true,traffic:.6})).toBe("catch");
    expect(crossContact(k,b,{cross:true,traffic:2})).toBe("punch");
    k.claimJump.age=.48;
    expect(crossContact(k,b,{cross:true,traffic:.6})).toBe("punch");
  });
  it("punches a marginal cross when descending, but gathers at the apex",()=>{
    const {k,b}=delivery("home",1,1,79);
    k.facing=0;
    Object.assign(b,{y:2.38,z:.68,vy:-2,vz:-13});
    k.claimJump={age:.3,duration:.6,lift:.45,side:1};
    k.y=.45;
    const opts={cross:true,traffic:1};
    expect(crossContact(k,b,opts)).toBe("catch");
    k.claimJump.age=.5;
    k.y=.25;
    expect(crossContact(k,b,opts)).toBe("punch");
  });
  for (const side of ["home","away"] as const) {
    it.each([-1,1])("jumps to catch a clean "+side+" cross from flank %i and lands",flank=>{
      const {k,b}=delivery(side,4,flank);
      let result:ReturnType<typeof updateGoalkeeper>=null;
      for(let frame=0;frame<90 && !result;frame++){
        result=updateGoalkeeper(k,b,1/60,1,{cross:true,opponents:[]});
        if (!result) stepBall(b,1/60);
      }
      expect(result).toBe("hold");
      expect(k.y).toBeGreaterThan(.16);
      expect(b.y).toBeGreaterThan(2);
      expect(k.claimJump?.caught).toBeDefined();
      const angle=()=>Math.abs(Math.atan2(Math.cos(k.facing),Math.sin(k.facing)*k.attackSign));
      const initial=angle();
      expect(initial).toBeGreaterThan(.2);
      k.hasBall=true;
      updateGoalkeeper(k,b,1/60);
      expect(angle()).toBeLessThan(initial);
      expect(angle()).toBeGreaterThan(0);
      for(let i=0;i<45;i++) updateGoalkeeper(k,b,1/60);
      expect(angle()).toBeCloseTo(0);
      expect(k.y).toBe(0);
      expect(k.claimJump).toBeUndefined();
    });
  }
  it("recognises the same flight sooner when alert, fresh and facing the cross",()=>{
    function commit(skill:number,tired:boolean,turned:boolean) {
      const {k,b}=delivery("home",3,1,skill);
      if(tired) k.energy.value=.25;
      k.facing=turned ? Math.PI : 0;
      for(let i=0;i<45;i++){
        updateGoalkeeper(k,b,1/60,1,{cross:true});
        if (goalkeeperTarget(k,b,1,{cross:true}).rush) return i;
        stepBall(b,1/60);
      }
      throw new Error("Keeper failed to come for a reachable ball");
    }
    const ready=commit(92,false,false);
    expect(commit(45,false,false)).toBeGreaterThan(ready);
    expect(commit(92,true,true)).toBeGreaterThan(ready);
  });
  it("punches a contested corner away from goal at the top of the jump",()=>{
    const {k,b}=delivery("away",3,1);
    const opponents=[0,1].map(i=>outfield("runner"+i,"home",b.x,i,"ST"));
    let result:ReturnType<typeof updateGoalkeeper>=null;
    for(let frame=0;frame<90 && !result;frame++){
      result=updateGoalkeeper(k,b,1/60,1,{corner:true,opponents});
      if(!result) stepBall(b,1/60);
    }
    expect(result).toBe("parry");
    expect(k.claimJump?.punched).toBe(true);
    expect(k.y).toBeGreaterThan(.25);
    expect(b.vx*k.attackSign).toBeGreaterThan(8);
    expect(b.ownerId).toBeNull();
  });
  it("leaves a deeper delivery for the defence if the keeper cannot cover the distance",()=>{
    const good=delivery("home",6.4,1), slow=delivery("home",6.4,1,35);
    expect(goalkeeperTarget(good.k,good.b,1,{cross:true}).rush).toBe(true);
    expect(goalkeeperTarget(slow.k,slow.b,1,{cross:true}).rush).toBe(false);
    const opponents=[0,1,2].map(i=>outfield(String(i),"away",good.b.x,i-.5,"ST"));
    expect(goalkeeperTarget(good.k,good.b,1,{cross:true,opponents}).rush).toBe(false);
  });
  it("does not collect a cross overhead without a timed jump",()=>{
    const {k,b}=delivery("home",1,1);
    Object.assign(b,{y:2.7,z:0,vy:-1});
    expect(updateGoalkeeper(k,b,1/60,1,{corner:true})).toBeNull();
    expect(b.ownerId).toBeNull();
  });
  it("uses handling and pressure to choose between a catch and a punch",()=>{
    function result(skill:number,traffic:number) {
      const {k,b}=delivery("home",1,1,skill);
      Object.assign(b,{y:2.02,z:.43,vy:-2,vz:-11});
      return updateGoalkeeper(k,b,1/60,1,{cross:true,traffic});
    }
    expect(result(93,1)).toBe("hold");
    expect(result(40,1)).toBe("parry");
    expect(result(93,3)).toBe("parry");
  });
});

describe("keeper distribution",()=>{
  it("uses different skills for fast throws and punts and takes time to turn",()=>{
    const passer=gk("home",{gkHandling:95,passing:92,gkKicking:42,longPassing:43,vision:95,reactions:90});
    const kicker=gk("home",{gkHandling:45,passing:50,gkKicking:95,longPassing:95,vision:55,reactions:60});
    expect(releaseTime(passer,"throw",0)).toBeLessThan(releaseTime(kicker,"throw",0));
    expect(releaseTime(passer,"punt",0)).toBeGreaterThan(releaseTime(kicker,"punt",0));
    expect(releaseTime(kicker,"roll",0)).toBeLessThan(releaseTime(kicker,"roll",1.4));
    expect(distributionRead(passer)).toBeGreaterThan(distributionRead(kicker));
    expect(throwRange(passer)).toBeGreaterThan(throwRange(kicker));
  });
  it.each(["home","away"] as const)("leads an onside %s runner and rejects a blocked lane",side=>{
    const k=gk(side), sign=k.attackSign, other=side==="home"?"away":"home";
    const runner=outfield("run",side,k.x+sign*17,12,"RB");
    runner.vx=sign*6;
    const opponents=[0,1,2].map(i=>outfield("press"+i,other,sign*(-30+i),-8,"ST"));
    const pick=()=>counterOutlet(k,[k,runner],opponents,[]);
    expect(pick()).toBe(runner);
    const aim=breakAim(k,runner,"throw");
    expect((aim.x-runner.x)*sign).toBeGreaterThan(2);
    Object.assign(opponents[0]!,{x:(k.x+aim.x)/2,z:aim.z/2});
    expect(pick()).toBeUndefined();
    opponents[0]!.z=-12;
    runner.x=8*sign;
    expect(pick()).toBeUndefined();
  });
});

describe.each(["home","away"] as const)("recovery blocks at the %s end",side=>{
  function followup(height:number,offset:number,depth=.15){
    const keeper=gk(side);
    startDive(keeper,1,.6);
    advanceKeeperPose(keeper,.62);
    keeper.kickTimer=.24;
    const ball=Object.assign(new Ball(),{x:keeper.x+depth*keeper.attackSign,y:height,z:offset,
      lastTouchSide:side==="home"?"away":"home",lastTouchId:"striker",vx:-26*keeper.attackSign});
    return {keeper,ball};
  }
  it("blocks a low follow-up even before the original parry cooldown ends",()=>{
    const {keeper,ball}=followup(.21,.23);
    const recovery=keeper.getUpTimer;
    expect(updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true})).toBe("parry");
    expect(keeper.reflexBlock?.side).toBe(-keeper.attackSign);
    expect(ball.vx*keeper.attackSign).toBeGreaterThan(0);
    expect(ball.parriedBy).toBe(keeper.id);
    expect(keeper.getUpTimer).toBe(recovery);
    expect(updateGoalkeeper(keeper,ball,1/60)).toBeNull();
  });
  it("reaches unsuccessfully above the prone body and then releases the pose",()=>{
    const {keeper,ball}=followup(1.3,.2);
    expect(updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true})).toBeNull();
    expect(keeper.reflexBlock).toBeDefined();
    expect(ball.lastTouchId).toBe("striker");
    advanceKeeperPose(keeper,.3);
    expect(keeper.reflexBlock).toBeUndefined();
  });
  it("checks a fast drive crossing the keeper in a single step",()=>{
    const {keeper,ball}=followup(.35,-.1,.94);
    expect(updateGoalkeeper(keeper,ball,.04,1,{incomingShot:true})).toBe("parry");
  });
  it("leaves shots already behind the keeper alone",()=>{
    const {keeper,ball}=followup(.18,.1,-.5);
    expect(updateGoalkeeper(keeper,ball,.04,1,{incomingShot:true})).toBeNull();
    expect(keeper.reflexBlock).toBeUndefined();
  });
});

describe("keeper set, push-off and glove contact",()=>{
  it.each(["home","away"] as const)("sets square to the angle and releases on a new shot at the %s end",side=>{
    const keeper=gk(side);
    const ball=Object.assign(new Ball(),{ownerId:"forward",lastTouchSide:side==="home"?"away":"home",
      x:keeper.ownGoalX()+keeper.attackSign*14,z:0});
    const aim=goalkeeperTarget(keeper,ball);
    Object.assign(keeper,{x:aim.x,z:aim.z});
    for(let i=0;i<25;i++) updateGoalkeeper(keeper,ball,1/60);
    expect(keeper.keeperSet).toBeGreaterThan(.5);
    Object.assign(ball,{ownerId:null,lastTouchId:"forward",vx:-24*keeper.attackSign,z:2});
    updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    expect(keeper.shotStance!.set).toBeGreaterThan(.5);
    ball.lastTouchId="deflection";
    updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    expect(keeper.keeperReadTime).toBeCloseTo(1/60);
    updateGoalkeeper(keeper,ball,1/60);
    expect(keeper.shotStance).toBeUndefined();
    expect(keeper.keeperLoad).toBe(0);
  });

  it.each([30,60,120])("preserves the cost of reversing after slowing down at %i Hz",hz=>{
    function launch(vz:number, rating:number){
      const keeper=gk("home",{agility:rating,gkReflexes:rating,reactions:rating,balance:rating});
      keeper.vz=vz;
      const ball=Object.assign(new Ball(),{x:keeper.x+5,z:2.8,y:1.3,vx:-24});
      for(let i=1;i<=hz;i++){
        updateGoalkeeper(keeper,ball,1/hz,1,{incomingShot:true});
        if(keeper.diveTimer>0) return i/hz;
      }
      throw new Error("keeper did not launch");
    }
    expect(launch(-4,75)).toBeGreaterThan(launch(0,75));
    expect(launch(-4,95)).toBeLessThan(launch(-4,40));
  });

  it("shortens a closing shuffle without braking a keeper moving away from cover",()=>{
    const keeper=gk();
    const ball=Object.assign(new Ball(),{x:keeper.x+9,z:0});
    keeper.vz=3;
    const feet=keeperFootwork(keeper,ball,false);
    expect(keeperBrake(keeper,0,.3,feet)).toBeLessThan(.6);
    expect(keeperBrake(keeper,0,-.3,feet)).toBe(1);
    expect(keeperBrake(keeper,0,3,feet)).toBe(1);
  });

  it("extends sooner with good diving technique and less when caught late",()=>{
    const attempt=(time:number,diving:number)=>{
      const keeper=gk("home",{gkDiving:diving});
      keeper.keeperReadTime=.3;
      const ball=Object.assign(new Ball(),{x:keeper.x+24*time,z:2.3,y:1.4,vx:-24});
      updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
      expect(gloveExtension(keeper)).toBe(0);
      advanceKeeperPose(keeper,.12);
      return gloveExtension(keeper);
    };
    expect(attempt(.2,95)).toBeGreaterThan(attempt(.2,45));
    expect(attempt(.2,95)).toBeGreaterThan(attempt(.075,95));
  });

  it("travels the same distance through the dive across frame rates",()=>{
    const travel=(hz:number)=>{
      const keeper=gk();
      startDive(keeper,-1,.65);
      keeper.vz=-4;
      const ball=Object.assign(new Ball(),{x:0,z:0});
      for(let i=0;i<hz*.3;i++){
        advanceKeeperPose(keeper,1/hz);
        updateGoalkeeper(keeper,ball,1/hz);
      }
      return keeper.z;
    };
    expect(travel(30)).toBeCloseTo(travel(120),6);
    expect(travel(60)).toBeCloseTo(travel(120),6);
  });

  it("loads the leading knee only after reading the direction of a wide drive",()=>{
    const keeper=gk();
    const ball=Object.assign(new Ball(),{x:keeper.x+7.2,z:2.2,y:1.2,vx:-24});
    updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    expect(keeper.keeperLoad).toBe(0);
    keeper.keeperReadTime=.32;
    updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    expect(keeper.keeperLoad).toBeLessThan(-.4);
    expect(keeper.diveTimer).toBe(0);
  });

  it("turns a high fingertip contact aside and cannot catch it after landing",()=>{
    const contact=(height:number,remaining:number)=>{
      const keeper=gk("home",{gkDiving:92,gkHandling:95,gkReflexes:90});
      startDive(keeper,1,.6);
      keeper.diveTimer=remaining;
      const ball=Object.assign(new Ball(),{x:keeper.x+.2,z:1.62,y:height,vx:-10});
      return updateGoalkeeper(keeper,ball,1/60,1,{incomingShot:true});
    };
    expect(contact(1,.36)).toBe("hold");
    expect(contact(2.39,.36)).toBe("parry");
    expect(contact(2.39,.04)).toBeNull();
  });
});

describe("reading close chances",()=>{
  it.each(["home","away"] as const)("sets for close control and attacks the heavy touch at the %s end",side=>{
    const k=gk(side),dir=k.attackSign;
    k.x=k.ownGoalX()+dir*5;
    const nine=outfield("nine",side==="home"?"away":"home",k.x+2.6*dir,0,"ST");
    const ball=Object.assign(new Ball(),{x:nine.x-.4*dir,z:0,ownerId:nine.id,lastTouchId:nine.id,lastTouchSide:nine.side});
    const opts={opponents:[nine],exposed:true};
    expect(goalkeeperTarget(k,ball,1,opts).rush).toBe(false);
    expect(goalkeeperTarget(k,ball,1,{...opts,manualCharge:true}).rush).toBe(true);
    for(let i=0;i<10;i++) expect(updateGoalkeeper(k,ball,1/60,1,opts)).toBeNull();
    expect(k.keeperSpread).toBeGreaterThan(.5);
    ball.x=k.x+dir*1.25;
    nine.x=ball.x+dir*.3;
    expect(updateGoalkeeper(k,ball,1/60,1,opts)).toBeNull();
    nine.x=ball.x+dir*1.45;
    expect(goalkeeperTarget(k,ball,1,opts).rush).toBe(true);
    expect(updateGoalkeeper(k,ball,1/60,1,opts)).toBe("hold");
    expect(k.smothering).toBe(true);
  });

  it.each([30,60,120])("delays the first push only for a screened shot at %i Hz",hz=>{
    function launch(z:number,skill:number,behind=false){
      const k=gk("home",{concentration:skill,reactions:skill,gkReflexes:skill});
      const b=Object.assign(new Ball(),{x:k.x+5,z:2,y:1,vx:-24,lastTouchId:"nine"});
      const d=outfield("back","home",k.x+(behind?6:2.5),z);
      for(let i=1;i<=hz;i++){
        updateGoalkeeper(k,b,1/hz,1,{incomingShot:true,defenders:[d],traffic:2});
        if(k.diveTimer) return i/hz;
      }
      throw new Error("no dive");
    }
    expect(launch(1,80)).toBeGreaterThan(launch(3,80));
    expect(launch(1,80,true)).toBe(launch(3,80));
    expect(launch(1,95)).toBeLessThan(launch(1,45));
  });

  it("separates clean drives from late bounces and fast drops at the same horizontal speed",()=>{
    const attempt=(handling:number,bounceAge:number,vy=0)=>{
      const k=gk("home",{gkHandling:handling});
      const b=Object.assign(new Ball(),{x:k.x+.32,y:.75,z:.12,vx:-18,vy,bounceAge,lastTouchSide:"away"});
      return updateGoalkeeper(k,b,1/60,1,{incomingShot:true});
    };
    expect(attempt(75,Infinity)).toBe("hold");
    expect(attempt(75,.02)).toBe("parry");
    expect(attempt(75,Infinity,-11)).toBe("parry");
    expect(attempt(96,.02)).toBe("hold");
  });

  it("checks a following striker and the time needed to free the gloves on a rebound",()=>{
    const k=gk();
    k.keeperReset=1;
    const b=Object.assign(new Ball(),{x:k.x+2.1,y:.25,lastTouchId:k.id,parriedBy:k.id,lastTouchSide:k.side});
    const nine=outfield("nine","away",b.x+2.5,0,"ST");
    nine.vx=-5;
    const target=()=>goalkeeperTarget(k,b,1,{opponents:[nine]});
    expect(target().rush).toBe(true);
    k.kickTimer=.42;
    expect(target().rush).toBe(false);
    nine.vx=5;
    expect(target().rush).toBe(true);
  });
});

describe("covering a change of shooting angle",()=>{
  for (const side of ["home","away"] as const) {
    it(`checks the ${side} rush on a diagonal dribble inside ten metres`,()=>{
      const k=gk(side),dir=k.attackSign,goal=k.ownGoalX();
      k.x=goal+dir*5;
      const nine=outfield("nine",side==="home"?"away":"home",goal+dir*9,0,"ST");
      Object.assign(nine,{vx:-5*dir,vz:4*dir,facing:-dir*Math.PI/2});
      const b=Object.assign(new Ball(),{ownerId:nine.id,lastTouchId:nine.id,lastTouchSide:nine.side,
        x:nine.x,z:0,vx:-8*dir,vz:0});
      const opts={opponents:[nine],exposed:true};
      expect(goalkeeperTarget(k,b,1,opts).rush).toBe(false);
      for(let i=0;i<24;i++){
        b.x=nine.x+=nine.vx/60;
        b.z=nine.z+=nine.vz/60;
        updateGoalkeeper(k,b,1/60,1,opts);
      }
      expect((k.x-goal)*dir).toBeLessThan(4.8);
      expect(k.z*dir).toBeGreaterThan(.4);
      expect(goalkeeperTarget(k,b,1,{...opts,manualCharge:true}).rush).toBe(true);
    });

    function attempt(hz:number,wide:boolean,miss=false){
      const k=gk(side),dir=k.attackSign,goal=k.ownGoalX();
      k.x=goal+dir*(wide?6:4.5);
      k.z=wide?3*dir:0;
      k.vz=wide?0:-3*dir;
      const b=Object.assign(new Ball(),{x:goal+dir*(wide?11:8.5),z:dir*(wide?9:2.1),
        vx:-dir*(wide?20:24),vz:dir*(miss?12:wide?-12:2.3),y:.55,lastTouchId:"nine",
        lastTouchSide:side==="home"?"away" as const:"home" as const});
      for(let i=0;i<hz && (b.x-k.x)*dir>0;i++){
        advanceKeeperPose(k,1/hz);
        updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
        if(k.diveTimer>0) return k.diveDirZ*dir;
        stepBall(b,1/hz);
      }
      return 0;
    }
    it.each([30,60,120])(`makes a late ${side} dive against momentum at %i Hz`,hz=>{
      expect(attempt(hz,false)).toBeGreaterThan(0);
    });
    it(`reads the goal line from a wide ${side} angle`,()=>{
      expect(attempt(60,true,true)).toBe(0);
      expect(attempt(60,true)).toBeGreaterThan(0);
    });
  }
});

describe("second saves from the turf",()=>{
  function landed(side:"home"|"away",rating=80) {
    const k=gk(side,{agility:rating,balance:rating,reactions:rating,gkReflexes:rating,gkHandling:rating});
    const b=Object.assign(new Ball(),{x:k.x+.2*k.attackSign,z:.8*k.attackSign,y:.45,vx:-24*k.attackSign,
      lastTouchSide:side==="home"?"away" as const:"home" as const,lastTouchId:"nine"});
    k.keeperReadTime=.45;
    expect(updateGoalkeeper(k,b,1/60,1,{incomingShot:true})).toBe("parry");
    expect(k.keeperReadTime).toBe(0);
    expect(k.diveTimer).toBeGreaterThan(0);
    advanceKeeperPose(k,k.diveTimer);
    k.kickTimer=0;
    return {k,b};
  }
  for(const side of ["home","away"] as const){
    function second(offset:number,seconds:number,rating=80){
      const {k,b}=landed(side,rating);
      const velocity=18;
      Object.assign(b,{x:k.x+k.attackSign*(seconds*velocity+.12),z:k.z+offset*k.diveDirZ,
        y:.25,vx:-velocity*k.attackSign,vy:0,vz:0,lastTouchId:"nine",parriedBy:null,
        lastTouchSide:side==="home"?"away":"home"});
      for(let i=0;i<30 && (b.x-k.x)*k.attackSign>=0;i++){
        advanceKeeperPose(k,1/60,b);
        const result=updateGoalkeeper(k,b,1/60,1,{incomingShot:true});
        expect(k.diveTimer).toBe(0);
        if(result) return result;
        stepBall(b,1/60);
      }
      expect(k.reflexBlock).toBeDefined();
      return null;
    }
    it(`uses the extended glove first and needs time to reverse at the ${side} end`,()=>{
      expect(second(1,0)).toBe("parry");
      expect(second(-1,0)).toBeNull();
      expect(second(-1,.2,94)).toBe("parry");
      expect(second(-1,.2,38)).toBeNull();
      expect(second(-1.55,.2,94)).toBeNull();
    });
    it.each([30,60,120])(`pushes off the knee for a follow-up at the ${side} end at %i Hz`,hz=>{
      for (const turn of [-1,1]) {
        const {k,b}=landed(side,90);
        const dir=k.diveDirZ*turn;
        advanceKeeperPose(k,k.getUpDuration*.41);
        Object.assign(b,{x:k.x+k.attackSign*5,z:k.z+dir*1.4,y:.75,vx:-19*k.attackSign,
          vy:0,vz:0,lastTouchId:"nine",parriedBy:null,lastTouchSide:side==="home"?"away":"home"});
        let launched=false, saved=false;
        for(let i=0;i<hz*.3;i++){
          advanceKeeperPose(k,1/hz,b);
          const rising=k.getUpTimer>0;
          const save=updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
          if (!launched && k.diveTimer>0) {
            expect(rising).toBe(true);
            expect(k.getUpTimer).toBe(0);
            expect(k.diveDirZ).toBe(dir);
            expect(k.vz*dir).toBeGreaterThan(0);
            expect(save).toBeNull();
            launched=true;
          }
          if(save) { saved=true; break; }
          stepBall(b,1/hz);
        }
        expect(launched).toBe(true);
        expect(saved).toBe(true);
      }
    });
    it(`loads the knee faster for an incoming second strike at the ${side} end`,()=>{
      const rise=(vx:number)=>{
        const {k,b}=landed(side,90);
        Object.assign(b,{x:k.x+5*k.attackSign,z:k.z+1.4*k.diveDirZ,vz:0,
          vx:vx*k.attackSign,lastTouchId:"nine",parriedBy:null});
        for(let i=0;i<9;i++) advanceKeeperPose(k,1/60,b);
        return k.getUpTimer;
      };
      expect(rise(-18)).toBeLessThan(rise(5));
    });
    it(`plants again for a full second dive after rising at the ${side} end`,()=>{
      const {k,b}=landed(side);
      const direction=-k.diveDirZ;
      Object.assign(b,{x:k.x+k.attackSign*8,z:k.z+direction*1.8,y:.5,
        vx:-20*k.attackSign,vy:1,vz:0,lastTouchId:"nine",parriedBy:null,
        lastTouchSide:side==="home"?"away":"home"});
      advanceKeeperPose(k,k.getUpTimer+.1,b);
      expect(k.keeperGrounded).toBe(false);
      for(let i=0;i<24 && !k.diveTimer;i++){
        updateGoalkeeper(k,b,1/60,1,{incomingShot:true});
        if(!i) expect(k.diveTimer).toBe(0);
        stepBall(b,1/60);
      }
      expect(k.diveTimer).toBeGreaterThan(0);
      expect(k.diveDirZ).toBe(direction);
    });
    it(`secures a reachable spill on the ${side} keeper's landing side`,()=>{
      const {k,b}=landed(side);
      Object.assign(b,{x:k.x+.2*k.attackSign,z:k.z+.93*k.diveDirZ,y:.2,vx:0,vy:0,vz:0});
      expect(updateGoalkeeper(k,b,1/60)).toBeNull();
      advanceKeeperPose(k,.16,b);
      expect(k.recoveryLean*k.diveDirZ).toBeGreaterThan(.4);
      b.x=k.x-.4*k.attackSign;
      expect(updateGoalkeeper(k,b,1/60)).toBeNull();
      b.x=k.x+.2*k.attackSign;
      expect(updateGoalkeeper(k,b,1/60)).toBe("hold");
      expect(b.ownerId).toBe(k.id);
      expect(b.parriedBy).toBeNull();
      expect(k.getUpTimer).toBeGreaterThan(0);
    });
  }
  it("rises sooner for a nearby rebound and clears the lean after recovery",()=>{
    function rise(hz:number,distance:number,tired=false){
      const {k,b}=landed("home");
      k.energy.value=tired ? .15 : 1;
      Object.assign(b,{x:k.x+distance,z:k.z+2,vz:0});
      let steps=0;
      while(k.getUpTimer && steps<hz){
        advanceKeeperPose(k,1/hz,b);
        steps++;
      }
      expect(k.recoveryLean).toBe(0);
      return steps/hz;
    }
    const ready=rise(120,3);
    expect(ready).toBeLessThan(rise(120,15));
    expect(ready).toBeLessThan(rise(120,3,true));
    expect(Math.abs(ready-rise(30,3))).toBeLessThanOrEqual(1/30);
  });
});

it.each(["home","away"] as const)("reads a fake shot without predicting its exit at the %s end",side=>{
  function shade(rating:number,exit:number,age:number){
    const k=gk(side,{gkPositioning:rating,gkReflexes:rating,composure:rating}),dir=k.attackSign;
    k.x=k.ownGoalX()+dir*4;
    const nine=outfield("nine",side==="home"?"away":"home",k.x+5*dir,0,"ST");
    nine.skillMove={kind:"fakeShot",foot:1,age,duration:.4,fx:-dir,fz:0,exitX:0,exitZ:exit,quality:.86,automatic:true};
    const b=Object.assign(new Ball(),{ownerId:nine.id,lastTouchSide:nine.side,x:nine.x,z:0});
    return goalkeeperTarget(k,b,1,{opponents:[nine],exposed:true}).z*dir;
  }
  expect(shade(45,1,.12)).toBeGreaterThan(shade(95,1,.12));
  expect(shade(45,-1,.12)).toBeCloseTo(shade(45,1,.12));
  expect(shade(95,1,.36)).toBeCloseTo(0);
});

describe("individual goalkeeping signatures",()=>{
  for(const side of ["home","away"] as const){
    it(`varies the ${side} starting position only when the striker is exposed`,()=>{
      const depth=(acceleration:number,exposed:boolean)=>{
        const k=gk(side,{acceleration,gkPositioning:77,gkReflexes:77});
        const b=Object.assign(new Ball(),{x:k.ownGoalX()+15*k.attackSign,z:0,
          ownerId:"nine",lastTouchSide:side==="home"?"away" as const:"home" as const});
        return (goalkeeperTarget(k,b,1,{exposed}).x-k.ownGoalX())*k.attackSign;
      };
      expect(depth(98,true)).toBeGreaterThan(depth(48,true)+.3);
      expect(depth(98,false)).toBeCloseTo(depth(48,false));
    });

    it(`does not reclaim a slow shot beyond the ${side} keeper's hips`,()=>{
      const k=gk(side);
      const b=Object.assign(new Ball(),{x:k.x-.58*k.attackSign,y:.12,vx:-3*k.attackSign});
      expect(updateGoalkeeper(k,b,1/60,1,{incomingShot:true})).toBeNull();
      expect(b.ownerId).toBeNull();
    });

    it(`reads the curl past the ${side} gloves without moving the live ball`,()=>{
      const k=gk(side),d=k.attackSign;
      k.x=k.ownGoalX()+5*d;
      const b=Object.assign(new Ball(),{x:k.x+6*d,y:1.4,z:4.4,vx:-22*d,vy:1,spinY:d});
      const {contact,goal}=shotFlight(k,b);
      expect(contact!.z).toBeGreaterThan(GOAL_WIDTH/2);
      expect(goal!.z).toBeLessThan(GOAL_WIDTH/2);
      expect(goal!.t).toBeGreaterThan(contact!.t);
      expect(b.z).toBe(4.4);
      expect(b.spinY).toBe(d);
    });

    it.each([30,60,120])(`recovers under a dropping chip at the ${side} end at %i Hz`,hz=>{
      const k=gk(side),d=k.attackSign;
      k.x=k.ownGoalX()+7*d;
      const b=Object.assign(new Ball(),{x:k.x+4*d,y:3.7,z:2,vx:-14*d,vy:0});
      k.keeperReadTime=.4;
      const x=k.x;
      for(let i=0;i<hz*.12;i++){
        updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
        stepBall(b,1/hz);
      }
      expect(k.diveTimer).toBe(0);
      expect((k.x-x)*d).toBeLessThan(0);
    });
  }
});

describe("mirrored keeper shot trials",()=>{
  const profiles=[
    {gkDiving:80,gkHandling:80,gkPositioning:80,gkReflexes:80},
    {gkDiving:92,gkHandling:68,gkPositioning:67,gkReflexes:93},
    {gkDiving:68,gkHandling:92,gkPositioning:93,gkReflexes:67},
  ];
  it.each([30,60,120])("reacts to central drives and respects reach on both sides at %i Hz",hz=>{
    const totals=profiles.map(()=>({hold:0,parry:0,miss:0,watched:0}));
    for(const [index,ratings] of profiles.entries()){
      for(const speed of [14,21,29]) for(const depth of [5,11])
      for(const offset of [-3,-1.5,0,1.5,3]) for(const height of [.12,1,4.5]){
        const trial=(side:"home"|"away")=>{
          const k=gk(side,ratings),dir=k.attackSign;
          const b=Object.assign(new Ball(),{x:k.x+depth*dir,z:offset*dir,y:height,
            vx:-speed*dir,vy:height>.5 ? depth/speed*BALL_GRAVITY*.5 : 0,
            lastTouchSide:side==="home"?"away" as const:"home" as const,lastTouchId:"nine"});
          let reacted=false;
          for(let i=0;i<hz*2 && (b.x-k.x)*dir>-.37;i++){
            advanceKeeperPose(k,1/hz,b);
            const result=updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
            reacted ||= k.diveTimer>0 || !!k.reflexBlock || Math.abs(k.vz)>.2;
            if(result==="hold" || result==="parry") return result;
            stepBall(b,1/hz);
          }
          if(height>4) expect(k.diveTimer).toBe(0);
          return reacted || height>4 ? "miss" : "watched";
        };
        const home=trial("home"),away=trial("away");
        totals[index][home]++;
        expect(away).toBe(home);
        if(height>4) expect(home).toBe("miss");
        if(offset===0 && height<2) expect(["hold","parry"]).toContain(home);
      }
    }
    for (const profile of totals) {
      expect(profile.watched).toBe(0);
      expect(profile.hold).toBeGreaterThan(0);
      expect(profile.parry).toBeGreaterThan(0);
    }
    expect(totals[2].hold).toBeGreaterThan(totals[1].hold);
    expect(totals[1].parry).toBeGreaterThan(totals[2].parry);
  });
});

describe("preparing for a finish",()=>{
  function duel(side:"home"|"away",skill:number,windUp:number,hz:number,manualCharge=false,range=13) {
    const k=gk(side,{concentration:skill,gkPositioning:skill,reactions:skill});
    const dir=k.attackSign;
    k.x=k.ownGoalX()+dir*4;
    const nine=outfield("nine",side==="home"?"away":"home",k.ownGoalX()+dir*range,0,"ST");
    nine.facing=-dir*Math.PI/2;
    nine.windUp=windUp;
    const b:Ball=Object.assign(new Ball(),{x:nine.x-.4*dir,z:0,ownerId:nine.id,lastTouchSide:nine.side,lastTouchId:nine.id});
    for(let i=0;i<hz*.4;i++) updateGoalkeeper(k,b,1/hz,1,{opponents:[nine],exposed:true,manualCharge});
    return {k,b,depth:(k.x-k.ownGoalX())*dir};
  }

  it.each(["home","away"] as const)("reads a long wind-up without overriding a %s manual rush",side=>{
    const ready=(wind:number,hz:number,manual=false)=>
      duel(side,90,wind,hz,manual,25).k.keeperPreparation?.ready??0;
    expect(ready(.5,60)).toBeGreaterThan(ready(0,60));
    expect(ready(.5,30)).toBeCloseTo(ready(.5,60),2);
    expect(ready(.5,60,true)).toBe(0);
  });

  it.each([30,60,120])("checks the run-up and retains the read only for the same striker at %i Hz",hz=>{
    for(const side of ["home","away"] as const) {
      const {k,b,depth}=duel(side,95,.5,hz);
      expect(depth).toBeLessThan(duel(side,95,0,hz).depth);
      expect(k.keeperPreparation!.ready).toBeGreaterThan(duel(side,35,.5,hz).k.keeperPreparation!.ready);
      expect(duel(side,95,.5,hz,true).k.keeperPreparation).toBeUndefined();
      b.ownerId=null;
      b.vx=-20*k.attackSign;
      updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
      expect(k.shotStance!.ready).toBeGreaterThan(.45);
      b.lastTouchId="other";
      updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
      expect(k.shotStance!.ready).toBe(0);
    }
  });

  it.each([-1,1])("distinguishes a touch escaping across the keeper from one coming inside (%i)",side=>{
    function attempt(outward:number){
      const k=gk();
      k.x=k.ownGoalX()+5;
      const p=outfield("nine","away",k.x+2.6,.8*side,"ST");
      const b=Object.assign(new Ball(),{x:k.x+1.15,z:.8*side,vz:side*outward*5,
        ownerId:p.id,lastTouchId:p.id,lastTouchSide:p.side});
      return updateGoalkeeper(k,b,1/60,1,{exposed:true,opponents:[p]});
    }
    expect(attempt(1)).toBeNull();
    expect(attempt(-1)).toBe("hold");
  });

  it("can secure an anticipated drive but blocks a late one away from the chest",()=>{
    function save(age:number,handling:number){
      const k=gk("home",{gkHandling:handling});
      k.keeperReadTime=age;
      const b=Object.assign(new Ball(),{x:k.x+.34,y:1.1,z:.84,vx:-16,lastTouchSide:"away"});
      return updateGoalkeeper(k,b,1/60,1,{incomingShot:true});
    }
    expect(save(0,70)).toBe("parry");
    expect(save(.28,70)).toBe("hold");
    expect(save(0,98)).toBe("hold");
  });
});

it("cushions a firm chest-height drive only with support behind both hands",()=>{
  const attempt=(support:number,dist:number)=>keeperSaveKind(21.7,.9,true,dist,
    {ballY:1.08,reflexes:.9,diving:.86,support});
  expect(attempt(1,.35)).toBe("hold");
  expect(attempt(0,.35)).toBe("parry");
  expect(attempt(1,1.25)).toBe("parry");
});

it.each(["home","away"] as const)("reads the incoming drop before cushioning a shot at the %s end",side=>{
  const k=gk(side);
  const b=Object.assign(new Ball(),{x:k.x+.4*k.attackSign,y:.65,vx:-16*k.attackSign,vy:-7});
  parryBall(k,b);
  expect(Math.abs(b.vz)).toBeGreaterThan(5);
});

it("does not chase a rolling spill beyond reach or past a runner who gets there first",()=>{
  const k=gk();
  k.keeperReset=1;
  const b=Object.assign(new Ball(),{x:k.x+2.8,y:.12,vx:5,lastTouchId:k.id,parriedBy:k.id});
  expect(goalkeeperTarget(k,b).rush).toBe(false);
  b.vx=-1;
  expect(goalkeeperTarget(k,b).intercept).toBe(true);
  const runner=outfield("runner","away",b.x+.1,0,"ST");
  runner.vx=-7;
  expect(goalkeeperTarget(k,b,1,{opponents:[runner]}).rush).toBe(false);
});

it.each(["home","away"] as const)("wraps up a diving spill only after landing on the correct side at %s",side=>{
  const k=gk(side,{gkHandling:88});
  startDive(k,1,.6);
  k.diveTimer=.36;
  const b=Object.assign(new Ball(),{x:k.x+.38*k.attackSign,z:.5,y:1.1,vx:-19*k.attackSign});
  parryBall(k,b);
  expect(Math.hypot(b.vx,b.vz)).toBeLessThan(3);
  expect(updateGoalkeeper(k,b,1/60)).toBeNull();
  b.y=.38;
  k.diveTimer=.18;
  k.kickTimer=0;
  b.z=-.45;
  expect(updateGoalkeeper(k,b,1/60)).toBeNull();
  b.z=.65;
  expect(updateGoalkeeper(k,b,1/60)).toBe("hold");
  expect(b.ownerId).toBe(k.id);
  expect(b.parriedBy).toBeNull();
  expect(k.smothering).toBe(true);
});

it("deflects a diving save clear when a striker is following in",()=>{
  const k=gk();
  startDive(k,1,.6);
  k.diveTimer=.36;
  const b=Object.assign(new Ball(),{x:k.x+.38,z:.5,y:1.1,vx:-19});
  parryBall(k,b,1.5,false,[outfield("nine","away",k.x+2,0,"ST")]);
  expect(Math.abs(b.vz)).toBeGreaterThan(6);
});

it.each(["home","away"] as const)("wraps a clean waist-high dive but cannot hold a skid at the %s end",side=>{
  const contact=(handling:number,bounceAge=Infinity,offset=.93)=>{
    const k=gk(side,{gkHandling:handling,gkDiving:86});
    startDive(k,1,.6);
    k.diveTimer=.32;
    k.keeperReadTime=.38;
    const b=Object.assign(new Ball(),{x:k.x+.34*k.attackSign,z:offset,y:.78,
      vx:-18*k.attackSign,bounceAge,lastTouchId:"forward"});
    return updateGoalkeeper(k,b,1/60,1,{incomingShot:true,holdBiasMul:.94});
  };
  expect(contact(90)).toBe("hold");
  expect(contact(60)).toBe("parry");
  expect(contact(90,.01)).toBe("parry");
  expect(contact(90,Infinity,1.4)).toBe("parry");
});

it.each(["home","away"] as const)("supports a low diving catch on the %s side",side=>{
  const contact=(handling:number,bounceAge=Infinity)=>{
    const k=gk(side,{gkHandling:handling,gkDiving:88});
    startDive(k,1,.6);
    k.diveTimer=.34;
    k.keeperReadTime=.38;
    const b=Object.assign(new Ball(),{x:k.x+.32*k.attackSign,z:.84,y:.14,
      vx:-16*k.attackSign,bounceAge,lastTouchId:"forward"});
    return updateGoalkeeper(k,b,1/60,1,{incomingShot:true,holdBiasMul:.94});
  };
  expect(contact(91)).toBe("hold");
  expect(contact(61)).toBe("parry");
  expect(contact(91,.01)).toBe("parry");
});

it.each(["home","away"] as const)("scoops a clean low shot but spills a late bounce for %s",side=>{
  const contact=(handling:number,bounceAge=Infinity)=>{
    const k=gk(side,{gkHandling:handling,gkDiving:85});
    k.keeperReadTime=.38;
    const b=Object.assign(new Ball(),{x:k.x+.42*k.attackSign,z:.16,y:.28,
      vx:-19*k.attackSign,bounceAge,lastTouchId:"forward"});
    return updateGoalkeeper(k,b,1/60,1,{incomingShot:true,holdBiasMul:.94});
  };
  expect(contact(88)).toBe("hold");
  expect(contact(58)).toBe("parry");
  expect(contact(88,.02)).toBe("parry");
});

it.each(["home","away"] as const)("separates a supported catch from a skid and a stretched drive for %s",side=>{
  const contact=(handling:number,offset:number,bounceAge=Infinity)=>{
    const k=gk(side,{gkHandling:handling,gkDiving:85});
    startDive(k,1,.6);
    k.diveTimer=.36;
    k.keeperReadTime=.38;
    const b=Object.assign(new Ball(),{x:k.x+.32*k.attackSign,z:offset,y:1.08,
      vx:-20*k.attackSign,bounceAge,lastTouchId:"forward"});
    return updateGoalkeeper(k,b,1/60,1,{incomingShot:true,holdBiasMul:.94});
  };
  expect(contact(87,.8)).toBe("hold");
  expect(contact(62,.8)).toBe("parry");
  expect(contact(87,.8,.02)).toBe("parry");
  expect(contact(87,1.35)).toBe("parry");
  expect(contact(87,2.3)).toBeNull();
});

it.each(["home","away"] as const)("allows a fast fingertip deflection to cross the %s goal line",side=>{
  const k=gk(side);
  startDive(k,1,.6);
  k.diveTimer=.36;
  const b=Object.assign(new Ball(),{x:k.x+.25*k.attackSign,z:1.45,y:1,vx:-22*k.attackSign});
  parryBall(k,b,1.5);
  expect(b.vx*k.attackSign).toBeLessThan(-12);
  expect(b.vz).toBeGreaterThan(0);
  for (let i=0;i<20 && !inGoal(b,side);i++) stepBall(b,1/60);
  expect(inGoal(b,side)).toBe(true);
});

it.each(["home","away"] as const)("needs reaction time to reach a fast shot outside the %s shoulder",side=>{
  const contact=(age:number,z:number)=>{
    const k=gk(side,{gkDiving:92,gkReflexes:90});
    k.keeperReadTime=age;
    const b=Object.assign(new Ball(),{x:k.x+.18*k.attackSign,z,y:.9,vx:-23*k.attackSign});
    return updateGoalkeeper(k,b,1/60,1,{incomingShot:true});
  };
  expect(contact(0,0)).not.toBeNull();
  expect(contact(0,1.06)).toBeNull();
  expect(contact(.35,1.06)).not.toBeNull();
});

// Sweep the same release points across both goals. A reachable drive into
// the body should be safer than a finish beyond the leading shoulder.
it.each([30,60,120])("separates body blocks from rising corner shots at %i Hz",hz=>{
  const totals={body:0,shoulder:0,corner:0,slow:0};
  for(const side of ["home","away"] as const) for(const flank of [-1,1]) {
    for(const rating of [66,82,94]) for(const depth of [1.5,4,7])
    for(const range of [12,13,14,15,16]) for(const kind of ["body","shoulder","corner","slow"] as const) {
      const k=gk(side,{gkDiving:rating,gkReflexes:rating,gkPositioning:rating});
      const dir=k.attackSign;
      const gap=range-depth;
      k.x=k.ownGoalX()+dir*depth;
      const speed=kind==="slow"?15:26;
      const target=kind==="body"?.35:kind==="shoulder"?2.35:3.08;
      const flight=range/speed;
      const b=Object.assign(new Ball(),{x:k.x+dir*gap,z:0,y:.15,vx:-dir*speed,
        vz:flank*target/flight,vy:(kind==="body"?.55:kind==="shoulder"?1.1:1.8)/flight+BALL_GRAVITY*flight*.5,
        lastTouchId:"nine",lastTouchSide:side==="home"?"away":"home"});
      for(let i=0;i<2*hz && (b.x-k.x)*dir>-.4;i++) {
        advanceKeeperPose(k,1/hz,b);
        const save=updateGoalkeeper(k,b,1/hz,1,{incomingShot:true});
        if(save==="hold" || save==="parry") { totals[kind]++; break; }
        stepBall(b,1/hz);
      }
    }
  }
  console.log("Shot grid",hz,totals);
  expect(totals.body).toBe(180);
  expect(totals.shoulder).toBeGreaterThan(totals.corner);
  expect(totals.corner).toBeLessThan(totals.body);
  expect(totals.slow).toBeGreaterThan(totals.corner);
});

it.each(["home","away"] as const)("shifts %s cover towards the receiving side of an unreachable cross",side=>{
  const k=gk(side);
  const b=Object.assign(new Ball(),{x:k.ownGoalX()+11*k.attackSign,y:3,z:7,vz:-16,vy:-1});
  const initial=goalkeeperTarget(k,b,1,{cross:true});
  k.crossReadAge=.5;
  const cover=goalkeeperTarget(k,b,1,{cross:true});
  expect(cover.rush).toBe(false);
  expect(cover.z).toBeLessThan(initial.z);
  expect(cover.z).toBeLessThan(0);
  expect(Math.abs(cover.x-k.ownGoalX())).toBeLessThan(1.5);
});
