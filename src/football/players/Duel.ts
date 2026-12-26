import { exitDrive, exitProgress } from "./SkillMove";
import { shoulderBase } from "./Shield";
import { clamp, stat01 } from "../../core/math";
import type { Player } from "./Player";

export interface Challenge {
  defender: Player;
  x: number;
  z: number;
  remaining: number;
  kind: "shoulder" | "charge" | "pull";
}

export function tickDuel(p: Player, dt: number, live: boolean) {
  p.stumble = live && !p.sliding && !p.prone && !p.getUpTimer && !p.jumpTimer
    ? Math.max(0,p.stumble-dt) : 0;
  // Kick, reception and defensive models also read the weight directly.
  if (!p.stumble) {
    p.stumbleWeight=p.stumblePeak=0;
    p.balanceStep=undefined;
  } else {
    const phase=1-p.stumble/p.stumbleDuration;
    const settled=clamp((phase-p.catchPhase)/(1-p.catchPhase),0,1);
    p.stumbleWeight=p.stumblePeak*(1-settled*settled*(3-2*settled));
    // Plant once in pitch coordinates. The renderer never determines recovery.
    if (!p.balanceStep && phase>=p.catchPhase && !p.prone && !p.sliding) {
      const foot=-p.stumbleSide;
      const drift=clamp(foot*(p.vx*Math.cos(p.facing)-p.vz*Math.sin(p.facing))/4,0,1);
      const width=foot*(.15+.12*p.stumblePeak+.055*drift);
      const lead=Math.min(.055,.21/Math.max(1,p.speed));
      p.balanceStep={foot,load:0,
        x:p.x+Math.cos(p.facing)*width+p.vx*lead,
        z:p.z-Math.sin(p.facing)*width+p.vz*lead};
    }
    if(p.balanceStep) p.balanceStep.load=clamp(Math.min(settled*9,(.63-settled)*5),0,1);
  }
  p.reachTime = live ? Math.max(0,p.reachTime-dt) : 0;
  p.duelCooldown = Math.max(0,p.duelCooldown-dt);
  if (p.challenge && (!live || !p.hasBall || (p.challenge.remaining -= dt) <= 0 ||
      p.challenge.defender.sentOff)) p.challenge = null;
}

function record(p: Player, defender: Player, kind: Challenge["kind"]) {
  if (!p.hasBall || (kind==="shoulder" && p.challenge && p.challenge.kind!=="shoulder")) return;
  p.challenge = {defender, x:p.x, z:p.z, remaining:kind==="pull" ? .36 : .24, kind};
}

export function stagger(p: Player, load: number, side: number) {
  if (load < 2.7 || p.stumble > 0 || p.duelCooldown > 0) return;
  const balance = stat01(p.attrs.balance ?? p.attrs.strength);
  const a=p.attrs;
  const recovery=.42*balance+.31*stat01(a.agility??a.pace)+.27*stat01(a.reactions??a.composure);
  const severity=clamp((load-2)/5,0,1);
  const support=shoulderBase(p,side);
  const across=(p.vx*Math.cos(p.facing)-p.vz*Math.sin(p.facing))*side;
  const drift=clamp(-across/4,0,1);
  const overrun=drift*(1-.6*recovery);
  p.catchPhase=clamp(.5-.19*recovery-.07*support+.09*(1-p.energy.value)+.09*overrun,.22,.61);
  p.balanceStep=undefined;
  p.stumbleDuration=.29+.22*(1-recovery)+.13*severity+.11*(1-p.energy.value)-.055*support+.12*overrun;
  p.stumble=p.stumbleDuration;
  p.stumbleSide = Math.sign(side) || 1;
  p.stumblePeak=p.stumbleWeight = clamp((load-2)/5,.2,1)*(1-.45*balance*p.energy.value);
  p.duelCooldown = p.stumbleDuration+.34;
  p.shieldCooldown=Math.max(p.shieldCooldown,p.stumbleDuration);
  p.shieldTime=0;
  p.skillMove=undefined;
  p.plant=undefined;
  // A runner clipped from the side keeps more of the forward stride
  // than a player caught crossing their feet or struck from behind.
  const running=clamp((p.vx*Math.sin(p.facing)+p.vz*Math.cos(p.facing))/6,0,1);
  const ride=running*Math.min(1,Math.abs(side))*recovery*(1-drift);
  const retain = 1-(.28-.16*ride+.09*overrun)*p.stumbleWeight;
  p.vx *= retain;
  p.vz *= retain;
}

