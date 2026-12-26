import { clamp, lerp } from "../../core/math";
import type { Player } from "./Player";

// One cycle per pair of steps. The right heel lands at 0, the left at .5.
// Both the ball impulse and the procedural rig read this simulation state.
export class Stride {
  phase = .88;
  rate = 1;
  support?: {foot: number; x: number; z: number; load: number; cut: number};
  contactFoot = 1;
  pushDuration = 0;
  remaining = Infinity;
  approachingFoot = 1;

  advance(p: Player, dt: number) {
    if (dt <= 0) return;
    this.remaining = Infinity;
    const speed = p.speed;
    if (speed < .45 || p.sliding || p.fallTime || p.jumpTimer || p.getUpTimer) {
      this.support = undefined;
      return;
    }
    const t = clamp((speed-1.8)/1.35,0,1);
    const blend = t*t*(3-2*t);
    // Shorter steps as the hips turn across the line of travel. Leave
    // specialist footwork and the existing touch synchronisation in charge.
    const running = !p.isGK && !p.jockeying && !p.skillMove && !p.kickTimer && !p.stumble;
    const across = running ? Math.abs(p.vx*Math.cos(p.facing)-p.vz*Math.sin(p.facing))/speed : 0;
    const pickup = running ? p.style.pickup * clamp((6-speed)/3,0,1) : 0;
    const corner = across * (.065 + .045*p.style.corner);
    const natural = lerp(1,p.style.cadence + pickup + corner,blend) *
      lerp(clamp(speed/1.30,.55,1.55),clamp(speed/1.94,1.26,2.02),blend);
    const shuffle = p.jockeying && !p.hasBall && !p.isGK
      ? Math.abs(p.vx*Math.cos(p.facing)-p.vz*Math.sin(p.facing))/speed : 0;
    this.rate = natural * (1+.12*p.style.shuffle*shuffle);
    // Approach the nearest available swing gradually. Long pushes may span
    // several steps, including consecutive touches with the same boot.
    if (p.hasBall && !p.skillMove && !p.jockeying && (p.runningTouch || p.touchTimer>0) && !p.firstTouchTimer) {
      // The sprint timer is an early recovery gate, not time to impact.
      const until = p.runningTouch ? Math.max(0,this.pushDuration-p.touchAge) : p.touchTimer;
      const projected = this.phase + natural*until;
      const steps = Math.round((projected-.91)*2);
      const error = .91 + .5*steps - projected;
      this.remaining = until-dt;
      this.approachingFoot = steps%2===0 ? 1 : -1;
      this.rate += clamp(error/Math.max(.09,until),-.18*natural,.18*natural);
    }
    this.phase = (this.phase + dt*this.rate)%1;
    if (p.jockeying || p.plant || p.skillMove || p.stumble || p.kickTimer || p.celebrating ||
        p.windUp || p.passWindUp || p.slideRecoverTimer || p.isGK) {
      this.support = undefined;
      return;
    }
    // Anchor in pitch coordinates. Faster runners spend less time on the turf.
    const foot = this.phase < .5 ? 1 : -1;
    const elapsed = (this.phase % .5)/this.rate;
    const stance = Math.min(lerp(.45,.205,blend)/this.rate,lerp(.54,.44,blend)/speed);
    const u = elapsed/stance;
    if (u >= 1) {
      this.support = undefined;
      return;
    }
    if (this.support?.foot !== foot) {
      const side = foot*.105*p.appearance.heightScale;
      const lead = stance*.5-elapsed;
      this.support = {foot, cut:0, load:0,
        x:p.x+p.vx*lead+Math.cos(p.facing)*side,
        z:p.z+p.vz*lead-Math.sin(p.facing)*side};
    }
    const w = Math.min(1,u*5,(1-u)*4);
    this.support.load = w*w*(3-2*w);
  }

  // Sideways cuts and shielding can dictate the boot. Otherwise use the
  // forward swing and leave a loaded support leg alone.
  boot(p: Player, across: number) {
    if (p.plant && p.plant.load>.25) return -p.plant.foot;
    if (p.jockeying) return Math.abs(across)>.16 ? Math.sign(across) : -p.dribbleFoot;
    if (this.support && this.support.load>.35) return -this.support.foot;
    // If a deflection comes straight back, the last boot is still following through.
    if (p.touchAge<.12 && Math.abs(across)<.16) return -this.contactFoot;
    if (Math.abs(across)>.22) return Math.sign(across);
    const swing = Math.cos((this.phase-.91)*Math.PI*2);
    // Only break a near tie. A clear swing, loaded boot or wide ball wins.
    if (p.preferredFoot && Math.abs(swing)<.2 && Math.abs(across)<.12)
      return p.preferredFoot==="L" ? -1 : 1;
    return swing>=0 ? 1 : -1;
  }
}
