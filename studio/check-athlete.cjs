// Compare the release preview with the previous studio using real rig transforms.
const fs=require('node:fs')
const assert=require('node:assert/strict')
function cycle(version,runOnly=false){
  const html=fs.readFileSync('studio/GOLACO-Player-Studio-'+version+'.html','utf8')
  const inputs={}, actions=['Idle','Walk','Run','Kick','Header','Throw-in','Catch','Save'].map(action=>({dataset:{action}}))
  const element=()=>({selectedIndex:0,clientWidth:920,clientHeight:680,classList:{toggle(){}},replaceChildren(){},
    setAttribute(){},addEventListener(){},getContext(){return new Proxy({},{get:()=>()=>({addColorStop(){},width:60})})}})
  const document={createElement:element,createElementNS:element,querySelector:k=>inputs[k]??=element(),
    querySelectorAll:k=>k==='[data-action]'?actions:[]}
  const state={}
  const code=html.split('<script>')[1].split('</script>')[0].replace(/new \w+\(\{canvas:\w+,antialias:!0,alpha:!0,powerPreference:"low-power"\}\)/,
    '({setPixelRatio(){},setClearColor(){},setSize(){},render(scene){scene.updateMatrixWorld();state.scene=scene}})')
  new Function('state','document','window','ResizeObserver','requestAnimationFrame',code)(state,document,{},class{observe(){}},fn=>state.frame=fn)
  const snapshots=[]
  for(let index=0;index<4;index++){
    inputs.select.selectedIndex=index
    inputs.select.onchange()
    for(const action of actions){
      if(runOnly && action.dataset.action!=='Run') continue
      action.onclick()
      for(let frame=0;frame<64;frame++){
        inputs['#timeline'].value=1000*frame/64
        inputs['#timeline'].oninput()
        const rig=state.scene.children.find(item=>item.userData.rig).userData.rig
        for(const node of [...Object.values(rig),rig.leftCalf.getObjectByName('ankle'),rig.rightCalf.getObjectByName('ankle')]){
          assert.ok(node.matrixWorld.elements.every(Number.isFinite))
          if(['Run','Walk'].includes(action.dataset.action))
            snapshots.push(...node.quaternion.toArray(),...node.position.toArray())
        }
      }
    }
  }
  return snapshots
}
const previous=cycle('v7'),current=cycle('v8')
assert.equal(current.length,previous.length)
let max=0
for(let i=0;i<current.length;i++)max=Math.max(max,Math.abs(current[i]-previous[i]))
console.log('Walk and run transform values compared:',current.length,'largest difference:',max)
assert.ok(max<1e-6)
assert.deepEqual(cycle('v8',true),cycle('v5',true))
console.log('Approved v5 run matches all four athletes')
