import { clamp, stat01 } from "../../core/math";
import type { Player } from "../players/Player";
import { HALF_LENGTH } from "../constants";

export type BoxLane = "near" | "far" | "centre" | "late";

function awareness(p:Player) {
  const a=p.attrs;
  return stat01(.55*(a.attackingAwareness??a.vision)+.25*(a.reactions??a.composure)+.2*a.vision);
}

/** The winger opening up is the cue to accelerate. Leave a buffer for the
 * last stride before release, especially for a runner who cannot see the ball. */
export function boxApproach(p:Player,wing:Player,lane:BoxLane,line:number,markers:Player[]) {
  const dir=wing.attackSign, side=Math.sign(wing.z)||1;
  const read=awareness(p);
  const yaw=p.facing+p.lookYaw;
  const view=((wing.x-p.x)*Math.sin(yaw)+(wing.z-p.z)*Math.cos(yaw))/Math.max(1,p.distTo(wing.x,wing.z));
  const open=-side*Math.cos(wing.facing);
  const cue=clamp(.35+.35*open+.3*read+.2*view-.85*wing.firstTouchTimer,0,1);
  const timing=clamp(.57*read+.23*cue+.2*stat01(p.attrs.acceleration??p.attrs.pace)
    -.16*(1-p.energy.value)-.12*(p.plant?.load??0),0,1);
  const advance=wing.x*dir;
  const late=lane==="late";
  // A deep trailer has farther to travel. Start closing the distance
  // while the winger is still driving, then check behind the forwards.
  const catchUp=clamp((advance-p.x*dir-3)/8,0,1)*clamp(wing.vx*dir/6,0,1)*clamp((advance-36)/2,0,1);
  const release=late ? clamp((advance-29+4*timing+4*catchUp*read)/10,0,1) : clamp((advance-23)/12+cue*.24,0,1);
  // Check away from the near post until the winger is ready. The far
  // runner holds width a beat longer and the trailer arrives behind them.
  const byline=clamp((advance-40)/9,0,1);
  const facing=dir*Math.sin(p.facing);
  const commit=clamp((cue-.22)*1.4+.18*timing-.2*Math.max(0,-facing),0,1);
  const depth=late ? 33+release*(5+3*timing)-byline*.8 :
    lane==="near" ? 44.5+2.5*commit : lane==="far" ? 43+2.6*commit*release : 42-2.6*byline;
  const buffer=.42+clamp(p.vx*dir,0,8)*(.29-.2*timing)+(1-read)*.8;
  // Brake for relative speed when following a ball beyond the defence.
  const following=advance>36 && line<=advance+1 && wing.vx*dir>2;
  const margin=following ? .55+.22*Math.max(0,(p.vx-wing.vx)*dir)+(1-read)*.45 : buffer;
  const x=dir*Math.min(line-margin,depth-(1-release)*(late?0:4)-(1-cue)*1.65);
  let z=side*(late ? -1.1 : lane==="near" ? 1.7+2.4*commit :
    lane==="far" ? -7.3+2*commit*release : -.6+1.6*byline);
  // The trailer can check towards the ball or drift behind a screening midfielder.
  if (late && release>.25 && markers.length) {
    const base=z;
    let best=-Infinity;
    for (const offset of [0, 3*side, -3*side]) {
      const laneZ=base+offset;
      let space=5;
      for(const q of markers) if (!q.sentOff && !q.isGK) {
        space=Math.min(space,Math.hypot(x-q.x-.4*q.vx,laneZ-q.z-.4*q.vz));
      }
      const value=space-.35*Math.abs(offset)-.1*Math.abs(laneZ-p.z);
      if (value>best) {
        best=value;
        z=base+offset*timing*release;
      }
    }
  }
  // Peel away from a marker's projected shoulder within the assigned lane.
  let nearest=2.8, bend=0;
  for (const q of markers) {
    if (q.sentOff || q.isGK) continue;
    const dz=z-q.z-.35*q.vz;
    const gap=Math.hypot(x-q.x-.35*q.vx,dz);
    if (gap<nearest) {
      nearest=gap;
      bend=Math.sign(dz || (lane==="near"?side:-side))*(1-gap/2.8)*1.55*timing;
    }
  }
  const trigger=late ? .58 : lane==="far" ? .48 : .32;
  return {x,z:z+bend, burst:release>trigger && cue+timing>.94 && commit>.35 && p.energy.value>.18};
}

