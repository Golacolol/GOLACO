import { clamp } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { applyPitchBounds } from "../players/PlayerMovement";
import { turnFacingToward } from "../players/FacingControl";
import { BALL_RADIUS, GOAL_WIDTH, HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { Player } from "../players/Player";
import { celebrationCorner } from "./KickOff";

/** Moving celebrations — scorer runs, then holds the pose until skip/timer. */
export const CELEBRATION_ROUTINES = [
  "corner",
  "slide",
  "crowd",
  "byline",
  "channel",
  "knee",
  "point",
  "group",
  "salute",
  "chest",
  "ears",
  "sky",
  "punch",
  "bow",
] as const;
export type CelebrationRoutine = (typeof CELEBRATION_ROUTINES)[number] | "retrieve";

export function pickCelebrationRoutine(rng: () => number = Math.random): CelebrationRoutine {
  const i = Math.min(CELEBRATION_ROUTINES.length - 1, Math.floor(rng() * CELEBRATION_ROUTINES.length));
  return CELEBRATION_ROUTINES[i];
}

export function celebrationTarget(scorer: Player, routine: CelebrationRoutine): { x: number; z: number } {
  const attack = scorer.attackSign;
  const nearTouch = (scorer.z >= 0 ? 1 : -1) * (HALF_WIDTH - 1.2);
  const farTouch = (scorer.z >= 0 ? -1 : 1) * (HALF_WIDTH - 1.4);
  const goalX = scorer.oppGoalX();

  if (routine === "retrieve") return { x: goalX, z: 0 };
  if (routine === "salute" || routine === "chest") {
    const flank = Math.abs(scorer.z) > HALF_WIDTH - 14 ? -Math.sign(nearTouch) : Math.sign(nearTouch);
    return {
      x: clamp(scorer.x - attack * (routine === "salute" ? 11 : 4), -HALF_LENGTH + 4, HALF_LENGTH - 4),
      z: scorer.z + flank * (routine === "salute" ? 13 : 10),
    };
  }
  if (routine === "corner") return celebrationCorner(scorer);

  if (routine === "crowd") {
    return {
      x: clamp(scorer.x + attack * 3.2, -HALF_LENGTH + 3, HALF_LENGTH - 3),
      z: nearTouch,
    };
  }

  if (routine === "slide" || routine === "knee") {
    return {
      x: clamp(scorer.x + attack * (routine === "knee" ? 5.5 : 8.5), -HALF_LENGTH + 4, HALF_LENGTH - 2),
      z: clamp(scorer.z + (scorer.z >= 0 ? 6.5 : -6.5), -HALF_WIDTH + 2, HALF_WIDTH - 2),
    };
  }

  if (routine === "byline") {
    return {
      x: clamp(goalX - attack * 2.2, -HALF_LENGTH + 1.2, HALF_LENGTH - 1.2),
      z: nearTouch,
    };
  }

  if (routine === "point" || routine==="ears" || routine==="sky" || routine==="bow" || routine==="punch") {
    // Jog toward the technical area / dugout side, then pose.
    return {
      x: clamp(scorer.x - attack * 4.5, -HALF_LENGTH + 6, HALF_LENGTH - 6),
      z: clamp(nearTouch * 0.55, -HALF_WIDTH + 3, HALF_WIDTH - 3),
    };
  }

  if (routine === "group") {
    // Short gather in open grass so teammates can join.
    return {
      x: clamp(scorer.x + attack * 4, -HALF_LENGTH + 8, HALF_LENGTH - 8),
      z: clamp(scorer.z * 0.4, -14, 14),
    };
  }

  // channel — drive up the opposite flank into space
  return {
    x: clamp(scorer.x + attack * 14, -HALF_LENGTH + 5, HALF_LENGTH - 3),
    z: clamp(farTouch * 0.72 + scorer.z * 0.15, -HALF_WIDTH + 2.5, HALF_WIDTH - 2.5),
  };
}

/** Knee / point hold after a short jog; others keep moving until they arrive. */
export function celebrationStaysPut(routine: CelebrationRoutine): boolean {
  return routine === "point" || routine === "group" ||
    routine==="ears" || routine==="sky" || routine==="bow" || routine==="punch";
}

function defaultPose(routine: CelebrationRoutine): Player["celebrationKind"] {
  if (routine === "salute" || routine === "chest" || routine === "retrieve") return routine;
  if (routine === "slide" || routine === "knee" || routine === "point") return routine;
  if (routine==="ears" || routine==="sky" || routine==="bow" || routine==="punch") return routine;
  if (routine === "crowd") return "cheer";
  if (routine === "byline") return "jump";
  if (routine === "channel" || routine === "group") return "team";
  return "arms";
}

export function celebrateAI(
  scorer: Player,
  teammates: Player[],
  rng: () => number = Math.random,
  retrieve = false,
  previous?:CelebrationRoutine,
): CelebrationRoutine {
  let routine = retrieve ? "retrieve" as const : pickCelebrationRoutine(rng);
  // Rotate a repeated pose without consuming another match random draw.
  if(routine!=="retrieve" && previous && defaultPose(previous)===defaultPose(routine)){
    const index=CELEBRATION_ROUTINES.indexOf(routine);
    routine=CELEBRATION_ROUTINES[(index+1)%CELEBRATION_ROUTINES.length];
  }
  const target = celebrationTarget(scorer, routine);
  scorer.celebrating = true;
  scorer.celebrationSlot = -1;
  scorer.celebrationPoseTime = 0;
  // Even a short salute needs a few strides before the pose.
  if (scorer.distTo(target.x, target.z) < 3) target.x = scorer.x - scorer.attackSign * 4;
  scorer.runTargetX = target.x;
  scorer.runTargetZ = target.z;
  scorer.desiredX = target.x;
  scorer.desiredZ = target.z;
  scorer.celebrationKind = defaultPose(routine);

  if (retrieve) return routine; // Everyone else heads straight to the restart.

  const pack = teammates
    .filter((p) => p.id !== scorer.id && !p.sentOff && !p.isGK && p.distTo(scorer.x, scorer.z) < 30)
    .sort((a, b) => a.distTo(scorer.x, scorer.z) - b.distTo(scorer.x, scorer.z))
    .slice(0, routine === "group" ? 7 : 5);

  for (let i = 0; i < pack.length; i++) {
    const p = pack[i];
    p.celebrating = true;
    p.celebrationSlot = i;
    p.celebrationPoseTime = 0;
    p.celebrationKind = teammateCelebration(i);
    const spot = celebrationSpot(scorer, i);
    p.desiredX = spot.x;
    p.desiredZ = spot.z;
    p.runTargetX = p.desiredX;
    p.runTargetZ = p.desiredZ;
  }
  return routine;
}

export function teammateCelebration(slot:number):Player["celebrationKind"] {
  return (["cheer","punch","cheer","jump","punch","cheer","jump"] as const)[slot] ?? "cheer";
}

/** A fan of teammates behind the scorer, with space for a second row. */
export function celebrationSpot(scorer: Player, slot: number, following = false) {
  const behind = following ? Math.atan2(-scorer.vz,-scorer.vx) : Math.atan2(-scorer.z, -scorer.x);
  const angle = behind + ([0, -.86, .86, -1.65, 1.65, -.44, .44][slot] ?? 0);
  const radius = following ? 1.9 + slot * .28 : slot >= 5 ? 2.45 : 1.28;
  return {
    x: clamp(scorer.x + radius * Math.cos(angle), -HALF_LENGTH + .5, HALF_LENGTH - .5),
    z: clamp(scorer.z + radius * Math.sin(angle), -HALF_WIDTH + .5, HALF_WIDTH - .5),
  };
}

export function concedeReaction(players: Player[]): void {
  for (const p of players) {
    p.disappointment = 1;
    p.celebrating = false;
  }
}

export function clearCelebration(players: Player[]): void {
  for (const p of players) {
    p.celebrating = false;
    p.disappointment = 0;
    p.celebrationKind = "none";
    p.celebrationPoseTime = 0;
    p.celebrationSlot = -1;
  }
}

// The normal movement boundary stops short of the line. Only during this
// dead-ball routine can the scorer enter the net, through the goal mouth.
export function retrieveGoalBall(p: Player, ball: Ball, dt: number): void {
  const carry = p.celebrationPoseTime > 0;
  const mouth = GOAL_WIDTH / 2 - .65;
  const wide = !carry && Math.abs(p.z) > mouth + .15;
  const x = carry ? 0 : wide ? p.oppGoalX() - p.attackSign : ball.x - .46 * p.attackSign;
  const z = carry ? 0 : clamp(ball.z, -mouth, mouth);
  const gap = p.distTo(x,z);
  const ready = !carry && !wide && gap < .17 && ball.y < .4;
  if (carry || ready) p.celebrationPoseTime += dt;
  const t = p.celebrationPoseTime;
  const speed = t > 0 && t < 1 ? 0 : Math.min(8.6, gap * 5, p.speed + dt * 16);
  const rate = speed / Math.max(.01, gap);
  p.vx = (x-p.x)*rate;
  p.vz = (z-p.z)*rate;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  if (t >= .65) turnFacingToward(p,-p.x,-p.z,dt);
  else if (gap < .55 && !wide) turnFacingToward(p,ball.x-p.x,ball.z-p.z,dt);
  else turnFacingToward(p,p.vx,p.vz,dt);
  if (!t) return;
  ball.vx = ball.vy = ball.vz = ball.spinX = ball.spinY = 0;
  // Reach down before lifting, then cradle the ball against the running torso.
  const lift = clamp((t-.32)/.42,0,1);
  const u = lift*lift*(3-2*lift);
  const reach = .49 - .14*u;
  const blend = t >= .32 ? 1 : Math.min(1,dt*14);
  ball.x += (p.x + reach*Math.sin(p.facing) - ball.x)*blend;
  ball.z += (p.z + reach*Math.cos(p.facing) - ball.z)*blend;
  ball.y = BALL_RADIUS + u*(1.08-BALL_RADIUS);
}

/** Find a clear lane, then coast to rest as the player finishes the pose. */
export function slideCelebration(p: Player, dt: number, leader: Player = p): void {
  const duration = p.celebrationKind === "chest" ? 1.35 : 1.15;
  const t = p.celebrationPoseTime;
  if (t === 0) {
    const distance = (leader === p ? 4.3 : 3.6) + clamp(p.speed/10,0,1);
    const heading = leader === p && p.speed > 1 ? Math.atan2(p.vx,p.vz) : leader.facing;
    // Search either side of the approach so a slide can turn along the line.
    for (let i=0;i<=24;i++) {
      const angle = heading + (i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/12;
      const dx = distance*Math.sin(angle), dz = distance*Math.cos(angle);
      if (Math.abs(p.x+dx)>HALF_LENGTH-.65 || Math.abs(p.z+dz)>HALF_WIDTH-.65) continue;
      p.facing = angle;
      p.vx = 2*dx/duration;
      p.vz = 2*dz/duration;
      break;
    }
  }
  // Integrate constant friction over the portion of the frame still moving.
  const remaining = Math.max(0,duration-t);
  const step = Math.min(dt,remaining);
  const ratio = remaining > 0 ? (remaining-step)/remaining : 0;
  p.x += p.vx*step*(1+ratio)/2;
  p.z += p.vz*step*(1+ratio)/2;
  p.vx *= ratio;
  p.vz *= ratio;
  p.celebrationPoseTime += dt;
  applyPitchBounds(p);
}
