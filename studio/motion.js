// Runs inside the recovered bundle so the preview remains fully offline.
let action='Walk', clock=0, paused=false, slow=false
const timeline=kn('#timeline')
const duration=()=>actionLengths[action]??(action==='Kick'?2.1:action==='Run'?runPeriod:walkPeriod)
timeline.oninput=()=>{
  pauseStudio(true)
  clock=duration()*timeline.value/1000
  mr.tick(0)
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
function walkPose(r){
  const cycle=clock/walkPeriod%1, phase=cycle*2*Math.PI
  const shift=Math.sin(phase-.14), rise=-Math.cos(2*phase-.36)
  r.bodyRoot.position.x=.031*shift
  r.bodyRoot.position.y=-.036+.023*rise
  r.torso.rotation.set(.069-.012*rise,.104*Math.cos(phase-.12),-.026*shift)
  r.head.rotation.set(-.054+.009*rise,-.78*r.torso.rotation.y,.021*shift)
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const t=(cycle+(sign<0?.5:0))%1
    const leg=r[side+'Leg'], calf=r[side+'Calf']
    placeLeg(walkingPath,t,leg,calf,.89+r.bodyRoot.position.y)
    // Offset the lateral pelvis movement without dragging the planted boot.
    // The hip uses XYZ rotations, including the player's existing toe-out.
    const yaw=leg.rotation.y, knee=calf.rotation.x
    const lateral=-sign*.018-r.bodyRoot.position.x+.38*Math.sin(knee)*Math.sin(yaw)
    leg.rotation.z=Math.asin(lateral/((.43+.38*Math.cos(knee))*Math.cos(yaw)))
    ankle(calf).rotation.z=-leg.rotation.z
    // The elbows soften as the arms come forward, a little behind the legs.
    const swing=sign*Math.cos(phase-.19)
    r[side+'Arm'].rotation.set(.074+.385*swing,-sign*.064,.153*sign)
    r[side+'Fore'].rotation.x=-.328+.109*sign*Math.cos(phase-.38)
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
function placeLeg(path,t,leg,calf,hipHeight){
  let i=1
  while(path[i][0]<t) i++
  const a=path[i-1],b=path[i],span=b[0]-a[0],u=(t-a[0])/span
  function sample(k){
    return a[k]+(b[k]-a[k])*u*u*(3-2*u)+span*u*(1-u)*((1-u)*a[k+3]-u*b[k+3])
  }
  const forward=sample(1), down=hipHeight-sample(2)
  const knee=Math.acos(fr.clamp((down*down+forward*forward-.43**2-.38**2)/(2*.43*.38),-1,1))
  const thigh=-Math.atan2(forward,down)-Math.atan2(.38*Math.sin(knee),.43+.38*Math.cos(knee))
  leg.rotation.x=thigh
  calf.rotation.x=knee
  ankle(calf).rotation.x=sample(3)-thigh-knee
}
function runPose(r){
  const cycle=clock/runPeriod%1, phase=2*Math.PI*cycle
  const load=Math.cos(2*(phase-.85)), shift=Math.cos(phase-.85)
  r.bodyRoot.position.y=-.052-.031*load
  r.bodyRoot.position.x=.019*shift
  r.torso.rotation.set(.201+.024*load,-.178*Math.cos(phase+.65),.038*shift)
  r.head.rotation.set(-.168-.018*load,-.83*r.torso.rotation.y,-.032*shift)
  for(const side of ['left','right']){
    const sign=side==='left'?-1:1
    const leg=r[side+'Leg'],calf=r[side+'Calf']
    const t=(cycle+(sign<0?.5:0))%1
    placeLeg(runningPath,t,leg,calf,.89+r.bodyRoot.position.y)
    const swing=sign*Math.cos(phase+.65)
    r[side+'Arm'].rotation.set(.135+.849*swing,-sign*.16*Math.max(0,-swing),.19*sign)
    r[side+'Fore'].rotation.x=-1.43+.26*sign*Math.cos(phase+.32)
  }
}

function pose(player) {
  const r=player.mesh.userData.rig
  if (!r) return
  previewKick(player,clock%2.1)
  r.bodyRoot.rotation.set(0,0,0)
  r.bodyRoot.position.x=0
  football.scale.setScalar(1)
  if(actionLengths[action]) return actionPreview(player,r)
  if(action==='Walk') return walkPose(r)
  ankle(r.leftCalf).rotation.z=ankle(r.rightCalf).rotation.z=0
  if(action==='Run') return runPose(r)
  r.bodyRoot.position.x=r.head.rotation.z=0
  r.leftArm.rotation.y=r.rightArm.rotation.y=0
  if(action==='Idle'){
    for(const calf of [r.leftCalf,r.rightCalf]) ankle(calf).rotation.x=0
    return
  }
  kickPose(r,clock%2.1,k0[kn('select').selectedIndex].player.preferredFoot==='L')
}
function advance(dt) {
  if(paused) {
    if(mr.mode==='spin') mr.spin+=dt*.75
    else mr.spin+=(mr.target-mr.spin)*(1-Math.exp(-dt*12))
    mr.tick(0)
    return
  }
  dt*=slow?.5:1
  clock+=dt
  timeline.disabled=action==="Idle"
  timeline.value=timeline.disabled?0:1000*(clock%duration())/duration()
  mr.tick(dt)
}
function pauseStudio(value){
  paused=value
  kn('#pause').textContent=value?'Play':'Pause'
}
kn('#pause').onclick=()=>pauseStudio(!paused)
kn('#slow').onclick=()=>kn('#slow').ariaPressed=String(slow=!slow)
for(const button of document.querySelectorAll('[data-action]')) button.onclick=()=>{
  action=button.dataset.action
  if(action==='Save'||action==='Catch'){
    kn('select').selectedIndex=k0.findIndex(entry=>entry.player.primaryPosition==='GK')
    Wa()
  }
  clock=0
  pauseStudio(false)
  for(const option of document.querySelectorAll('[data-action]')) option.ariaPressed=String(option===button)
}

// Twelve dark panels centred on the vertices of an icosahedron.
function matchBall(){
  const sphere=new Ke(.11,112,72)
  const centers=[], golden=(1+Math.sqrt(5))/2
  for(const x of [-1,1]) for(const y of [-golden,golden]){
    centers.push(new z(0,x,y).normalize(),new z(x,y,0).normalize(),new z(y,0,x).normalize())
  }
  const colors=[], v=new z()
  for(let i=0;i<sphere.attributes.position.count;i++){
    v.fromBufferAttribute(sphere.attributes.position,i).normalize()
    const [first,second]=centers.map(c=>c.dot(v)).sort((a,b)=>b-a)
    if(first-second>.32) colors.push(.009,.027,.046)
    else if(first-second<.013) colors.push(.31,.37,.39)
    else colors.push(.97,.98,1)
  }
  sphere.setAttribute('color',new ae(colors,3))
  const ball=new oe(sphere,Ie(0xffffff,{vertexColors:true,roughness:.51}))
  ball.name='Football'
  return ball
}
let football
function previewKick(player,time){
  if(!football) football=matchBall()
  if(football.parent!==player.mesh) player.mesh.add(football)
  football.visible=action==='Kick' && time<1.42
  if(!football.visible) return
  const side=k0[kn('select').selectedIndex].player.preferredFoot==='L'?-1:1
  const flight=Math.max(0,time-.851)
  football.position.set(side*.096,.11+flight*(2.85-4.905*flight),(player.isGK?.325:.355)+flight*8.8)
  football.rotation.x=flight*18
  football.rotation.y=side*flight*5
  football.scale.setScalar(1-fr.smoothstep(flight,.16,.27))
  football.visible=flight<.27
}
function actionPreview(player,r){
  const u=clock/duration()%1, header=action==='Header', throwing=action==='Throw-in'
  const save=action==='Save'
  const side=1
  let t=header?fr.clamp((u-.15)/.63,0,1):throwing?fr.clamp((u-.41)/.46,0,1):
    save?fr.clamp((u-.13)/.51,0,1):fr.clamp((u-.1)/.77,0,1)
  if(!header&&!throwing&&!save) t*=1-easePhase(u,.77,1)
  const getUp=save?easePhase(u,.73,1):0
  footballAction(r,action,t,side)
  if(throwing){
    // Cycle from the lowered hands to the overhead hold before release.
    const gather=1-easePhase(u,0,.31)
    for(const arm of [r.leftArm,r.rightArm]) arm.rotation.x+=2.50*gather
    for(const fore of [r.leftFore,r.rightFore]) fore.rotation.x+=.53*gather
    r.torso.rotation.x+=.13*gather
  }
  const flight=header?4*t*(1-t):0
  if(getUp>0){
    for(const arm of [r.leftArm,r.rightArm]) arm.rotation.x+=.31*getUp
    for(const fore of [r.leftFore,r.rightFore]) fore.rotation.x-=.15*getUp
  }
  const roll=save?1.32*easePhase(t,.02,.77)*(1-getUp):0
  r.bodyRoot.rotation.set(0,0,roll)
  r.bodyRoot.position.y=header?.35*flight-.013:throwing?-.012:save?.27*Math.sin(Math.PI*t)-.04:-.045+.026*t
  const ball=football
  ball.visible=true
  ball.scale.setScalar(1)
  ball.rotation.set(0,0,0)
  // Position the ball in player space so camera turns and scrubbing are deterministic.
  function point(joint,y,zOffset){
    return player.mesh.worldToLocal(joint.localToWorld(new z(0,y,zOffset)))
  }
  if(header){
    const delta=u-.424
    ball.position.copy(point(r.head,.065,.193))
    ball.position.z+=Math.abs(delta)*(delta<0?4.2:6.8)
    ball.position.y+=Math.abs(delta)*(delta<0?1.32:.27)-delta*delta*2
    ball.rotation.x=delta*13
  }else{
    ball.position.copy(point(r.leftFore,-.325,0)).lerp(point(r.rightFore,-.325,0),.5)
    if(throwing){
      const dt=Math.max(0,u-.44)*duration()
      ball.position.z+=dt*7
      ball.position.y+=dt*(3-4.905*dt)
    }else{
      const arrival=save?.38:.36
      ball.position.z+=Math.max(0,arrival-u)*5
      if(save&&u>arrival){
        ball.position.x-=(u-arrival)*4.1
        ball.position.y+=(u-arrival)*2
      }
    }
  }
  const fade=1-easePhase(u,throwing?.5:.68,throwing?.59:.91)
  ball.scale.setScalar(fade)
  ball.visible=fade>0
}