/** Project only the distance the runner can cover during this delivery.
 * A stationary or checking player should not be led into a keeper's hands. */
export function boxMeeting(wing:Player,p:Player,cross:boolean,flight?:number) {
  const distance=wing.distTo(p.x,p.z);
  const far=wing.z*p.z<0;
  const time=flight ?? (cross ? clamp(.58+distance/37+(far ? .19 : 0),.87,1.62) : clamp(distance/16,.2,1.12));
  const view=stat01(wing.attrs.vision);
  const lead=time*(.48+.28*view+.24*awareness(p));
  const dir=wing.attackSign;
  const shift=(v:number,remaining:number)=>{
    const travel=v*lead;
    return travel*remaining>0 ? Math.sign(v)*Math.min(Math.abs(travel),Math.abs(remaining)+.45)
      : travel*.38;
  };
  // A late runner facing the byline can meet a pull-back in stride.
  // If they are blind to the winger, give it to feet rather than leading.
  const cutback=!cross && (wing.x-p.x)*dir>1 && Math.abs(wing.z)>7;
  const sight=clamp(((wing.x-p.x)*Math.sin(p.facing+p.lookYaw)+
    (wing.z-p.z)*Math.cos(p.facing+p.lookYaw))/Math.max(1,distance),0,1);
  const check=cutback ? .6+.4*sight : 1;
  const x=p.x+check*shift(p.vx,p.desiredX-p.x);
  const z=p.z+check*shift(p.vz,p.desiredZ-p.z);
  return {x:dir*Math.min(x*dir,HALF_LENGTH-(cross?3.2:4.2)),z,time};
}

/** Check the runner's position at contact for a delayed cutback. */
export function cutbackRunner(wing:Player,p:Player,meet=boxMeeting(wing,p,false)) {
  if (Math.abs(p.z)<7) return true;
  return Math.abs(p.z)<10 && p.vz*Math.sign(p.z)<-2 && Math.abs(meet.z)<7 &&
    meet.x*wing.attackSign>36 && (wing.x-meet.x)*wing.attackSign>1;
}

export function boxTargetScore(wing:Player,p:Player,opponents:Player[],cross:boolean) {
  const meet=boxMeeting(wing,p,cross);
  const a=p.attrs;
  const late=!cross && (wing.x-p.x)*wing.attackSign>2 && Math.abs(wing.z)>8;
  const arrival=late ? clamp(p.vx*wing.attackSign/5,0,1)*awareness(p) : 0;
  const technique=cross ? .6*(a.heading??a.finishing)+.4*(a.jumping??a.strength)
    : .6*a.finishing+.4*a.control;
  const sight=clamp(((wing.x-p.x)*Math.sin(p.facing)+(wing.z-p.z)*Math.cos(p.facing))/
    Math.max(1,p.distTo(wing.x,wing.z)),-1,1);
  let space=5;
  for(const q of opponents) if(!q.sentOff) {
    const t=Math.min(meet.time,.65);
    space=Math.min(space,Math.hypot(meet.x-q.x-q.vx*t,meet.z-q.z-q.vz*t));
  }
  return {meet,space,score:.34*space+.76*awareness(p)+arrival*.64+.8*stat01(technique)+.28*sight
    -.08*Math.abs(wing.oppGoalX()-meet.x)-.05*Math.abs(meet.z)};
}

export type CrossStyle = "driven" | "whipped" | "clipped" | "floated";

