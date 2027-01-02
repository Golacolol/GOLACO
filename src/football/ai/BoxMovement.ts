import { passingLaneQuality } from "./PassingLane";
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
  const release=late ? clamp((advance-29+4*timing)/10,0,1) : clamp((advance-23)/12+cue*.24,0,1);
  // Check away from the near post until the winger is ready. The far
  // runner holds width a beat longer and the trailer arrives behind them.
  const byline=clamp((advance-40)/9,0,1);
  const facing=dir*Math.sin(p.facing);
  const commit=clamp((cue-.22)*1.4+.18*timing-.2*Math.max(0,-facing),0,1);
  const depth=late ? 33+release*(5+3*timing)-byline*.8 :
    lane==="near" ? 44.5+2.5*commit : lane==="far" ? 43+2.6*commit*release : 42-2.6*byline;
  const buffer=.42+clamp(p.vx*dir,0,8)*(.29-.2*timing)+(1-read)*.8;
  // As the winger approaches the byline, bring the late runner
  // closer to the penalty spot without crossing the offside line.
  const checkIn=late ? byline*timing*2.8 : 0;
  // Follow the winger into the area without catching the front pair.
  // Stage the run outside the area, then leave room for a stride into the pass.
  const follow=late && wing.vx*dir>3 && advance>=20 && Math.abs(wing.z)>=9;
  const x=dir*Math.min(line-buffer,depth+checkIn-(1-release)*(late?0:4)-(1-cue)*1.65,
    follow ? Math.max(32,advance-3) : HALF_LENGTH);
  let z=side*(late ? -1.1 : lane==="near" ? 1.7+2.4*commit :
    lane==="far" ? -7.3+2*commit*release : -.6+1.6*byline);
  // The trailer can check towards the ball or drift behind a screening midfielder.
  if (late && (release>.25 || follow) && markers.length) {
    const base=z;
    let best=-Infinity;
    for (const offset of [0, 3*side, -3*side]) {
      const laneZ=base+offset;
      let space=5;
      for(const q of markers) if (!q.sentOff && !q.isGK) {
        space=Math.min(space,Math.hypot(x-q.x-.4*q.vx,laneZ-q.z-.4*q.vz));
      }
      const laneQuality=follow ? passingLaneQuality(wing,x,laneZ,markers,.45) : 0;
      const value=space+3*laneQuality-.35*Math.abs(offset)-.1*Math.abs(laneZ-p.z);
      if (value>best) {
        best=value;
        z=base+offset*timing*(follow ? 1 : release);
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
  // A firm diagonal reaches the trailing player sooner than a floated
  // service. Leave the last stride for the receiver to open up to goal.
  const arriving=!cross && Math.abs(wing.z)>7 && Math.abs(p.z)<7 &&
    wing.x*wing.attackSign>=HALF_LENGTH-16.5 && (wing.x-p.x)*wing.attackSign>3;
  const time=flight ?? (arriving ? clamp(distance/18,.28,1.08)
    : cross ? clamp(.58+distance/37+(far ? .19 : 0),.87,1.62) : clamp(distance/16,.2,1.12));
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
  let x=p.x+check*shift(p.vx,p.desiredX-p.x);
  // Give a central trailer room to strike a pull-back in front of goal.
  // Shorten the lead by at most a stride, without passing behind the runner.
  if(cutback && Math.abs(p.z)<7 && (wing.x-p.x)*dir>=4 && p.vx*dir>0 &&
      (wing.x-p.desiredX)*dir>=2 && wing.x*dir>=HALF_LENGTH-16.5){
    x-=dir*clamp(3-(wing.x-x)*dir,0,1.2);
  }
  if(arriving && flight===undefined && p.vx*dir>1) {
    const gap=(wing.x-p.x)*dir;
    // A runner cannot stop dead. Allow for braking before asking them
    // to meet a ball behind the front line.
    const coast=p.vx*dir*.32*(1-Math.exp(-time/.32));
    const leadLimit=Math.max(coast,gap-3.5);
    x=p.x+dir*Math.min((x-p.x)*dir,leadLimit);
  }
  let z=p.z+check*shift(p.vz,p.desiredZ-p.z);
  // Meet a pull-back on the inside foot when the runner is checking
  // towards the middle. Limit the adjustment to a reachable stride.
  if(cutback && Math.abs(p.z)<7 && Math.abs(z)>4 && p.vz*z<=0 &&
      Math.abs(p.desiredZ)<Math.abs(p.z)) {
    z-=Math.sign(z)*Math.min(.85,time*1.2,Math.abs(z)-4)*check;
  }
  return {x:dir*Math.min(x*dir,HALF_LENGTH-(cross?3.2:4.2)),z,time};
}

/** Closest approach during flight, measured from the ball at release.
 * A covering defender can cross the lane before the runner reaches it. */
export function clearCutback(origin:{x:number;z:number},meet:{x:number;z:number;time:number},rivals:Player[]) {
  for(const q of rivals){
    if(q.sentOff || q.prone || q.getUpTimer) continue;
    const dx=meet.x-origin.x-q.vx*meet.time, dz=meet.z-origin.z-q.vz*meet.time;
    const x=q.x-origin.x, z=q.z-origin.z;
    const t=clamp((x*dx+z*dz)/(dx*dx+dz*dz || 1),0,1);
    if(Math.hypot(x-t*dx,z-t*dz)<(q.isGK ? 2.2 : 1.15+.7*t*meet.time)) return false;
  }
  return true;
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
  const breakRead=late ? 0 : drive*clamp((depth-13)/5,0,1)*clamp((25-depth)/5,0,1);
  const lead=(late ? 0 : 3*drive)+4*catchUp+7*breakRead;
  // Match the break immediately, staggering destinations rather than
  // delaying the second runner until the carrier is out of reach.
  const surge=clamp((carrier.vx*dir-2.5)/3,0,1)*clamp((depth-10)/5,0,1);
  const chase=clamp((depth-p.x*dir+3)/6,0,1);
  const ready=Math.max(clamp((depth-21+7*read+5*drive+lead)/12,0,1),
    surge*chase*(.65+.35*read));
  const buffer=.6+(1-read)*.85+Math.max(0,p.vx*dir)*(.25-.15*read);
  // A late runner attacks the cutback as the carrier enters the box,
  // keeping depth behind the leading run and respecting the offside line.
  const arrive=clamp((depth-34)/5,0,1)*read;
  const aim=late ? Math.min(41+3*arrive,depth+3+4*read+2*drive+arrive) : Math.min(46,depth+7+3*read+3*drive);
  // Once the carrier has broken the line, match their stride for a square
  // pass. Braking as if the ball were a static defender leaves the run behind.
  const trackingBall=line<=depth+1 && carrier.vx*dir>2 && depth>28;
  const margin=trackingBall ? .45+(1-read)*.6+Math.max(0,(p.vx-carrier.vx)*dir)*.22 : buffer;
  let x=dir*Math.min(line-margin,aim);
  // Check inside the cutback lane, staying clear of the dribbler.
  const narrow=clamp((depth-27)/10,0,1)*read;
  const lane=side*((late?7-arrive:5)-1.65*narrow)+.32*carrier.z;
  let z=side*Math.max(side*lane,side*carrier.z+3.2);
  // When the ball sets the offside line, offer the cutback a stride
  // behind it. Check either side of a screen without crossing lanes.
  if(trackingBall && markers.length && read>.35){
    let best=-Infinity, chosen=z, depthChange=0;
    // A wider run alone can leave the defender directly in the passing
    // lane. Also consider checking short, behind the defender.
    for(const [offset,back] of [[0,0],[-2.6,0],[2.6,0],[0,3],[-2,3]]){
      const test=z+side*offset, meet=x-dir*back;
      if((test-carrier.z)*side<3 || Math.abs(test)>14 || (back && (meet-p.x)*dir<-.5)) continue;
      let room=4;
      for(const q of markers) if(!q.sentOff && !q.isGK)
        room=Math.min(room,Math.hypot(meet-q.x-.32*q.vx,test-q.z-.32*q.vz));
      const score=passingLaneQuality(carrier,meet,test,markers,.32)+.25*room
        -.09*Math.abs(test-p.z)-.10*Math.abs(offset)-.12*back;
      if(score>best){ best=score; chosen=test; depthChange=back; }
    }
    z+=(chosen-z)*read;
    x-=dir*depthChange*read;
  }
  // On a direct break leave one square option instead of sending both
  // runners to the last defender. Scan the lane before the box entry.
  // If even the leading runner is behind the break, give them a
  // reachable passing lane before they try to get beyond the defence.
  const trailing=!trackingBall && (carrier.x-p.x)*dir>3 && Math.abs(p.z-carrier.z)>3;
  if((late || trailing) && depth>23 && depth<38 && carrier.vx*dir>2 && markers.length && p.x*dir>16){
    const blend=clamp((depth-23)/5,0,1)*clamp((38-depth)/2,0,1);
    const level=Math.min(line-margin,depth+Math.min(3,carrier.vx*dir*.48));
    let best=-Infinity, goalZ=z, goalDepth=level;
    // A retreating marker can screen every square pass. In that case
    // check a stride short of them instead of running into their cover.
    for(const back of [0,3]) for(const gap of [6,9,4]){
      // On a square run stay just ahead of the carrier if the line
      // permits it. Keep a moving runner out of a backwards turn.
      const meet=late ? Math.max(Math.min(level,depth+.5),level-back) : level-back;
      if(back && (meet>=level || meet<p.x*dir+1)) continue;
      const laneZ=carrier.z+side*gap;
      if(Math.abs(laneZ)>14) continue;
      let room=5;
      for(const m of markers) if(!m.sentOff && !m.isGK){
        room=Math.min(room,Math.hypot(meet*dir-m.x-.48*m.vx,laneZ-m.z-.48*m.vz));
      }
      const score=passingLaneQuality(carrier,meet*dir,laneZ,markers,.45)+.22*room-.12*back-
        .09*Math.abs(p.z-laneZ)-.045*Math.abs(gap-6);
      if(score>best){best=score;goalZ=laneZ;goalDepth=meet;}
    }
    x+=(goalDepth*dir-x)*blend;
    z+=(goalZ-z)*blend;
  }
  return {x,z,weight:ready,burst:ready>.48-.16*drive && p.energy.value>.3 &&
    (x-p.x)*dir>(trackingBall ? 1 : 3) && (carrier.vx*dir>1 || depth>31 || (depth>23 && catchUp>.45))};
}

/** Find a reachable second run once the carrier has entered the box.
 * Leave the centre forward and the holding players in their own lanes. */
export function secondWave(carrier:Player, options:Player[], team:Player[], rivals:Player[], line:number) {
  const dir=carrier.attackSign;
  const depth=carrier.x*dir;
  if(depth<HALF_LENGTH-16.5 || Math.abs(carrier.z)>20 || carrier.isGK) return;
  // Keep an established run. When a carrier has no central option,
  // let a nearby midfielder arrive just inside the box on the next touch.
  const normal=wavePocket(carrier,options,team,rivals,line,false);
  if(normal) return normal;
  if(team.some(q=>q!==carrier && !q.sentOff && !q.isGK &&
      Math.abs(q.z)<=7 && q.x*dir>=HALF_LENGTH-16.5)) {
    // A forward already near goal can leave room for one arriving
    // midfielder. Keep the first run clear and preserve a passing angle.
    const arriving=options.filter(q=>q.x*dir>=30 && q.x*dir<HALF_LENGTH-16.5 && q.vx*dir>2);
    return wavePocket(carrier,arriving,team,rivals,line,true);
  }
  return wavePocket(carrier,options,team,rivals,line,true);
}

function wavePocket(carrier:Player, options:Player[], team:Player[], rivals:Player[], line:number, trailing:boolean) {
  const dir=carrier.attackSign, depth=carrier.x*dir;
  const x=dir*Math.min(line-1,trailing ? Math.max(38,depth-3) : depth-2.6,40.5);
  if(x*dir<HALF_LENGTH-16 || team.some(q=>q!==carrier && !q.sentOff && !q.isGK &&
      Math.abs(q.z)<2 && q.x*dir>=HALF_LENGTH-16.5 && q.x*dir<=x*dir+1)) return;
  const side=Math.sign(carrier.z || carrier.vz || 1);
  let best=-Infinity, choice;
  const lanes=trailing && Math.abs(carrier.z)<7 ? [-5*side,5*side] : [-3*side,0,3*side];
  for(const q of options) {
    if(q===carrier || q.energy.value<.32 || q.giveAndGoTimer || q.stumble || q.x*dir>=x*dir ||
        q.x*dir<25 || q.vx*dir< -1) continue;
    const read=awareness(q);
    for(const z of lanes) {
      const distance=q.distTo(x,z);
      // A quick finish needs a runner already travelling into the lane.
      // Project one second of progress and leave room for a final stride.
      if(trailing) {
        const closing=((x-q.x)*q.vx+(z-q.z)*q.vz)/Math.max(.1,distance);
        if(distance>4+read+clamp(closing,0,7)) continue;
      }
      if(distance>(trailing ? 13 : 10)+4*read || carrier.distTo(x,z)<4 ||
          team.some(p=>p!==q && p!==carrier && !p.sentOff && p.distTo(x,z)<3.4)) continue;
      let space=5;
      for(const o of rivals) if(!o.sentOff)
        space=Math.min(space,Math.hypot(x-o.x-o.vx*.45,z-o.z-o.vz*.45));
      if(space<1.8) continue;
      // A defender can screen a free pocket while recovering towards goal.
      // Keep the run available for a lofted delivery if every lane is covered.
      const lane=passingLaneQuality(carrier,x,z,rivals,.45);
      const score=space+read-.25*distance-.12*Math.abs(z)-(1-lane)*1.5*read;
      if(score>best) { best=score; choice={runner:q,x,z}; }
    }
  }
  return choice;
}

/** Stay available for the pull-back when the original run ends and
 * formation duties would immediately take the runner out of the box. */
export function holdBoxSupport(p:Player, carrier:Player, line:number, team:Player[], rivals:Player[]) {
  const dir=carrier.attackSign, edge=HALF_LENGTH-16.5;
  if(p===carrier || p.giveAndGoTimer || p.stumble || p.energy.value<.25 ||
      carrier.x*dir<edge || Math.abs(carrier.z)>20 || p.x*dir<edge || Math.abs(p.z)>9) return;
  const depth=Math.min(line-1,clamp(p.x*dir,edge+1.8,42));
  if(depth<edge+.6) return;
  const x=depth*dir;
  const side=Math.sign(p.z-carrier.z) || 1;
  const z=clamp(Math.abs(p.z-carrier.z)<4 ? carrier.z+side*4.5 : p.z,-6,6);
  if(carrier.distTo(x,z)<4 || team.some(q=>q!==p && q!==carrier && !q.sentOff && q.distTo(x,z)<3) ||
      rivals.some(q=>!q.sentOff && q.distTo(x,z)<1.6)) return;
  return {x,z};
}

/** Give one runner a ground passing lane before the carrier reaches the
 * area. Stay level on a central break and check behind a wide delivery. */
export function boxOutlet(carrier:Player, options:Player[], team:Player[], rivals:Player[], line:number) {
  const dir=carrier.attackSign, depth=carrier.x*dir, width=Math.abs(carrier.z);
  if(width>20 || carrier.isGK || carrier.vx*dir<2) return;
  const wide=width>=7;
  const lead=clamp(carrier.vx*dir*.48,0,3.5);
  const level=Math.min(line-.8,depth+lead-(wide ? 2.4 : 1),wide ? 41 : 45);
  let best=-Infinity, choice;
  for(const p of options){
    const behind=depth-p.x*dir;
    if(p===carrier || behind>14 || behind< -3 || p.energy.value<.28 || p.stumble ||
      p.giveAndGoTimer || p.x*dir>line || p.vx*dir< -1 || p.distTo(carrier.x,carrier.z)>20) continue;
    // A stationary player already showing for a pass can hold position.
    if(p.vx*dir<1 && behind>=-1 && behind<4 && Math.abs(p.z-carrier.z)>3 &&
        Math.abs(p.z)<13 && passingLaneQuality(carrier,p.x,p.z,rivals,.4)>.65 &&
        !rivals.some(q=>!q.sentOff && q.distTo(p.x,p.z)<2)) continue;
    const side=Math.sign(p.z-carrier.z || p.anchorZ || dir);
    const flank=Math.sign(carrier.z);
    const lanes=wide ? [0,3*flank,-3*flank,5*flank] :
      [carrier.z+side*6,carrier.z+side*9,carrier.z+side*4];
    // A runner already close enough to receive can escape the screen
    // with one or two lateral strides. Keep the route on their side of
    // the dribbler and leave the established post runs alone.
    const close=depth>=30 && behind>=0 && behind<8 && Math.abs(p.z-carrier.z)>3;
    const screened=close && (passingLaneQuality(carrier,p.x,p.z,rivals,.35)<.5 ||
      rivals.some(q=>!q.sentOff && q.distTo(p.x,p.z)<2));
    if(screened) lanes.push(p.z+side*2,p.z-side*2);
    for(const z of lanes) for(const back of [0,2.8]){
      const x=(level-back)*dir;
      const gap=carrier.distTo(x,z);
      if(Math.abs(z)>13 || Math.abs(z-carrier.z)<3.5 || gap>16 ||
          (back && (x-p.x)*dir< -1) || team.some(q=>q!==p && q!==carrier && !q.sentOff &&
            q.distTo(x,z)<3)) continue;
      const lane=passingLaneQuality(carrier,x,z,rivals,.5);
      if(lane<.38) continue;
      let room=5;
      for(const q of rivals) if(!q.sentOff)
        room=Math.min(room,Math.hypot(x-q.x-.4*q.vx,z-q.z-.4*q.vz));
      if(room<1.8) continue;
      const travel=Math.hypot(x-p.x-.35*p.vx,z-p.z-.35*p.vz);
      // When screened, prefer a channel available now over a longer
      // sprint to a nominally better position across the area.
      const step=screened && Math.abs(z-p.z)<=2.1 ? .45 : 0;
      const score=step+1.6*lane+.22*room+.5*awareness(p)-.22*travel-.09*back-.06*Math.abs(z);
      if(score>best){best=score;choice={runner:p,x,z};}
    }
  }
  return choice;
}

/** Keep one return pass open while the nearest attacker collects a wide save. */
export function reboundOutlet(from:{player:Player;x:number;z:number}, options:Player[], team:Player[], opponents:Player[]) {
  const dir=from.player.attackSign, flank=Math.sign(from.z);
  let best:{player:Player;x:number;z:number}|undefined;
  let bestCost=Infinity;
  for (const player of options) {
    // Include holding a good position so a free player doesn't run out of it.
    for (const [back,inside] of [
      [(from.x-player.x)*dir,(from.z-player.z)*flank],
      [.9,5], [.9,8], [3,3.5], [3,7], [5.5,4], [5.5,8],
    ] as const) {
      if (back<.6 || back>6 || inside<3 || inside>9) continue;
      const x=from.x-dir*back, z=from.z-flank*inside;
      if (x*dir<34 || Math.abs(z)>Math.abs(from.z)-2) continue;
      const distance=player.distTo(x,z);
      if (distance>8 || team.some(q=>q!==player && q!==from.player && !q.sentOff && q.distTo(x,z)<2)) continue;
      const lane=passingLaneQuality(from,x,z,opponents,.4);
      if (lane<.32) continue;
      let space=3;
      for (const q of opponents) {
        if (!q.sentOff) space=Math.min(space,q.distTo(x,z),q.distTo(x-.3*q.vx,z-.3*q.vz));
      }
      if (space<1.8) continue;
      const momentum=((x-player.x)*player.vx+(z-player.z)*player.vz)/Math.max(1,distance);
      const cost=distance-.2*momentum+.35*Math.abs(z)+5*(1-lane)-space;
      if (cost<bestCost) { bestCost=cost; best={player,x,z}; }
    }
  }
  return best;
}
