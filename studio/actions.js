// Normalised action phases are shared by the match timers and the Studio.
const actionLengths={Header:1.65,'Throw-in':2.05,Save:2.65,Catch:2.2}
const easePhase=(t,a,b)=>fr.smoothstep(t,a,b)
function footballAction(r,name,t,side=1,holding=false){
  const header=name==='Header', throwing=name==='Throw-in', save=name==='Save'
  const load=1-easePhase(t,.02,.24)
  const snap=easePhase(t,.29,.49)*(1-easePhase(t,.53,.89))
  const land=easePhase(t,.72,.96)
  const release=easePhase(t,0,.51), recover=easePhase(t,.49,1)
  const extend=easePhase(t,.03,.44)*(1-easePhase(t,.62,.96))
  const catchBall=holding?1:easePhase(t,.28,.66)
  const lean=header?-.17+.32*load+.45*snap+.24*land:
    throwing?-.09+.43*release-.30*recover:save?.19-.14*extend:.19-.12*catchBall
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
      knee=.34+spring*(.61+.2*s)
      hip=-.17-spring*(.29+.32*s)
    }else if(throwing){
      upper=-2.62+.78*release+1.72*recover
      elbow=-.83+.65*release-.12*recover
      spread=-.146+.31*recover
      knee=.26+.13*release
      hip=-knee*.47+s*.09
    }else if(save){
      const reach=extend*(holding?0:1)
      upper=-.44-2.23*reach-.31*land
      elbow=-.87+.64*reach
      spread=.29-.43*reach
      knee=.57-.31*extend+.18*s*side*extend
      hip=-.27+.39*s*side*extend
    }else{
      upper=-.36+.49*catchBall-.42*extend
      elbow=-.72-1.03*catchBall+.25*extend
      spread=.35-.51*easePhase(t,.04,.32)
      knee=.64-.24*catchBall
      hip=-knee*.49
    }
    arm.rotation.set(upper,0,s*spread)
    fore.rotation.set(elbow,0,0)
    leg.rotation.x=hip
    calf.rotation.x=knee
    ankle(calf).rotation.set(-hip-knee,0,0)
  }
}
function kickPose(r,t,leftFoot){
  const pulse=(start,peak,end)=>fr.smoothstep(t,start,peak)*(1-fr.smoothstep(t,peak,end))
  const wind=pulse(.12,.68,.96), strike=pulse(.68,1.07,1.64)
  const load=pulse(0,.7,1.75)
  r.torso.rotation.x=.13*load
  r.torso.rotation.y=.36*(wind-strike)
  r.head.rotation.x=-.65*r.torso.rotation.x
  r.head.rotation.y=-.6*r.torso.rotation.y
  r.bodyRoot.position.y=-.024*load
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const foot=side===(leftFoot?'left':'right')
    const calf=r[side+'Calf'],leg=r[side+'Leg']
    calf.rotation.x=foot?.12+1.23*wind+.09*strike:.12+.34*load
    leg.rotation.x=foot?.52*wind-1.16*strike-.06:-calf.rotation.x*.47
    ankle(calf).rotation.x=foot?.36*strike-.69*wind:-leg.rotation.x-calf.rotation.x
    r[side+'Arm'].rotation.x=(foot?1:-1)*(.65*strike-.46*wind)
    r[side+'Arm'].rotation.z=sign*(.17+.78*load)
    r[side+'Fore'].rotation.x=-.46
  }
}
