import { clamp, stat01 } from "../../core/math";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import type { Ball } from "../ball/Ball";
import type { Player } from "../players/Player";

/** Snapshot the view at release. A player behind the shooter or outside the
 * sightline cannot delay the read. Overlapping bodies share one blind spot. */
export function sightDelay(k:Player,b:Ball,defenders?:readonly Player[],opponents?:readonly Player[]) {
  const x=b.x-k.x,z=b.z-k.z;
  const range=Math.hypot(x,z);
  if(range<1.5) return 0;
  let screen=0;
  for(const team of [defenders,opponents]){
    if(!team) continue;
    for(const p of team){
      if(p===k || p.id===b.lastTouchId || p.sentOff || p.prone || p.sliding) continue;
      const dx=p.x-k.x,dz=p.z-k.z;
      const along=(x*dx+z*dz)/range;
      if(along<.45 || along>range-.4) continue;
      const across=Math.abs(dx*z-dz*x)/range;
      const width=.32*(p.appearance.bodyWidth??1)+.13;
      screen=Math.max(screen,clamp((width-across)/.28,0,1));
    }
  }
  const awareness=stat01(.55*(k.attrs.concentration??k.attrs.composure)+
    .45*(k.attrs.gkPositioning??k.attrs.composure));
  return screen*(.112-.053*awareness);
}

/** Measure how much of the ball the striker has shown towards the keeper.
 * A lateral step across the ball is different from pushing it into reach. */
export function strikerTouch(k:Player,b:Ball,p:Player) {
  const dx=k.x-p.x,dz=k.z-p.z;
  const distance=Math.max(.01,Math.hypot(dx,dz));
  const lead=((b.x-p.x)*dx+(b.z-p.z)*dz)/distance;
  const speed=((b.vx-p.vx)*dx+(b.vz-p.vz)*dz)/distance;
  const read=stat01(.44*(k.attrs.gkPositioning??k.attrs.composure)+
    .31*(k.attrs.reactions??k.attrs.composure)+.25*k.attrs.composure)*(.8+.2*k.energy.value);
  const exposed=clamp((lead-.55+clamp(speed*.05,-.12,.2))/.65,0,1);
  return {read,lead,exposed};
}

/** Read the run-up, never the chosen shot direction. Even without a wind-up
 * an attacker slowing down and opening up to goal can signal a finish. */
export function prepareForFinish(k:Player,b:Ball,p:Player,dt:number) {
  const {read,exposed}=strikerTouch(k,b,p);
  const depth=(b.x-k.ownGoalX())*k.attackSign;
  const facing=((k.ownGoalX()-p.x)*Math.sin(p.facing)-p.z*Math.cos(p.facing))
    /Math.max(.1,Math.hypot(k.ownGoalX()-p.x,p.z));
  const load=p.kickPreparation;
  const cue=clamp(Math.max(p.windUp*3,load?.shot ? load.load : 0,
    .55*clamp((6-p.speed)/4,0,1)*clamp((14-depth)/6,0,1)),0,1);
  // A long backswing or a balanced plant outside the box gives
  // an attentive keeper a cue to set, without revealing the target.
  const range=Math.max(clamp((19-depth)/5,0,1),.62*clamp((31-depth)/9,0,1));
  const plant=clamp((4-p.speed)/3,0,1)*clamp((depth-14)/6,0,1)
    *clamp((facing-.78)/.2,0,1)*(.36+.2*p.technique.windup);
  const shape=clamp((facing-.12)/.75,0,1)*range;
  const focus=stat01(k.attrs.concentration??k.attrs.composure);
  const target=Math.max(cue,plant)*shape*(.55+.45*read)*(1-exposed);
  const prev=k.keeperPreparation?.attacker===p.id ? k.keeperPreparation.ready : 0;
  const rate=target>prev ? 2+7*read+5*focus : 13+7*read;
  const ready=Math.min(1-exposed,prev+(target-prev)*(1-Math.exp(-dt*rate)));
  k.keeperPreparation={attacker:p.id,ready};
  return ready*shape*(1-exposed);
}

/** Assess a second ball at the point of collection, with time to free
 * the hands and change direction. Do not abandon goal for a lost race. */
export function reboundReadyTime(k:Player,x:number,z:number) {
  const dx=x-k.x,dz=z-k.z;
  const gap=Math.max(.01,Math.hypot(dx,dz));
  const a=k.attrs;
  const read=stat01(.4*(a.gkReflexes??a.composure)+.3*(a.reactions??a.composure)+
    .3*(a.agility??a.pace))*(.75+.25*k.energy.value);
  const moving=(k.vx*dx+k.vz*dz)/gap;
  const travel=Math.max(0,gap-1.15)/(3.6+2.4*read)+clamp(-moving/5,0,1)*.21;
  return Math.max(k.kickTimer,travel+.16*(1-read));
}

export function reboundRace(k:Player,x:number,z:number,opponents?:readonly Player[],arrival=reboundReadyTime(k,x,z)) {
  return !opponents?.some(p=>{
    if(p.sentOff || p.isGK || p.prone || p.sliding || p.getUpTimer) return false;
    const t=Math.min(.55,arrival);
    const room=Math.hypot(p.x+t*p.vx-x,p.z+t*p.vz-z);
    const burst=stat01(p.attrs.acceleration??p.attrs.pace);
    return room<.84+(.9+2*burst)*t*t;
  });
}

/** Sample both planes on one flight, interpolating within each physics step.
 * Limit work on distant shots. Each fresh read starts at the live ball. */
export function shotFlight(k:Player,b:Ball,friction=1,wind=0) {
  const path=motionCopy(b);
  const sign=k.attackSign;
  const line=k.ownGoalX();
  const dt=1/60;
  let contact, goal;
  for(let i=0;i<72 && (path.x-line)*sign>0 && path.vx*sign<0;i++){
    const {x,y,z}=path;
    stepBall(path,dt,friction,wind);
    if (path.x===x) break;
    const at=(plane:number)=>{
      const u=clamp((plane-x)/(path.x-x),0,1);
      return {t:(i+u)*dt, z:z+(path.z-z)*u, y:y+(path.y-y)*u};
    };
    if (!contact && (x-k.x)*sign>0 && (path.x-k.x)*sign<=0) contact=at(k.x);
    if ((path.x-line)*sign<=0) goal=at(line);
  }
  return {contact,goal};
}
