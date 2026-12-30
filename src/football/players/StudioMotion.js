import {skillPhase,exitProgress,exitDrive} from './SkillMove'
import {gloveExtension} from './KeeperFootwork'
import {Group as Ce, MathUtils as fr, CylinderGeometry as En, Float32BufferAttribute as ae,
  CatmullRomCurve3 as hs, Vector3 as z} from 'three'
const ze=(parent,name)=>parent.getObjectByName(name)
function ri(i,t=32,e){let n=new hs(i.map(([h,u,d])=>new z(u,h,d))),r=(i.length-1)*2,s=new En(1,1,1,t,r,!0),{position:o,uv:a}=s.attributes,l=new z;for(let h=0;h<=r;h++){let u=1-h/r,{x:d,y:p,z:m}=n.getPoint(u),x=u*(i.length-1),g=Math.min(i.length-2,Math.floor(x)),f=fr.lerp(i[g][3]??0,i[g+1][3]??0,x-g);for(let E=0;E<=t;E++){let b=E*2*Math.PI/t;l.set(d*Math.sin(b),p,f+m*Math.cos(b)),e?.(l,b);let M=h*(t+1)+E;o.setXYZ(M,l.x/1e3,l.y/1e3,l.z/1e3),a.setY(M,(p-i[0][0])/(i[i.length-1][0]-i[0][0]))}}s.computeVertexNormals();let c=s.attributes.normal;for(let h=0;h<o.count;h+=t+1){l.fromBufferAttribute(c,h).add(new z().fromBufferAttribute(c,h+t)).normalize();for(let u of[h,h+t])c.setXYZ(u,l.x,l.y,l.z)}return s}function ce(i,t){return Math.exp(-((i/t)**2))}function Qg(){return ri([[-118,1,2,61],[-114,26,25,56],[-105,46,53,35],[-95,58,64,26],[-80,66,75,16],[-71,69,81,12],[-64,70,84,11],[-56,72,88,7],[-48,75,92,4],[-39,78,94,3],[-30,81,97,1],[-20,83,99],[-10,83,99],[0,82,99],[10,82,100],[19,83,101],[39,83,100,-1],[67,81,93,-4],[89,73,81,-6],[107,56,63,-7],[120,32,36,-7],[125,1,1,-7]],40,t=>{if(t.z<20)return;let e=Math.abs(t.x),n=t.y;t.z+=13*ce(e,10)*ce(n+19,29)+20*ce(e,11)*ce(n+35,9)+10*ce(e-11,6)*ce(n+40,6)-5*ce(e-32,17)*ce(n,10)+5*ce(e-32,22)*ce(n-13,7)+5*ce(e-48,20)*ce(n+24,16)+5*ce(e,23)*ce(n+102,12)+4*ce(e,21)*ce(n+65,10)})}
// The crew neck drops at the sternum and stays high behind the neck.
function neckline(p,a) {
  p.y-=Math.max(0,Math.cos(a))**2*45*fr.smoothstep(p.y,465,575);
}

function cloth(p,a) {
  const x=Math.abs(p.x), y=p.y, front=Math.max(0,Math.cos(a));
  const ripple=3*ce(y-98,65)*Math.sin(.095*y+4*Math.sin(3*a))+
    1.8*Math.sin(11*a+.011*y)*ce(y-190,170)+
    2.4*Math.sin(y*.104+x*.056)*ce(x-158,34)*ce(y-328,72);
  p.x+=Math.sin(a)*ripple;
  // Flatten the front across the ribs, with a subtle dip at the sternum.
  p.z+=Math.cos(a)*ripple+front*(13*ce(x-101,69)*ce(y-405,68)
    -4*ce(x,25)*ce(y-409,55)+4*ce(x-75,61)*ce(y-485+x*.18,15));
  neckline(p,a);
}

function relaxedHand(glove) {
  // Left/right are mirrored at the wrist. Fingertips curl towards the thigh.
  const palm=ri([[-96,4,18],[-89,16,35],[-77,19,42],[-58,21,43],
    [-34,22,38],[-12,21,30],[9,23,29],[28,22,26],[39,12,15],[43,.1,.1]],20,(p)=>{
    p.x-=5*ce(p.y+65,31)*ce(p.z,24);
  });
  const pieces=[palm];
  for(let finger=0;finger<4;finger++){
    const length=[56,72,79,73][finger];
    const radius=[8.3,9,9.6,9.2][finger];
    const start=[-73,-79,-81,-78][finger];
    const z=(finger-1.5)*20;
    const curl=[1.25,1.09,.95,.73][finger];
    pieces.push(ri([[-100,1,1],[-96,6,6],[-86,7,7],[-71,7.7,7.8],
      [-60,7.4,7.4],[-43,8.4,8.2],[-30,8.1,8.1],[0,10,9.6],[13,8,8]],12,p=>{
      const t=-p.y/100, angle=t*curl;
      p.x=p.x*radius/9+5-(1-Math.cos(angle))*length/curl;
      p.y=start-Math.sin(angle)*length/curl;
      p.z=p.z*radius/9+z*(1+.09*t);
    }));
  }
  pieces.push(ri([[-96,1,1],[-93,8,8],[-83,10,10],[-65,11,11],
    [-48,14,14],[-30,16,17],[-11,9,9]],14,p=>{
      const t=-p.y/96;
      p.z+=12+40*Math.sin(t*1.53);
      p.x-=6+19*t*t;
    }));

  // Merge all digits into a single indexed mesh per hand.
  const position=[], normal=[], uv=[], indices=[]
  for(const piece of pieces){
    const start=position.length/3
    for(const i of piece.index.array) indices.push(start+i)
    position.push(...piece.attributes.position.array)
    normal.push(...piece.attributes.normal.array)
    uv.push(...piece.attributes.uv.array)
    piece.dispose()
  }
  const geometry=new En().setIndex(indices)
  geometry.setAttribute('position',new ae(position,3))
  geometry.setAttribute('normal',new ae(normal,3))
  geometry.setAttribute('uv',new ae(uv,2))
  return glove ? geometry.scale(1.23,1.10,1.18) : geometry
}
function studioShapes(){
  return {
    hand:relaxedHand(false),glove:relaxedHand(true),
    jersey:ri([[17,164,108],[32,179,117],[54,181,120],[84,172,116],
      [125,164,111],[184,163,107],[239,171,110],[307,187,113],
      [362,207,118,3],[404,219,121,3],[448,225,116,2],[481,226,110],
      [505,219,102],[521,195,94],[540,151,84],[557,113,78],[570,83,72],[576,70,66]],32,cloth),
    collar:ri([[562,102,80],[567,98,79],[575,82,73],[580,71,67],[579,63,60]],48,neckline),
    neck:ri([[-108,81,64],[-83,83,67],[-59,80,65],[-39,68,60],[-17,58,53],
      [7,54,50],[39,55,53],[64,59,57]],40,(p,a)=>{
        p.z+=3*ce(Math.abs(p.x)-32-p.y*.27,7)*Math.max(0,Math.cos(a));
      }),
    sleeve:ri([[-202,63,68],[-180,68,71],[-157,67,72],[-123,71,77],
      [-84,76,83],[-40,80,90],[-8,80,88],[16,73,79],[34,60,66],[47,38,46],[52,1,1]],32,
      (p,a)=>{p.z+=2*Math.sin(p.y*.14+4*a)*ce(p.y+144,44);}),
    cuff:ri([[-206,65,70],[-203,67,71],[-190,68,72],[-186,68,72]],32),

  }
}
function tailorArm(arm,fore,shapes){
  const side=Math.sign(arm.position.x)
  arm.position.set(side*.198,.469,-.006)
  ze(arm,'sleeve').geometry=shapes.sleeve
  ze(arm,'cuff').geometry=shapes.cuff
  const glove=fore.getObjectByName('glove')
  const hand=glove || ze(fore,'hand')
  hand.geometry=glove ? shapes.glove : shapes.hand
  hand.position.set(0,-.265,0)
  hand.rotation.set(-.04,side*.28,-side*.075)
}
// Pivot around the ankle. The original boot is modelled in shin coordinates.
function ankle(calf){
  let pivot=calf.getObjectByName('ankle')
  if(pivot) return pivot
  pivot=new Ce()
  pivot.name='ankle'
  pivot.position.y=-.38
  calf.add(pivot)
  for(const name of ['boot','sole','laces']){
    const part=ze(calf,name)
    part.position.y+=.38
    pivot.add(part)
  }
  return pivot
}
// During double support the landing heel and trailing toe share the load.
// Keep the boot pivot travelling with the ground as the ankle rolls over it.
const walkPeriod=1.08
const walkingPath=[
  // phase, forward, height, pitch, then derivatives per cycle
  [0,.282,.093,-.20,-1.30,0,0],
  [.085,.297-1.30*.085,.082,0,-1.30,0,0],
  [.405,.297-1.30*.405,.082,0,-1.30,0,0],
  [.50,-.327,.126,.26,-.79,.78,4.8],
  [.60,-.385,.179,.67,-.30,.43,2.4],
  [.65,-.37,.202,.72,1.04,.23,-.92],
  [.74,-.18,.175,.39,2.85,-.51,-5.1],
  [.825,.078,.134,.025,2.96,-.14,-2.9],
  [.92,.307,.128,-.19,1.16,-.41,-.85],
  [1,.282,.093,-.20,-1.30,0,0]
]
function walkPose(r,clock,lower,amount,step){
  const cycle=clock/walkPeriod%1, phase=cycle*2*Math.PI
  const shift=Math.sin(phase-.14), rise=-Math.cos(2*phase-.36)
  r.bodyRoot.position.x=.031*shift*step
  r.bodyRoot.position.y=-.016+step*(-.020+.023*rise)-lower
  r.torso.rotation.set(.069-.012*rise,(.026+.052*amount)*Math.cos(phase-.12),-.026*shift)
  r.head.rotation.set(-.054+.009*rise,-.78*r.torso.rotation.y,.021*shift)
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const t=(cycle+(sign<0?.5:0))%1
    const leg=r[side+'Leg'], calf=r[side+'Calf']
    placeLeg(walkingPath,t,leg,calf,.89+r.bodyRoot.position.y,0,0,step)
    // Offset the lateral pelvis movement without dragging the planted boot.
    // The hip uses XYZ rotations, including the player's existing toe-out.
    const yaw=leg.rotation.y, knee=calf.rotation.x
    const lateral=-sign*.018-r.bodyRoot.position.x+.38*Math.sin(knee)*Math.sin(yaw)
    leg.rotation.z=Math.asin(lateral/((.43+.38*Math.cos(knee))*Math.cos(yaw)))
    ankle(calf).rotation.z=-leg.rotation.z
    // The elbows soften as the arms come forward, a little behind the legs.
    const swing=sign*Math.cos(phase-.19)
    r[side+'Arm'].rotation.set(.11-.026*amount+.235*amount*swing,-sign*.045*amount,.153*sign)
    r[side+'Fore'].rotation.x=-.2-.11*amount+.064*amount*sign*Math.cos(phase-.44)
  }
}
// Phase, ankle forward and up (m), pitch (rad), then derivatives per cycle.
// Constant support velocity, toe roll, heel recovery and pre-landing sweep.
const runPeriod=.646
const runningPath=[
  [0,.176,.082,-.025,-1.94,0,1],
  [.055,.0693,.082,0,-1.94,0,0],
  [.19,-.1926,.082,0,-1.94,0,0],
  [.26,-.328,.126,.255,-1.89,1.19,6],
  [.33,-.448,.218,.75,-1.63,1.75,6],
  [.445,-.579,.444,1.09,0,1.71,0],
  [.56,-.46,.548,.92,1.97,0,-2.8],
  [.695,-.108,.42,.42,2.94,-1.54,-4.3],
  [.81,.204,.224,.015,2.11,-1.54,-2.2],
  [.9,.298,.139,-.13,0,-.72,0],
  [1,.176,.082,-.025,-1.94,0,1]
]
function placeLeg(path,t,leg,calf,hipHeight,reach=0,lift=0,step=1){
  let i=1
  while(path[i][0]<t) i++
  const a=path[i-1],b=path[i],span=b[0]-a[0],u=(t-a[0])/span
  function sample(k){
    return a[k]+(b[k]-a[k])*u*u*(3-2*u)+span*u*(1-u)*((1-u)*a[k+3]-u*b[k+3])
  }
  solveLeg(leg,calf,step*sample(1)+reach,hipHeight-fr.lerp(.082,sample(2),step)-lift,step*sample(3))
}
function solveLeg(leg,calf,forward,down,pitch){
  const knee=Math.acos(fr.clamp((down*down+forward*forward-.43**2-.38**2)/(2*.43*.38),-1,1))
  const thigh=-Math.atan2(forward,down)-Math.atan2(.38*Math.sin(knee),.43+.38*Math.cos(knee))
  leg.rotation.x=thigh
  calf.rotation.x=knee
  ankle(calf).rotation.x=pitch-thigh-knee
}
function runPose(r,clock,travel,lower,style){
  const cycle=clock/runPeriod%1, phase=2*Math.PI*cycle
  const load=Math.cos(2*(phase-.85)), shift=Math.cos(phase-.85)
  r.bodyRoot.position.y=-.052-.031*load-lower
  r.bodyRoot.position.x=.019*shift
  r.torso.rotation.set(.201+.024*load,-.178*style.shoulderTurn*Math.cos(phase+.65),.038*shift)
  r.head.rotation.set(-.168-.018*load,-.83*r.torso.rotation.y,-.032*shift)
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const leg=r[side+'Leg'],calf=r[side+'Calf']
    const t=(cycle+(sign<0?.5:0))%1
    // The authored foot travels 1.94 m per cycle in stance. At sprint
    // speed shorten ground contact and sweep back faster under the hips.
    // Map the ground stroke to distance travelled. Rejoin the original
    // recovery with a positive slope throughout, including at top speed.
    const sweep=fr.clamp(travel/1.94,1,2.6)
    const end=.205/sweep
    const support=t<end ? t*sweep : t<.445
      ? t+(.205-end)*(1-fr.smoothstep(t,end,.445)) : t
    // Shape only the airborne arc. Fade out before the boot approaches
    // ball contact at .91, preserving the authored landing and ankle pitch.
    const recovery=fr.smoothstep(support,.29,.54)*(1-fr.smoothstep(support,.54,.78))
    const reach=fr.smoothstep(support,.54,.74)*(1-fr.smoothstep(support,.74,.9))
    placeLeg(runningPath,support,leg,calf,.89+r.bodyRoot.position.y,
      style.swingReach*(reach-.45*recovery),style.recoveryLift*recovery)
    const swing=sign*Math.cos(phase+.65)
    r[side+'Arm'].rotation.set(.135+.849*swing,-sign*.16*Math.max(0,-swing),.19*sign)
    r[side+'Fore'].rotation.x=-1.43+.26*sign*Math.cos(phase+.32)
  }
}

