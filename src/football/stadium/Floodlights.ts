import { profiles } from "./StandProfiles";
import * as THREE from "three";
import type { StadiumRecord } from "../../data/schema";
import type { StandSide } from "./HomePark";
import { grounds } from "./PremierGrounds";

type Rig = {object:THREE.Group; sides:StandSide[]};
const V=THREE.Vector3;
const up=new V(0,1,0);
const steel=0x89959c, graphite=0x263339, aluminium=0xc3cdd1;

/** One structural batch and one optical batch per independently clipped side.
 * The existing pitch lighting supplies the light, so fixture count has no
 * impact on the number of lights in the player and grass shaders. */
export function floodlights(record:StadiumRecord):Rig[] {
  if(!record.floodlights) return [];
  const compact=record.id==="bickland_park" || record.standConfiguration==="one";
  const deluxe=record.standConfiguration==="deluxe";
  const profile=grounds[record.id];
  const towers=compact || profile?.roof==="posts" ||
    (!deluxe && profile?.ends[0]!=="" && (!profile || ["truss","gable","ridge"].includes(profile.roof))) ||
    ["old_wembley","highbury","highfield_road","goodison_park"].includes(record.id);
  const rigs:Rig[]=[];
  for(let i=0;i<4;i++){
    const sx=i%2?1:-1, sz=i<2?-1:1;
    const side=(["north","south","west","east"] as const)[i];
    if(!towers && side==="west" && profile?.ends[0]==="") continue;
    const object=new THREE.Group();
    const sides:StandSide[]=towers?[sz<0?"north":"south",sx<0?"west":"east"]:[side];
    const frame:THREE.Matrix4[]=[], colours:number[]=[], lenses:THREE.Matrix4[]=[];
    const part=new THREE.Object3D();
    function box(p:THREE.Vector3,w:number,h:number,d:number,colour:number,rotation=new THREE.Quaternion(),lens=false){
      part.position.copy(p);
      part.quaternion.copy(rotation);
      part.scale.set(w,h,d);
      part.updateMatrix();
      if(lens) lenses.push(part.matrix.clone());
      else {frame.push(part.matrix.clone());colours.push(colour);}
    }
    function beam(a:THREE.Vector3,b:THREE.Vector3,r:number,colour=steel){
      const v=b.clone().sub(a);
      box(a.clone().lerp(b,.5),r,v.length(),r,colour,new THREE.Quaternion().setFromUnitVectors(up,v.normalize()));
    }
    // Local +Z points at the pitch. Recessed split lenses sit below the visor.
    function bank(x:number,y:number,cols:number,rows:number,scale:number,tilt:number){
      const q=new THREE.Quaternion().setFromAxisAngle(new V(1,0,0),tilt);
      const at=(u:number,v:number,z:number)=>new V(u,v,z).multiplyScalar(scale).applyQuaternion(q).add(new V(x,y,0));
      const width=cols*1.04;
      for(const sign of [-1,1]) beam(at(sign*width*.45,-rows*.44,-.34),at(sign*width*.45,rows*.44,-.34),.105*scale);
      for(let j=0;j<rows;j++){
        const v=(j-(rows-1)/2)*.87;
        beam(at(-width/2,v,-.28),at(width/2,v,-.28),.13*scale);
        for(let c=0;c<cols;c++){
          const u=(c-(cols-1)/2)*1.04;
          box(at(u,v,0),.94*scale,.73*scale,.45*scale,graphite,q);
          box(at(u,v+.355,.12),.98*scale,.07*scale,.53*scale,aluminium,q);
          for(const sign of [-1,1])
            box(at(u+sign*.21,v,.235),.38*scale,.56*scale,.04*scale,0xffffff,q,true);
        }
      }
    }
    if(towers){
      object.name=compact?"Community floodlight":"Lattice floodlight";
      const x=sx*(compact?49:deluxe?78:69), z=sz*(compact?45:deluxe?60:53);
      object.position.set(x,0,z);
      object.rotation.y=Math.atan2(-x,-z);
      if(compact){
        beam(new V(),new V(0,15,-.32),.22);
        beam(new V(-1.25,14.3,-.3),new V(1.25,14.3,-.3),.14);
        bank(0,14.85,3,2,.83,.36);
      }else{
        const h=deluxe?36:29;
        const leg=(a:number,b:number,k:number)=>new V(a*(1.85-1.16*k),h*k,b*(1.85-1.16*k)-.9);
        for(const a of [-1,1]) for(const b of [-1,1]){
          beam(leg(a,b,0),leg(a,b,1),.21);
          for(let r=0;r<10;r++){
            const p=leg(a,b,r/10);
            if(a===1) beam(p,leg(-a,b,r/10),.09);
            if(b===1) beam(p,leg(a,-b,r/10),.09);
            beam(p,leg(-a,b,(r+1)/10),.1);
            beam(p,leg(a,-b,(r+1)/10),.1);
          }
        }
        box(new V(0,h,-.8),8.3,.18,2.9,graphite);
        for(const a of [-1,1]){
          beam(new V(0,h-3,-1),new V(3.7*a,h,-1),.2);
          beam(new V(3*a,h,-1),new V(3*a,h+4,-1),.17);
          beam(new V(3*a,h+3,-1),new V(3*a,h+3,0),.16);
        }
        for(let j=-4;j<=4;j++) beam(new V(j,h,-2.15),new V(j,h+1.1,-2.15),.07);
        beam(new V(-4,h+1.1,-2.15),new V(4,h+1.1,-2.15),.08);
        bank(0,h+2.48,8,5,.94,.43);
      }
    }else{
      object.name="Roof floodlight gantry";
      const end=i>=2, sign=i%2?1:-1;
      const spec=profiles[record.id]?.[side];
      const height=spec?spec.roof:deluxe?(end?19.74:i===0?22.22:11.86):(end?15.38:i===0?16.54:14.22);
      const front=deluxe?(end?58.8:40.3):(end?57.3:39);
      object.position.set(end?sign*front:0,height,end?0:sign*front);
      object.rotation.y=end?-sign*Math.PI/2:i===0?0:Math.PI;
      // Mount above the roof lip on low terraces to keep the lenses clear.
      const bankY=height<11.3?.85:-1.65;
      const count=end?4:6, pitch=deluxe?16:14;
      for(let n=0;n<count;n++){
        const x=(n-(count-1)/2)*pitch;
        for(const a of [-1,1]){
          const p=new V(x+a*2,bankY+.13,-.32);
          beam(p,new V(p.x,0,-1),.12);
          beam(p,new V(p.x,0,-3),.1);
        }
        bank(x,bankY,deluxe?8:6,2,.72,.52);
      }
    }
    for(const [matrices,optical] of [[frame,false],[lenses,true]] as const){
      const material=new THREE.MeshStandardMaterial(optical?
        {color:0x92a6b0,emissive:compact?0xffe2b5:0xe4f3ff,emissiveIntensity:0,roughness:.26}:
        {roughness:.53,metalness:.36});
      const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,matrices.length);
      mesh.name=optical?"Floodlight lenses":"Floodlight steelwork";
      matrices.forEach((m,j)=>{
        mesh.setMatrixAt(j,m);
        if(!optical) mesh.setColorAt(j,new THREE.Color(colours[j]));
      });
      object.add(mesh);
    }
    rigs.push({object,sides});
  }
  return rigs;
}
