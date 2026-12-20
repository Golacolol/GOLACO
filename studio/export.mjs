// Bake Studio geometry and motion into a portable character with one armature.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFileSync } from 'node:fs'
import run from './headless.cjs'

globalThis.FileReader=class {
  async readAsArrayBuffer(blob){ this.result=await blob.arrayBuffer(); this.onloadend() }
}
for(const goalkeeper of [false,true]){
const {rig,sample}=run(`
if(${goalkeeper}){
  kn('select').selectedIndex=k0.findIndex(entry=>entry.player.primaryPosition==='GK')
  Wa()
}
const sourceRig=mr.models[0].mesh.userData.rig
for(const side of ['left','right']) sourceRig[side+'Foot']=ankle(sourceRig[side+'Calf'])
return {rig:sourceRig,sample(name,frac){
  action=name
  clock=frac*duration()
  mr.tick(0)
  return duration()
}}
`)
const entries=Object.entries(rig)
const bones=entries.map(([name,node])=>{
  const bone=new T.Bone()
  bone.name=name
  bone.position.copy(node.position)
  if(name==='bodyRoot') bone.position.set(0,0,0)
  return bone
})
const index=node=>entries.findIndex(([,source])=>source===node)
const root=new T.Group()
root.name='Golaco'
entries.forEach(([,node],i)=>(bones[index(node.parent)]??root).add(bones[i]))
root.updateMatrixWorld(true)
const skeleton=new T.Skeleton(bones)
const batches=new Map()
rig.bodyRoot.traverseVisible(mesh=>{
  if(!mesh.isMesh || !mesh.material.opacity || ['shortsNumber','studioSurname'].includes(mesh.name)) return
  const geometry=new T.BufferGeometry()
  for(const key of ['position','normal','uv','color']){
    const attr=mesh.geometry.attributes[key]
    if(attr) geometry.setAttribute(key,new T.BufferAttribute(attr.array.slice(),attr.itemSize,attr.normalized))
  }
  if(mesh.geometry.index) geometry.setIndex(Array.from(mesh.geometry.index.array))
  else geometry.setIndex(Array.from({length:geometry.attributes.position.count},(_,i)=>i))
  let parent=mesh.parent
  const matrix=new T.Matrix4().copy(mesh.matrix)
  while(index(parent)<0){
    matrix.premultiply(parent.matrix)
    parent=parent.parent
  }
  const joint=index(parent)
  geometry.applyMatrix4(matrix.premultiply(bones[joint].matrixWorld))
  const joints=[],weights=[]
  const child=mesh.isSkinnedMesh?entries.findIndex(([,node])=>node.parent===parent):-1
  if(mesh.isSkinnedMesh&&child<0) throw Error(mesh.name)
  for(let i=0;i<geometry.attributes.position.count;i++){
    const weight=mesh.geometry.attributes.skinWeight?.getX(i)??1
    joints.push(joint,Math.max(0,child),0,0)
    weights.push(weight,1-weight,0,0)
  }
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  const color=mesh.name==='jersey'?(goalkeeper?'E8D44D':'005241'):mesh.material.color.getHexString()
  const key=color+'-'+Object.keys(geometry.attributes).join('-')
  if(!batches.has(key)) batches.set(key,[])
  batches.get(key).push(geometry)
})
for(const [key,parts] of batches){
  const geometry=mergeGeometries(parts)
  const material=new T.MeshStandardMaterial({color:'#'+key.slice(0,6),vertexColors:!!geometry.attributes.color,roughness:.76})
  const mesh=new T.SkinnedMesh(geometry,material)
  mesh.name='Kit_'+key.slice(0,6)
  root.add(mesh)
  mesh.bind(skeleton,new T.Matrix4())
}
const animations=['Walk','Run','Kick','Header','Throw-in','Catch','Save'].map(name=>{
  const times=[], positions=[], rotations=bones.map(()=>[])
  const frames=24*Math.ceil(sample(name,0)*60/24)
  for(let frame=0;frame<=frames;frame++){
    const fraction=frame/frames
    const duration=sample(name,fraction)
    times.push(duration*fraction)
    positions.push(...rig.bodyRoot.position.toArray())
    entries.forEach(([,node],i)=>rotations[i].push(...node.quaternion.toArray()))
  }
  return new T.AnimationClip(name,-1,[
    new T.VectorKeyframeTrack('bodyRoot.position',times,positions),
    ...bones.map((bone,i)=>new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,rotations[i]))
  ])
})
const data=await new GLTFExporter().parseAsync(root,{binary:true,animations})
const loaded=await new GLTFLoader().parseAsync(data,'')
const mixer=new T.AnimationMixer(loaded.scene)
if(loaded.animations.length!==animations.length) throw Error('Missing motion')
for(const clip of loaded.animations){
  mixer.stopAllAction()
  mixer.clipAction(clip).play()
  for(let frame=0;frame<24;frame++){
    mixer.update(clip.duration/24)
    loaded.scene.updateMatrixWorld(true)
    sample(clip.name,((frame+1)%24)/24)
    for(const [name,source] of entries){
      const bone=loaded.scene.getObjectByName(name)
      if(!bone?.isBone || bone.quaternion.angleTo(source.quaternion)>.046 ||
          bone.position.distanceTo(source.position)>.004) throw Error('Pose mismatch '+clip.name+' '+name+' '+frame)
    }
    loaded.scene.traverse(node=>{
      if(!node.isSkinnedMesh)return
      if(node.skeleton.bones.length!==bones.length) throw Error('Incomplete skeleton')
      const v=new T.Vector3()
      for(let i=0;i<node.geometry.attributes.position.count;i+=17){
        node.getVertexPosition(i,v)
        if(!Number.isFinite(v.length())||v.length()>2.75) throw Error('Invalid pose')
      }
    })
  }
}
writeFileSync(new URL(goalkeeper?'GOLACO-Goalkeeper.glb':'GOLACO-Footballer.glb',import.meta.url),new Uint8Array(data))
console.log(data.byteLength,bones.length,batches.size,loaded.animations.map(clip=>clip.name))
}