// Normalised action phases are shared by the match timers and the Studio.
const actionLengths={Header:1.65,'Throw-in':2.05,Save:2.65,Catch:2.2}
const easePhase=(t,a,b)=>fr.smoothstep(t,a,b)
function footballAction(r,name,t,side=1,gather=0,height=1.05,upperOnly=false,gloves){
  const header=name==='Header', throwing=name==='Throw-in', save=name==='Save'
  const load=1-easePhase(t,.02,.24)
  const snap=header ? gather : easePhase(t,.29,.49)*(1-easePhase(t,.53,.89))
  const land=easePhase(t,.72,.96)
  const swing=throwing ? Math.min(0,t) : 0
  const release=easePhase(t,0,.36), recover=easePhase(t,.33,1)
  const extend=easePhase(t,.03,.44)*(1-easePhase(t,.62,.96))
  const high=easePhase(height,.2,2.15)
  const catchBall=easePhase(t,.28,.66)
  const lean=header?-.17+.32*load+.45*snap+.24*land:
    throwing?.055+.24*swing+.37*release-.4*recover:save?.19-.14*extend:.19-.12*catchBall
  r.torso.rotation.set(lean,0,0)
  r.head.rotation.set(header?-.15+.4*snap:-.73*lean,0,0)
  for(const limb of ['left','right']){
    const s=limb==='left'?-1:1
    const arm=r[limb+'Arm'],fore=r[limb+'Fore'],leg=r[limb+'Leg'],calf=r[limb+'Calf']
    let upper,elbow,spread,hip,knee
    if(header){
      const spring=Math.sin(Math.PI*t)
      upper=-.35-.92*spring+.73*snap
      elbow=-.49-.34*spring
      spread=.21+.91*spring
      // Keep the base symmetric. The actual take-off selects the driving leg.
      knee=.34+spring*.61
      hip=-.17-spring*.29
    }else if(throwing){
      // Both elbows unfold over the crown, then the shoulders follow
      // through as the weight rolls onto the front foot.
      const drive=release-recover
      upper=-2.38+.36*swing+1.12*release+1.14*recover
      elbow=-.36+.62*swing+.23*release-.2*recover
      spread=-.146+.20*drive+.28*recover
      knee=.2-(.22+.09*s)*swing+(.2-.13*s)*drive-.1*recover
      hip=-knee*.47+s*.12*(1-recover)
      r.bodyRoot.position.y=.055*swing-.043*drive
      r.bodyRoot.position.z=.064*swing+.085*drive
    }else if(save){
      // Lower glove sweeps the grass. The upper arm reaches over on high shots.
      const lower=s*side<0
      const lead=lower?1-high:high
      const reach=(gloves??extend)*(1-gather)
      upper=-.48-(1.2+.68*high+.55*lead)*reach-.31*land+.55*gather
      elbow=-.87+(.28+.47*lead)*reach-.88*gather
      spread=.29-(.24+.22*lead)*reach-.45*gather
      knee=.57-.31*extend+.18*s*side*extend+.27*land
      hip=-.27+.39*s*side*extend-.16*land
    }else{
      upper=-.36+.49*catchBall-(.12+1.26*high)*extend
      elbow=-.72-1.03*catchBall+.25*extend
      spread=.35-.51*easePhase(t,.04,.32)
      knee=.64-.24*catchBall+.36*(1-high)*extend
      hip=-knee*.49
    }
    arm.rotation.set(upper,0,s*spread)
    fore.rotation.set(elbow,0,0)
    if(upperOnly) continue
    leg.rotation.x=hip
    calf.rotation.x=knee
    ankle(calf).rotation.set(-hip-knee,0,0)
  }
}
// Blend from the current stride into a loaded support leg. At release the
// swinging boot is already ahead of the hip, in time with the ball impulse.
function strikePose(p,r,kind,effort,progress,loading){
  const right=p.kickSwingRight
  const weak=p.preferredFoot && (p.preferredFoot==='R')!==right ? 1 : 0
  const {drive,delivery,placement}=p.technique
  // A compact weak-side swing uses a deeper plant and an extended balancing arm.
  const style=kind==='shot'?drive:delivery
  const setup=loading ? null : p.strikeSetup
  const strain=setup?.strain??0
  const prep=loading ? p.kickPreparation : null
  const turn=setup?.turn??prep?.turn??0
  const placed=setup?.placed
  const cross=setup?.crossStyle
  const wrapAcross=cross==='whipped' ? 1.35 : cross==='driven' ? .4 : cross==='clipped' ? .55 : 1
  const sweep=setup?.finesse ? .78 : setup?.service==='cross' ? wrapAcross*(1-strain*.45) : 0
  const square=setup?.service==='cutback'
  const signature=setup?.signature??(kind==='shot'?p.technique.windup:kind==='pass'?-p.technique.exchange:delivery)
  const freedom=setup?.freedom??1
  const wrap=setup?.sweep??0
  const arc=(1+.18*style-.13*weak+(loading?.12*signature:0))*(placed?.76:1)*(1-.16*strain)*(setup?.backlift??1)
  const transfer=prep?.load??0
  const open=setup?.finesse ? .82 : square ? .98 : placed?.62:kind==='shot'?.09+.055*placement:kind==='loft'?.39-.09*delivery:.88-.11*delivery
  const pass=kind==='pass', loft=kind==='loft', side=right?1:-1
  const t=progress
  const weight=loading ? fr.smoothstep(effort,0,.38) : 1-fr.smoothstep(t,.48,1)
  // Vary the speed of the swing after impact without shifting contact.
  const peak=setup?.firstTime ? .25 : .34+.052*signature-.035*(1-freedom)
  const follow=loading ? 0 : fr.smoothstep(t,0,peak)*(1-fr.smoothstep(t,.44,.96))
  const wind=loading ? effort*(prep ? .64+.36*transfer : 1) : 0
  const mix=(a,b)=>fr.lerp(a,b,weight)
  // A reaction finish redirects pace with a short swing and a braced chest.
  const snap=kind==='shot' && setup?.firstTime ? 1-strain*.55 : 0
  const push=(cross==='driven' ? .37 : cross==='clipped' ? .29 : pass ? .19 : loft ? .49 : .68)*(.45+.55*effort)*arc*(1-.26*snap)
  const lean=(cross==='driven' ? .24 : cross==='whipped' ? .11 : cross==='floated' ? -.15 : square ? .19 : loft?-.07:pass?.10:.14+.12*effort)+.035*style+.045*signature*effort-.025*weak+.07*transfer-.09*strain
  const twist=turn*(.18+.25*follow)+side*((pass?.21:.38)*wind*arc-(.08+push*.55+.13*sweep+.16*wrap)*follow+.055*weak)
  r.torso.rotation.x=mix(r.torso.rotation.x,lean+.12*snap*follow)
  r.torso.rotation.y=mix(r.torso.rotation.y,twist)
  r.torso.rotation.z=mix(r.torso.rotation.z,side*(.09+.06*effort+.09*(1-freedom)+.045*wrap*follow))
  r.head.rotation.x=mix(r.head.rotation.x,.12-lean-.17*follow)
  r.head.rotation.y=mix(r.head.rotation.y,turn*.45-.8*twist)
  r.bodyRoot.position.x=mix(r.bodyRoot.position.x,-side*(.038+.022*effort+.012*weak+.029*transfer))
  const knee=.35+.18*effort-.18*follow+.07*weak+.035*style+.14*transfer+.16*strain
  // Keep the support sole level as the knee flexes.
  r.bodyRoot.position.y=mix(r.bodyRoot.position.y,.81*(Math.cos(knee*.5)-1))
  for(const name of ['left','right']){
    const sign=name==='right'?1:-1, swing=sign===side
    const leg=r[name+'Leg'],calf=r[name+'Calf'],foot=ankle(calf)
    const bend=swing?.24+(pass?.42:1.05)*wind*arc+.24*follow:knee
    const extension=setup ? fr.clamp((setup.forward-.45)*.55,-.19,.23)*(1-follow) : 0
    const pitch=swing?(loading?.48*wind*arc:-.48-extension-push*follow):-bend*.47
    leg.rotation.x=mix(leg.rotation.x,pitch)
    calf.rotation.x=mix(calf.rotation.x,bend)
    const reach=setup ? fr.clamp((setup.across-sign*.15)*1.2,-.34,.34)*(1-follow) : 0
    leg.rotation.z=mix(leg.rotation.z,swing?sign*(.11*wind-(.08+.16*sweep+.12*wrap)*follow)+reach+turn*.24*follow:-sign*.064)
    foot.rotation.x=mix(foot.rotation.x,swing?(pass?.08:loft?-.12:.31)-.57*wind:-pitch-bend)
    foot.rotation.y=mix(foot.rotation.y,swing?sign*(open+.16*wrap-.095*signature*freedom)+turn*.16*(1-follow)
      :-sign*(.055+.045*weak)+turn*.32*(1-follow))
    foot.rotation.z=mix(foot.rotation.z,-leg.rotation.z)
    const arm=r[name+'Arm']
    arm.rotation.x=mix(arm.rotation.x,(swing?1:-1)*(.58*follow-.42*wind))
    arm.rotation.z=mix(arm.rotation.z,sign*(.23+(swing?.22:.54+.15*weak)*effort+.23*strain+(swing ? 0 : .28*sweep*follow+.17*(1-freedom)+.12*wrap)))
    r[name+'Fore'].rotation.x=mix(r[name+'Fore'].rotation.x,-.47-.21*effort)
  }
}