/** Choose once at release. A clear corridor allows a skidding ball, while
 * a defender across the path calls for lift. The target's run and strengths
 * change the odds even for two crosses from the same patch of grass. */
export function crossDelivery(wing:Player, runner:Player, opponents:Player[], pressure:number,
    roll:number, loftOnly=false) {
  const d=wing.distTo(runner.x,runner.z);
  const far=wing.z*runner.z<0 && Math.abs(runner.z)>2;
  const a=wing.attrs, r=runner.attrs;
  const preferred=wing.preferredFoot;
  const natural=!preferred || (preferred==="R")===(wing.z*wing.attackSign>0);
  const dx=runner.x-wing.x, dz=runner.z-wing.z;
  const open=clamp((dx*Math.sin(wing.facing)+dz*Math.cos(wing.facing))/Math.max(1,d),0,1);
  const skill=stat01(.55*(a.crossing??a.longPassing)+.25*a.control+.2*a.composure);
  const set=clamp(.4*open+.4*skill+.2*wing.energy.value-.35*pressure-.2*wing.stumbleWeight,0,1);
  const aerial=stat01(.65*(r.heading??r.finishing)+.35*(r.jumping??r.strength));
  const burst=clamp(runner.vx*wing.attackSign/6,0,1)*awareness(runner);
  const ground=boxMeeting(wing,runner,false);
  const gx=ground.x-wing.x, gz=ground.z-wing.z;
  const blocked=opponents.some(q=>{
    if (q.sentOff || q.prone) return false;
    const t=((q.x-wing.x)*gx+(q.z-wing.z)*gz)/Math.max(1,gx*gx+gz*gz);
    if (t<=0 || t>=.97) return false;
    return Math.hypot(wing.x+gx*t-q.x-q.vx*t*ground.time,
      wing.z+gz*t-q.z-q.vz*t*ground.time)<(q.isGK ? 2.1 : 1.35);
  });
  // When the keeper has left the line favour pace across the front
  // or a clip beyond them over a hanging delivery within their reach.
  const keeper=opponents.find(q=>q.isGK && !q.sentOff);
  const advance=keeper ? clamp(((wing.oppGoalX()-keeper.x)*wing.attackSign-1.5)/4,0,1)*skill : 0;
  const early=clamp((39-wing.x*wing.attackSign)/8,0,1)*burst;
  const driven=loftOnly || blocked || far || d>21 ? 0 :
    (.45+burst+stat01(r.finishing))*(natural ? 1.3 : .75)*(.55+set)*(1+.7*advance);
  const whipped=(.25+skill+burst)*(.35+set)*(natural ? .9 : 1.35)*(blocked ? .42 : 1)*(1+early+.55*advance);
  const clipped=d<24 ? .55+advance*(far?1.6:.3)+pressure+(blocked ? 1.2 : 0)+(1-set)*.55 : 0;
  const floated=(.2+aerial*(far ? 2.8 : .6)+(blocked ? .85 : 0)+Math.max(0,d-20)*.07)*(1-.65*advance);
  const pick=roll*(driven+whipped+clipped+floated);
  const style:CrossStyle=pick<driven ? "driven" : pick<driven+whipped ? "whipped" :
    pick<driven+whipped+clipped ? "clipped" : "floated";
  if (style==="driven") return {...ground,style,height:.18,spin:.14};
  const height=runner.height || 1.82;
  const time=style==="whipped" ? clamp(.36+d/(31+4*set),.69,1.6) :
    style==="clipped" ? clamp(.82+d/39,1.02,1.5) : clamp(1.02+d/32,1.35,2.08);
  const meet=boxMeeting(wing,runner,true,time);
  // Lead a runner into space between the back line and the gloves.
  // Cap the extra lead by what can be covered before head contact.
  const dir=wing.attackSign;
  const running=clamp(runner.vx*dir/4,0,1);
  const forward=clamp((runner.desiredX-runner.x)*dir/4,0,1);
  const room=Math.max(0,(wing.oppGoalX()-meet.x)*dir-4.3-2*advance);
  const stride=Math.max(0,time*(4.5+2*awareness(runner))-runner.distTo(meet.x,meet.z));
  // The projected meeting point already includes the current stride.
  // Add only the acceleration the runner can still produce.
  const attack=Math.max(running,forward)*(.55+.45*set)*(1-.65*running);
  // Lead a runner attacking the gap between centre-back and keeper.
  // Allow for recovery from the marker, never lead a checking runner.
  const channel=runner.vx*dir>-.25 && Math.abs(meet.z)<8 && runner.x*dir>34 &&
    (forward>.2 || running>.4 || (far && style==="floated"))
    ? Math.min(4.5,time*(1.5+1.8*awareness(runner)))*(.5+.5*set)*(1-advance) : 0;
  meet.x+=dir*Math.min(room,stride,attack*(far?2.8:3.6)+channel);
  return {...meet,style,
    height:style==="whipped" ? (blocked ? height-.14 : .72+.48*aerial) :
      height+(style==="floated" ? .08+.15*aerial : .03),
    spin:style==="whipped" ? .8+.45*set : style==="clipped" ? .28 : .48+.25*skill};
}

