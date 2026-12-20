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
const steps=new WeakMap(), catches=new WeakMap()
export function applyStudioMotion(p,r,dt){
  const mesh=p.mesh
  r.bodyRoot.position.x=r.head.rotation.z=0
  r.leftArm.rotation.y=r.rightArm.rotation.y=0
  for(const calf of [r.leftCalf,r.rightCalf]) ankle(calf).rotation.set(0,0,0)
  const holding=p.isGK&&p.hasBall&&!p.keeperAtFeet
  if(!holding) catches.delete(p)
  if(p.sliding||p.slideRecoverTimer>0||p.celebrating||p.getUpTimer>0||p.pokeTimer>0) return
  if(p.throwTimer>0){
    footballAction(r,'Throw-in',p.throwPreparing?0:1-p.throwTimer/.58)
    return
  }
  if(p.diveTimer>0){
    footballAction(r,'Save',1-p.diveTimer/(p.diveDuration||.65),p.diveDirZ*p.attackSign,p.hasBall)
    return
  }
  if(p.jumpTimer>0){
    footballAction(r,'Header',1-p.jumpTimer/(p.jumpDuration||.52))
    return
  }
  if(p.kickTimer>0){
    if(!p.handRelease&&p.kickDuration>0) {
      kickPose(r,.851+.79*(1-p.kickTimer/p.kickDuration),!p.kickSwingRight)
    }
    return
  }
  if(p.firstTouchTimer>0||p.windUp>0||p.disappointment>0||Math.abs(p.signal)>.01) return
  if(p.isGK && (holding||p.gait==='IDLE')){
    const progress=holding?Math.min(1,(catches.get(p)??.34)+dt/.31):0
    if(holding) catches.set(p,progress)
    footballAction(r,'Catch',progress)
    if(holding) return
    r.torso.rotation.x+=.015*Math.sin(p.stridePhase)
    return
  }
  if(p.jockeying||p.gait==='IDLE') return
  const run=p.speed>=2.35
  const rate=run?fr.clamp(p.speed/1.94,1.26,2.02):fr.clamp(p.speed/1.30,.55,1.34)
  const phase=((steps.get(p)??0)+dt*rate)%1
  steps.set(p,phase)
  if(run) runPose(r,phase*runPeriod)
  else walkPose(r,phase*walkPeriod)
  r.head.rotation.y+=p.lookYaw
  r.torso.rotation.z+=p.contactLean
  mesh.position.y=0
}