// Reuse scratch transforms during the jog transition for all 22 players.
const transitions=new WeakMap()
function gaitScratch(r){
  let cache=transitions.get(r)
  if(!cache){
    const nodes=[r.torso,r.head,r.leftArm,r.rightArm,r.leftFore,r.rightFore,r.leftLeg,r.rightLeg,
      r.leftCalf,r.rightCalf,ankle(r.leftCalf),ankle(r.rightCalf)]
    cache={nodes,walk:nodes.map(n=>n.quaternion.clone()),shift:r.bodyRoot.position.clone()}
    transitions.set(r,cache)
  }
  return cache
}
// Meet the simulated touch with the boot, then release the leg back into
// the gait. Never reposition the ball or stretch the shin to reach it.
export function plantBalanceStep(p,r){
  if(p.balanceStep?.load>0) plantPose(p,r,p.balanceStep,true)
}
// Cache the unplanted gait at simulation frequency. Each display frame
// starts from these samples so a partial foot lock never compounds.
const gaitFrames=new WeakMap()
function gaitFrame(){
  return {angles:new Float64Array(10),x:0,y:0,step:null,load:0}
}
function sampleGait(p,r,step){
  let frames=gaitFrames.get(r)
  if(!frames){
    frames={previous:gaitFrame(),current:gaitFrame(),active:false}
    gaitFrames.set(r,frames)
  }
  const f=frames.previous
  frames.previous=frames.current
  frames.current=f
  frames.interpolate=frames.continuous && Math.hypot(p.x-frames.x,p.z-frames.z)<1.5
  frames.active=true
  frames.x=p.x
  frames.z=p.z
  f.x=r.bodyRoot.position.x
  f.y=r.bodyRoot.position.y
  f.step=step
  f.load=step?.load??0
  let i=0
  for(const side of ['left','right']){
    const leg=r[side+'Leg'],calf=r[side+'Calf'],foot=ankle(calf)
    f.angles[i++]=leg.rotation.x
    f.angles[i++]=leg.rotation.z
    f.angles[i++]=calf.rotation.x
    f.angles[i++]=foot.rotation.x
    f.angles[i++]=foot.rotation.z
  }
}
export function renderSupport(p,r,alpha=1){
  const step=challengeFeet.get(r)
  if(step && (step.poke?p.pokeTimer && !p.blockRecoil:p.slideRecoverTimer) && !p.sliding &&
      !p.prone && !p.celebrating && !p.getUpTimer && !p.foulReaction){
    // Rebuild from the unsolved pose even when two renders share one tick.
    const side=step.foot>0?'right':'left'
    const leg=r[side+'Leg'],calf=r[side+'Calf'],boot=ankle(calf)
    leg.rotation.x=step.hip
    leg.rotation.z=step.roll
    calf.rotation.x=step.knee
    boot.rotation.x=step.pitch
    boot.rotation.z=step.bank
    plantPose(p,r,step,true,true)
    return
  }
  const frames=gaitFrames.get(r)
  if(!frames?.active || p.prone || p.foulReaction) return
  const b=frames.current,a=frames.interpolate ? frames.previous : b
  r.bodyRoot.position.x=fr.lerp(a.x,b.x,alpha)
  r.bodyRoot.position.y=fr.lerp(a.y,b.y,alpha)
  let i=0
  for(const side of ['left','right']){
    const leg=r[side+'Leg'],calf=r[side+'Calf'],foot=ankle(calf)
    leg.rotation.x=fr.lerp(a.angles[i],b.angles[i],alpha); i++
    leg.rotation.z=fr.lerp(a.angles[i],b.angles[i],alpha); i++
    calf.rotation.x=fr.lerp(a.angles[i],b.angles[i],alpha); i++
    foot.rotation.x=fr.lerp(a.angles[i],b.angles[i],alpha); i++
    foot.rotation.z=fr.lerp(a.angles[i],b.angles[i],alpha); i++
  }
  if(a.step && a.step!==b.step && alpha<1) plantPose(p,r,a.step,true,true,a.load*(1-alpha))
  if(b.step) plantPose(p,r,b.step,true,true,fr.lerp(a.step===b.step?a.load:0,b.load,alpha))
}
function plantPose(p,r,step=p.plant,stance=false,render=false,load=step?.load){
  if(!step) return
  const side=step.foot<0?'left':'right'
  const leg=r[side+'Leg'],calf=r[side+'Calf'],boot=ankle(calf)
  const pos=render ? p.mesh.position : p
  const yaw=render ? p.mesh.rotation.y : p.facing
  const dx=step.x-pos.x,dz=step.z-pos.z,s=Math.sin(yaw),c=Math.cos(yaw)
  const across=(dx*c-dz*s)/p.mesh.scale.x-leg.position.x-r.bodyRoot.position.x
  const forward=(dx*s+dz*c)/p.mesh.scale.z
  // Release the heel as the hips pass beyond reach. Never stretch a shin.
  const reach=Math.hypot(across,forward)
  const weight=load*(1-fr.smoothstep(reach,.23,.39))
  if(weight<=0) return
  if(!stance) r.bodyRoot.position.y=fr.lerp(r.bodyRoot.position.y,-.105,weight)
  const down=.89+r.bodyRoot.position.y-.082
  // Solve in the hip's XYZ rotation order, retaining its natural toe-out.
  const knee=Math.acos(fr.clamp((down*down+reach*reach-.43**2-.38**2)/(2*.43*.38),-1,1))
  const a=.43+.38*Math.cos(knee), b=.38*Math.sin(knee)
  const sy=Math.sin(leg.rotation.y), cy=Math.cos(leg.rotation.y)
  const roll=Math.asin(fr.clamp((across+b*sy)/(a*cy),-1,1))
  const hip=-Math.atan2(forward,down)-Math.atan2(b*cy+a*sy*Math.sin(roll),a*Math.cos(roll))
  leg.rotation.x=fr.lerp(leg.rotation.x,hip,weight)
  leg.rotation.z=fr.lerp(leg.rotation.z,roll,weight)
  calf.rotation.x=fr.lerp(calf.rotation.x,knee,weight)
  boot.rotation.x=fr.lerp(boot.rotation.x,-hip-knee,weight)
  boot.rotation.z=fr.lerp(boot.rotation.z,-roll,weight)
  if(stance) return
  r.torso.rotation.x-=.09*weight
  const turn=step.close||step.defensive ? 0 : p.style.corner*step.cut*weight
  r.torso.rotation.y+=step.cut*.24*weight+.105*turn
  r.head.rotation.y-=.075*turn
  r.torso.rotation.z-=.085*turn
  r[side+'Arm'].rotation.z+=step.foot*.32*weight
}
function carryPose(p,r){
  const receive=p.firstTouchTimer>0 && p.receiveStep
  if(!p.hasBall) return
  // Bring the swinging foot forward before the impulse. The touch itself
  // supplies the measured local ball position and the boot for follow-through.
  const prepare=!receive && p.touchAge>=.15 && p.stride.remaining>0 &&
    p.stride.remaining<.09 && !p.plant && !p.ballControlLockout &&
    p.stride.support?.foot!==p.stride.approachingFoot
  if(!receive && !prepare && (p.touchAge>=.15 || p.touchForward<0)) return
  const sign=receive ? receive.foot : prepare ? p.stride.approachingFoot : p.stride.contactFoot
  const side=sign<0?'left':'right', leg=r[side+'Leg'], calf=r[side+'Calf']
  const progress=receive ? 1-p.firstTouchTimer/receive.duration : 0
  const weight=receive ? .88*(1-fr.smoothstep(progress,.2,1)) :
    prepare ? .8*(1-fr.smoothstep(p.stride.remaining,0,.09)) : 1-fr.smoothstep(p.touchAge,.01,.15)
  const hip=leg.rotation.x, knee=calf.rotation.x, foot=ankle(calf), pitch=foot.rotation.x
  // Give with the pass on a trap. Open the ankle and follow through when
  // running onto a pass, leaving the other leg in its normal gait.
  const give=receive ? (.11+.14*receive.impact*receive.skill)*(1-receive.stride)+.095*receive.cushion : 0
  const forward=receive ? .34+progress*(.14*receive.stride+.1*receive.push-give) : prepare ? .39 : fr.clamp(p.touchForward-.26,.1,.46)+.035*Math.sin(Math.PI*p.touchAge/.15)
  if(!receive && !p.jockeying) r.bodyRoot.position.y-=.044*weight
  const down=Math.min(.89+r.bodyRoot.position.y-.105,Math.sqrt(.805**2-forward**2))
  solveLeg(leg,calf,forward,down,-.08)
  leg.rotation.x=fr.lerp(hip,leg.rotation.x,weight)
  calf.rotation.x=fr.lerp(knee,calf.rotation.x,weight)
  foot.rotation.x=fr.lerp(pitch,foot.rotation.x,weight)
  leg.rotation.z=fr.lerp(leg.rotation.z,fr.clamp(((receive ? receive.across : prepare ? sign*.07 : p.touchAcross)-sign*.105)/down,-.28,.28),weight)
  const inside=receive || (p.jockeying && sign*p.touchAcross<.05)
  foot.rotation.y=sign*(receive ? .56-.35*receive.stride : inside ? .54 : .22)*weight
  if(!receive && !prepare && !p.kickPreparation && !p.jockeying){
    // Roll the ankle towards a central touch, opening the opposite arm
    // for balance. Wide contacts stay on the outside edge of the boot.
    const instep=1-fr.smoothstep(sign*p.touchAcross,.025,.17)
    const guide=weight*(.5+.5*p.style.carry)
    foot.rotation.y+=sign*(.29*instep-.11)*guide
    r.torso.rotation.y+=sign*.085*guide
    r.head.rotation.y-=sign*.055*guide
    r[sign>0?'leftArm':'rightArm'].rotation.z-=sign*.14*guide
  }
  if(!receive && p.jockeying){
    const steer=p.closeExit*(1-Math.abs(p.shieldSide))*weight
    leg.rotation.z+=.13*steer
    foot.rotation.y-=.38*steer
  }
  if(receive){
    const turn=(receive.exit?.side ?? 0)*weight
    leg.rotation.z+=.21*progress*turn
    foot.rotation.y+=(.32+.19*receive.opening)*turn+sign*.16*receive.cushion*weight
    r.torso.rotation.y+=(.29+.24*receive.opening)*turn
    r.head.rotation.y-=.12*receive.opening*turn
    r.torso.rotation.x+=.09*receive.push*weight
    r.bodyRoot.position.x-=sign*(.042*receive.brace+.03*receive.strain)*weight
    r[sign<0?'rightArm':'leftArm'].rotation.z-=sign*(.37*receive.brace+.2*receive.strain)*weight
    // Hold off the closing shoulder as the ball leaves on the far side.
    const marker=receive.marker
    const protect=Math.max(0,-marker*turn)*receive.brace
    if(protect>0){
      const side=Math.sign(marker)
      r[side>0?'rightArm':'leftArm'].rotation.z+=side*.48*protect
      r.torso.rotation.z-=side*.12*protect
      r.bodyRoot.position.x+=side*.032*protect
    }
    r.torso.rotation.x+=give*.32*weight
    r[sign<0?'rightArm':'leftArm'].rotation.z-=sign*.18*receive.impact*weight
  }
  r.torso.rotation.y-=sign*.105*weight
  r.bodyRoot.position.x-=sign*.024*weight
}
function locomotion(p,r,dt,ordinary=false){
  const blend=fr.smoothstep(p.speed,1.8,3.15)
  const style=p.style
  const {phase,rate}=p.stride
  // Lower the pelvis before solving both knees so the soles stay on the turf.
  const drive=p.driveLean, brake=p.brakeLoad
  // Ease from the idle elbow into a pendulum. Short adjustment steps
  // need less counterweight than a full stride, especially when stopping.
  const amount=fr.smoothstep(p.speed,.35,2.25)
  const yaw=Math.sin(p.facing-p.prevFacing)/Math.max(.001,dt)
  const lean=fr.clamp(-yaw*p.speed*.009*style.bank,-.24,.24)
  p.turnLean+=(lean-p.turnLean)*(1-Math.exp(-dt*9))
  // Compress the outside knee into the turn. Shorten the final steps
  // progressively as the player comes to rest or pushes off from idle.
  const lower=.046*brake+.023*drive+.095*Math.abs(p.turnLean)
  const step=.32+.68*fr.smoothstep(p.speed,.4,1.24)

  if(blend===0) walkPose(r,phase*walkPeriod,lower,amount,step)
  else if(blend===1) runPose(r,phase*runPeriod,p.speed/rate,lower,style)
  else {
    // Both feet stay on the same cycle as the player changes gait.
    const {nodes,walk,shift}=gaitScratch(r)
    walkPose(r,phase*walkPeriod,lower,amount,step)
    for(let i=0;i<nodes.length;i++) walk[i].copy(nodes[i].quaternion)
    shift.copy(r.bodyRoot.position)
    for(const side of ['left','right']){
      r[side+'Leg'].rotation.z=0
      ankle(r[side+'Calf']).rotation.z=0
    }
    runPose(r,phase*runPeriod,p.speed/rate,lower,style)
    // Both gaits use the same hip yaw. Quaternion interpolation between
    // different hip pitches and rolls can introduce a third-axis twist.
    // Keep that twist out of the next frame's foot-placement calculation.
    const leftYaw=r.leftLeg.rotation.y, rightYaw=r.rightLeg.rotation.y
    nodes.forEach((n,i)=>n.quaternion.slerp(walk[i],1-blend))
    r.leftLeg.rotation.y=leftYaw
    r.rightLeg.rotation.y=rightYaw
    r.bodyRoot.position.lerp(shift,1-blend)
  }
  // Shift weight towards the stance leg at take-off, then sit behind
  // the leading boot under braking. Keep the pitch-space anchor fixed.
  r.bodyRoot.position.x+=Math.cos(phase*2*Math.PI-.65)*(.016*drive+.021*brake)
  const burst=fr.smoothstep(p.speed,4,8)
  r.torso.rotation.x+=burst*(p.hasBall?.045:.09)
  r.head.rotation.x-=burst*.07
  // Drive from the hips on acceleration. Sit back over bent knees while
  // braking, with the head steadier than the upper body.
  const posture=blend*style.forwardLean+(.19+style.startLean)*drive-.20*brake
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const arm=r[side+'Arm'].rotation
    // Keep the jog compact after the leg cycle has switched to running.
    // Full sprint, contact and ball-action overlays retain their range.
    const jog=blend*(1-fr.smoothstep(p.speed,3.15,5.8))
    arm.x=fr.lerp(arm.x,.135,.43*jog)
    arm.x+=(arm.x-.135)*.22*drive*amount
    arm.z+=sign*(.21*brake+.045*drive)*amount
    const elbow=r[side+'Fore'].rotation
    elbow.x=fr.lerp(elbow.x,-.46,.38*jog)-.12*drive*amount
  }
  r.torso.rotation.x+=posture
  r.head.rotation.x-=posture*.8
  for(const side of ['left','right']){
    const arm=r[side+'Arm'].rotation
    arm.x+=(arm.x-.135)*(style.armDrive-1)*blend
    arm.z+=(side==='left'?-1:1)*style.armSpread*blend
  }
  r.head.rotation.y+=p.lookYaw
  // Hips cut first. Let the shoulders trail the change of heading,
  // with the outside arm opening to counterbalance the shift.
  r.torso.rotation.y+=.46*p.turnLean
  r.head.rotation.y-=.36*p.turnLean
  r.bodyRoot.position.x-=.105*p.turnLean
  r.leftArm.rotation.z+=Math.min(0,p.turnLean)*.72
  r.rightArm.rotation.z+=Math.max(0,p.turnLean)*.72
  r.torso.rotation.z+=p.contactLean+p.turnLean
  r.head.rotation.z-=.62*p.turnLean+.52*p.contactLean
  if(Math.abs(p.contactLean)>.005){
    const brace=p.contactLean>0?r.rightArm:r.leftArm
    brace.rotation.z+=.88*p.contactLean
    brace.rotation.x-=.46*Math.abs(p.contactLean)
  }
  const fatigue=(1-p.energy.value)*.65+(1-p.energy.sprintReserve)*.35
  r.torso.rotation.x+=.12*fatigue
  r.head.rotation.x-=.05*fatigue
  if(!p.isGK || p.keeperAtFeet) carryPose(p,r)
  const support=p.stride.support
  const touching=p.hasBall && (p.receiveStep?.foot ?? (p.touchAge<.025 ? p.stride.contactFoot : 0))
  if(ordinary && !p.hasBall && !p.isGK && !p.plant && !p.celebrating &&
      !p.stumble && !p.pokeTimer && !p.reachTime && !p.foulReaction && !p.kickTimer &&
      !p.pressPose?.recovering && !p.bodyTouch && !p.headerLoad && !p.headerFollow && !p.reflexBlock && !p.jumpRecovery){
    sampleGait(p,r,support)
  }
  if(support && support.foot!==touching) plantPose(p,r,support,true)
  p.mesh.position.y=0
}
// Cache a single set of surfaces. Match meshes keep the database's kit materials.
let surfaces
export function fitStudioRig(r){
  surfaces??={...studioShapes(),face:Qg()}
  const s=surfaces
  for(const name of ['jersey','collar','neck']) ze(r.torso,name).geometry=s[name]
  ze(r.torso,'neck').position.set(0,.605,.001)
  r.head.position.set(0,.730,.012)
  ze(r.head,'face').geometry=s.face
  ze(r.head,'nose').visible=false
  for(const eye of r.head.children.filter(o=>o.name==='eye')) eye.position.z=.089
  for(const side of ['left','right']){
    tailorArm(r[side+'Arm'],r[side+'Fore'],s)
    ankle(r[side+'Calf'])
  }
}
// Work around the waist joint. The game root and selection ring stay level.
// Aim the instep at the forecast contact point. Blend through the arc so
// a deflection cannot tow the leg, and never lengthen the thigh or shin.
function volleyBoot(p,r,leg,calf,pose,hip,overhead){
  const setup=pose.setup
  const t=pose.time
  const blend=easePhase(t,-.1,0)*(1-easePhase(t,.008,overhead?.105:.14))
  if(!blend) return
  const x=setup.across/p.mesh.scale.x-leg.position.x-r.bodyRoot.position.x
  const down=hip-Math.max(.09,pose.height/p.mesh.scale.y-(overhead?.07:.025))
  const z=Math.max(.055,setup.forward/p.mesh.scale.z-(overhead?0:.145))
  const knee=Math.acos(fr.clamp((x*x+down*down+z*z-.43**2-.38**2)/(2*.43*.38),-1,.995))
  const a=.43+.38*Math.cos(knee), b=.38*Math.sin(knee)
  const sy=Math.sin(leg.rotation.y), cy=Math.cos(leg.rotation.y)
  const roll=Math.asin(fr.clamp((x+b*sy)/(a*cy),-.9,.9))
  const thigh=-Math.atan2(z,down)-Math.atan2(b*cy+a*sy*Math.sin(roll),a*Math.cos(roll))
  leg.rotation.x=fr.lerp(leg.rotation.x,thigh,blend)
  leg.rotation.z=fr.lerp(leg.rotation.z,roll,blend)
  calf.rotation.x=fr.lerp(calf.rotation.x,knee,blend)
  const boot=ankle(calf)
  boot.rotation.z=-roll*blend
  boot.rotation.x=fr.lerp(boot.rotation.x,overhead?-.17:fr.clamp(-thigh-knee+.12,-.42,.61),blend)
}