/** Attack opposite shoulders during a central carry. Keep the middle free
 * for the carrier and stagger the second arrival for a square pass. */
export function centralSupport(p:Player,carrier:Player,side:number,late:boolean,line:number,markers:Player[]=[]) {
  const dir=carrier.attackSign;
  const read=awareness(p);
  const depth=carrier.x*dir;
  // Read a driving carry early enough to arrive alongside the carrier.
  const drive=clamp(carrier.vx*dir/6,0,1)*read;
  // Anticipate a carrier driving through midfield while the second
  // runner holds back for a cutback rather than racing the first.
  // A runner starting behind the play needs to accelerate before the
  // final pass. Keep the same offside limit and staggered destinations.
  const catchUp=clamp((depth-p.x*dir+2)/8,0,1)*read*clamp((depth-21)/4,0,1);
  const lead=(late ? 0 : 3*drive)+4*catchUp;
  const ready=clamp((depth-21+7*read+5*drive+lead)/12,0,1);
  const buffer=.6+(1-read)*.85+Math.max(0,p.vx*dir)*(.25-.15*read);
  // A late runner attacks the cutback as the carrier enters the box,
  // keeping depth behind the leading run and respecting the offside line.
  const arrive=clamp((depth-34)/5,0,1)*read;
  const aim=late ? Math.min(41+3*arrive,depth+3+4*read+2*drive+arrive) : Math.min(46,depth+7+3*read+3*drive);
  // Once the carrier has broken the line, match their stride for a square
  // pass. Braking as if the ball were a static defender leaves the run behind.
  const trackingBall=line<=depth+1 && carrier.vx*dir>2 && depth>28;
  const margin=trackingBall ? .45+(1-read)*.6+Math.max(0,(p.vx-carrier.vx)*dir)*.22 : buffer;
  // Stay closer to the offside line when there is room behind it.
  // Only use that space when the carrier is driving towards the area.
  const entering=!late && !trackingBall && depth>29 && depth<36 && line>36 &&
    carrier.vx*dir>3 && p.x*dir<36 && p.vx*dir>2;
  const x=dir*Math.min(line-(entering ? Math.max(.75,margin-drive) : margin),aim);
  // Check inside the cutback lane, staying clear of the dribbler.
  const narrow=clamp((depth-27)/10,0,1)*read;
  const lane=side*((late?7-arrive:5)-1.65*narrow)+.32*carrier.z;
  // Bend the leading run towards the penalty spot when the carrier
  // occupies the opposite channel. Keep the return lane for the trailer.
  const diagonal=!late && side*carrier.z< -2 && side*p.z>6 && depth>28 && line>35 &&
    carrier.vx*dir>2 && p.vx*dir>2 && side*p.vz< -1 && p.x*dir>29 && !markers.some(q=>!q.sentOff &&
      Math.hypot(q.x+.5*q.vx-x,q.z+.5*q.vz-2*side)<2.5);
  const bend=diagonal ? clamp((line-32)/6,0,1)*read*1.8 : 0;
  const z=side*Math.max(side*lane-Math.min(bend,Math.max(0,side*lane-1.5)),side*carrier.z+3.2);
  // Finish the last stride into the area when the receiver checks
  // their run. Keep the same onside target and energy limits.
  const crossing=late && depth>36 && p.x*dir<36 && x*dir>36.5 && p.vx*dir>1;
  return {x,z,weight:ready,burst:ready>.48-.16*drive && p.energy.value>.3 &&
    (x-p.x)*dir>(trackingBall || crossing ? 1 : 3) && (carrier.vx*dir>1 || depth>31 || (depth>23 && catchUp>.45))};
}

