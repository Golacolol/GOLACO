import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";

export interface Plant {
  x: number;
  z: number;
  foot: number;
  cut: number;
  duration: number;
  age: number;
  load: number;
}

// Take one braking step. Store contact in pitch coordinates so camera and
// render cadence cannot move the support foot or influence the simulation.
export function plantStep(p: Player, dt: number, x: number, z: number, dot: number, grip: number) {
  if (p.isGK || p.jockeying || p.sliding || p.stumble > 0 || p.jumpTimer > 0 ||
      p.fallTime > 0 || p.getUpTimer > 0 || p.celebrating || p.kickTimer > 0) {
    p.plant = undefined;
    return 1;
  }
  const speed = p.speed;
  if (!p.plant && speed > 3.6 && dot < .42) {
    const agility = stat01(p.attrs.agility ?? p.attrs.pace);
    const balance = stat01(p.attrs.balance ?? p.attrs.strength);
    const duration = .21 - .055*agility - .035*balance +
      .035*(1-p.energy.value) + .08*clamp(1-grip,0,.5);
    const ux = p.vx/speed, uz = p.vz/speed;
    const cut = x*uz-z*ux;
    const foot = Math.abs(cut) > .12 ? -Math.sign(cut) : p.preferredFoot === "L" ? 1 : -1;
    const lead = Math.min(.32, speed*duration*.36);
    p.plant = { x: p.x+ux*lead+uz*foot*.16, z: p.z+uz*lead-ux*foot*.16,
      foot, cut, duration, age: 0, load: 0 };
  }
  const step = p.plant;
  if (!step) return 1;
  step.age += dt;
  const phase = step.age/step.duration;
  if (phase >= 1) {
    p.plant = undefined;
    return 1;
  }
  step.load = Math.min(1,phase/.24,(1-phase)/.5);
  // Keep braking immediately, then build drive as weight leaves the boot.
  return 1 - .55*Math.max(0,1-phase/.58) + .14*Math.max(0,1-Math.abs(phase-.76)/.24);
}

/** Rate the contact relative to the runner. A following pass can be taken
 * in stride, while a driven ball across the body needs a cushioning step. */
export function receivingStep(p: Player, ball: {x:number; z:number; vx:number; vz:number}, pressure=0) {
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const across=(ball.x-p.x)*fz-(ball.z-p.z)*fx;
  const preferred=p.preferredFoot==="L" ? -1 : 1;
  const foot=Math.abs(across)>.12 ? Math.sign(across) : preferred;
  const a=p.attrs;
  const control=stat01(a.control), balance=stat01(a.balance??a.strength);
  const composure=stat01(a.composure), agility=stat01(a.agility??a.dribbling);
  const weak=p.preferredFoot && foot!==preferred ? (1-control)*.19 : 0;
  const relative=Math.hypot(ball.vx-p.vx,ball.vz-p.vz);
  const impact=clamp(relative/18,0,1);
  const pace=clamp(p.speed/7,0,1);
  const alignment=(p.vx*ball.vx+p.vz*ball.vz)/Math.max(.01,p.speed*Math.hypot(ball.vx,ball.vz));
  const stride=pace*clamp((alignment-.4)/.6,0,1)*(1-.58*impact);
  const skill=clamp(.68*control+.2*balance+.12*agility-weak-
    pressure*(1-composure)*.32-(1-p.energy.value)*.16,0,1);
  const difficulty=impact*(1-skill);
  return {foot,across:clamp(across,-.32,.32),stride,impact,skill,
    lead:.42+.37*pace+.24*stride+.42*difficulty,
    durationScale:1+.38*difficulty-.2*stride*skill+.12*(1-agility)};
}