/** nx,z points from the player towards the challenger. Running abreast is legal. */
export function shoulderImpact(p: Player, d: Player, nx: number, nz: number, closing: number, leverage: number, incoming=-(d.vx*nx+d.vz*nz), speed=Math.max(p.speed,d.speed)) {
  const side = nx*Math.cos(p.facing)-nz*Math.sin(p.facing);
  const front = nx*Math.sin(p.facing)+nz*Math.cos(p.facing);
  const charge = incoming > 3.6 && closing > 4.2 && (front < -.45 || (Math.abs(side) > .65 && closing > 6));
  record(p,d,charge ? "charge" : "shoulder");
  // Brushing shoulders at walking pace shouldn't break up midfield play.
  // The challenger who initiates contact generally stays upright. The
  // receiving player can ride a glancing blow without losing forward speed.
  if (charge || (Math.abs(side)>.55 && incoming>1.8 && speed>4))
    stagger(p,Math.min(closing,incoming+1)*leverage,side);
  // A poorly balanced challenger can also overcommit against a stronger, set carrier.
  else if (!p.hasBall && d.hasBall && Math.abs(side)>.55 && closing>3 &&
           p.vx*nx+p.vz*nz>2.5 && leverage>1.13)
    stagger(p,closing*leverage*.72,side);
}

/** One attempt as a runner edges beyond a chasing shoulder. The trailing
 * defender reaches with the near arm, never tethering the players together. */
export function chasePull(p: Player, rivals: Player[], random = Math.random, controlled?: Player): Player | null {
  if (!p.hasBall || p.isGK || p.sliding || p.slideRecoverTimer || p.challenge?.kind==="pull" ||
      p.speed<5.6 || !(p.sprinting || p.boosting) || p.y>.12 || p.duelCooldown>0) return null;
  const fx=p.vx/p.speed, fz=p.vz/p.speed;
  for (const d of rivals) {
    if (d===controlled || d.side===p.side || d.sentOff || d.isGK || d.sliding || d.slideRecoverTimer ||
        d.duelCooldown || d.kickTimer || d.y>.12) continue;
    const dx=p.x-d.x, dz=p.z-d.z, lead=dx*fx+dz*fz;
    const chase=d.vx*fx+d.vz*fz;
    if (lead<.18 || lead>.84 || Math.hypot(dx,dz)>1.02 || Math.abs(dx*fz-dz*fx)<.23 ||
        chase<2.6 || p.speed-chase<.65 || dx*Math.sin(d.facing)+dz*Math.cos(d.facing)<.08) continue;
    d.duelCooldown=1.65;
    const aggression=stat01(d.attrs.aggression ?? d.attrs.defending);
    if (random() > (.08+.25*aggression)*(d.yellowCards ? .45 : 1)) continue;
    grab(d,p);
    return d;
  }
  return null;
}

function grab(d: Player, p: Player) {
  const dx=p.x-d.x, dz=p.z-d.z;
  d.reachSide = dx*Math.cos(d.facing)-dz*Math.sin(d.facing) >= 0 ? 1 : -1;
  d.reachTime=.32;
  record(p,d,"pull");
  stagger(p,3.6+1.6*stat01(d.attrs.strength),dz*Math.sin(p.facing)-dx*Math.cos(p.facing));
}

/** A deliberate reach needs a shoulder within arm's length and in front of the defender. */
export function manualPull(d: Player, p: Player) {
  if (d.side===p.side || !p.hasBall || p.isGK || p.sliding || p.slideRecoverTimer || p.y>.12 ||
      d.sentOff || d.isGK || d.sliding || d.slideRecoverTimer || d.kickTimer || d.y>.12 || d.duelCooldown) return false;
  const dx=p.x-d.x, dz=p.z-d.z;
  d.duelCooldown=.65;
  if (Math.hypot(dx,dz)>1.06 || dx*Math.sin(d.facing)+dz*Math.cos(d.facing)<-.05) {
    d.reachTime=.2;
    d.reachSide=dx*Math.cos(d.facing)-dz*Math.sin(d.facing)>=0 ? 1 : -1;
    return false;
  }
  grab(d,p);
  d.duelCooldown=1.65;
  return true;
}

/** Local shoulder space during a press, separate from a deliberate pull. */
export interface PressPose {
  opponent: string;
  carrying: boolean;
  side: number;
  front: number;
  weight: number;
  lead: number;
  recovering: number;
  duration: number;
  wrongFoot: number;
  turnSide: number;
}

