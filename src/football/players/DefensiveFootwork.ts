import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";
import { yawDelta } from "./FacingControl";

/** Keep sight of play while the feet move independently of the hips. */
export function watchBall(p: Player, ball: {x:number; z:number}) {
  return {dirX:ball.x-p.x, dirZ:ball.z-p.z, priority:55};
}

export function defensiveStance(p:Player) {
  const a=p.attrs;
  return stat01(.55*(a.balance ?? a.strength ?? 60)+.45*(a.defensiveAwareness ?? a.defending ?? 60));
}

export function jockeyStep(p: Player, x:number, z:number) {
  const a=p.attrs;
  const read=stat01(a.defensiveAwareness ?? a.defending);
  const reactions=stat01(a.reactions ?? a.defending);
  const agility=stat01(a.agility ?? a.pace);
  const balance=stat01(a.balance ?? a.strength);
  const forward=x*Math.sin(p.facing)+z*Math.cos(p.facing);
  const lateral=Math.abs(x*Math.cos(p.facing)-z*Math.sin(p.facing));
  // Backpedalling is slower than advancing. Agility matters most on a shuffle.
  const {shuffle,patience}=p.style;
  const adjustment=.085*shuffle*lateral-.055*patience*forward;
  const mobility=adjustment+.94+.1*read-.19*Math.max(0,-forward)-lateral*(.18-.19*agility);
  return {mobility, response:.58+.36*reactions+.24*balance+.12*shuffle*lateral,
    pivot:.67+.3*agility+.21*read};
}

/** Snapshot before a defender commits. Physics and pose use the same boot. */
export function challengeStep(p:Player, target:{x:number;z:number}) {
  const dx=target.x-p.x, dz=target.z-p.z;
  const distance=Math.hypot(dx,dz);
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const across=dx*fz-dz*fx;
  const forward=dx*fx+dz*fz;
  const support=p.plant ?? (p.stride.support && p.stride.support.load>.35 ? p.stride.support : undefined);
  // The shuffle loads the outside knee, matching the lateral pose on the rig.
  const transfer = p.jockeying && p.speed>=.45
    ? Math.cos(p.stride.phase*2*Math.PI)*clamp((p.vx*fz-p.vz*fx)/3.5,-1,1) : 0;
  const freeFoot = support ? -support.foot : Math.abs(transfer)>.35 ? Math.sign(transfer)
    : p.preferredFoot==="L" ? -1 : 1;
  const side=Math.abs(across)>.08 ? Math.sign(across) : freeFoot;
  const a=p.attrs;
  const technique=stat01(a.tackling ?? a.defending);
  const balance=stat01(a.balance ?? a.strength);
  const reactions=stat01(a.reactions ?? a.defending);
  const agility=stat01(a.agility ?? a.pace);
  const skill=.4*technique+.22*balance+.2*reactions+.18*agility;
  const length=Math.max(.15,distance);
  const crossing=clamp(Math.abs(p.vx*dz-p.vz*dx)/(length*7),0,1);
  const retreat=clamp(-(p.vx*dx+p.vz*dz)/(length*5),0,1);
  const loaded=support ? (support.foot===side ? support.load : 0) : Math.max(0,-side*transfer);
  // Weight can still be travelling the wrong way after the feet have stopped.
  const wrongWay=clamp(-(p.carryX*dx+p.carryZ*dz)/length,0,1);
  const turn=clamp(1-forward/length,0,2);
  const strain=clamp((.37*turn+.39*crossing+.39*retreat+.29*loaded+.23*wrongWay)*(1-.43*skill)
    +.22*(1-p.energy.value)+.32*p.stumbleWeight,0,1);
  const ready=clamp(.34+.56*skill+(p.jockeying ? .08 : 0)-strain,0,1);
  return {side,across,forward,ready,skill,strain,
    recovery:clamp(1.22-.36*skill+.28*strain,.86,1.46)};
}

/** Judge the instant between touches. Read the ball relative to the defender,
 * so two players running together do not register a fast escaping ball. */
export function pokeTiming(p:Player, carrier:Player, ball:{x:number;z:number;vx:number;vz:number}) {
  const dx=ball.x-p.x, dz=ball.z-p.z;
  const length=Math.max(.1,Math.hypot(dx,dz));
  const vx=ball.vx-p.vx, vz=ball.vz-p.vz;
  const escaping=clamp((dx*vx+dz*vz)/(length*5),-1,1);
  const crossing=clamp(Math.abs(dx*vz-dz*vx)/(length*6),0,1);
  const exposed=clamp((carrier.distTo(ball.x,ball.z)-.55)/.55,-1,1);
  const a=p.attrs;
  const read=stat01(.55*(a.reactions??a.defending)+.45*(a.defensiveAwareness??a.defending));
  return clamp(.2*exposed-.13*escaping-.32*crossing*(1-.76*read),-.42,.33);
}

/** Choose once at contact. Even a technical defender needs room to hook. */
export function standingTackle(p:Player, step:ReturnType<typeof challengeStep>, timing:number) {
  const control=clamp(step.ready+timing,0,1);
  const width=Math.abs(step.across);
  if (width>.42-.11*p.style.hook+.12*(.7-control)) return "hook";
  if (step.forward<.58-.14*p.style.shuffle+.08*(.7-control)) return "brace";
  return "jab";
}

/** Commit along a fixed line. A sprinting defender cannot reverse the slide
 * or steer it after the attacker cuts away. */
export function slideLine(p:Player, aim:{x:number;z:number}, step:ReturnType<typeof challengeStep>) {
  const speed=clamp(p.speed/8,0,1);
  const travel=Math.atan2(p.vx,p.vz);
  const heading=p.facing+yawDelta(p.facing,travel)*speed*.42;
  const turn=yawDelta(heading,Math.atan2(aim.x,aim.z));
  const limit=1.22+.68*step.skill-.68*speed-.3*step.strain;
  const yaw=heading+clamp(turn,-limit,limit);
  return {x:Math.sin(yaw),z:Math.cos(yaw)};
}
