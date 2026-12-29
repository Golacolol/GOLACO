import { boundedNoise, clamp, stat01 } from "../../core/math";
import type { PlayerAttributes } from "../../data/schema";

export interface ShotContext {
  distance: number;
  pressure: number;
  bodyAlignment: number;
  energy: number;
  attrs: PlayerAttributes;
  hold01: number;
  isHeader?: boolean;
  shotKind?: "close" | "normal" | "long" | "power";
  overcharged?: boolean;
}

export interface ShotResult {
  dx: number;
  dy: number;
  power: number;
}

export function computeShot(ctx: ShotContext): ShotResult {
  const longBlend = clamp((ctx.distance - 12) / 22, 0, 1);
  let accuracyStat: number;
  if (ctx.isHeader) {
    // Heading technique drives aerial shot accuracy — jumping is reach, not aim.
    accuracyStat =
      (ctx.attrs.heading ?? ctx.attrs.finishing) * 0.55 +
      ctx.attrs.shooting * 0.15 +
      ctx.attrs.composure * 0.2 +
      (ctx.attrs.attackingAwareness ?? ctx.attrs.vision) * 0.1;
  } else {
    accuracyStat =
      ctx.attrs.finishing * (1 - longBlend) * 0.55 +
      ctx.attrs.shooting * 0.25 +
      ctx.attrs.longShots * longBlend * 0.35 +
      ctx.attrs.composure * 0.12 +
      (ctx.attrs.attackingAwareness ?? 60) * 0.03;
  }
  const accuracy = stat01(accuracyStat / 1.3);
  const powerStat = stat01(ctx.isHeader ? (ctx.attrs.heading ?? ctx.attrs.shotPower) * 0.45 + ctx.attrs.shotPower * 0.55 : ctx.attrs.shotPower);
  const overpower = clamp(ctx.hold01 - 0.72, 0, 1) + (ctx.overcharged ? 1.15 : 0);
  const composurePressure = 0.55 + (1 - stat01(ctx.attrs.composure)) * 0.55;
  const error =
    (0.55 - accuracy * 0.42) *
    (1 + ctx.pressure * composurePressure) *
    (1 + (1 - clamp(ctx.bodyAlignment, 0, 1)) * 0.55) *
    (1 + (1 - ctx.energy) * 0.35) *
    (1 + overpower * 0.7) *
    (1 + ctx.distance / 42);

  const spread = ctx.overcharged ? 4.6 : 2.4;
  const dx = clamp(boundedNoise(error * 1.6), -spread, spread);
  const dy = clamp(boundedNoise(error * 1.15), -spread * 0.6, spread * 0.6);
  // Long / power shots carry more punch and more lateral miss — goals and wides both rise.
  // Apply kindMul BEFORE the clamp so power stays in a playable REAL band (~22–32 m/s).
  const kindMul = ctx.shotKind === "long" || ctx.shotKind === "power" ? 1.22 : ctx.shotKind === "close" ? 1.1 : 1.06;
  const raw = (17 + powerStat * 11 + ctx.hold01 * 10 - overpower * 1.2) * kindMul;
  const power = clamp(raw, 18, ctx.overcharged ? 36 : 32);
  if (ctx.shotKind === "long" || ctx.shotKind === "power") {
    return {
      dx: clamp(dx * 1.22, -spread * 1.15, spread * 1.15),
      dy: clamp(dy * 1.1, -spread * 0.75, spread * 0.75),
      power,
    };
  }
  return { dx, dy, power };
}

export function aimOnGoal(intentX: number, intentY: number, invertY = false): { x: number; y: number } {
  const y = invertY ? -intentY : intentY;
  return {
    x: clamp(intentX * 3.15, -3.2, 3.2),
    y: clamp(1.15 + y * 1.05, 0.28, 2.28),
  };
}

/** Choose the trajectory before applying strike error. A defender in the
 * projected low lane discourages a skidding shot. Keep one draw per aim. */
export function longShotAim(control:number, directness:number, screened:boolean, roll:number) {
  const low=screened ? 0 : clamp(.12+.48*control+.12*directness,.06,.72);
  if (roll<low) return -.94+.34*roll/low;
  const rising=clamp(.43-.31*control+(screened ? .12 : 0),.12,.55);
  const remaining=(roll-low)/(1-low);
  if (remaining>1-rising) return .6+.4*(remaining-1+rising)/rising;
  return -.26+.68*remaining/(1-rising);
}