function available(p:Player) {
  return !p.isGK && !p.sentOff && !p.sliding && !p.slideRecoverTimer && !p.prone &&
    !p.getUpTimer && !p.jumpTimer && !p.celebrating && !p.aerialFinish && p.y<.15;
}

function approach(p:Player,q:Player,gap:number,closing:number,dt:number) {
  const dx=q.x-p.x,dz=q.z-p.z;
  const sin=Math.sin(p.facing),cos=Math.cos(p.facing);
  const across=(dx*cos-dz*sin)/gap;
  const front=(dx*sin+dz*cos)/gap;
  const lead=dx*q.attackSign;
  const prev=p.pressPose;
  const pose=prev?.opponent===q.id && prev.carrying===p.hasBall ? prev : {
    opponent:q.id,carrying:p.hasBall,side:0,front,weight:0,lead,
    recovering:0,duration:0,wrongFoot:0,turnSide:0,
  };
  // Require a real crossing of the defender's shoulder, not just a runner
  // already in front, a change of possession or a player backing away.
  if(!p.hasBall && pose.lead<=0 && lead>0 && lead-pose.lead<1.2 && gap<1.95 &&
      q.vx*q.attackSign>1.55 && (q.vx-p.vx)*q.attackSign>1 && !pose.recovering){
    const a=p.attrs;
    const read=stat01(.34*(a.reactions??a.composure)+.28*(a.defensiveAwareness??a.defending)
      +.22*(a.agility??a.pace)+.16*(a.balance??a.strength));
    const commitment=clamp((-p.vx*q.attackSign+Math.abs(p.vz-q.vz)*.36)/5,0,1);
    const move=q.skillMove;
    const lateral=move ? move.exitX*move.fz-move.exitZ*move.fx : 0;
    const crossing=move ? clamp(-(p.vx*move.fz-p.vz*move.fx)*lateral/3,0,1) : 0;
    const beaten=move?.turn ? crossing*exitDrive(move)*Math.sin(Math.PI*exitProgress(move)) : 0;
    pose.wrongFoot=clamp(.32+.42*commitment+.23*(move?.quality??0)+.31*beaten*(1.3-read)
      +.16*(1-p.energy.value)-.39*read,.08,.95);
    pose.duration=.29+.26*(1-read)+.22*pose.wrongFoot;
    pose.recovering=pose.duration;
    pose.turnSide=Math.sign(across || pose.side || 1);
  }
  pose.lead=lead;
  const reach=clamp((1.85+.11*clamp(closing,0,5)-gap)/1.06,0,1);
  const load=p.hasBall ? .65+.18*stat01(p.attrs.strength)+.17*Number(p.jockeying)
    : (.65+.25*stat01(p.attrs.aggression??p.attrs.defending))*clamp(front+.86,0,1);
  const blend=1-Math.exp(-dt*14);
  pose.weight+=(reach*load-pose.weight)*blend;
  pose.side+=(clamp(across*2,-1,1)-pose.side)*blend;
  pose.front+=(front-pose.front)*blend;
  p.pressPose=pose;
}

/** Track both sides of a duel in match time, even between render frames. */
export function updatePressPoses(players:Player[],carrier:Player|null,dt:number) {
  let nearest:Player|undefined, best=Infinity, speed=0;
  const live=carrier?.hasBall && available(carrier) ? carrier : null;
  for(const p of players){
    const pose=p.pressPose;
    if(pose){
      if(!live || !available(p) || pose.carrying!==(live===p) ||
          (p!==live && pose.opponent!==live.id)) p.pressPose=undefined;
      else pose.recovering=Math.max(0,pose.recovering-dt);
    }
    if(!live || p.side===live.side || !available(p)) continue;
    const dx=p.x-live.x, dz=p.z-live.z;
    const gap=Math.max(.01,Math.hypot(dx,dz));
    if(gap>2.5) continue;
    const closing=((live.vx-p.vx)*dx+(live.vz-p.vz)*dz)/gap;
    approach(p,live,gap,closing,dt);
    const score=gap-(live.pressPose?.opponent===p.id ? .2 : 0)-.06*clamp(closing,0,4);
    if(score<best){nearest=p; best=score; speed=closing;}
  }
  if(live && nearest) approach(live,nearest,Math.max(.01,live.distTo(nearest.x,nearest.z)),speed,dt);
  for(const p of players){
    const pose=p.pressPose;
    if(!pose || (p===live ? nearest : live && p.distTo(live.x,live.z)<=2.5)) continue;
    pose.weight*=Math.exp(-dt*10);
    if(pose.weight<.01 && !pose.recovering) p.pressPose=undefined;
  }
}
