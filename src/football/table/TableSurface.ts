import * as THREE from "three";
import { GOAL_DEPTH, GOAL_WIDTH } from "../constants";
import { BOARD } from "../stadium/AdvertisingBoards";
import type { Stadium } from "../stadium/Stadium";
import { goalRamp, type TableDims } from "./TableLayouts";

// The table ball is wider than the football net is deep at stadium scale.
// Keep the posts on the line and extend the net and boards behind the chute.
export function openGoalChutes(stadium:Stadium,dims:TableDims,scale:number) {
  const line=stadium.record.pitchLength/2;
  const ramp=goalRamp(dims);
  const lip=ramp.start*scale;
  const depth=dims.goalDepth*scale, half=dims.goalWidth*scale/2;
  const factor=depth/GOAL_DEPTH;
  stadium.goals.scale.set(factor,half*2/GOAL_WIDTH,half*2/GOAL_WIDTH);
  stadium.goals.children.forEach((goal,i)=>{
    goal.position.x=(i===0?-1:1)*line*(1/factor-1);
  });
  for(const board of stadium.ads.group.children) {
    if(Math.abs(board.position.x)>line)
      board.position.x=Math.sign(board.position.x)*(line+depth+.85+BOARD.thickness/2);
  }

  // Cut the two existing ground layers, preserving the turf texture's UVs.
  for(const name of ["grass","surround"]){
    const mesh=stadium.group.getObjectByName(name) as THREE.Mesh<THREE.PlaneGeometry>;
    const {width,height}=mesh.geometry.parameters;
    const w=width/2,h=height/2;
    const outline=new THREE.Shape();
    outline.moveTo(-w,-h);outline.lineTo(w,-h);
    outline.lineTo(w,-half);outline.lineTo(lip,-half);outline.lineTo(lip,half);
    outline.lineTo(w,half);outline.lineTo(w,h);outline.lineTo(-w,h);
    outline.lineTo(-w,half);outline.lineTo(-lip,half);outline.lineTo(-lip,-half);
    outline.lineTo(-w,-half);outline.closePath();
    const surface=new THREE.ShapeGeometry(outline);
    const pos=surface.getAttribute("position"),uv=surface.getAttribute("uv");
    for(let i=0;i<pos.count;i++) uv.setXY(i,pos.getX(i)/width+.5,pos.getY(i)/height+.5);
    mesh.geometry.dispose();
    (mesh as THREE.Mesh).geometry=surface;
    mesh.rotation.x=-Math.PI/2;
    if(w>line+depth) for(const sign of [-1,1]){
      const apron=new THREE.Mesh(new THREE.PlaneGeometry(w-line-depth,half*2),mesh.material);
      apron.rotation.x=-Math.PI/2;
      apron.position.set(sign*(w+line+depth)/2,mesh.position.y,0);
      stadium.group.add(apron);
    }
  }
  const wall=new THREE.MeshStandardMaterial({color:0x17232a,roughness:.7});
  const bottom=new THREE.MeshBasicMaterial({color:0x020608});
  const rim=new THREE.MeshStandardMaterial({color:0xc6d3d8,metalness:.55,roughness:.32});
  for(const sign of [-1,1]){
    const box=new THREE.Group();
    box.name="goal-chute";
    box.position.x=sign*(line+depth/2);
    const height=scale*1.25;
    function panel(w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material){
      const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      part.position.set(x,y,z);
      box.add(part);
    }
    const slope=new THREE.Mesh(new THREE.PlaneGeometry(scale*Math.hypot(ramp.run,ramp.drop),half*2),wall);
    slope.name="goal-ramp";
    slope.rotation.order="ZXY";
    slope.rotation.x=-Math.PI/2;
    slope.rotation.z=-sign*Math.atan2(ramp.drop,ramp.run);
    slope.position.set(sign*(lip+scale*ramp.run/2-line-depth/2),-scale*ramp.drop/2,0);
    box.add(slope);
    panel(depth,.12,2*half,0,-height,0,bottom);
    for(const edge of [-1,1]){
      const inset=edge===sign ? 0 : scale*ramp.drop;
      panel(.08,height-inset,half*2,edge*depth/2,-(height+inset)/2,0,wall);
      panel(depth,height,.08,0,-height/2,edge*half,wall);
      if(edge===sign) panel(.12,.07,half*2,edge*depth/2,.02,0,rim);
      panel(depth,.07,.12,0,.02,edge*half,rim);
    }
    stadium.group.add(box);
  }
}
