import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";
import type { Ball } from "../ball/Ball";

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
