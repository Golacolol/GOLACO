import { blendKeeperMotion } from "./KeeperMotion";
import { Quaternion } from "three";
import { clamp } from "../../core/math";
import type { Player } from "./Player";
import { updatePlayerAnimation, type InternalRig } from "./PlayerVisual";

// The studio poses have already solved the support leg and the contact foot.
// Only carry momentum through the upper body, in the player's local frame.
const joints = ["torso", "head", "leftArm", "rightArm", "leftFore", "rightFore"] as const;
const rotations = () => joints.map(() => new Quaternion());

function action(p: Player) {
  if (p.prone || p.celebrating || p.disappointment || p.throwTimer || p.throwCollection || p.sliding) return "reset";
  // The ball and the support foot own impact frames, including first-time
  // strikes interrupting a receive. A cooldown by itself isn't a strike.
  if (p.stumble || p.pokeTimer || p.reachTime || p.reflexBlock || p.aerialFinish ||
      p.jumpTimer || p.headerLoad || p.headerFollow || Math.abs(p.headerBrace) > .04 ||
      p.bodyTouch || (p.kickTimer && p.kickDuration) || p.skillMove) return "contact";
  if (p.getUpTimer || p.slideRecoverTimer || p.jumpRecovery) return "recover";
  if (p.hasBall && p.windUp) return "shoot";
  if (p.hasBall && p.passWindUp) return "pass";
  if (p.hasBall && p.firstTouchTimer) return "receive";
  if (p.bodyRead) return "anticipate";
  if (p.boxContact) return "duel";
  if (p.pressPose && p.pressPose.carrying === p.hasBall) return "duel";
  if (p.jockeying) return p.hasBall ? "shield" : "jockey";
  if (p.hasBall && p.gait !== "IDLE") return "carry";
  // Walking and running already share a phase. Don't restart a fade at each speed threshold.
  return p.gait === "IDLE" ? "idle" : "stride";
}

class Motion {
  last = rotations();
  older = rotations();
  start = rotations();
  velocity = rotations();
  projected = new Quaternion();
  influence = new Float32Array(joints.length);
  mode: ReturnType<typeof action> = "reset";
  duration = 0;
  age = 0;
  step = 0;
  x = 0;
  z = 0;
  breath = 0;
  effort = 0;
  load = 0;
  // Track the upper body's residual forward movement after the hips brake.
  // The simulation owns carryX/Z and the stride solver owns foot placement.
  surge = 0;
  spill = 0;
  lateral = 0;
}

const history = new WeakMap<InternalRig, Motion>();

function exertion(p: Player, r: InternalRig, m: Motion, dt: number) {
  // Sprint effort lingers after stopping. Long-term fatigue survives recovery.
  const fatigue = clamp(1 - p.energy.value, 0, 1);
  const demand = Math.max(1 - p.energy.sprintReserve, clamp((p.speed - 4) / 4, 0, 1),
    .5 * p.driveLean, .4 * p.brakeLoad, .55 * p.stumbleWeight);
  const recovery = .4 + .32 * clamp((p.attrs.stamina ?? 70) / 100, 0, 1);
  m.effort += (demand - m.effort) * (1 - Math.exp(-dt * (demand > m.effort ? 2 : recovery)));
  const load = m.load = .6 * fatigue + .4 * m.effort;
  m.breath += dt * (2.1 + 2.8 * load) * p.style.cadence;
  const forward = p.carryX*Math.sin(p.facing) + p.carryZ*Math.cos(p.facing);
  const rate = (1 + .3*load + .09*p.inertia) * p.style.settle;
  m.surge += (forward - m.surge) * (1 - Math.exp(-dt * 2 / rate));
  if (m.mode === "contact" || m.mode === "recover" || m.mode === "receive" ||
      m.mode === "pass" || m.mode === "shoot" || m.mode === "anticipate" || m.mode === "duel") return;
  // On a stop the hips sit back first. The chest follows over the planted
  // foot, then settles. A reversal changes the sign in the new facing frame.
  const pitch = m.surge * (.105 + .045*load + .018*p.inertia);
  r.torso.rotation.x += pitch;
  r.head.rotation.x -= .72*pitch;
  // Counterbalance across the hips as the old direction falls away.
  // Contact poses own the arms and legs throughout the actual strike.
  const drift = p.carryX*Math.cos(p.facing) - p.carryZ*Math.sin(p.facing);
  r.torso.rotation.z -= .13*drift;
  r.head.rotation.z += .09*drift;
  if (!p.pressPose && Math.abs(p.signal) < .01) {
    r.leftArm.rotation.z -= .32*Math.max(0,drift);
    r.rightArm.rotation.z += .32*Math.max(0,-drift);
  }
  const rest = clamp(1 - p.speed / 3, 0, 1);
  const rise = Math.sin(m.breath + p.shirtNumber * 1.46) * load * rest;
  // The running pose already leans forward under fatigue. Keep some of that
  // weight over the hips at rest, with a smaller swing and relaxed elbows.
  const lean = rest * (.135 * load - .034 * rise);
  r.torso.rotation.x += lean;
  r.head.rotation.x -= lean * .6;
  if (m.mode === "jockey" || m.mode === "shield" || p.pressPose || Math.abs(p.signal) > .01) return;
  r.leftArm.rotation.x *= 1 - .17 * load;
  r.rightArm.rotation.x *= 1 - .17 * load;
  r.leftFore.rotation.x += .085 * load;
  r.rightFore.rotation.x += .085 * load;
  r.leftArm.rotation.z -= .032 * rise;
  r.rightArm.rotation.z += .032 * rise;
}

