const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(file), json=file=>JSON.parse(read(file)),png=file=>'data:image/png;base64,'+read(file).toString('base64');
const players=json('public/data/players.json'), squad=['b_mumba','r_hardie','j_edwards','c_hazard'].map((id,i)=>{
  const player=players.find(p=>p.id==='player_101_'+id);
  player.appearance.portraitAsset=null;
  return {player,shirtNumber:[2,9,8,21][i],attrs:player,overall:75};
});
const kits=json('src/data/seasonKits.json').plymouth_argyle_current;
for(const key of ['home','away']) kits[key].shirtAsset=png('public/assets/kits/plymouth_argyle_current_'+key+'.png');
kits.keeper=json('public/data/teams.json').find(t=>t.id==='plymouth_argyle_current').goalkeeperKit;
const contents=`
import {KitPanelPreview} from "./src/ui/KitPanelPreview";
const players=${JSON.stringify(squad)},kits=${JSON.stringify(kits)};
import {Group as Ce,Vector3 as z,MathUtils as fr,SphereGeometry as Ke,Float32BufferAttribute as ae,Mesh as oe,MeshStandardMaterial} from 'three';
const Ie=(color,params)=>new MeshStandardMaterial({color,...params});
const ze=(root,name)=>root.getObjectByName(name);
const view=new KitPanelPreview(pose);
const mr=view, k0=players, Wa=show, kn=s=>document.querySelector(s);
${read('studio/actions.js')}
${read('studio/motion.js')}
action='Run';
const find=s=>document.querySelector(s);
view.mount(find("main"));
function show(){
 const sp=players[find('select').selectedIndex];
 const gk=sp.player.primaryPosition==='GK';
 const key=gk?'keeper':find('#away').ariaPressed==='true'?'away':'home';
 find('#away').disabled=gk;
 find('#away').textContent=gk?'Goalkeeper':key==='away'?'Away kit':'Home kit';
 view.showPlayers([{sp,kit:kits[key],side:'home',selected:true}]);
 find('output').textContent=sp.player.heightCm+' cm  ·  '+sp.player.weightKg+' kg  ·  '+sp.player.primaryPosition;
}
find('select').onchange=show;
find('#away').onclick=e=>{e.target.ariaPressed=String(e.target.ariaPressed!=='true');show()};
for(const b of document.querySelectorAll('[data-angle]')) b.onclick=()=>view.angle(b.dataset.angle);
for(const b of document.querySelectorAll('[data-preview]')) b.onclick=()=>view.toggle(b.dataset.preview);
show();
let last=0;
function frame(t){advance(Math.min(.05,(t-last)/1000));last=t;requestAnimationFrame(frame)}
requestAnimationFrame(frame);
`;
const bundle=require(path.resolve('node_modules/esbuild')).buildSync({stdin:{contents,resolveDir:process.cwd()},bundle:true,minify:true,write:false,define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.DEV':'false'},format:'iife'}).outputFiles[0].text;
const frame=read('studio/GOLACO-Player-Studio-v7.html').toString().split('<script>')[0]
  .replace('data-action="Walk" aria-pressed="true"','data-action="Walk"')
  .replace('data-action="Run"','data-action="Run" aria-pressed="true"')
  .replace('>Studio</button>','>Athlete</button>')
  .replace('Switch Studio off to compare','Switch Athlete off for the match figure');
new Function(bundle);
fs.writeFileSync('studio/GOLACO-Player-Studio-v8.html',frame+'<!-- Adapted MakeHuman HM08 mesh and macrodetail targets, CC0. See https://github.com/makehumancommunity/makehuman --><script>'+bundle+'</script></html>');
