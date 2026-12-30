import { netStretch, type NetHit } from "../ball/NetContact";
import * as THREE from "three";
import { GOAL_DEPTH, GOAL_HEIGHT, GOAL_WIDTH, HALF_LENGTH } from "../constants";

/** Post radius — centres sit on the painted goal-line midline. */
const POST_R = 0.06;

/** Goals sit on this pitch's goal lines (defaults to the FIFA half-length). */
export function createGoals(halfLength = HALF_LENGTH): THREE.Group {
  const group = new THREE.Group();
  const hl = Math.max(40, halfLength);
  group.add(makeGoal(-hl), makeGoal(hl));
  return group;
}

function makeGoal(lineX: number): THREE.Group {
  const g = new THREE.Group();
  // dir points from goal mouth into the pitch.
  const dir = lineX < 0 ? 1 : -1;
  // Post centres on the goal-line paint (0.12m wide) so the posts straddle it —
  // pitch face at the inner edge, outer face at the outer edge. No air gap.
  const mouthX = lineX;

  const white = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.35, metalness: 0.08 });
  const postGeo = new THREE.CylinderGeometry(POST_R, POST_R, GOAL_HEIGHT, 10);
  const left = new THREE.Mesh(postGeo, white);
  left.name = "goal-post";
  left.position.set(mouthX, GOAL_HEIGHT / 2, -GOAL_WIDTH / 2);
  const right = left.clone();
  right.position.z = GOAL_WIDTH / 2;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(POST_R, POST_R, GOAL_WIDTH, 10), white);
  bar.name = "goal-bar";
  bar.rotation.x = Math.PI / 2;
  bar.position.set(mouthX, GOAL_HEIGHT, 0);
  g.add(left, right, bar);

  // Real openings between cords. Adjacent panels sample the same knots
  // along their seams, with no diagonal wireframe or translucent sheet.
  const cord = new THREE.LineBasicMaterial({color:0xf8fff9,transparent:true,opacity:.46,depthWrite:false});
  const nx=16, ny=20, nz=60;
  function panel(name:string, cols:number, rows:number, point:(i:number,j:number)=>number[]) {
    const xyz:number[]=[], links:number[]=[];
    for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++){
      const k=xyz.length/3;
      xyz.push(...point(i,j));
      if(i) links.push(k-1,k);
      if(j) links.push(k-cols-1,k);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(links);
    const lines=new THREE.LineSegments(geometry,cord);
    lines.name=name;
    lines.position.x=lineX-dir*GOAL_DEPTH;
    lines.rotation.y=-dir*Math.PI/2;
    g.add(lines);
  }
  // Local X runs across the goal, local Z points out behind the net.
  const across=(i:number)=>GOAL_WIDTH*(i/nz-.5);
  const depth=(i:number)=>GOAL_DEPTH*(i/nx-1);
  const height=(j:number)=>GOAL_HEIGHT*j/ny;
  panel("back-net",nz,ny,(i,j)=>[across(i),height(j),0]);
  panel("net-roof",nz,nx,(i,j)=>[across(i),GOAL_HEIGHT,depth(j)]);
  for(const side of [-1,1]) panel("net-side",nx,ny,(i,j)=>[side*GOAL_WIDTH/2,height(j),depth(i)]);
  return g;
}

export function netRipple(goals:THREE.Group,x:number,y:number,z:number,speed:number,panel:NetHit["panel"]="back") {
  const end=x<0?-1:1;
  const goal=goals.children[end<0?0:1];
  const buffers=goal.children.filter(o=>o instanceof THREE.LineSegments).map(o=>{
    const pos=(o as THREE.LineSegments).geometry.getAttribute("position") as THREE.BufferAttribute;
    return {pos,rest:pos.array.slice(),waves:[] as {age:number; speed:number; panel:NetHit["panel"]; axis:number; sign:number; weights:Float32Array; delay:Float32Array}[]};
  });
  function strike(hit:NetHit){
    for(const {pos,rest,waves} of buffers){
      const weights=new Float32Array(pos.count), delay=new Float32Array(pos.count);
      const axis=hit.panel==="back"?2:hit.panel==="roof"?1:0;
      const sign=axis===0 ? -end*Math.sign(hit.z) : 1;
      for(let i=0;i<pos.count;i++){
        const u=rest[3*i], v=rest[3*i+1], d=rest[3*i+2]+GOAL_DEPTH;
        const distance=Math.hypot(u+end*hit.z,v-hit.y,d-(Math.abs(hit.x)-HALF_LENGTH));
        // Pin the turf, mouth and top rear support corners. The seams flex together.
        const pin=Math.max(0,Math.min(1,v/.18,d/.24,
          Math.hypot(GOAL_WIDTH/2-Math.abs(u),GOAL_HEIGHT-v,GOAL_DEPTH-d)/.32));
        weights[i]=pin*Math.exp(-.78*distance);
        delay[i]=Math.max(0,distance-.24)/12;
      }
      waves.push({age:0,speed:hit.speed,panel:hit.panel,axis,sign,weights,delay});
    }
  }
  strike({panel,x,y,z,speed});
  function step(dt:number){
    let active=false;
    for(const {pos,rest,waves} of buffers){
      pos.array.set(rest);
      for(const wave of waves){
        wave.age+=dt;
        if(wave.age>=.95) continue;
        active=true;
        for(let i=0;i<pos.count;i++){
          const t=wave.age-wave.delay[i];
          if(t<=0 || wave.weights[i]<.002) continue;
          const ripple=.003*wave.speed*Math.sin(31*t)*Math.exp(-6*t)*Math.min(1,10*wave.delay[i]);
          pos.array[3*i+wave.axis]+=wave.sign*wave.weights[i]*(netStretch(wave.panel,wave.speed,t)+ripple);
        }
      }
      pos.needsUpdate=true;
    }
    return active;
  }
  return Object.assign(step,{strike,end});
}
