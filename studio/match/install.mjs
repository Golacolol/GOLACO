// Install against the post-074be58 football rig, never the older mannequin.
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const dir=resolve(process.argv[2],'src/football')
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const patch=(file,pairs)=>{
  const path=resolve(dir,file)
  let src=readFileSync(path,'utf8')
  for(const [anchor,after] of pairs){
    if(src.split(anchor).length!==2) throw Error(file+' unexpected version at '+anchor)
    src=src.replace(anchor,()=>after)
  }
  writeFileSync(path,src)
}
const original=read('../GOLACO-Player-Studio.html')
const motion=read('../motion.js')
const geometry=original.slice(original.indexOf('function ri('),original.indexOf('function Kg('))
const functions=motion.slice(motion.indexOf('// Pivot'),motion.indexOf('function pose('))
const source=`import {Group as Ce, MathUtils as fr, CylinderGeometry as En, Float32BufferAttribute as ae,
  CatmullRomCurve3 as hs, Vector3 as z} from 'three'
const ze=(parent,name)=>parent.getObjectByName(name)
`+geometry.replace('r=(i.length-1)*3','r=(i.length-1)*2').replace(']],96,t=>',']],40,t=>')+'\n'+
read('../anatomy.js').replace(']],64,cloth',']],32,cloth')+
functions.replace('walkPose(r)','walkPose(r,clock)').replace('runPose(r)','runPose(r,clock)')+
read('../actions.js')+read('adapter.js')
writeFileSync(resolve(dir,'players/StudioMotion.js'),source)
writeFileSync(resolve(dir,'players/StudioMotion.d.ts'),`import type {Player} from './Player'
import type {InternalRig} from './PlayerVisual'
export function applyStudioMotion(player:Player,rig:InternalRig,dt:number):void
export function fitStudioRig(rig:InternalRig):void
`)
patch('players/PlayerVisual.ts',[
 ['interface InternalRig {','export interface InternalRig {'],
 ['import { contrastingKitText }','import { applyStudioMotion, fitStudioRig } from "./StudioMotion";\nimport { contrastingKitText }'],
 ['group.userData.rig = rig;', 'group.userData.rig = rig;\n  fitStudioRig(rig);'],
 ['mesh.rotation.x = mesh.rotation.z = 0;\n}', 'mesh.rotation.x = mesh.rotation.z = 0;\n  applyStudioMotion(player,rig,dt);\n}']
])
patch('players/Player.ts',[['  throwTimer = 0;', '  throwTimer = 0;\n  throwPreparing = false;']])
patch('Match.ts',[
 ['p.throwTimer = .18;', 'p.throwPreparing = true;\n      p.throwTimer = .18;'],
 ['taker.throwTimer = 0.58;', 'taker.throwPreparing = false;\n      taker.throwTimer = 0.58;']
])
const tests=resolve(dir,'players/FootballerGeometry.test.ts')
writeFileSync(tests,readFileSync(tests,'utf8')+read('checks.txt'))
