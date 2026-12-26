import { Quaternion } from "three";
import { clamp } from "../../core/math";
import type { Player } from "./Player";
import { updatePlayerAnimation, type InternalRig } from "./PlayerVisual";

// The studio poses have already solved the support leg and the contact foot.
// Only carry momentum through the upper body, in the player's local frame.
const joints = ["torso", "head", "leftArm", "rightArm", "leftFore", "rightFore"] as const;
const rotations = () => joints.map(() => new Quaternion());

function action(p: Player) {
  if (p.prone || p.celebrating || p.disappointment || p.throwTimer || p.sliding) return "reset";
  if (p.getUpTimer || p.slideRecoverTimer || p.stumble || p.pokeTimer || p.reachTime ||
      p.aerialFinish || p.jumpTimer || p.headerLoad || p.headerFollow || Math.abs(p.headerBrace) > .04 ||
      p.bodyTouch || p.firstTouchTimer || p.kickTimer || p.windUp || p.passWindUp || p.skillMove)
    return "contact";
  if (p.jockeying) return p.hasBall ? "shield" : "jockey";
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
}

const history = new WeakMap<InternalRig, Motion>();

function exertion(p: Player, r: InternalRig, m: Motion, dt: number) {
  // Sprint effort lingers after stopping. Long-term fatigue survives recovery.
  const fatigue = clamp(1 - p.energy.value, 0, 1);
  const demand = Math.max(1 - p.energy.sprintReserve, clamp((p.speed - 4) / 4, 0, 1));
  m.effort += (demand - m.effort) * (1 - Math.exp(-dt * (demand > m.effort ? 2 : .65)));
  const load = .6 * fatigue + .4 * m.effort;
  m.breath += dt * (2.1 + 2.8 * load) * p.style.cadence;
  if (m.mode === "contact" || m.mode === "reset") return;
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

/** Final pass for Football's procedural outfield players, after all action overrides. */
export function updateFootballAnimation(p: Player, dt: number, time: number, strideAdvanced = false) {
  updatePlayerAnimation(p, dt, time, strideAdvanced);
  if (p.isGK || !p.mesh || p.mesh.userData.useSkinned) return;
  const r = p.mesh.userData.rig as InternalRig | undefined;
  if (!r) return;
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
  const change = mode !== m.mode && !reset && mode !== "contact";
  m.mode = mode;
  exertion(p, r, m, dt);
  if (reset || mode === "contact") m.duration = 0;
  if (change) {
    m.age = 0;
    m.duration = p.style.settle * (1 + .28 * (1 - p.energy.value) + .12 * m.effort);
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
  const t = m.age < m.duration ? m.age / m.duration : 1;
  const weight = 1 - t * t * (3 - 2 * t);
  const travel = weight > 0 ? 1 - Math.exp(-m.age / .035) : 0;
  for (let i = 0; i < joints.length; i++) {
    const q = r[joints[i]].quaternion;
    if (weight > 0) {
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
