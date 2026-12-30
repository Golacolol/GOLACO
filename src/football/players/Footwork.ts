import { weakFootCost } from "./KickTechnique";
import type { InputIntent } from "../controls/InputIntent";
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
  close?: boolean;
  defensive?: boolean;
}

// Take one braking step. Store contact in pitch coordinates so camera and
// render cadence cannot move the support foot or influence the simulation.
export function plantStep(p: Player, dt: number, x: number, z: number, dot: number, grip: number, close=false) {
  const defensive=p.jockeying && !p.hasBall && !close;
  if (p.plant && (!!p.plant.close!==close || !!p.plant.defensive!==defensive)) p.plant=undefined;
  if (p.isGK || (p.jockeying && p.hasBall && !close) || p.sliding || p.stumble > 0 || p.jumpTimer > 0 ||
      p.fallTime > 0 || p.getUpTimer > 0 || p.celebrating || p.kickTimer > 0) {
    p.plant = undefined;
    return 1;
  }
  const speed = p.speed;
  // On a standing reception the ball foot must stay free. Load the other
  // boot once, before driving across the body, even with no incoming stride.
  const trap=p.hasBall && p.firstTouchTimer>0 && p.receiveStep;
  if (trap && !trap.planted && !p.plant && !p.jockeying && speed<1.6 &&
      Math.hypot(x,z)>.2 && x*Math.sin(p.facing)+z*Math.cos(p.facing)<.35) {
    const foot=-trap.foot;
    const duration=.16-.05*trap.skill+.035*trap.strain+.06*clamp(1-grip,0,.5);
    const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
    p.plant={foot,x:p.x+foot*.16*fz,z:p.z-foot*.16*fx,cut:x*fz-z*fx,duration,age:0,load:0};
    trap.planted=true;
  }
  if (defensive) {
    // A shuffle brakes on the outside boot, even while the chest faces play.
    const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
    const drift=p.vx*fz-p.vz*fx;
    const exit=x*fz-z*fx;
    if (!p.plant && Math.abs(drift)>1.1 && drift*exit<-.45 && dot<.35) {
      const foot=Math.sign(drift);
      const a=p.attrs;
      const quick=stat01(.4*(a.agility??a.pace)+.35*(a.balance??a.strength)+.25*(a.reactions??a.defending));
      const duration=.21-.105*quick+.04*(1-p.energy.value)+.1*clamp(1-grip,0,.5);
      const lead=Math.min(.12,speed*duration*.32)/speed;
      p.plant={x:p.x+fz*foot*.17+p.vx*lead,z:p.z-fx*foot*.17+p.vz*lead,
        foot,cut:exit,duration,age:0,load:0,defensive:true};
    }
  } else if (!p.plant && (close ? speed>1.25 && dot<.65 : speed>3.6 && dot<.42)) {
    const agility = stat01(p.attrs.agility ?? p.attrs.pace);
    const balance = stat01(p.attrs.balance ?? p.attrs.strength);
    // A balanced runner can load the outside leg and release earlier.
    // Straight stops and close-control touches retain their own timing.
    const ux = p.vx/speed, uz = p.vz/speed;
    const cut = x*uz-z*ux;
    const timing = close ? 0 : .024*p.style.corner*Math.abs(cut);
    const duration = (close ? .19 : .21) - timing - .055*agility - .035*balance +
      .035*(1-p.energy.value) + .08*clamp(1-grip,0,.5);
    const foot = Math.abs(cut) > .12 ? -Math.sign(cut) : p.preferredFoot === "L" ? 1 : -1;
    const lead = Math.min(close ? .18 : .32, speed*duration*.36);
    // Time the redirect to the weight transfer, without cancelling a fresh touch.
    if (close) p.touchTimer=Math.min(p.touchTimer, duration*(.56-.28*agility));
    p.plant = { x: p.x+ux*lead+uz*foot*.16, z: p.z+uz*lead-ux*foot*.16,
      foot, cut, duration, age: 0, load: 0, close };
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

// Read the nearest pressure on each shoulder at contact. Opposing markers
// cancel one another instead of choosing a side by squad order.
export function receivingPressure(p:Player, opponents:Player[]) {
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  let left=0, right=0;
  for (const o of opponents) {
    if (o.sentOff || o.isGK || o.prone || o.sliding || o.getUpTimer || o.slideRecoverTimer) continue;
    const dx=o.x-p.x, dz=o.z-p.z;
    if (dx*dx+dz*dz>16) continue;
    const x=dx+.13*(o.vx-p.vx), z=dz+.13*(o.vz-p.vz);
    const gap=Math.max(.1,Math.hypot(x,z));
    const side=(x*fz-z*fx)/gap*clamp((2.8-gap)/1.8,0,1);
    left=Math.min(left,side);
    right=Math.max(right,side);
  }
  return left+right;
}

// Resolve the ambiguous straight-back input the same way for hips and boot.
export function pivotSide(step: NonNullable<Player["receiveStep"]>) {
  if (step.exit && Math.abs(step.exit.side)>.3) return Math.sign(step.exit.side);
  return Math.abs(step.marker)>.2 ? -Math.sign(step.marker) : step.foot;
}

/** Rate the contact relative to the runner. A following pass can be taken
 * in stride, while a driven ball across the body needs a cushioning step. */
export function receivingStep(p: Player, ball: {x:number; z:number; vx:number; vz:number}, pressure=0, lane?: {x:number;z:number} | null, dropFoot?:number, marker=0) {
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const across=(ball.x-p.x)*fz-(ball.z-p.z)*fx;
  const preferred=p.preferredFoot==="L" ? -1 : 1;
  // For a central pass use the inside of the opposite boot to open out.
  const length=lane ? Math.hypot(lane.x,lane.z) : 0;
  const side=lane && length>.2 ? (lane.x*fz-lane.z*fx)/length : 0;
  const support=p.plant ?? p.stride.support;
  const loaded=support && support.load>.45 ? support.foot : 0;
  // For a central reversal, roll off the inside of the near boot and
  // leave the far boot planted to resist the incoming shoulder.
  const reversal=lane && length>.2 && (lane.x*fx+lane.z*fz)/length<-.65;
  const choice=Math.abs(side)>.35 ? -Math.sign(side) :
    reversal && Math.abs(marker)>.2 ? Math.sign(marker) :
    Math.abs(marker)>.3 ? -Math.sign(marker) : preferred;
  // A wide ball fixes the contact boot. Only change feet within the stance.
  const foot=dropFoot ?? (Math.abs(across)>.12 ? Math.sign(across) : loaded ? -loaded : choice);
  const a=p.attrs;
  const control=stat01(a.control), balance=stat01(a.balance??a.strength);
  const composure=stat01(a.composure), agility=stat01(a.agility??a.dribbling);
  const weak=weakFootCost(p,foot>0,false,pressure,a.control);
  const relative=Math.hypot(ball.vx-p.vx,ball.vz-p.vz);
  const impact=clamp(relative/18,0,1);
  const pace=clamp(p.speed/7,0,1);
  const alignment=(p.vx*ball.vx+p.vz*ball.vz)/Math.max(.01,p.speed*Math.hypot(ball.vx,ball.vz));
  const stride=pace*clamp((alignment-.4)/.6,0,1)*(1-.58*impact);
  const speed=Math.hypot(ball.vx,ball.vz);
  const facing=-(ball.vx*fx+ball.vz*fz)/Math.max(.01,speed);
  const blind=clamp(-facing,0,1)*(1-stride)*impact;
  const behind=clamp(-((ball.x-p.x)*fx+(ball.z-p.z)*fz)/.55,0,1);
  const strain=clamp(.36*blind+.38*behind+.36*(support?.foot===foot ? support.load : 0)
    +.3*p.stumbleWeight,0,1);
  const skill=clamp(.68*control+.2*balance+.12*agility-weak-
    pressure*(1-composure)*.32-(1-p.energy.value)*.16-strain*(.42-.24*balance),0,1);
  const difficulty=impact*(1-skill);
  const space=1-clamp(pressure,0,1);
  const guide=clamp(.5+.45*p.style.openOut,0,1)*skill*(1-strain);
  const opening=guide*Math.abs(side)*(side*foot<0 ? 1 : .4);
  const push=stride*space*(.5+.45*p.style.runOn)*(1-strain);
  const cushion=clamp(.46+.35*p.style.cushion+.32*pressure,0,1)*skill*(1-stride);
  const brace=pressure*stat01(a.strength)*balance*(1-stride);
  return {foot,marker,across:clamp(across,-.32,.32),stride,impact,skill,opening,push,cushion,brace,strain,
    lead:.42+.37*pace+.24*stride+.42*difficulty+.28*push-.14*cushion-.09*brace,
    durationScale:1+.38*difficulty-.2*stride*skill+.12*(1-agility)+.21*strain-.1*opening-.06*push};
}

// A defender stepping straight into the receiving lane creates no lateral
// shoulder pressure. Read the projected gap along the actual chosen exit.
function closingLane(p:Player, opponents:Player[], x:number, z:number) {
  let risk=0;
  for(const q of opponents){
    if(q.sentOff || q.prone || q.sliding || q.getUpTimer || q.slideRecoverTimer) continue;
    const dx=q.x-p.x+.16*(q.vx-p.vx), dz=q.z-p.z+.16*(q.vz-p.vz);
    const along=dx*x+dz*z;
    if(along<=0 || along>2.6) continue;
    const across=Math.abs(dx*z-dz*x);
    risk=Math.max(risk,clamp((2.6-along)/1.4,0,1)*clamp(1-across/1.05,0,1));
  }
  return risk;
}

/** Commit progressively to the exit lane as the boot gives with the ball. */
export function guideFirstTouch(p:Player, step:NonNullable<Player["receiveStep"]>, dt:number,
  input?:Pick<InputIntent,"moveX"|"moveZ"|"jockey"|"sprint"|"boost">, opponents?:Player[]) {
  const fx=Math.sin(p.facing), fz=Math.cos(p.facing);
  const plan=p.reception;
  const strength=input ? Math.min(1,Math.hypot(input.moveX,input.moveZ)) : 0;
  const steering=input && strength>.2;
  const run=p.speed>1 && (!plan || step.stride>.35 || input);
  // With no stick input, let a skilled receiver cushion a driven ball
  // away from the marker. Explicit steering always owns the exit.
  const give=input && !steering ? step.marker*step.cushion*(1-step.stride)*.65 : 0;
  const lane=steering ? {x:input.moveX,z:input.moveZ} : run ? {x:p.vx,z:p.vz}
    : (!input && plan) || {x:fx-give*fz,z:fz+give*fx};
  const length=Math.max(.001,Math.hypot(lane.x,lane.z));
  const across=(lane.x*fz-lane.z*fx)/length;
  const forward=(lane.x*fx+lane.z*fz)/length;
  // A turn back must roll around a boot, never straight through the legs.
  const angle=Math.atan2(Math.abs(across)<.08 && forward<0 ? .08*pivotSide(step) : across,forward);
  const limit=1.48+.55*step.skill+.16*step.opening-.18*step.strain;
  const turn=clamp(angle,-limit,limit);
  const direction=p.facing+turn;
  const x=Math.sin(direction), z=Math.cos(direction);
  const open=Math.max(0,forward);
  const carry=input?.jockey ? .68 : steering ? .65+.57*strength+
    (input.sprint || input.boost ? .64*strength*open : 0) : .78+.22*step.stride;
  const lead=input ? step.lead*carry : plan ? .55*plan.lead+.45*step.lead : step.lead;
  // A marker on the exit shoulder shortens the touch without reversing
  // the user's choice. A sprint into clear grass retains its full reach.
  const crowded=Math.max(0,step.marker*Math.sin(turn));
  // Cushion the ball through the weight transfer, then let it run out.
  const load=step.planted && p.plant?.foot===-step.foot ? p.plant.load : 0;
  const risk=opponents ? closingLane(p,opponents,x,z) : 0;
  const distance=clamp(lead*(1-.42*risk*step.skill)*(1-.18*load*step.skill)*(1-.22*Math.max(0,-forward))*(1-.24*crowded),.29,1.5);
  const exit=step.exit ??= {x,z,lead:distance,side:Math.sin(turn)};
  const remaining=clamp(p.firstTouchTimer/Math.max(.001,step.duration),0,1);
  // A planted turn can carry the ball round with the hips even late in the
  // touch. Keep late changes of stick direction less effective.
  const pivot=step.planted && forward<.35 && Math.sign(step.exit?.side)===Math.sign(turn);
  const response=1-Math.exp(-dt*(7+19*step.skill+5*step.opening)*
    (pivot ? Math.max(remaining,.48*step.skill) : remaining));
  // Turn along an arc. Blending opposite vectors would collapse the
  // intended reach to zero and pull the ball back between the boots.
  const yaw=Math.atan2(exit.x,exit.z);
  const delta=Math.atan2(x*exit.z-z*exit.x,x*exit.x+z*exit.z);
  exit.x=Math.sin(yaw+delta*response);
  exit.z=Math.cos(yaw+delta*response);
  exit.lead+=(distance-exit.lead)*response;
  exit.side=exit.x*fz-exit.z*fx;
  return exit;
}
