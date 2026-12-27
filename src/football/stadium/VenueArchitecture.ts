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
    const deck=profiles.wembley!.north.roof;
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
          beam(anchor,new V(anchor.x*.68,deck,-45),.085,ivory);
          beam(anchor,new V(anchor.x*.7,deck,-74),.085,steel);
        }
      }
    });
  }

  if(id==="san_siro") {
    const bowl=profiles[id]!;
    const lower=bowl.north.roof+1.4, upper=lower+5;
    // Corner towers carry the lattice. The other seven serve the third ring.
    function tower(x:number,z:number,sides:StandSide[],corner=false){
      section("San Siro spiral tower",sides,(add,beam)=>{
        const h=corner?lower:bowl.north.roof-2;
        const r=corner?5.2:3.8;
        add(new THREE.CylinderGeometry(r,r+.15,h,32).translate(x,h/2,z),0x92938d);
        const steps=corner?144:120;
        for(let i=0;i<steps;i++){
          const t=i*Math.PI/12;
          add(new THREE.BoxGeometry(1.55,.42,(r+.6)*.29).rotateY(-t)
            .translate(x+(r+.55)*Math.cos(t),1+i*(h-2)/steps,z+(r+.55)*Math.sin(t)),0xd5d1c6);
        }
        if(corner){
          beam(new V(x,lower,z),new V(x,upper,z),2.9,red);
          // Bridge the access ramps to both concourses at the shorter orange end.
          const angle=Math.atan2(z,x);
          for(const height of [10,19]){
            add(new THREE.BoxGeometry(14,.8,4).rotateY(-angle)
              .translate(x-8*Math.cos(angle),height,z-8*Math.sin(angle)),0xc0c1bc);
          }
          const sx=Math.sign(x), sz=Math.sign(z);
          for(let i=0;i<7;i++){
            const px=sx*(56+i*4.5);
            add(new THREE.BoxGeometry(4.48,.26,29).translate(px,lower-.65,sz*53),i%2?0x97acb4:0xb9cbd0);
            beam(new V(px,lower-.4,sz*39),new V(px,lower-.4,sz*67),.18,steel);
          }
        }
      });
    }
    for(const x of [-86,86]) for(const z of [-67,67])
      tower(x,z,[x>0?"east":"west",z>0?"south":"north"],true);
    for(const x of [-36,0,36]) tower(x,-81,["north"]);
    for(const x of [-99,99]) for(const z of [-16,16]) tower(x,z,[x>0?"east":"west"]);
    for(const side of ["north","south","east","west"] as const) {
      section("San Siro red roof truss",[side],(add,beam)=>{
        const end=side==="east" || side==="west";
        const sign=side==="east" || side==="south" ? 1 : -1;
        const span=end?74:94;
        const at=(t:number,y:number)=>end?new V(sign*86,y,t):new V(t,y,sign*67);
        // Continuous external walkways link the towers behind the seating.
        const reach=end?34:52.5;
        const back=(end?62.7:44.2)+bowl[side].depth+3.2;
        for(const y of [10,19,...(side==="south"?[]:[28])]){
          const p=end?new V(sign*back,y,0):new V(0,y,sign*back);
          add(new THREE.BoxGeometry(end?3:2*reach,1.1,end?2*reach:3).translate(p.x,y,p.z),0xd2d1c9);
          add(new THREE.BoxGeometry(end?2.6:2*reach,1.7,end?2*reach:2.6).translate(p.x,y-1.4,p.z),0x4a5458);
        }
        for(const y of [lower,upper]){
          const p=at(0,y);
          add(new THREE.BoxGeometry(end?2:span*2,1,end?span*2:2).translate(p.x,y,p.z),red);
        }
        for(let i=0;i<24;i++){
          const t=span*(i/12-1);
          beam(at(t,i%2?upper:lower),at(t+span/12,i%2?lower:upper),.48,red);
          if(i%2===0 && Math.abs(t)<(end?35:54)){
            const lip=at(t,bowl[side].roof+.25);
            if(end) lip.x=sign*61; else lip.z=sign*42;
            beam(at(t,lower),lip,.23,steel);
            beam(at(t,lower),at(t,bowl[side].roof),.29,red);
          }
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
      // Keep the entrance behind the rear of the upper tier.
      const offset=44.2+profiles.old_wembley!.north.depth+8-72;
      const stone=0xe6deca, shade=0x404d57;
      const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>
        add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
      box(0,12,-72-offset,67,24,6,stone);
      box(0,24,-72-offset,68,.7,7,ivory);
      for(let i=-5;i<=5;i++) box(i*4.5,21,-68.9-offset,2.7,4,.4,shade);
      for(const x of [-29,29]){
        box(x,15,-72-offset,10,30,10,stone);
        for(const y of [24,30,33]) box(x,y,-72-offset,11,.62,11,ivory);
        for(const dx of [-3,0,3]){
          box(x+dx,27,-66.94-offset,1.55,3.8,.22,shade);
          box(x+dx,27,-77.06-offset,1.55,3.8,.22,shade);
        }
        for(const dx of [-4.6,4.6]) for(const dz of [-4.6,4.6])
          box(x+dx,29.4,-72-offset+dz,1.25,9.4,1.25,ivory);
        add(new THREE.CylinderGeometry(4.4,5.1,3,12).translate(x,31.5,-72-offset),stone);
        add(new THREE.SphereGeometry(4.85,20,10,0,Math.PI*2,0,Math.PI/2)
          .scale(1,.76,1).translate(x,33,-72-offset),ivory);
        beam(new V(x,36,-72-offset),new V(x,43,-72-offset),.105,steel);
        box(x+1.6,41.9,-72-offset,3.2,1.8,.08,ivory);
        box(x+1.6,41.9,-72-offset,3.2,.38,.1,red);
        box(x+1.25,41.9,-72-offset,.38,1.8,.1,red);
      }
    });
  }

  if(id==="maracana" || id==="stade_de_france" || id==="olympic_stadium_athens"){
    const paris=id==="stade_de_france", athens=id==="olympic_stadium_athens";
    const h=profiles[id]!.north.roof;
    const edge=(n:number)=>Math.sign(n)*Math.abs(n)**.69;
    const ring=(i:number,outer=false)=>{
      const angle=i*Math.PI/36;
      return new V((outer?109:60)*edge(Math.cos(angle)),h+(outer?5:1.2),
        (outer?90:41)*edge(Math.sin(angle)));
    };
    const name=paris?"Saint-Denis suspended roof":athens?"Athens cable roof":"Maracanã radial canopy";
    for(let q=0;q<8;q++){
      const side=(["east","south","south","west","west","north","north","east"] as const)[q];
      section(name,[side],(add,beam)=>{
        for(let i=q*9;i<(q+1)*9;i++){
          const a=ring(i),b=ring(i+1),c=ring(i,true),d=ring(i+1,true);
          const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,d]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          add(panel,i%3===0?0xc4d6de:0xe4e8ea);
          beam(a,b,.38,steel);
          beam(c,d,.6,ivory);
          beam(a,c,.13,steel);
          if(paris && i%4===2){
            const tip=c.clone().add(new V(0,14,0));
            beam(new V(c.x,0,c.z),tip,.58,steel);
            for(const delta of [-2,0,2]) beam(tip,ring(i+delta),.12,ivory);
          }
          if(id==="maracana"){
            const crown=c.clone().add(new V(0,4,0));
            beam(c,crown,.18,steel);
            beam(crown,d.clone().add(new V(0,4,0)),.34,ivory);
            beam(a,crown,.1,ivory);
          }
        }
      });
    }
    if(athens) for(const sign of [-1,1]){
      section("Athens twin arch",[sign<0?"north":"south"],(_,beam)=>{
        const arc=(i:number)=>{
          const t=i*Math.PI/48;
          return new V(113*Math.cos(t),1+(h+24)*Math.sin(t),sign*(56-18*Math.sin(t)));
        };
        for(let i=0;i<48;i++){
          const p=arc(i);
          beam(p,arc(i+1),1.12,ivory);
          if(i>=10 && i<=38) beam(p,new V(p.x,h+4,sign*72),.11,steel);
        }
      });
    }
  }

  if(id==="highbury"){
    section("Highbury Clock End",["east"],(add,beam)=>{
      const y=profiles.highbury!.east.roof+3.35;
      const centre=new V(59.5,y,0);
      for(const sign of [-1,1]) beam(new V(60,y-2,sign*1.2),new V(63,y-3.5,sign*1.2),.15,steel);
      add(new THREE.CylinderGeometry(2.45,2.45,.6,48).rotateZ(Math.PI/2).translate(59.95,y,0),0x29373c);
      add(new THREE.CircleGeometry(2.19,48).rotateY(-Math.PI/2).translate(59.6,y,0),0xfff6d4);
      const hand=(a:number,r:number)=>new V(59.5,y+r*Math.cos(a),r*Math.sin(a));
      for(let i=0;i<12;i++) beam(hand(i*Math.PI/6,1.76),hand(i*Math.PI/6,2.09),.085,0x15232b);
      beam(centre,hand(0,1.62),.09,0x15232b);
      beam(centre,hand(Math.PI/2,1.22),.135,0x15232b);
    });
  }

  const tracks:Record<string,number>={
    stadio_olimpico:0x497fa2,stadio_delle_alpi:0xa45947,olympiastadion_munich:0xad614b,
    olympisch_stadion_amsterdam:0xa65c48,rajko_mitic_stadium:0x985342,nsc_olimpiyskiy:0x497da6,
    olympic_stadium_athens:0x99554a,national_stadium_lagos:0xb26450,stade_louis_ii:0xb26953,
    el_monumental:0x9d5546,maksimir:0x9e5946,
  };
  if(tracks[id]){
    const alpi=id==="stadio_delle_alpi";
    const bowl=profiles[id]!;
    const top=bowl.north.roof;
    // Keep the radial frames outside the upper seating and above the roof lip.
    const edge=(n:number)=>Math.sign(n)*Math.abs(n)**.68;
    // Track apron in the available space behind the boards.
    section(alpi ? "Delle Alpi running track" : id==="stadio_olimpico" ? "Olimpico blue running track" : "Athletics track",[],(add)=>{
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
      strip(9,14,.012,tracks[id]);
      for(let i=0;i<=8;i++) strip(9+i*.625,9.05+i*.625,.018,ivory);
    });
    if(!alpi && id!=="stadio_olimpico") return features;
    if(alpi){
      // Folded panels hang between the cable ring and paired inclined pylons.
      const point=(i:number,outer:boolean)=>{
        const t=i*Math.PI/48;
        return new V((outer?106:60)*edge(Math.cos(t)),outer?top+6:top+1.3+(i%2)*1.6,
          (outer?87:41)*edge(Math.sin(t)));
      };
      for(let q=0;q<8;q++){
        const side=(["east","south","south","west","west","north","north","east"] as const)[q];
        section("Delle Alpi suspended roof",[side],(add,beam)=>{
          for(let i=q*12;i<(q+1)*12;i++){
            // Leave the centre of each curva open between the two wings.
            if(i%48<2 || i%48>=46) continue;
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
                const anchor=Math.max(2,Math.min(46,i%48+delta))+48*Math.floor(i/48);
                const foot=point(anchor,true);
                foot.y=0;
                beam(foot,tip,.58,0x427e82);
                beam(tip,point(anchor,false),.115,steel);
              }
              beam(tip,c,.15,steel);
            }
          }
        });
      }
      return features;
    }
    const ring=(i:number,outer:boolean)=>{
      const t=i*Math.PI/44;
      return new V((outer?105:61)*edge(Math.cos(t)),outer?top+5+2*Math.sin(t)**2:top+1,
        (outer?86:42)*edge(Math.sin(t)));
    };
    for(let q=0;q<8;q++){
      const side:StandSide=(["east","south","south","west","west","north","north","east"] as const)[q];
      section("Olimpico tension canopy",[side],(add,beam)=>{
        for(let i=q*11;i<(q+1)*11;i++){
          const a=ring(i,true),b=ring(i+1,true),c=ring(i,false),d=ring(i+1,false);
          const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,d]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          add(panel,i%2?0xe2e6e5:0xc4d3d8);
          beam(a,b,.68,steel);
          beam(c,d,.35,steel);
          const crown=a.clone().add(new V(0,4.8,0));
          beam(c,a,.22,steel);
          beam(c,crown,.12,ivory);
          beam(a,crown,.18,steel);
          beam(crown, b.clone().add(new V(0,4.8,0)),.29,ivory);
          for(const f of [.33,.66]) beam(c.clone().lerp(a,f),c.clone().lerp(crown,f),.08,steel);
          if(i%4===0) beam(new V(a.x,0,a.z),a,.44,steel);
        }
      });
    }
  }
  return features;
}
