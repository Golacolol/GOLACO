import { profiles } from "./StandProfiles";
import { leagueArchitecture } from "./PremierGrounds";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StandSide } from "./HomePark";

type Feature = {object:THREE.Group; sides:StandSide[]};
const V = THREE.Vector3;
const up = new V(0,1,0);
const ivory=0xe8ecef, steel=0x718697, red=0xbd2531;

/** Scale the landmark structures to the existing playable bowl. Split each
 * roof into camera-clippable sections, batching its steelwork by finish. */
export function venueArchitecture(id:string,deluxe=true):Feature[] {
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

  leagueArchitecture(id,section,deluxe);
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

  if(id==="anfield" || id==="old_trafford") {
    const kop=id==="anfield";
    // Each span sits on its own stand so the near-side cut never hides the far truss.
    for(const side of ["north","west","east","south"] as const) {
      const spec=profiles[id]![side];
      const end=side==="west" || side==="east";
      const sign=side==="west" || side==="north" ? -1 : 1;
      const half=end ? 37 : 55;
      const height=spec.roof+.4;
      const front=end ? 58.7 : 40.1;
      const name=kop ? (side==="north" ? "Anfield Main Stand" : side==="west" ? "The Kop" : side==="south" ? "Sir Kenny Dalglish Stand" : "Anfield Road End")
        : "Old Trafford lattice roof";
      section(name,[side],(add,beam)=>{
        const point=(u:number,y:number,d:number)=>end
          ? new V(sign*(front+d),height+y,u) : new V(u,height+y,sign*(front+d));
        const bays=end ? 14 : 20;
        const depth=spec.depth+3;
        const bow=kop && (side==="north" || side==="east");
        const chord=(i:number,top:boolean)=>{
          const t=i/bays;
          const rise=bow ? 1.1+(end?4.1:6.3)*4*t*(1-t) : kop ? 2.1 : 3.4;
          return point(half*(2*t-1),top ? rise : 0,kop ? 5 : top ? 3 : 1);
        };
        for(let i=0;i<bays;i++){
          const a=chord(i,false), b=chord(i+1,false), c=chord(i,true), d=chord(i+1,true);
          beam(a,b,.24,kop?red:ivory);
          beam(c,d,.29,ivory);
          beam(a,c,.115,ivory);
          beam(i%2?a:c,i%2?d:b,.15,ivory);
          const rear=point(end?a.z:a.x,.2,depth);
          if(!kop || i%2===0) beam(c,rear,.16,ivory);
          if(!kop) {
            // Cantilevered triangular frames and repeated rear supports.
            const high=rear.clone().add(new V(0,4.6,0));
            beam(c,high,.19,ivory);
            beam(high,rear,.19,ivory);
            beam(high,b,.105,steel);
            if(i%2===0) beam(high,new V(rear.x,0,rear.z),.31,ivory);
          }
        }
        beam(chord(bays,false),chord(bays,true),.15,ivory);
        const band=point(0,-.42,0);
        add(new THREE.BoxGeometry(end?.48:half*2,1.15,end?half*2:.48)
          .translate(band.x,band.y,band.z),kop?0x9e1224:0xcf1825);
        if(kop && side==="west"){
          // Sloping single-span Kop roof with daylight strips.
          for(let i=0;i<24;i++) add(new THREE.BoxGeometry(depth,.24,3.05)
            .rotateZ(-.13).translate(-front-depth/2,height+1.85,(i-11.5)*3.05),i%6===2?0xc5e2e8:0x87959e);
        }
      });
    }
  }

  if(id==="old_wembley"){
    section("Wembley Twin Towers",["north"],(add,beam)=>{
      const stone=0xe6deca, shade=0x404d57;
      const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>
        add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
      box(0,12,-72,67,24,6,stone);
      box(0,24,-72,68,.7,7,ivory);
      for(let i=-5;i<=5;i++) box(i*4.5,21,-68.9,2.7,4,.4,shade);
      for(const x of [-29,29]){
        box(x,15,-72,10,30,10,stone);
        for(const y of [24,30,33]) box(x,y,-72,11,.62,11,ivory);
        for(const dx of [-3,0,3]){
          box(x+dx,27,-66.94,1.55,3.8,.22,shade);
          box(x+dx,27,-77.06,1.55,3.8,.22,shade);
        }
        for(const dx of [-4.6,4.6]) for(const dz of [-4.6,4.6])
          box(x+dx,29.4,-72+dz,1.25,9.4,1.25,ivory);
        add(new THREE.CylinderGeometry(4.4,5.1,3,12).translate(x,31.5,-72),stone);
        add(new THREE.SphereGeometry(4.85,20,10,0,Math.PI*2,0,Math.PI/2)
          .scale(1,.76,1).translate(x,33,-72),ivory);
        beam(new V(x,36,-72),new V(x,43,-72),.105,steel);
        box(x+1.6,41.9,-72,3.2,1.8,.08,ivory);
        box(x+1.6,41.9,-72,3.2,.38,.1,red);
        box(x+1.25,41.9,-72,.38,1.8,.1,red);
      }
    });
  }

  if(id==="stadio_olimpico" || id==="stadio_delle_alpi") {
    const alpi=id==="stadio_delle_alpi";
    // Track apron in the available space behind the boards.
    section(alpi ? "Delle Alpi running track" : "Olimpico blue running track",[],(add)=>{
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
      strip(9,14,.012,alpi ? 0xa45947 : 0x497fa2);
      for(let i=0;i<=5;i++) strip(9+i,9.06+i,.018,ivory);
    });
    if(alpi){
      // Folded panels hang between the cable ring and paired inclined pylons.
      const point=(i:number,outer:boolean)=>{
        const t=i*Math.PI/48;
        const edge=(n:number)=>Math.sign(n)*Math.abs(n)**.72;
        return new V((outer?92:66)*edge(Math.cos(t)),outer?28:23.2+(i%2)*1.3,
          (outer?74:47)*edge(Math.sin(t)));
      };
      for(let q=0;q<8;q++){
        const side=(["east","south","south","west","west","north","north","east"] as const)[q];
        section("Delle Alpi suspended roof",[side],(add,beam)=>{
          for(let i=q*12;i<(q+1)*12;i++){
            const a=point(i,true), b=point(i+1,true), c=point(i,false), d=point(i+1,false);
            const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,d]);
            panel.setIndex([0,1,2,2,1,3]);
            panel.computeVertexNormals();
            add(panel,i%2?0xe7e6db:0xc4cdd1);
            beam(c,d,.24,steel);
            beam(a,b,.42,steel);
            beam(a,c,.15,ivory);
            if(i%6===3){
              const tip=a.clone().add(new V(0,12,0));
              for(const delta of [-2,2]){
                const foot=point(i+delta,true);
                foot.y=0;
                beam(foot,tip,.58,0x427e82);
                beam(tip,point(i+delta,false),.115,steel);
              }
              beam(tip,c,.15,steel);
            }
          }
        });
      }
      return features;
    }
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
