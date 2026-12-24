import { clamp, stat01 } from "../../core/math";
import type { Ball } from "../ball/Ball";
import { challengeStep } from "./DefensiveFootwork";
import { strikeSetup } from "./KickTechnique";
import type { Player } from "./Player";
import { bootExtension } from "./PoseMotion";
import { slideTimingQuality } from "./TackleModel";

function anticipation(p: Player) {
  const a = p.attrs;
  return stat01(.55*(a.reactions ?? a.defending) + .45*(a.defensiveAwareness ?? a.defending));
}

/** The body is always solid. Only an available leg can reach outside it. */
export function shotBlock(p: Player, point: {x:number; z:number}, height:number,
  vx:number, vz:number, age:number) {
  const down = p.sliding || p.prone || p.getUpTimer > 0 || p.slideRecoverTimer > 0;
  if (down && height > .55) return;
  const distance = p.distTo(point.x,point.z);
  if (distance > 1.35) return;
  const step = challengeStep(p,point);
  const speed = Math.max(1,Math.hypot(vx,vz));
  const facing = clamp(-(Math.sin(p.facing)*vx+Math.cos(p.facing)*vz)/speed,0,1);
  const read = anticipation(p);
  const time = clamp((age-.18+.11*read)/.13,0,1);
  const brace = time*(.25+.75*facing)*(.45*read+.55*step.ready);
  let reach = height < .8 ? .43 : .37;
  const active = !down && !p.jumpTimer && !p.kickTimer && !p.pokeTimer && height < .8;
  if (p.sliding && p.slideDuration > 0) {
    const extension = bootExtension(1-p.slideTimer/p.slideDuration,p.slideReadiness);
    const along = ((point.x-p.x)*p.slideDirX+(point.z-p.z)*p.slideDirZ)/Math.max(.01,distance);
    reach += .85*extension*Math.max(0,along);
  } else if (active && step.forward > -.22) {
    reach += .48*brace;
  }
  if (distance > reach) return;
  // Use lateral miss distance so the frame that first touches the front
  // of the body gives the same rebound as a frame through its centre.
  const centre = 1-Math.abs((point.x-p.x)*vz-(point.z-p.z)*vx)/(speed*reach);
  return {step, extend:active && brace>.1, recoil:!down && !p.jumpTimer && !p.kickTimer && height>=.8,
    solidity:clamp(.65*centre+.48*brace,0,1)};
}

/** Judge the first-time swing against a moving ball, including a forced weak foot. */
export function clearanceContact(p:Player, b:Ball, dx:number, dz:number, pressure:number) {
  const setup = strikeSetup(p,b,dx,dz,"long",pressure,true);
  const relative = Math.hypot(b.vx-p.vx,b.vz-p.vz,b.vy);
  const rush = clamp((relative-6)/15,0,1)*(1-anticipation(p));
  const alignment = (dx*Math.sin(p.facing)+dz*Math.cos(p.facing))/Math.max(1,Math.hypot(dx,dz));
  const quality = clamp(.4*stat01(p.attrs.defending)+.25*setup.skill+
    .2*stat01(p.attrs.composure)+.15*stat01(p.attrs.shotPower)-
    .28*rush-.13*(1-alignment)-setup.cost-.16*setup.strain,0,1);
  return {setup,quality};
}

/** A covering defender must have a route to the ball without going through the runner. */
export function rescueWindow(p:Player, carrier:Player, ball:Ball) {
  const d = p.distTo(ball.x,ball.z);
  if (d < .75 || d > 2.3 || p.distTo(carrier.x,carrier.z)>2.6) return 0;
  const lead = .05+.09*(1-anticipation(p));
  const x = ball.x+carrier.vx*lead, z = ball.z+carrier.vz*lead;
  const dx=x-p.x, dz=z-p.z;
  const t=clamp(((carrier.x-p.x)*dx+(carrier.z-p.z)*dz)/Math.max(.01,dx*dx+dz*dz),0,1);
  if (carrier.distTo(p.x+t*dx,p.z+t*dz)<.36 && t<.94) return 0;
  const step=challengeStep(p,{x,z});
  if (step.forward < -.1 || Math.hypot(dx,dz)>2.55) return 0;
  return slideTimingQuality(d)*(.6*step.ready+.4*anticipation(p));
}