// Keep the feet on their existing stride. Turn the near shoulder into the
// challenge and fold the elbow so the forearm stays between the two bodies.
function jostle(p: Player, r: InternalRig) {
  const contact=p.boxContact;
  if (!contact || p.hasBall || p.stumble || p.bodyTouch || p.aerialFinish || p.kickTimer ||
      p.getUpTimer || p.pokeTimer || p.reachTime || p.pressPose) return;
  const {side,front,load,brace,strain}=contact;
  const airborne=p.jumpTimer>0 || p.headerFollow>0;
  const weight=load*(airborne ? .48 : 1);
  const landing=!airborne ? clamp(p.jumpRecovery/.2,0,1) : 0;
  const attacking=p.x*p.attackSign>0;
  const tilt=side*(.2*brace*weight-.19*strain);
  r.torso.rotation.z-=tilt;
  r.head.rotation.z+=.65*tilt;
  r.torso.rotation.y-=side*weight*(.13+.13*brace);
  r.torso.rotation.x+=weight*(.075-.08*front)+.18*landing*strain;
  r.bodyRoot.position.y-=weight*(.029+.035*brace)+.04*landing*strain;
  for (const sign of [-1,1]) {
    const arm=sign>0 ? r.rightArm : r.leftArm;
    const fore=sign>0 ? r.rightFore : r.leftFore;
    const near=clamp(.5+sign*side,0,1);
    // The runner drives the arm forward while the marker keeps a lower
    // elbow. Avoid mirrored forearms crossing as both leave the ground.
    const tuck=load*near*(airborne ? .78 : 1);
    const reach=attacking ? -.84-.24*brace : -.26;
    const spread=attacking ? .36+.1*Math.abs(side) : .23+.09*Math.abs(side);
    arm.rotation.x+=(reach-.42*front-arm.rotation.x)*tuck;
    arm.rotation.z+=(sign*spread-arm.rotation.z)*tuck;
    fore.rotation.x+=(-1.04-.24*brace-fore.rotation.x)*tuck;
    arm.rotation.z+=sign*(1-near)*.38*strain;
  }
}

