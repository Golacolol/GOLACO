import { clamp, lerp } from "../../core/math";
import type { Player } from "./Player";
import type { Ball } from "../ball/Ball";

/** Visual attention is independent of footwork. A runner glances back
 * towards the pass without turning the whole body against the run. */
export function updateAttention(p: Player, ball: Ball, carrier: Player | null,
    opponents: Player[], target: boolean, time: number, dt: number) {
  let look = 0, signal = 0;
  if (!p.celebrating && !p.sliding && !p.keeperGrounded && !p.slideRecoverTimer && !p.kickTimer) {
    const dx = ball.x-p.x, dz = ball.z-p.z;
    const distance = Math.hypot(dx,dz);
    const attack = carrier && carrier.side === p.side;
    const phase = (time + p.shirtNumber*.719) % (3.9-p.attrs.vision*.012);
    const glance = Math.max(0,Math.sin(Math.PI*Math.min(1,phase/.84)));
    const run = p.supportRun;
    const showing = run?.kind==="check";
    const offering = attack && !run?.delay && !p.hasBall && !p.isGK && distance > 5 && distance < 25 &&
      ((p.vx*p.attackSign > 2 && p.speed > 3 && (p.giveAndGoTimer > .3 || !!run)) || showing);
    let tx = dx, tz = dz;
    if (!p.hasBall && !p.isGK && !target && glance > 0 && distance > 5) {
      let nearest = 6;
      for (const o of opponents) {
        if (o.sentOff || o.isGK) continue;
        const d = p.distTo(o.x,o.z);
        if (d >= nearest) continue;
        nearest = d;
        tx = lerp(dx/distance,(o.x-p.x)/Math.max(.1,d),glance);
        tz = lerp(dz/distance,(o.z-p.z)/Math.max(.1,d),glance);
      }
    }
    // Glance into the intended lane before accelerating and then look
    // back to the passer. Do not override an incoming reception.
    if(attack && run && !target && distance>3 && (run.delay??0)>0){
      const gap=Math.max(.1,p.distTo(run.x,run.z));
      const check=clamp((run.delay??0)*5,0,.85);
      tx=lerp(dx/distance,(run.x-p.x)/gap,check);
      tz=lerp(dz/distance,(run.z-p.z)/gap,check);
    }
    // A tracking defender alternates between the assigned runner and the
    // carrier, even when another attacker is closer.
    const runner = p.trackedRunnerId && opponents.find(o=>o.id===p.trackedRunnerId);
    if (runner && !attack && distance>2 && !p.isGK) {
      const gap=Math.max(.1,p.distTo(runner.x,runner.z));
      const awareness=(p.attrs.defensiveAwareness ?? p.attrs.defending)/100;
      const focus=(p.attrs.concentration ?? p.attrs.composure)/100;
      const cadence=2.7+1.8*awareness+.9*focus;
      // Short shoulder checks while marking. Refocus on a ball arriving at the feet.
      const closing=-(ball.vx*dx+ball.vz*dz)/distance;
      const incoming=!carrier ? clamp(closing*.12,0,1)*clamp((9-distance)/6,0,1) : 0;
      const check=(.5-.5*Math.cos(cadence*time+p.shirtNumber))*(1-incoming);
      tx=lerp(dx/distance,(runner.x-p.x)/gap,check);
      tz=lerp(dz/distance,(runner.z-p.z)/gap,check);
    }
    if (target && p.reception && distance > 4) {
      const age = time - p.reception.scannedAt;
      const turn = age >= 0 && age < .2 ? Math.sin(Math.PI*age/.2) * .78 : 0;
      tx = lerp(dx/distance,p.reception.x,turn);
      tz = lerp(dz/distance,p.reception.z,turn);
    }
    const delta = Math.atan2(tx,tz)-p.facing;
    if (distance > 1 && !p.hasBall) {
      const interest = target || run?.delay || p.isGK || offering || runner ? 1 : p.speed < 3 ? .78 : .35 + .45*glance;
      look = clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-1.11,1.11)*interest;
    }
    if (offering && !opponents.some(o=>!o.sentOff && o.distTo(p.x,p.z)<2.3)) {
      const strength = run ? Math.sin(Math.PI*clamp(((run.duration ?? 1.9)-run.remaining)/.95,0,1)) :
        clamp((p.giveAndGoTimer-.3)*2,0,1);
      signal = Math.sign((run?.z ?? p.z)-carrier.z || 1)*p.attackSign*strength;
    }
  }
  p.lookYaw = lerp(p.lookYaw,look,1-Math.exp(-dt*9));
  p.signal = lerp(p.signal,signal,1-Math.exp(-dt*7));
}
