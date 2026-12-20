import {readFileSync, writeFileSync} from 'node:fs'
const file = name => new URL(name, import.meta.url)
let html = readFileSync(file('GOLACO-Player-Studio.html'),'utf8')
function replace(anchor, value) {
  if (html.split(anchor).length !== 2) throw Error('Unexpected Studio version at '+anchor)
  html = html.replace(anchor, () => value)
}
replace('let n=t0??=$g(),{torso:r}=i','let n=t0??=Object.assign($g(),studioShapes()),{torso:r}=i')
replace('s.geometry=n.face;', 's.geometry=n.face;o.position.set(0,.736,.012);ze(r,"collar").geometry=n.collar;ze(r,"neck").position.set(0,.605,.001);')
replace('zc(u,d,n.arm,p.material,"armSkin")', 'zc(u,d,n.arm,p.material,"armSkin");tailorArm(u,d,n)')
replace('Math.max(2.32,','Math.max(2.67,')
replace('2.18:1.08','2.18:2.35')
replace('<button data-angle="back">','<button data-angle="side">Side</button><button data-angle="back">')
replace('t==="back"?Math.PI:0','t==="back"?Math.PI:t==="side"?Math.PI/2:0')
replace('<small>Drag to turn · Switch Studio off to compare the original figure · Select C. Hazard for goalkeeper gloves</small>',`
<div class="motion"><button data-action="Idle">Idle</button><button data-action="Walk" aria-pressed="true">Walk</button><button data-action="Run">Run</button><button data-action="Kick">Kick</button><button data-action="Header">Header</button><button data-action="Throw-in">Throw-in</button><button data-action="Catch">Catch</button><button data-action="Save">Dive</button><button id="slow" aria-pressed="false">½ speed</button><button id="pause">Pause</button></div>
<input id="timeline" type="range" aria-label="Action progress" min="0" max="1000" value="0" style="width:min(70vw,480px);accent-color:#eacf87">
<small>Drag the player to turn · Scrub to pause · Switch Studio off to compare</small>`)
replace('</style>', '.motion{display:flex;gap:inherit;justify-content:center;flex-wrap:wrap;width:100%}button{touch-action:manipulation}</style>')
replace('Mh(e,t,this.elapsed);this.renderFrame()', 'Mh(e,t,this.elapsed),pose(e);this.renderFrame()')
replace('Wa();var Sh=0;',readFileSync(file('anatomy.js'),'utf8')+readFileSync(file('actions.js'),'utf8')+readFileSync(file('motion.js'),'utf8')+'\nWa();var Sh=0;')
replace('mr.tick(Math.min(.05,(i-Sh)/1e3))','advance(Math.min(.05,(i-Sh)/1e3))')
new Function(html.split('<script>')[1].split('</script>')[0])
writeFileSync(file('GOLACO-Player-Studio-v7.html'),html)