function aerialStrike(p,r,pose){
  const side=pose.right?1:-1
  const t=pose.time, end=pose.recovery
  const load=easePhase(t,-Math.max(.01,pose.preparation),0)
  const weight=load*(1-easePhase(t,.05,end))
  const height=pose.height/p.appearance.heightScale
  const overhead=pose.kind==='overhead'
  const half=pose.kind==='half-volley'
  const land=easePhase(t,.02,end*.37)
  const rise=easePhase(t,end*.5,end)
  const brace=land*(1-rise)
  const coil=Math.sin(Math.PI*load)
  const strain=pose.setup?.strain??0
  const open=pose.setup ? fr.clamp(side*pose.setup.across-.16,-.28,.38)*weight : 0
  const hip=overhead ? .89-.14*coil+fr.clamp(height-.89-.72,-.1,.3)*weight*(1-land)-.68*brace
    : .89-((half?.14:.062)+.045*strain)*weight-.055*coil
  r.bodyRoot.position.y=hip-.89
  r.bodyRoot.position.x=side*((overhead?.09*brace:-.074*weight)+.24*open)
  r.torso.rotation.set(overhead ? .24*coil-1.23*load*(1-rise)+.66*Math.sin(Math.PI*rise)
    : (half?.4:.08-.34*height)*weight+.14*coil,side*(.32*coil-.37*weight-.52*open),
    side*(overhead?.64*brace:(.32+.16*strain)*weight+.42*open))
  r.head.rotation.set(overhead ? .52*load*(1-rise) : .18*weight,-r.torso.rotation.y*.6,0)
  for(const s of [-1,1]){
    const limb=s<0?'left':'right', swing=s===side
    const leg=r[limb+'Leg'],calf=r[limb+'Calf']
    r[limb+'Arm'].rotation.set(-.23+(swing?.72:-.82)*weight+.66*brace,0,
      s*(.16+(.76+.25*strain)*weight+.42*coil+.62*brace))
    r[limb+'Fore'].rotation.x=-.29-.49*weight-.45*brace
    leg.rotation.z=s*(.05+.14*weight+.24*brace)
    if(overhead){
      // The free knee leads, then the striking leg scissors past it.
      const scissor=easePhase(t,-.17,0)
      const sweep=easePhase(t,0,.12)
      const extension=swing ? -1.13*load-1.79*scissor-.34*sweep : -2.15*load-.65*coil+1.34*scissor
      const grounded=swing ? -1.58 : -2.45
      leg.rotation.x=fr.lerp(extension,grounded,land)*(1-rise)
      calf.rotation.x=.13+fr.lerp(swing?.84*coil+.12*load:.84*load,swing?.23:1.5,land)*(1-rise)
      ankle(calf).rotation.x=-.14*weight
    }else if(swing){
      const follow=Math.sin(Math.PI*fr.clamp(t/end,0,1))
      const angle=Math.acos(fr.clamp((hip-height+.04)/.81,-1,1))
      leg.rotation.x=-.09+.42*coil-(angle+.08)*weight-.76*follow
      calf.rotation.x=.16+1.14*coil+.35*follow
      ankle(calf).rotation.x=.21*weight
    }else{
      solveLeg(leg,calf,0,hip-.084,0)
      if(pose.setup) plantPose(p,r,{foot:s,x:pose.setup.plantX,z:pose.setup.plantZ,
        load:easePhase(t,-.085,0)*(1-easePhase(t,.045,.21))},true)
    }
    if(swing && pose.setup) volleyBoot(p,r,leg,calf,pose,hip,overhead)
  }
}
function skillPose(p,r,dt,m){
  locomotion(p,r,dt)
  const t=skillPhase(m), side=m.foot
  const load=easePhase(t,0,.24)*(1-easePhase(t,.35,.72))
  const release=exitProgress(m,t)
  const push=m.turn ? Math.sin(Math.PI*release) : easePhase(t,.33,.65)*(1-easePhase(t,.66,1))
  const weight=easePhase(t,0,.16)*(1-easePhase(t,.74,1))
  const fake=m.kind==='fakeShot', circle=m.kind==='stepover', drag=m.kind==='drag'
  const hook=m.kind==='hook'
  const exitSide=m.exitX*m.fz-m.exitZ*m.fx
  const sell=m.turn ? .65+.45*m.turn.disguise : 1
  const lean=((hook?-side:side)*load*sell+.64*exitSide*push)*(.13+.14*m.quality)
  if(m.turn){
    // Let the deliberate plant replace the gait's side-to-side sway.
    r.bodyRoot.position.x*=1-weight
    r.torso.rotation.z*=1-weight
    const burst=exitDrive(m)*push
    r.torso.rotation.x+=.21*burst
    r.bodyRoot.position.y-=.035*m.turn.brake*load
    r.head.rotation.y+=exitSide*.24*easePhase(t,.2,.42)*(1-release)
    r.leftArm.rotation.x+=side*.33*burst
    r.rightArm.rotation.x-=side*.33*burst
  }
  const pivot=hook?side:drag?side*.72:exitSide
  r.head.rotation.y+=pivot*.42*push
  r.torso.rotation.y+=pivot*.36*push
  r.bodyRoot.position.y-=(m.transfer??0)*.19*load
  if(m.roundSide){
    r.head.rotation.y+=side*.38*push
    r.torso.rotation.x+=.16*push
    r.torso.rotation.z-=.12*side*(load-push)
    r.bodyRoot.position.y-=.045*load
  }
  r.bodyRoot.position.y-=.048*load+.028*push
  r.bodyRoot.position.x+=lean*.24
  r.torso.rotation.z-=lean
  r.torso.rotation.y+=side*((fake?.44:.27)*load-.21*push)
  r.torso.rotation.x+=drag?.23*load:.09*push
  r.head.rotation.z+=lean*.65
  r.head.rotation.y-=side*.2*load
  if(fake){
    // Show the strike with the eyes and opposite arm, then check the swing.
    r.head.rotation.y+=side*(.26+.29*m.quality)*load
    r.torso.rotation.x+=.13*load-.08*push
    r[side>0?'leftArm':'rightArm'].rotation.z-=side*.45*load*m.quality
  }
  for(const name of ['left','right']){
    const sign=name==='right'?1:-1
    const leg=r[name+'Leg'],calf=r[name+'Calf'],foot=ankle(calf)
    r[name+'Arm'].rotation.z+=sign*(.37*load+.2*push)
    r[name+'Arm'].rotation.x-=side*sign*.4*load
    if(m.kind==='feint') continue
    const oldHip=leg.rotation.x, oldKnee=calf.rotation.x,oldPitch=foot.rotation.x
    if(sign===side){
      const sweep=easePhase(t,.06,.63)
      const lift=Math.sin(Math.PI*sweep)
      const reach=hook?.4*load-.22*push:circle?.42*lift:drag?.36*load-.16*push:fake?-.27*load+.24*push:.25*load
      const down=.8+r.bodyRoot.position.y-(circle?.29:drag?.19:.1)*lift
      solveLeg(leg,calf,reach,down,drag?.26*load:0)
      leg.rotation.z+=side*weight*(circle?-.32*Math.cos(Math.PI*sweep):.11*load-.29*push)
      if(hook) leg.rotation.z+=side*.42*push
      foot.rotation.y+=side*(hook?-.52:drag?.21:.45)*load
    }else{
      solveLeg(leg,calf,0,.81+r.bodyRoot.position.y,0)
    }
    leg.rotation.x=fr.lerp(oldHip,leg.rotation.x,weight)
    calf.rotation.x=fr.lerp(oldKnee,calf.rotation.x,weight)
    foot.rotation.x=fr.lerp(oldPitch,foot.rotation.x,weight)
  }
  if(m.support && load>0) plantPose(p,r,{...m.support,load},true)
}
const catches=new WeakMap()
// A jab loads the opposite boot immediately. On a slide the tucked leg
// must first come back underneath the hips. Keep the anchor in pitch space.
const challengeFeet=new WeakMap()
function challengePose(p,r){
  const poke=p.pokeTimer>0 && !p.blockRecoil
  const rise=p.slideRecoverTimer>0 && (p.slideDuration>0 || p.tripSide)
  if(!poke && !rise) return challengeFeet.delete(r)
  const t=fr.clamp(1-(poke?p.pokeTimer:p.slideRecoverTimer)/Math.max(.001,poke?p.pokeDuration:p.slideRecoverMax),0,1)
  const foot=poke ? (p.kickSwingRight?-1:1) : p.tripSide||-p.slideFoot
  const load=poke ? 1-easePhase(t,.47,.94) : easePhase(t,.33,.61)*(1-easePhase(t,.86,1))
  if(!load) return challengeFeet.delete(r)
  let step=challengeFeet.get(r)
  if(!step || step.poke!==poke || step.foot!==foot || t<step.t){
    const width=foot*(poke?.175:.155)
    const lead=poke ? Math.min(.06,.17/Math.max(.1,p.speed)) : .035
    const ahead=poke?0:.14
    const c=Math.cos(p.facing),s=Math.sin(p.facing)
    step={poke,foot,x:p.x+c*width+s*ahead+p.vx*lead,z:p.z-s*width+c*ahead+p.vz*lead}
    challengeFeet.set(r,step)
  }
  step.t=t
  step.load=load
  if(rise){
    // Hand pushes off first. Chest passes over the loaded knee before
    // the other boot comes under the pelvis.
    r.bodyRoot.position.x+=foot*.063*load
    r.torso.rotation.x+=.28*load
    r.head.rotation.x-=.16*load
    r[foot>0?'rightFore':'leftFore'].rotation.x-=.58*load
    r[foot>0?'leftArm':'rightArm'].rotation.z-=foot*.32*load
  }else{
    r.bodyRoot.position.x+=foot*.043*load
    r[foot>0?'rightFore':'leftFore'].rotation.x-=.48*load
  }
  const side=foot>0?'right':'left'
  const leg=r[side+'Leg'],calf=r[side+'Calf'],boot=ankle(calf)
  step.hip=leg.rotation.x
  step.roll=leg.rotation.z
  step.knee=calf.rotation.x
  step.pitch=boot.rotation.x
  step.bank=boot.rotation.z
  plantPose(p,r,step,true)
}