/** Final pass for Football's procedural outfield players, after all action overrides. */
export function updateFootballAnimation(p: Player, dt: number, time: number, strideAdvanced = false) {
  // Soft recoveries can have a control timer without a measured contact.
  // Don't make a moving receiver adopt the stationary cushioning pose.
  const runThrough = !p.isGK && p.firstTouchTimer > 0 && !p.receiveStep &&
    !p.kickTimer && !p.jockeying && p.speed >= .45;
  updatePlayerAnimation(p, dt, time, strideAdvanced, runThrough);
  if (!p.mesh || p.mesh.userData.useSkinned) return;
  const r = p.mesh.userData.rig as InternalRig | undefined;
  if (!r) return;
  if (p.isGK) return blendKeeperMotion(p, r, dt);
  const mode = action(p);
  if (mode === "reset" || dt <= 0 || dt > .12) {
    history.delete(r);
    return;
  }
  let m = history.get(r);
  if (!m) {
    m = new Motion();
    history.set(r, m);
  }
  const reset = !m.step || (p.x - m.x) ** 2 + (p.z - m.z) ** 2 > 2.25;
  if (reset) m.surge = m.effort = 0;
  const change = mode !== m.mode && !reset && mode !== "contact";
  m.mode = mode;
  jostle(p,r);
  // The chest takes a frontal blow first. Keep the eyes level and let
  // the elbows fold in without overriding a strike or a recovery step.
  if ((mode==="idle" || mode==="stride" || mode==="carry" || mode==="duel") &&
      !p.reachTime && !p.stumble && (p.contactPitch || p.contactLean)) {
    const pitch=p.contactPitch;
    const side=p.contactLean;
    r.torso.rotation.x-=pitch;
    r.head.rotation.x+=.64*pitch;
    r.torso.rotation.y-=.65*side;
    r.head.rotation.y+=.34*side;
    for (const sign of [-1,1]) {
      const fore=sign>0?r.rightFore:r.leftFore;
      const arm=sign>0?r.rightArm:r.leftArm;
      const brace=Math.max(0,side*sign);
      fore.rotation.x-=1.35*brace+.85*Math.max(0,pitch);
      arm.rotation.x-=.64*brace+.72*pitch;
      arm.rotation.z+=sign*(.57*Math.abs(pitch)+.95*Math.max(0,-side*sign));
    }
  }
  exertion(p, r, m, dt);
  // Dip into the last stride and counterbalance a reach across the body.
  // Release the pose to the contact animation as soon as a boot takes over.
  if (!reset && (mode==="stride" || mode==="idle") && !p.hasBall && !p.pressPose) {
    const blend=1-Math.exp(-dt*(p.spillStep ? 22 : 14));
    m.spill+=((p.spillStep?.load??0)-m.spill)*blend;
    m.lateral+=((p.spillStep?.side??0)-m.lateral)*blend;
    const lean=m.lateral*m.spill;
    r.torso.rotation.x+=.18*m.spill;
    r.torso.rotation.z-=.15*lean;
    r.head.rotation.x-=.09*m.spill;
    r.head.rotation.y+=.24*lean;
    r.leftArm.rotation.z-=.24*m.spill+.16*lean;
    r.rightArm.rotation.z+=.24*m.spill-.16*lean;
  } else m.spill=m.lateral=0;
  if (reset || mode === "contact") m.duration = 0;
  if (change) {
    m.age = 0;
    // Brief entries leave time for the backswing. Recovery can take longer
    // than preparation, especially after a sprint or on tired legs.
    const entry = mode === "receive" ? .32 : mode === "pass" ? .42 :
      mode === "shoot" || mode === "duel" ? .52 : mode === "recover" ? .64 : 1;
    m.duration = clamp(p.style.settle * (1 + .4*m.load + .08*p.inertia) * entry, .04, .26);
    for (let i = 0; i < joints.length; i++) {
      m.start[i].copy(m.last[i]);
      // A strike can already finish in phase with the running cycle. Leave
      // matching joints alone instead of slowing the swing a second time.
      const target = r[joints[i]].quaternion;
      m.projected.copy(m.last[i]).slerp(m.older[i], -Math.min(dt / m.step, 2));
      const mismatch = m.projected.angleTo(target);
      m.influence[i] = clamp((mismatch - .035) / .14, 0, 1);
      // Project the outgoing swing by at most 35 ms. Bound the angular speed
      // so a sharp contact cannot throw an arm past its normal range.
      const angle = m.last[i].angleTo(m.older[i]);
      m.velocity[i].copy(m.last[i]).slerp(m.older[i], -Math.min(.035 / m.step, .21 / Math.max(angle, .00001)));
    }
  }
  m.age += dt;
  const travel = m.age < m.duration ? 1 - Math.exp(-m.age / .035) : 0;
  for (let i = 0; i < joints.length; i++) {
    const q = r[joints[i]].quaternion;
    if (m.age < m.duration && m.influence[i] > 0) {
      // The eyes find the new line first, then the shoulders, then the arms.
      const duration = m.duration * (i === 1 ? .6 : i === 0 ? .82 : 1);
      const t = Math.min(1, m.age / duration);
      const weight = 1 - t * t * (3 - 2 * t);
      m.projected.copy(m.start[i]).slerp(m.velocity[i], travel);
      q.slerp(m.projected, weight * m.influence[i]);
    }
    m.older[i].copy(reset ? q : m.last[i]);
    m.last[i].copy(q);
  }
  m.step = dt;
  m.x = p.x;
  m.z = p.z;
}
