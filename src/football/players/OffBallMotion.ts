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
    const offering = attack && !p.hasBall && !p.isGK && distance > 5 && distance < 25 &&
      p.vx*p.attackSign > 2 && p.speed > 3 && p.giveAndGoTimer > .3;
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
    if (target && p.reception && distance > 4) {
      const age = time - p.reception.scannedAt;
      const turn = age >= 0 && age < .2 ? Math.sin(Math.PI*age/.2) * .78 : 0;
      tx = lerp(dx/distance,p.reception.x,turn);
      tz = lerp(dz/distance,p.reception.z,turn);
    }
    const delta = Math.atan2(tx,tz)-p.facing;
    if (distance > 1 && !p.hasBall) {
      const interest = target || p.isGK || offering ? 1 : p.speed < 3 ? .78 : .35 + .45*glance;
      look = clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-1.11,1.11)*interest;
    }
    if (offering && !opponents.some(o=>!o.sentOff && o.distTo(p.x,p.z)<2.3)) {
      signal = Math.sign(p.z-carrier.z || 1)*p.attackSign*clamp((p.giveAndGoTimer-.3)*2,0,1);
    }
  }
  p.lookYaw = lerp(p.lookYaw,look,1-Math.exp(-dt*9));
  p.signal = lerp(p.signal,signal,1-Math.exp(-dt*7));
}
