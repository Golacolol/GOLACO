import * as THREE from "three";
import meshData from "./athlete.json";

// MakeHuman HM08 regions in tenths of a millimetre. See studio/ASSETS.md.
function region(key: keyof typeof meshData, side=1) {
  const {positions,indices}=meshData[key];
  const g=new THREE.BufferGeometry();
  const coords=new Float32Array(positions.length);
  for(let i=0;i<coords.length;i++) coords[i]=positions[i]*(i%3===0?side:1)/10000;
  // Pull the concealed ends inside the kit to keep the fabric clear when flexed.
  const smooth=THREE.MathUtils.smoothstep;
  for(let i=0;i<coords.length;i+=3){
    const y=coords[i+1];
    if(key==="leg"){
      const taper=1-.31*smooth(y,-.30,-.21)-.32*(1-smooth(y,-.51,-.45));
      coords[i]*=taper; coords[i+2]*=taper;
    }else if(key==="head"){
      const neck=1-smooth(y,-.15,-.10);
      coords[i]*=1-.36*neck;
      coords[i+2]=coords[i+2]*(1-.28*neck)+.005*neck;
    }
  }
  const triangles=indices.slice();
  if(side<0) for(let i=0;i<triangles.length;i+=3){
    const a=triangles[i]; triangles[i]=triangles[i+1]; triangles[i+1]=a;
  }
  g.setIndex(triangles);
  g.setAttribute("position",new THREE.BufferAttribute(coords,3));
  g.computeVertexNormals();
  return g;
}

export function athleteShapes(){
  return {head:region("head"), arms:[region("arm",-1),region("arm")],
    legs:[region("leg",-1),region("leg")]};
}

export function fitHead(head:THREE.Object3D, geometry:THREE.BufferGeometry,crop:THREE.BufferGeometry){
  for(const part of [...head.children]){
    const side=Math.sign(part.position.x);
    switch(part.name){
      case "face": (part as THREE.Mesh).geometry=geometry; break;
      case "eye":
        part.position.set(side*.032,-.002,.088);
        part.rotation.y=side*.21;
        part.scale.set(1.13,.91,1);
        break;
      case "brow":
        part.position.set(side*.034,.014,.096);
        part.scale.set(.023,.0033,.0035);
        part.rotation.set(0,side*.29,-side*.11);
        break;
      case "hair":
        (part as THREE.Mesh).geometry=crop;
        part.rotation.x=0; part.scale.x=Math.max(1,part.scale.x); part.scale.z=Math.max(1,part.scale.z);
        break;
      case "nape": part.scale.set(.066,.067,.047); break;
      case "chin": case "jaw": break;
      case "lid":
        part.position.set(side*.032,.002,.089);
        part.scale.set(.013,.001,.002);
        part.rotation.y=side*.22;
        break;
      case "mouth":
        part.position.set(0,-.071,.103);
        part.scale.set(.021,.0009,.0016); break;
      case "ear": case "nose": case "concha": case "nostril":
        part.removeFromParent(); break;
    }
  }
}
