const html=require('fs').readFileSync('studio/GOLACO-Player-Studio-v7.html','utf8')
const controls={}
function element(){return {addEventListener(){},setAttribute(){},selectedIndex:0,clientWidth:800,clientHeight:500,classList:{toggle(){}},replaceChildren(){},getContext(){return new Proxy({},{get:(obj,k)=>obj[k]??(()=>({addColorStop(){},width:90,data:new Uint8Array(4)}))})}}}
global.document={createElementNS:element,createElement:element,querySelector:k=>controls[k]??=element(),querySelectorAll:()=>[]}
global.window={};global.ResizeObserver=class{observe(){}}
global.requestAnimationFrame=()=>{}
let code=html.split('<script>')[1].split('</script>')[0].replace(/new as\(\{canvas:e,antialias:!0,alpha:!0,powerPreference:"low-power"\}\)/,'({setPixelRatio(){},setClearColor(){},setSize(){},render(scene){scene.updateMatrixWorld()}})')
module.exports=function run(callback) {
  const source=code.replace('requestAnimationFrame(Eh);})();', ()=>'requestAnimationFrame(Eh);'+callback+'})();')
  return new Function('require','return '+source)(require)
}
