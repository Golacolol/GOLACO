import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";
import type { Ball } from "../ball/Ball";

/** Ability to organise the body for another contact after landing. */
export function recoverySkill(p:Player) {
  const a=p.attrs;
  return stat01(.32*(a.gkReflexes??a.composure)+.26*(a.reactions??a.composure)+
    .24*(a.agility??a.pace)+.18*(a.balance??a.strength))*(.65+.35*p.energy.value);
}

/** Measure the keeper's stance before this step's steering. On a drive the
 * shooter is behind the incoming velocity, even as the ball passes a glove. */
export function keeperFootwork(p:Player, ball:Ball, tracking:boolean) {
  const a=p.attrs;
  const agility=stat01(a.agility ?? a.pace ?? 60);
  const balance=stat01(a.balance ?? a.strength ?? 60);
  const positioning=stat01(a.gkPositioning ?? a.composure ?? 60);
  const dx=tracking ? -ball.vx : ball.x-p.x;
  const dz=tracking ? -ball.vz : ball.z-p.z;
  const length=Math.hypot(dx,dz);
  const nx=length>.01 ? dx/length : p.attackSign;
  const nz=length>.01 ? dz/length : 0;
  const facing=nx*Math.sin(p.facing)+nz*Math.cos(p.facing);
  const turn=clamp(1-facing,0,1);
  const across=p.vz*nx-p.vx*nz;
  const forward=p.vx*nx+p.vz*nz;
  const unsteady=clamp((Math.abs(across)+.65*Math.abs(forward)-.65)/4.5,0,1);
  const strain=clamp(turn*(.85-.25*positioning)+unsteady*(.75-.36*balance)
    +.18*(1-p.energy.value),0,1);
  const depth=Math.hypot(ball.x-p.x,ball.z-p.z);
  const alert=tracking ? 1 : clamp((20+9*positioning-depth)/16,0,1);
  return {agility,balance,positioning,turn,strain,alert,
    push:clamp(.81+.16*agility+.12*balance-.31*strain,.53,1.08),
    shuffle:.77+.23*agility+.13*positioning};
}

type Feet=ReturnType<typeof keeperFootwork>;

/** Shorten the last shuffle as momentum carries the keeper into the angle.
 * Leave the target itself alone so recovery and manual steering stay independent. */
export function keeperBrake(p:Player, x:number, z:number, feet:Feet) {
  const gap=Math.hypot(x,z);
  if (gap<.01 || gap>2 || feet.alert<=0) return 1;
  const closing=(p.vx*x+p.vz*z)/gap;
  if (closing<=0) return 1;
  const stopping=clamp(closing,0,6)*(.11+.06*feet.positioning);
  return 1-clamp((stopping+.24-gap)/.45,0,1)*feet.alert*(.4+.5*feet.balance);
}

/** Both the save volume and the reaching arm follow this launch clock. */
export function gloveExtension(p:Player) {
  if (p.diveTimer<=0 || p.diveDuration<=0) return 0;
  const diving=stat01(p.attrs.gkDiving??p.attrs.jumping??62);
  const duration=.234-.064*diving+.07*(1-p.divePush)-.018*p.style.keeperSpring;
  const t=clamp((p.diveDuration-p.diveTimer)/duration,0,1);
  const landing=clamp(p.diveTimer/(.36*p.diveDuration),0,1);
  return t*t*(3-2*t)*landing*landing*(3-2*landing);
}