/** A third runner trails two forwards. Approach the edge first, then
 * enter a free return lane behind the first wave as the carrier advances. */
export function secondWave(p:Player,carrier:Player,first:Player,second:Player,line:number,markers:Player[]) {
  const dir=carrier.attackSign;
  const read=awareness(p);
  const advance=carrier.x*dir;
  const cue=clamp((advance-30+clamp(carrier.vx*dir,0,7)*.42*read)/7,0,1);
  // A carrier who breaks the line can become the first wave. Match
  // the moving offside line without racing beyond a stationary defence.
  const front=Math.max(first.x*dir,second.x*dir,advance);
  const following=advance>36 && line<=advance+1 && carrier.vx*dir>2;
  const brake=following ? .7+.2*Math.max(0,(p.vx-carrier.vx)*dir) : 1+.18*Math.max(0,p.vx*dir);
  const depth=Math.min(34+cue*(4+2*read),Math.max(33,front-2),line-brake);
  const x=depth*dir;
  // Compare pockets on either side of the screen at the next touch.
  let best=-Infinity, z=0;
  for (const lane of [0,-3.8,3.8,-7,7]) {
    const t=clamp(p.distTo(x,lane)/7,.15,.6);
    let space=5;
    for (const q of markers) if (!q.sentOff && !q.isGK)
      space=Math.min(space,Math.hypot(x-q.x-t*q.vx,lane-q.z-t*q.vz));
    const gap=Math.min(...[first,second,carrier].map(q=>Math.hypot(x-q.x-t*q.vx,lane-q.z-t*q.vz)));
    const score=space*read-1.8*Math.max(0,4-gap)-.13*Math.abs(lane)-.16*Math.abs(lane-p.z);
    if (score>best) { best=score; z=lane; }
  }
  return {x,z,burst:(depth-p.x*dir)>2.5 && p.energy.value>.3 && (cue>.25 || depth-p.x*dir>6)};
}

/** Follow a through ball into a separate channel for a return pass.
 * Leave a holding player behind and keep the receiving lane free. */
export function followThroughBall(p:Player,carrier:Player,line:number,others:Player[]) {
  const follow=p.followPass, dir=carrier.attackSign, depth=carrier.x*dir;
  if (!follow?.through || depth<36 || Math.abs(carrier.z)>9 || p.x*dir<24 ||
      p.x*dir>=36 || p.energy.value<.32 || p.stumble) return;
  const x=dir*Math.min(40,depth-1.8,line-1);
  const side=Math.sign(follow.z-carrier.z || p.z || dir);
  const z=clamp(carrier.z+5*side,-8,8);
  if (Math.abs(z-carrier.z)<3 || others.some(q=>q!==p && q!==carrier && !q.sentOff &&
      Math.hypot(x-q.x-.4*q.vx,z-q.z-.4*q.vz)<3)) return;
  return {x,z,burst:(x-p.x)*dir>1.5};
}
