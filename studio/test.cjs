require('./headless.cjs')(`
for(let index=0;index<4;index++) for(let kit of ['true','false']) for(let studio of [true,false]){
kn('select').selectedIndex=index;kn('#away').ariaPressed=kit;mr.studio=studio;Wa()
let mesh=mr.models[0].mesh
if(!!mesh.getObjectByName('glove')!==mr.models[0].isGK) throw Error('glove')
for(action of ['Walk','Run','Kick','Idle','Save','Header','Throw-in','Catch']){
clock=0;let positions=new Set
for(let frame=0;frame<135;frame++){
advance(1/60)
let rig=mesh.userData.rig
positions.add(rig.leftLeg.rotation.x)
for(const side of ['left','right']){
  const calf=rig[side+'Calf']
  if(action==='Kick' && frame===0){
    clock=.851
    mr.tick(0)
    const foot=football.position.x<0?'left':'right'
    const boot=rig[foot+'Calf'].getObjectByName('boot')
    let nearest=Infinity
    for(let i=0;i<boot.geometry.attributes.position.count;i++){
      const vertex=new z().fromBufferAttribute(boot.geometry.attributes.position,i)
      nearest=Math.min(nearest,mesh.worldToLocal(boot.localToWorld(vertex)).distanceTo(football.position))
    }
    if(Math.abs(nearest-.11)>.005) throw Error('Kick contact '+nearest)
    clock=0
  }
  if(!calf.matrixWorld.elements.every(Number.isFinite))throw Error('invalid')
  if(action==='Walk'||action==='Run'){
    const cycle=(clock/duration()+(side==='left'?.5:0))%1
    if(action==='Run'){
      const hip=rig[side+'Leg'].rotation.x
      const shin=hip+calf.rotation.x
      const height=.89+rig.bodyRoot.position.y-.43*Math.cos(hip)-.38*Math.cos(shin)
      const pitch=shin+ankle(calf).rotation.x
      const forward=-.43*Math.sin(hip)-.38*Math.sin(shin)
      if(calf.rotation.x<.15) throw Error('Locked knee')
      if(cycle<.19 && (Math.abs(height-.082)>.001 || Math.abs(forward-(.176-1.94*cycle))>.001)) throw Error('Sliding stance')
      if(cycle>.30 && cycle<.34 && (height<.16 || pitch<.45)) throw Error('Missing toe roll')
      if(cycle>.5 && cycle<.58 && height<.49) throw Error('Low heel recovery')
    }else{
      const pivot=ankle(calf)
      const point=mesh.worldToLocal(pivot.getWorldPosition(new z()))
      const pitch=rig[side+'Leg'].rotation.x+calf.rotation.x+pivot.rotation.x
      if(calf.rotation.x<.15) throw Error('Walk knee lock')
      if(cycle<.6 && Math.abs(Math.abs(point.x)-.078)>.001) throw Error('Lateral slide')
      if(cycle<.025 && pitch>-.12) throw Error('Missing heel strike')
      if(cycle>.085 && cycle<.405 && (Math.abs(point.y-.082)>.004 ||
        Math.abs(point.z-(.297-1.30*cycle))>.007 || Math.abs(pitch)>.001)) throw Error('Walk stance')
      if(cycle>.56 && cycle<.6 && (pitch<.5 || point.y<.15)) throw Error('Missing toe-off')
      if(cycle>.68 && cycle<.77 && point.y<.145) throw Error('Walk clearance')
    }
  }
}
}
if(action!=='Idle'&&positions.size<10)throw Error(action)
}
}
action='Kick'
timeline.value=500
timeline.oninput()
const before=clock
mr.angle('side')
advance(.05)
if(!paused || before!==clock || mr.spin===0) throw Error('paused camera')
console.log('128 player, kit, model and motion combinations passed, including stance and scrub checks');`)