function absorbLanding(p,r){
  const {duration,lead,strain}=p.landing
  const t=fr.clamp(1-p.jumpRecovery/duration,0,1)
  const load=(.32+.68*easePhase(t,0,.28))*(1-easePhase(t,.28,1))
  const bend=(.075+.064*strain)*load
  r.bodyRoot.position.y-=bend
  r.bodyRoot.position.x-=lead*.045*load
  r.torso.rotation.x+=.21*load
  r.head.rotation.x-=.13*load
  for(const side of [-1,1]){
    const limb=side<0?'left':'right'
    r[limb+'Arm'].rotation.z+=side*(.32+.31*strain)*load
    const leg=r[limb+'Leg'],calf=r[limb+'Calf']
    if(p.gait==='IDLE'){
      solveLeg(leg,calf,side*lead*(.065+.037*load),.808+r.bodyRoot.position.y,0)
    }else{
      // Fold the free leg while the stance boot stays on its pitch mark.
      leg.rotation.x-=1.8*bend
      calf.rotation.x+=3.6*bend
      ankle(calf).rotation.x-=1.8*bend
    }
  }
  if(p.stride.support) plantPose(p,r,p.stride.support,true)
}

export function applyStudioMotion(p,r,dt,runThrough=false){
  const frames=gaitFrames.get(r)
  if(frames){
    frames.continuous=frames.active
    frames.active=false
  }
  r.bodyRoot.position.x=r.bodyRoot.position.z=r.head.rotation.z=0
  r.leftArm.rotation.y=r.rightArm.rotation.y=0
  for(const calf of [r.leftCalf,r.rightCalf]) ankle(calf).rotation.set(0,0,0)
  const holding=p.isGK&&p.hasBall&&!p.keeperAtFeet
  if(!holding) catches.delete(p)
  else catches.set(p,Math.min(1,(catches.get(p)??0)+dt/.31))
  if(p.celebrating && p.speed>.45 && !p.celebrationPoseTime &&
      p.celebrationKind!=='retrieve' && p.celebrationKind!=='salute' && p.celebrationKind!=='chest'){
    // Keep the live stride and foot plant under the waving upper body.
    const raised=p.celebrationKind==='cheer'||p.celebrationKind==='punch'||p.celebrationKind==='jump'||p.celebrationKind==='arms'
    const la=r.leftArm.rotation, ra=r.rightArm.rotation
    const lx=la.x,lz=la.z,rx=ra.x,rz=ra.z,lf=r.leftFore.rotation.x,rf=r.rightFore.rotation.x
    locomotion(p,r,dt)
    if(raised){
      la.set(lx,0,lz)
      ra.set(rx,0,rz)
      r.leftFore.rotation.x=lf
      r.rightFore.rotation.x=rf
    }
    return
  }
  if(p.celebrating && p.speed>.45 && (p.celebrationKind==='retrieve' ||
    (!p.celebrationPoseTime && (p.celebrationKind==='salute'||p.celebrationKind==='chest')))){
    locomotion(p,r,dt)
    if(p.celebrationKind==='salute'){
      r.rightArm.rotation.set(-3.08+.045*Math.sin(p.stridePhase),0,.21)
      r.rightFore.rotation.x=-.13
    } else if(p.celebrationKind==='retrieve' && p.celebrationPoseTime>0){
      r.torso.rotation.set(.1,0,0)
      r.leftArm.rotation.set(-.48,0,.19)
      r.rightArm.rotation.set(-.48,0,-.19)
      r.leftFore.rotation.x=r.rightFore.rotation.x=-1.38
    }
    return
  }
  if(!p.slideRecoverTimer && !p.pokeTimer) challengeFeet.delete(r)
  if(p.sliding||p.celebrating||p.getUpTimer>0) return
  if(p.slideRecoverTimer>0||p.pokeTimer>0) return challengePose(p,r)
  if(p.distribution || (p.handRelease && p.kickTimer>0)){
    const d=p.distribution
    const t=d ? fr.clamp(d.age/d.duration,0,1) : 1
    const follow=d ? 0 : fr.clamp(1-p.kickTimer/.72,0,1)
    const load=Math.sin(t*Math.PI), swing=easePhase(t,.48,1)
    const release=easePhase(follow,0,.44), recover=easePhase(follow,.3,1)
    const roll=d ? d.kind==='roll' : !p.handThrow
    const punt=d?.kind==='punt'
    const weight=1-recover
    const side=punt&&!p.kickSwingRight ? -1 : 1
    const bend=roll ? .62*t : .14*load
    r.bodyRoot.position.y=-(roll?.28:.07)*t*weight
    r.torso.rotation.set((.08+bend+(punt?-.2*swing:.16*swing))*weight,
      side*(.51*load-.28*swing)*weight,side*(roll?.24:.08)*t*weight)
    r.head.rotation.x=-r.torso.rotation.x*.76
    for(const s of [-1,1]){
      const limb=s<0?'left':'right', delivery=s===side
      const arm=r[limb+'Arm'], fore=r[limb+'Fore']
      const guide=-.7-.55*load+.34*swing
      const pitch=punt ? -.7-.43*load+.67*swing : !delivery ? guide :
        roll ? -.7+1.45*load-.58*swing-.43*release : -.7-2.45*load-1.84*swing+2.22*release
      arm.rotation.set(pitch*weight,0,s*(.12+(.42*load+.16*swing)*weight))
      fore.rotation.x=-.23-1.04*(1-easePhase(t,0,.56))
      const hip=punt && delivery ? .44*load-.48*swing : (delivery?.15:-.28)*t-bend*.55
      const knee=punt && delivery ? .24*t+1.04*load : .18+t*.17+bend*.91
      r[limb+'Leg'].rotation.x=hip*weight
      r[limb+'Calf'].rotation.x=knee*weight
      ankle(r[limb+'Calf']).rotation.x=-(hip+knee)*weight
    }
    return
  }
  if(p.claimJump){
    const jump=p.claimJump, t=jump.age/jump.duration
    const rise=easePhase(t,0,.36), land=easePhase(t,.65,1)
    const gather=jump.caught ? easePhase(jump.age,jump.caught.at,jump.duration) : land
    const reach=rise*(1-gather)
    const knee=4*t*(1-t), bend=Math.sin(Math.PI*land)
    r.bodyRoot.position.y=-.085*bend
    const lean=(jump.lean||0)*reach
    r.torso.rotation.set(.14-.23*reach+.18*bend,.15*lean,-.24*lean)
    r.head.rotation.set(-.22*reach,-.09*lean,.14*lean)
    for(const s of [-1,1]){
      const limb=s<0?'left':'right'
      const lead=s===jump.side
      const punch=jump.punched && (p.saveAction==='doublePunch'||s===p.saveSide)
      const extension=jump.punched && !punch ? .32*reach : reach
      r[limb+'Arm'].rotation.set(-.64-2.12*extension-.27*gather,0,s*(.31-.46*extension))
      r[limb+'Fore'].rotation.set(-.96+(punch?.94:.74)*extension-.29*gather,0,0)
      r[limb+'Leg'].rotation.set(-(lead?1.03:.18)*knee-.29*bend,0,s*.1*knee)
      r[limb+'Calf'].rotation.x=(lead?1.16:.55)*knee+.58*bend
    }
    return
  }
  if(p.throwCollection){
    const {bend,raise}=p.throwCollection
    if(p.speed>.1) locomotion(p,r,dt)
    r.torso.rotation.set(.08+1.03*bend-.1*raise,0,0)
    r.head.rotation.set(.18*bend-.12*raise,0,0)
    r.bodyRoot.position.y-=.29*bend
    for(const s of [-1,1]){
      const limb=s<0?'left':'right'
      r[limb+'Arm'].rotation.set(-.46+1.38*bend-2.075*raise,0,-s*(.18-.034*raise))
      r[limb+'Fore'].rotation.set(-1.22+1.04*bend+.615*raise,0,0)
      if(p.speed>.1) continue
      const knee=.22+1.41*bend+.04*raise
      const hip=-.49*knee+s*.12*raise
      r[limb+'Leg'].rotation.x=hip
      r[limb+'Calf'].rotation.x=knee
      ankle(r[limb+'Calf']).rotation.x=-hip-knee
    }
    return
  }
  if(p.throwTimer>0){
    const phase=p.throwPreparing ? ((p.throwSwing??0)-1)*.5 : 1-p.throwTimer/.58
    footballAction(r,'Throw-in',phase)
    return
  }
  if(p.aerialFinish){
    aerialStrike(p,r,p.aerialFinish)
    return
  }
  const trap=p.bodyTouch||p.bodyRead
  if(trap && !p.jumpTimer && !p.kickTimer){
    locomotion(p,r,dt)
    const t=p.bodyTouch ? trap.elapsed/trap.duration : -trap.lead
    const load=easePhase(t,-.23,0)*(1-easePhase(t,.03,.91))
    const give=easePhase(t,0,.29)*(1-easePhase(t,.29,.97))
    const thigh=trap.kind==='thigh', side=trap.right?1:-1
    // Present the receiving surface, give with impact and look down to
    // the boot. A hurried player has less time to absorb the delivery.
    const impact=fr.clamp((trap.impact??0)/15,0,1)
    const absorb=give*(.55+.45*(trap.timing??0))*(.72+.45*impact)
    const turn=(trap.turn??0)*load
    const reach=fr.clamp((trap.forward-(thigh?.36:.26))/.3,-1,1)
    const lean=thigh?-.12*load:(-.32+.12*reach)*load+.22*absorb
    r.torso.rotation.x+=lean
    r.torso.rotation.y+=trap.across*.85*load+(thigh?.28:.54)*turn
    r.torso.rotation.z+=thigh?side*.13*load:-trap.across*.38*load
    r.head.rotation.y-=turn*.29
    r.head.rotation.x+=.16*load-lean+.34*give
    r.bodyRoot.position.y-=.069*absorb+.027*load
    r.bodyRoot.position.x+=(thigh?-side*.062:trap.across*.26)*load
    for(const name of ['left','right']){
      const sign=name==='right'?1:-1
      r[name+'Arm'].rotation.z+=sign*(.65*load+.18*absorb)-.18*turn
      r[name+'Fore'].rotation.x-=.31*load+.17*absorb
      const leg=r[name+'Leg'], calf=r[name+'Calf']
      if(thigh && side===sign){
        const lift=1.38+(trap.height-.93)*2+.12*reach
        leg.rotation.x=fr.lerp(leg.rotation.x,-lift+.49*absorb,load)
        leg.rotation.z=fr.lerp(leg.rotation.z,trap.across*.68+.26*turn,load)
        calf.rotation.x=fr.lerp(calf.rotation.x,1.41-.36*absorb-.21*reach,load)
        ankle(calf).rotation.x=fr.lerp(ankle(calf).rotation.x,.2+.27*absorb,load)
      }else if(p.speed<.5){
        solveLeg(leg,calf,0,.81+r.bodyRoot.position.y,0)
      }
    }
    return
  }
  if(p.diveTimer>0){
    const gather=easePhase(catches.get(p)??0,0,.72)
    const t=1-p.diveTimer/(p.diveDuration||.65)
    footballAction(r,'Save',t,p.smothering?0:p.diveDirZ*p.attackSign,gather,p.saveHeight,false,gloveExtension(p))
    if(p.smothering){
      // Reach around the ball with both gloves before drawing it to the chest.
      const tuck=easePhase(t,.19,.68)
      for(const s of [-1,1]){
        const limb=s<0?'left':'right'
        r[limb+'Arm'].rotation.set(-1.42+1.39*tuck,0,s*(.12-.29*tuck))
        r[limb+'Fore'].rotation.x=-.38-1.31*tuck
      }
    }
    return
  }
  if(p.jumpTimer>0 || p.headerFollow>0){
    const airborne=p.jumpTimer>0
    const phase=airborne ? 1-p.jumpTimer/(p.jumpDuration||.52) : 1
    const follow=easePhase(p.headerFollow||0,0,.24)
    // Only actual forehead contact drives the head and shoulders through.
    const flick=p.headerKind==='flick',clear=p.headerKind==='clear'
    const drive=flick?.22:clear?.56:p.headerKind==='nod'?.73:1
    if(!airborne && p.gait!=='IDLE') locomotion(p,r,dt)
    footballAction(r,'Header',phase,1,follow*drive,1.05,!airborne)
    // Track the flight, drive through contact and absorb the landing.
    const spring=Math.sin(Math.PI*phase)*(p.headerLeap?.spring??1)
    const brace=p.headerBrace
    const turn=(p.headerTurn||0)*follow
    r.torso.rotation.y=.46*turn
    r.head.rotation.y=.27*turn
    r.head.rotation.x+=(flick?-.23:clear?-.12:.24)*follow-.12*spring*(1-follow)
    r.head.rotation.y+=(flick?.38:.08)*turn
    r.torso.rotation.z=-.22*brace
    r.head.rotation.z=.13*brace
    r.torso.rotation.x+=(flick?-.16:clear?-.05:.1)*follow
    if(airborne) r.bodyRoot.position.y=-.075*Math.sin(Math.PI*easePhase(phase,.73,1))
    else if(p.landing && p.jumpRecovery>0) absorbLanding(p,r)
    const lead=p.headerLeap?.lead??-p.stride.contactFoot
    for(const s of [-1,1]){
      const limb=s<0?'left':'right'
      const drive=s*lead*.41*spring
      r[limb+'Leg'].rotation.x-=drive
      r[limb+'Calf'].rotation.x+=.76*drive
      ankle(r[limb+'Calf']).rotation.x+=.24*drive
      r[limb+'Arm'].rotation.z+=s*.42*Math.max(0,s*brace)-.18*turn
      r[limb+'Fore'].rotation.x-=.35*Math.max(0,s*brace)
    }
    return
  }
  if(p.landing && p.jumpRecovery>0 && !p.hasBall && !p.kickDuration && !p.stumble){
    if(p.gait!=='IDLE') locomotion(p,r,dt)
    return absorbLanding(p,r)
  }
  if(!p.hasBall && !p.kickTimer && (p.headerLoad>0 || Math.abs(p.headerBrace)>.04)){
    // Keep the approach stride underneath a short crouch and look up.
    if(p.gait!=='IDLE') locomotion(p,r,dt)
    const load=p.headerLoad
    r.bodyRoot.position.y-=.066*load
    r.torso.rotation.x+=.18*load
    r.torso.rotation.z-=.22*p.headerBrace
    r.head.rotation.x-=.42*load
    for(const s of [-1,1]){
      const limb=s<0?'left':'right'
      r[limb+'Leg'].rotation.x-=.18*load
      r[limb+'Calf'].rotation.x+=.36*load
      ankle(r[limb+'Calf']).rotation.x-=.18*load
      r[limb+'Arm'].rotation.z+=s*(.29*load+.42*Math.max(0,s*p.headerBrace))
    }
    return
  }
  // The parry cooldown shares the kick timer. Follow the shot with both
  // hands, leaving the legs free to take recovery steps.
  if(p.isGK && p.keeperReset>0 && p.kickTimer>0 && !p.kickDuration && !p.handRelease){
    const push=easePhase(p.kickTimer,0,.16)
    if(p.saveAction==='foot'){
      const side=p.saveSide, spread=easePhase(p.kickTimer,0,.25)
      r.bodyRoot.position.y=-.155*spread
      r.bodyRoot.position.x=-side*.07*spread
      r.torso.rotation.set(.19+.2*spread,0,side*.16*spread)
      for(const s of [-1,1]){
        const name=s<0?'left':'right', block=s===side
        r[name+'Leg'].rotation.set(-(block?.57:.48)*spread,0,s*(block?.66:.17)*spread)
        r[name+'Calf'].rotation.x=(block?.14:1.04)*spread
        r[name+'Arm'].rotation.set(-.46,0,s*(.38+.55*spread))
        ankle(r[name+'Calf']).rotation.y=s*(block?.92:.21)*spread
      }
      return
    }
    if(p.saveAction==='punch' || p.saveAction==='doublePunch'){
      const both=p.saveAction==='doublePunch', extend=easePhase(p.kickTimer,0,.2)
      const lift=easePhase(p.saveHeight,1.55,2.65)
      r.bodyRoot.position.y=.22*lift*extend
      r.torso.rotation.set(.18-.31*lift*extend,both?0:-.32*p.saveSide*extend,0)
      for(const s of [-1,1]){
        const name=s<0?'left':'right', strike=both || s===p.saveSide
        r[name+'Arm'].rotation.set(-.46-(strike?1.16+.96*lift:.21)*extend,0,s*(both?.08:.49))
        r[name+'Fore'].rotation.x=-.85+(strike?.8:.12)*extend
        r[name+'Leg'].rotation.x=-.26*extend
        r[name+'Calf'].rotation.x=.48*extend
      }
      return
    }
    const high=easePhase(p.saveHeight,.2,2.15)
    for(const s of [-1,1]){
      const arm=s<0?r.leftArm:r.rightArm, fore=s<0?r.leftFore:r.rightFore
      arm.rotation.set(-.36-(.58+1.42*high)*push,0,s*(.35-.25*push))
      fore.rotation.x=-.72+.54*push
    }
    r.torso.rotation.x=.19+(.32-.44*high)*push
    return
  }
  if(p.kickTimer>0){
    if(!p.handRelease&&p.kickDuration>0) {
      const t=1-p.kickTimer/p.kickDuration
      if(p.speed>.5) locomotion(p,r,dt)
      strikePose(p,r,p.strikeKind,p.strikeEffort,t,false)
      const setup=p.strikeSetup
      if(setup && t<.46) plantPose(p,r,{x:setup.plantX,z:setup.plantZ,
        foot:setup.right?-1:1,cut:setup.turn,load:1-fr.smoothstep(t,.14,.46)})
    }
    return
  }
  if(p.hasBall&&(p.windUp>0||p.passWindUp>0)){
    if(p.speed>.5) locomotion(p,r,dt)
    const shot=p.windUp>0
    strikePose(p,r,shot?'shot':p.passWindUp>.65?'loft':'pass',
      shot?Math.min(1,p.windUp*1.65):p.passWindUp,0,true)
    return
  }
  if(p.firstTouchTimer>0 && p.receiveStep && p.hasBall){
    if(p.speed>.5) locomotion(p,r,dt)
    else carryPose(p,r)
    return
  }
  if((p.firstTouchTimer>0&&!runThrough)||p.windUp>0||p.disappointment>0) return
  const across=p.isGK ? p.vx*Math.cos(p.facing)-p.vz*Math.sin(p.facing) : 0
  const forward=p.isGK ? p.vx*Math.sin(p.facing)+p.vz*Math.cos(p.facing) : 0
  const shuffle=p.keeperAlert>.05 && !p.hasBall && p.speed<4.8 && Math.abs(across)>forward
  if(p.isGK && (holding||shuffle||p.gait==='IDLE'||p.keeperLoad)){
    const progress=holding ? .34+.66*catches.get(p) : 0
    // The catch owns the arms while the legs finish the walk back.
    const walking=holding && p.speed>.18
    if(walking) locomotion(p,r,dt)
    footballAction(r,'Catch',progress,1,0,p.saveHeight,walking)
    if(holding){
      const c=p.keeperCarry
      if(c){
        // Local +X points towards -Z when attacking the right-hand goal.
        const s=-c.side*p.attackSign
        const arm=s>0?r.rightArm:r.leftArm, fore=s>0?r.rightFore:r.leftFore
        const sweep=Math.sin((c.age-.48)*10)
        arm.rotation.x-=c.wave*(2.29+.51*sweep)+.78*c.drop
        arm.rotation.z+=s*(.88*c.wave+.27*c.drop)
        fore.rotation.x+=c.wave*(1.04-.43*sweep)+1.57*c.drop
        r.torso.rotation.x+=.16*c.drop
        r.head.rotation.x+=.36*c.drop
        r.head.rotation.y+=s*.29*c.wave
      }
      return
    }
    const spring=p.style.keeperSpring*p.keeperAlert
    const gather=p.style.keeperGather*p.keeperAlert
    const load=p.keeperLoad
    const ready=(p.keeperPreparation?.ready??0)*(1-Math.abs(load))
    const spread=p.keeperSpread*(1-Math.abs(load))
    const set=Math.max(easePhase(p.keeperReadTime,0,.14),.72*(p.keeperAlert??0),p.keeperSet)
    const side=shuffle ? fr.clamp(across/3,-1,1) : 0
    const back=shuffle ? fr.clamp(-forward/3,0,1) : 0
    const transfer=Math.cos(p.stridePhase)*side*(1-Math.abs(load))
    r.bodyRoot.position.x=.045*transfer+.078*load
    r.bodyRoot.position.y=-.036-.047*set-.018*Math.abs(transfer)-.05*Math.abs(load)-.06*spread-.022*spring-.032*ready
    r.torso.rotation.x+=.015*Math.sin(p.stridePhase)+.13*set+.15*spread
    r.torso.rotation.z=-.07*transfer-.13*load
    for(const s of [-1,1]){
      const limb=s<0?'left':'right'
      r[limb+'Arm'].rotation.z+=s*(.24*set+.46*spread+.09*spring-.055*gather)
      r[limb+'Fore'].rotation.x-=.21*spread+.13*gather+.19*ready
      // Lift the unloaded foot, keeping the supporting boot flat.
      const lift=Math.max(0,s*Math.sin(p.stridePhase))*(Math.abs(side)+back)
      const knee=.26*set+.14*ready+.085*spring+.22*spread+.26*lift+.37*Math.max(0,s*load)
      r[limb+'Arm'].rotation.x-=.31*Math.abs(load)
      const stride=s*.22*back*Math.cos(p.stridePhase)
      r[limb+'Leg'].rotation.z=s*(.09+.07*set+.14*spread+.028*spring)+.11*transfer
      r[limb+'Leg'].rotation.x+=stride-.5*knee
      r[limb+'Calf'].rotation.x+=knee
      ankle(r[limb+'Calf']).rotation.x-=stride+.5*knee
    }
    return
  }
  if(p.hasBall && p.skillMove){
    skillPose(p,r,dt,p.skillMove)
    return
  }
  if(p.jockeying||p.gait==='IDLE'){
    if(p.jockeying && !p.hasBall && p.plant?.defensive){
      const shift=p.plant.foot*p.plant.load
      r.bodyRoot.position.x+=.045*shift
      r.torso.rotation.z-=.13*shift
      r.head.rotation.y-=.16*p.plant.cut*p.plant.load
      plantPose(p,r)
      return
    }
    if(p.jockeying && p.hasBall && !p.receiveStep){
      const cut=p.closeExit*(1-Math.abs(p.shieldSide))
      const load=Math.abs(cut)*fr.smoothstep(p.speed,.35,2.6)
      r.bodyRoot.position.y-=.056*load
      r.bodyRoot.position.x-=.043*cut*load
      r.torso.rotation.y+=.27*cut
      r.head.rotation.y+=.19*cut
      r[cut>0?'leftArm':'rightArm'].rotation.z-=.37*cut*load
      if(p.plant?.close && (p.touchAge>=.1 || p.stride.contactFoot!==p.plant.foot)) plantPose(p,r)
    }
    // Absorb the last braking impulse through the knees even after the
    // gait changes to idle. Keep both soles down while the chest settles.
    if(!p.isGK && !p.hasBall && !p.jockeying && !p.plant && !p.receiveStep &&
       !p.stumble && !p.celebrating && !p.pokeTimer && !p.reachTime && !p.foulReaction){
      r.bodyRoot.position.y=-.004-.046*p.brakeLoad
      for(const side of ['left','right']){
        const leg=r[side+'Leg'],calf=r[side+'Calf']
        const lead=(side==='right'?1:-1)*Math.cos(p.stride.phase*2*Math.PI)
        solveLeg(leg,calf,lead*.065,.808+r.bodyRoot.position.y,0)
      }
    }
    if(p.jockeying || p.receiveStep) carryPose(p,r)
    else plantPose(p,r)
    p.turnLean*=Math.exp(-dt*9)
    return
  }
  locomotion(p,r,dt,true)
  plantPose(p,r)
}
