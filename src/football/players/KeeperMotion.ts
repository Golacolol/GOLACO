import { Quaternion, Vector3 } from "three";
import { clamp } from "../../core/math";
import type { Player } from "./Player";
import type { InternalRig } from "./PlayerVisual";

function phase(p: Player) {
  if (p.reflexBlock || p.claimJump || p.jumpTimer || p.distribution ||
      p.pokeTimer || p.stumble || p.cornerRally || p.kneeLaunch && p.diveTimer) return "contact";
  if (p.diveTimer) return p.smothering ? "smother" : "dive";
  if (p.getUpTimer) return "rise";
  if (p.kickTimer) return "contact";
  if (p.hasBall && !p.keeperAtFeet) return "hold";
  const across = p.vx*Math.cos(p.facing) - p.vz*Math.sin(p.facing);
  const forward = p.vx*Math.sin(p.facing) + p.vz*Math.cos(p.facing);
  const shuffle = p.keeperAlert > .05 && !p.hasBall && p.speed < 4.8 && Math.abs(across) > forward;
  return shuffle || p.keeperLoad || p.gait === "IDLE" ? "set" : "move";
}

function snapshot(r: InternalRig, p: Player) {
  const joints = [r.torso,r.head,r.leftArm,r.rightArm,r.leftFore,r.rightFore,
    r.leftLeg,r.rightLeg,r.leftCalf,r.rightCalf];
  for (const calf of [r.leftCalf,r.rightCalf]) {
    const ankle = calf.getObjectByName("ankle");
    if (ankle) joints.push(ankle);
  }
  return {
    joints, last: joints.map(j => j.quaternion.clone()), start: joints.map(() => new Quaternion()),
    offset: new Vector3(), lastOffset: r.bodyRoot.position.clone(),
    x:p.x, z:p.z, vx:p.vx, vz:p.vz, phase:phase(p), age:0, duration:0,
  };
}
const history = new WeakMap<InternalRig, ReturnType<typeof snapshot>>();

// Work from the final rendered pose. The underlying stride and save solvers
// keep advancing, including the root roll, ball height and contact clocks.
export function blendKeeperMotion(p: Player, r: InternalRig, dt: number) {
  if (dt <= 0 || dt > .12 || p.celebrating || p.disappointment || p.fallTime || p.sliding) {
    history.delete(r);
    return;
  }
  const m = history.get(r);
  if (!m || Math.hypot(p.x-m.x,p.z-m.z) > 2) {
    history.set(r,snapshot(r,p));
    return;
  }
  const next = phase(p);
  const balance = ((p.attrs.balance ?? 70)+(p.attrs.agility ?? 70))/200;
  const fatigue = 1-p.energy.value;
  const settle = 1.28-.42*balance+.32*fatigue;
  if (next !== m.phase) {
    m.age = 0;
    m.duration = next === "contact" ? 0 :
      next === "dive" || next === "smother" ? .055 :
      next === "rise" ? Math.min(.125*settle,.32*p.getUpDuration) :
      next === "hold" ? .1-.035*(p.attrs.gkHandling ?? 70)/100 : .115*settle;
    m.offset.copy(m.lastOffset);
    for (let i=0;i<m.joints.length;i++) m.start[i].copy(m.last[i]);
    m.phase = next;
  }

  // The shoulders continue over the planted boot as the feet brake or reverse.
  // Track velocity in world space so turning to face play doesn't invent a shove.
  if (next === "set" || next === "move") {
    const decay = Math.exp(-dt/(.085*settle));
    m.vx = p.vx+(m.vx-p.vx)*decay;
    m.vz = p.vz+(m.vz-p.vz)*decay;
    const c = Math.cos(p.facing), s = Math.sin(p.facing);
    const dx = m.vx-p.vx, dz = m.vz-p.vz;
    const bank = clamp((dx*c-dz*s)*.04,-.16,.16)*(1-Math.abs(p.keeperLoad));
    const pitch = clamp((dx*s+dz*c)*.028,-.09,.13);
    r.torso.rotation.z -= bank;
    r.torso.rotation.x += pitch;
    r.head.rotation.z += .72*bank;
    r.head.rotation.x -= .6*pitch;
    r.leftArm.rotation.z += .48*bank;
    r.rightArm.rotation.z += .48*bank;
  } else {
    m.vx = m.vz = 0;
  }

  // Keep both hands wrapped around a secured ball through the knee plant.
  if (next === "rise" && p.hasBall && !p.keeperAtFeet) {
    r.leftArm.rotation.set(.1,0,.16);
    r.rightArm.rotation.set(.1,0,-.16);
    r.leftFore.rotation.x = r.rightFore.rotation.x = -1.75;
  }
  m.age += dt;
  const t = m.duration ? Math.min(1,m.age/m.duration) : 1;
  const carry = (1-t)*(1-t)*(1+2*t);
  const launch = next === "dive" || next === "smother";
  for (let i=0;i<m.joints.length;i++) {
    const q = m.joints[i].quaternion;
    // Arms meet the shot on the exact frame requested by the glove solver.
    if (carry && !(launch && i>=2 && i<6)) q.slerp(m.start[i],carry);
    m.last[i].copy(q);
  }
  if (carry) r.bodyRoot.position.lerp(m.offset,carry);
  m.lastOffset.copy(r.bodyRoot.position);
  m.x = p.x;
  m.z = p.z;
}

const left = new Vector3(), right = new Vector3();

// The simulation uses a simple height curve while grounded. Follow the actual
// gloves after render interpolation, then ease back to the standing carry.
export function poseKeeperCatch(p: Player, position: Vector3, radius: number) {
  if (!p.keeperGrounded || !p.hasBall || p.keeperAtFeet || p.distribution || p.claimJump ||
      !p.mesh || p.mesh.userData.useSkinned) return;
  const r = p.mesh.userData.rig as InternalRig | undefined;
  if (!r) return;
  const a = r.leftFore.getObjectByName("glove"), b = r.rightFore.getObjectByName("glove");
  if (!a || !b) return;
  a.getWorldPosition(left);
  b.getWorldPosition(right);
  left.lerp(right,.5);
  p.mesh.parent?.worldToLocal(left);
  left.y = Math.max(radius,left.y);
  const t = p.diveTimer ? 1 : clamp(p.getUpTimer/.12,0,1);
  position.lerp(left,t*t*(3-2*t));
}
