import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StandSide } from "./HomePark";

type Feature = {object:THREE.Group; sides:StandSide[]};
const V = THREE.Vector3;
const up = new V(0,1,0);
const ivory=0xe8ecef, steel=0x718697, red=0xbd2531;

/** Scale the landmark structures to the existing playable bowl. Split each
 * roof into camera-clippable sections, batching its steelwork by finish. */
export function venueArchitecture(id:string):Feature[] {
  const features:Feature[]=[];
  function section(name:string,sides:StandSide[],build:(add:(g:THREE.BufferGeometry,colour:number)=>void,
    beam:(a:THREE.Vector3,b:THREE.Vector3,r:number,colour:number)=>void)=>void) {
    const object=new THREE.Group();
    object.name=name;
    const parts=new Map<number,THREE.BufferGeometry[]>();
    function add(g:THREE.BufferGeometry,colour:number){
      if(!parts.has(colour)) parts.set(colour,[]);
      parts.get(colour)!.push(g);
    }
    function beam(a:THREE.Vector3,b:THREE.Vector3,r:number,colour:number){
      const delta=b.clone().sub(a);
      const centre=a.clone().lerp(b,.5);
      const rod=new THREE.CylinderGeometry(r,r,delta.length(),7);
      rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,delta.normalize()));
      add(rod.translate(centre.x,centre.y,centre.z),colour);
    }
    build(add,beam);
    for(const [color,shapes] of parts) {
      const mesh=new THREE.Mesh(mergeGeometries(shapes),new THREE.MeshStandardMaterial({
        color,roughness:.62,metalness:.16,side:THREE.DoubleSide,
      }));
      if(sides.length) mesh.name="standRoof";
      object.add(mesh);
    }
    features.push({object,sides});
  }

  if(id==="wembley") {
    section("Wembley lattice arch",["north"],(_,beam)=>{
      function point(i:number,k:number){
        const t=i*Math.PI/48, a=k*Math.PI/2;
        return new V((95+1.75*Math.cos(a))*Math.cos(t),
          1+(74+1.75*Math.cos(a))*Math.sin(t),-66-24*Math.sin(t)+1.75*Math.sin(a));
      }
      for(let i=0;i<48;i++) {
        for(let k=0;k<4;k++){
          beam(point(i,k),point(i+1,k),.29,ivory);
          beam(point(i,k),point(i+1,k+1),.115,ivory);
          beam(point(i,k),point(i,k+1),.1,steel);
        }
        if(i>=10 && i<=38 && !(i%2)){
          const anchor=point(i,3);
          beam(anchor,new V(anchor.x*.82,22.6,-45),.085,ivory);
          beam(anchor,new V(anchor.x*.88,22.6,-67),.085,steel);
        }
      }
    });
  }

  if(id==="san_siro") {
    for(const x of [-70,70]) for(const z of [-53,53]) {
      section("San Siro spiral tower",[x>0?"east":"west",z>0?"south":"north"],(add,beam)=>{
        add(new THREE.CylinderGeometry(5.2,5.35,32,32).translate(x,16,z),0x92938d);
        for(let i=0;i<144;i++){
          const t=i*Math.PI/12;
          add(new THREE.BoxGeometry(1.85,.42,1.55).rotateY(-t)
            .translate(x+5.55*Math.cos(t),1+i*.205,z+5.55*Math.sin(t)),0xc9c6bc);
        }
        beam(new V(x,31,z),new V(x,35,z),2.9,red);
      });
    }
    for(const side of ["north","south","east","west"] as const) {
      section("San Siro red roof truss",[side],(add,beam)=>{
        const end=side==="east" || side==="west";
        const sign=side==="east" || side==="south" ? 1 : -1;
        const span=end?65:84;
        const at=(t:number,y:number)=>end?new V(sign*70,y,t):new V(t,y,sign*53);
        for(const y of [30,35]){
          const p=at(0,y);
          add(new THREE.BoxGeometry(end?2:span*2,1,end?span*2:2).translate(p.x,y,p.z),red);
        }
        for(let i=0;i<24;i++){
          const t=span*(i/12-1);
          beam(at(t,i%2?35:30),at(t+span/12,i%2?30:35),.48,red);
          if(!(i%3)) beam(at(t,30),at(t,side==="north"?22:side==="south"?12:19),.22,steel);
        }
      });
    }
  }

  if(id==="stadio_olimpico") {
    // Track apron in the available space behind the boards.
    section("Olimpico blue running track",[],(add)=>{
      const track=(r:number)=>{
        const path=new THREE.Path();
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2;
          path.absarc(i===0||i===3?48:-48,i<2?29:-29,r,a,a+Math.PI/2,false);
        }
        path.closePath();
        return path;
      };
      const strip=(inner:number,outer:number,y:number,color:number)=>{
        const shape=new THREE.Shape(track(outer).getPoints(24));
        shape.holes.push(track(inner));
        add(new THREE.ShapeGeometry(shape,24).rotateX(-Math.PI/2).translate(0,y,0),color);
      };
      strip(9,14,.012,0x497fa2);
      for(let i=0;i<=5;i++) strip(9+i,9.06+i,.018,ivory);
    });
    const ring=(i:number,outer:boolean)=>{
      const t=i*Math.PI/48;
      return new V((outer?97:76)*Math.cos(t),outer?31+2*Math.sin(t)**2:24,(outer?80:59)*Math.sin(t));
    };
    for(let q=0;q<8;q++){
      const side:StandSide=(["east","south","south","west","west","north","north","east"] as const)[q];
      section("Olimpico tension canopy",[side],(add,beam)=>{
        for(let i=q*12;i<(q+1)*12;i++){
          const a=ring(i,true),b=ring(i+1,true),c=ring(i,false),d=ring(i+1,false);
          const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,d]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          add(panel,i%2?0xe2e6e5:0xc4d3d8);
          beam(a,b,.68,steel);
          beam(c,d,.35,steel);
          beam(c,a,.22,steel);
          if(!(i%3)){
            const tip=a.clone().add(new V(0,5,0));
            beam(new V(a.x,0,a.z),tip,.44,steel);
            beam(tip,c,.095,ivory);
          }
        }
      });
    }
  }
  return features;
}