export function aiShotAimIntent(opts: {
  shooterZ: number;
  shooterX: number;
  goalX: number;
  gkZ?: number;
  gkX?: number;
  gkVz?: number;
  gkVx?: number;
  keeperDown?: boolean;
  blockers?: ReadonlyArray<{ x:number; z:number; vx:number; vz:number; isGK:boolean; sentOff:boolean }>;
  longShot?: boolean;
  longControl?: number;
  powerBias?: number;
  /** A positive value favours an early, straight instep finish. */
  directness?: number;
  /** Shooter facing (rad). When set, alignment uses real hips vs goal, not geometry guess. */
  facing?: number;
}): { aimX: number; aimY: number; bodyAlignment: number } {
  const gkZ = opts.gkZ ?? 0;
  // Prefer the post away from the keeper.
  const farPost = Math.abs(gkZ) > 0.45 ? -Math.sign(gkZ) : -Math.sign(opts.shooterZ || 1);
  const nearPost = -farPost;
  let postPick = Math.abs(gkZ) < 0.45 && Math.abs(opts.shooterZ) < 1.2 ? (Math.random() < 0.5 ? farPost : nearPost) : farPost;
  // Compare the two shot lines at keeper depth, including lateral momentum.
  // A keeper still crossing the goal can be beaten back at the near post.
  const depth = opts.goalX - opts.shooterX;
  if (opts.gkX != null && Math.abs(depth) < 15 && Math.abs(depth) > .2) {
    const fraction = clamp((opts.gkX - opts.shooterX) / depth, 0, 1);
    const centre = opts.shooterZ * (1 - fraction);
    const gloves = gkZ + (opts.gkVz ?? 0) * Math.min(.22, Math.abs(depth) * fraction / 22);
    if (Math.abs(centre - gloves) > .38) postPick = Math.sign(centre - gloves);
  }
  let aimX = clamp(postPick * (0.66 + Math.random() * 0.30), -1, 1);
  const dist = Math.abs(opts.goalX - opts.shooterX);
  const power = opts.powerBias ?? (opts.longShot ? 0.85 : 0.45);
  const roll=Math.random();
  const screened=opts.longShot && opts.longControl!=null && opts.blockers?.some(d=>{
    if(d.isGK || d.sentOff || Math.abs(depth)<1) return false;
    const t=(d.x-opts.shooterX)/depth;
    return t>.04 && t<.85 && Math.abs(d.z+d.vz*Math.min(.35,t*dist/30)-
      (opts.shooterZ+(aimX*3.15-opts.shooterZ)*t))<.95;
  });
  let aimY = opts.longShot
    ? opts.longControl!=null ? longShotAim(opts.longControl,opts.directness??0,!!screened,roll)
      : clamp(0.35 + power * 0.55 + roll * 0.25, 0.2, 1)
    : dist < 11 ? -.8 + roll * .64 : dist < 16 ? -0.8 + roll * 1.27 : -0.25 + roll * 0.94;
  if (dist > .2 && dist <= 19 && !opts.longShot && opts.gkX != null) {
    // Compare actual shot corridors at the keeper and each blocking leg.
    // A central finish is safer when the keeper has vacated the goal.
    // Intersect the keeper moving towards the shooter with the shot.
    // Project only a short stride, since the keeper can still plant.
    const rush=clamp(-(opts.gkVx??0)*Math.sign(depth),0,7);
    const meetX=opts.gkX-Math.sign(depth)*rush*clamp((opts.gkX-opts.shooterX)*Math.sign(depth)/(22+rush),0,.28);
    const fraction = (meetX - opts.shooterX) / depth;
    let best = -Infinity;
    for (const target of [aimX * 3.15, -2.72, -1.42, 0, 1.42, 2.72]) {
      let quality = -.13 * Math.abs(target) - .05 * Math.abs(target - opts.shooterZ);
      const gap = (x:number,z:number,vz:number) => {
        const t = (x - opts.shooterX) / depth;
        const predicted = z + vz * Math.min(.27, dist * t / 22);
        return Math.abs(opts.shooterZ + (target-opts.shooterZ)*t - predicted);
      };
      if (fraction > 0 && fraction <= 1.03) {
        const clearance=gap(meetX,gkZ,opts.gkVz ?? 0);
        quality += Math.min(2.65,clearance);
        // A keeper drifting across goal can leave the short side open.
        // Reward the shorter flight only if there is room past the gloves.
        if (!opts.keeperDown && dist<15 && Math.abs(opts.shooterZ)>2.5 &&
            target*opts.shooterZ>0 && Math.abs(target)>2 && clearance>1) {
          const drift=clamp(-(opts.gkVz??0)*Math.sign(target)/3,0,1);
          const opening=clamp((clearance-1)/.8,0,1);
          quality+=opening*(.04+.54*drift+.25*(opts.directness??0));
        }
      }
      for (const d of opts.blockers ?? []) {
        if (d.isGK || d.sentOff) continue;
        const t = (d.x - opts.shooterX) / depth;
        if (t <= .02 || t >= 1) continue;
        quality -= 3 * clamp(1-gap(d.x,d.z,d.vz)/.88,0,1);
      }
      if (quality > best) { best = quality; aimX = target/3.15; }
    }
    if (opts.keeperDown && fraction > .22 && fraction < 1 && dist < 9) aimY = .44;
    else if (fraction <= 0 || Math.abs(gkZ) > 4.5) aimY = -.62;
    else if (rush>1.6 && fraction<.78 && Math.abs(aimX)>.6)
      aimY = -.76;
  }
  const toGoalX = opts.goalX - opts.shooterX;
  const toGoalZ = clamp(aimX * 3.15, -3.2, 3.2) - opts.shooterZ;
  let bodyAlignment: number;
  if (opts.facing != null) {
    const len = Math.hypot(toGoalX, toGoalZ) || 1;
    const fx = Math.sin(opts.facing);
    const fz = Math.cos(opts.facing);
    const dot = fx * (toGoalX / len) + fz * (toGoalZ / len);
    bodyAlignment = clamp((dot + 1) / 2, 0.15, 1);
  } else {
    const align = Math.abs(Math.atan2(toGoalX, toGoalZ));
    bodyAlignment = clamp(1.05 - align / Math.PI, 0.35, 1);
  }
  return { aimX, aimY, bodyAlignment };
}

/** In the sideline view, running along X must not pin shots to a post.
 * The right stick has independent aim. Otherwise the cross-pitch component
 * chooses the corner and hold time controls strike power. */
export function finishAim(intent: { aimX: number; aimY: number; moveZ: number;
  independentAim: boolean; shootHold: number; jockey: boolean }, invert: boolean) {
  if (intent.independentAim) return aimOnGoal(intent.aimX, -intent.aimY, invert);
  // An unmodified strike is driven. Only explicit vertical aim raises the target.
  return {
    x: clamp(intent.moveZ * 3.55, -2.93, 2.93),
    y: intent.jockey ? .36 : .67,
  };
}
