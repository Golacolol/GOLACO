import { fittedShirt } from "../football/players/FittedShirt";
import { shirtFonts, type ShirtPrint } from "../football/players/ShirtPrint";
import distanceIndices from "./athlete-distance.json";
import {athleteShapes,fitHead} from "./Athlete";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { kitSurnameFromName } from "./Portrait";
import { contrastingKitText } from "./kitContrast";
import type { TeamKit } from "../data/schema";
import type { PlayerRig } from "../football/players/PlayerVisual";

// Cross sections in millimetres, in the same local joint spaces as PlayerVisual.
// The UV seam sits on +Z to preserve the existing front/back kit artwork.
type Ring = [height: number, width: number, depth: number, centre?: number];
type Sculpt = (p: THREE.Vector3, angle: number) => void;
function surface(rows: Ring[], segments = 32, sculpt?: Sculpt) {
  const curve = new THREE.CatmullRomCurve3(rows.map(([y,w,d]) => new THREE.Vector3(w,y,d)));
  const steps = (rows.length-1)*2;
  const mesh = new THREE.CylinderGeometry(1,1,1,segments,steps,true);
  const {position,uv} = mesh.attributes;
  const p = new THREE.Vector3();
  for (let j=0;j<=steps;j++) {
    const t = 1-j/steps;
    const {x:w,y,z:d} = curve.getPoint(t);
    const k = t*(rows.length-1), i = Math.min(rows.length-2,Math.floor(k));
    const centre = THREE.MathUtils.lerp(rows[i][3]??0,rows[i+1][3]??0,k-i);
    for (let a=0;a<=segments;a++) {
      const angle = a*2*Math.PI/segments;
      p.set(w*Math.sin(angle),y,centre+d*Math.cos(angle));
      sculpt?.(p,angle);
      const n = j*(segments+1)+a;
      position.setXYZ(n,p.x/1000,p.y/1000,p.z/1000);
      uv.setY(n,(y-rows[0][0])/(rows[rows.length-1][0]-rows[0][0]));
    }
  }
  mesh.computeVertexNormals();
  const normal = mesh.attributes.normal;
  for (let a=0;a<position.count;a+=segments+1) {
    p.fromBufferAttribute(normal,a).add(new THREE.Vector3().fromBufferAttribute(normal,a+segments)).normalize();
    for (const i of [a,a+segments]) normal.setXYZ(i,p.x,p.y,p.z);
  }
  return mesh;
}

function bell(x:number, width:number) { return Math.exp(-((x/width)**2)); }

function face() {
  const shape = surface([
    [-118,1,2,61],[-114,26,25,56],[-105,46,53,35],[-95,58,64,26],
    [-80,66,75,16],[-71,69,81,12],[-64,70,84,11],[-56,72,88,7],
    [-48,75,92,4],[-39,78,94,3],[-30,81,97,1],[-20,83,99],
    [-10,83,99],[0,82,99],[10,82,100],[19,83,101],[39,83,100,-1],
    [67,81,93,-4],[89,73,81,-6],[107,56,63,-7],[120,32,36,-7],[125,1,1,-7],
  ],96,(p)=>{
    if (p.z<20) return;
    const x=Math.abs(p.x), y=p.y;
    // Bridge, tip, alae, eye sockets, brow ridge, cheeks and chin.
    p.z += 13*bell(x,10)*bell(y+19,29) + 20*bell(x,11)*bell(y+35,9)
      + 10*bell(x-11,6)*bell(y+40,6) - 5*bell(x-32,17)*bell(y,10)
      + 5*bell(x-32,22)*bell(y-13,7) + 5*bell(x-48,20)*bell(y+24,16)
      + 5*bell(x,23)*bell(y+102,12) + 4*bell(x,21)*bell(y+65,10);
  });
  return shape;
}

// The crew neck drops at the sternum and stays high behind the neck.
function neckline(p:THREE.Vector3,a:number) {
  p.y-=Math.max(0,Math.cos(a))**2*45*THREE.MathUtils.smoothstep(p.y,465,575);
}

function cloth(p:THREE.Vector3,a:number) {
  const x=Math.abs(p.x), y=p.y, front=Math.max(0,Math.cos(a));
  const ripple=3*bell(y-98,65)*Math.sin(.095*y+4*Math.sin(3*a))+
    1.8*Math.sin(11*a+.011*y)*bell(y-190,170)+
    2.4*Math.sin(y*.104+x*.056)*bell(x-158,34)*bell(y-328,72);
  p.x+=Math.sin(a)*ripple;
  // Flatten the front across the ribs, with a subtle dip at the sternum.
  p.z+=Math.cos(a)*ripple+front*(13*bell(x-101,69)*bell(y-405,68)
    -4*bell(x,25)*bell(y-409,55)+4*bell(x-75,61)*bell(y-485+x*.18,15));
  neckline(p,a);
}

function relaxedHand(glove:boolean) {
  // Left/right are mirrored at the wrist. Fingertips curl towards the thigh.
  const palm=surface([[-96,4,18],[-89,16,35],[-77,19,42],[-58,21,43],
    [-34,22,38],[-12,21,30],[9,23,29],[28,22,26],[39,12,15],[43,.1,.1]],20,(p)=>{
    p.x-=5*bell(p.y+65,31)*bell(p.z,24);
  });
  const pieces:THREE.BufferGeometry[]=[palm];
  for(let finger=0;finger<4;finger++){
    const length=[56,72,79,73][finger];
    const radius=[8.3,9,9.6,9.2][finger];
    const start=[-73,-79,-81,-78][finger];
    const z=(finger-1.5)*20;
    const curl=[1.25,1.09,.95,.73][finger];
    pieces.push(surface([[-100,1,1],[-96,6,6],[-86,7,7],[-71,7.7,7.8],
      [-60,7.4,7.4],[-43,8.4,8.2],[-30,8.1,8.1],[0,10,9.6],[13,8,8]],12,p=>{
      const t=-p.y/100, angle=t*curl;
      p.x=p.x*radius/9+5-(1-Math.cos(angle))*length/curl;
      p.y=start-Math.sin(angle)*length/curl;
      p.z=p.z*radius/9+z*(1+.09*t);
    }));
  }
  pieces.push(surface([[-96,1,1],[-93,8,8],[-83,10,10],[-65,11,11],
    [-48,14,14],[-30,16,17],[-11,9,9]],14,p=>{
      const t=-p.y/96;
      p.z+=12+40*Math.sin(t*1.53);
      p.x-=6+19*t*t;
    }));
  const hand=mergeGeometries(pieces);
  return glove ? hand.scale(1.28,1.12,1.24) : hand;
}

function weighted(shape: THREE.BufferGeometry, joint:number, spread:number) {
  const pos = shape.attributes.position;
  const indices = new THREE.Uint16BufferAttribute(new Uint16Array(pos.count*4),4);
  const weights = new THREE.Float32BufferAttribute(new Float32Array(pos.count*4),4);
  for (let i=0;i<pos.count;i++) {
    const w = THREE.MathUtils.smoothstep(pos.getY(i),joint-spread,joint+spread);
    indices.setXYZW(i,0,1,0,0);
    weights.setXYZW(i,w,1-w,0,0);
  }
  return shape.setAttribute("skinIndex",indices).setAttribute("skinWeight",weights);
}

// Initialised only on opening the studio. All preview players share these meshes.
function buildShapes() {
  const anatomy=athleteShapes();
  for(const arm of anatomy.arms) weighted(arm,-.308,.067);
  for(const leg of anatomy.legs) weighted(leg,-.43,.061);
  return {
    anatomy,
    crop:surface([[0,77,95,-4],[6,83,105,-5],[24,84,109,-6],[55,83,110,-6],[84,74,99,-5],[105,58,78,-4],[120,30,44,-4],[126,.1,.1]],32,(p,a)=>{
      const front=Math.cos(a);
      p.y+=(48*front+3*front*front-4*Math.cos(6*a))*(1-THREE.MathUtils.smoothstep(p.y,0,97));
      const texture=.95*Math.sin(29*a+p.y*.6);
      p.z+=front*texture; p.x+=Math.sin(a)*texture;
    }),
    face:face(),
    detail:new THREE.SphereGeometry(1,12,8),
    hand:relaxedHand(false),glove:relaxedHand(true),
    jersey:surface([[17,164,108],[32,179,117],[54,181,120],[84,172,116],
      [125,164,111],[184,163,107],[239,171,110],[307,187,113],
      [362,207,118,3],[404,219,121,3],[448,225,116,2],[481,226,110],
      [505,219,102],[521,195,94],[540,151,84],[557,113,78],[570,83,72],[576,70,66]],32,cloth),
    collar:surface([[562,102,80],[567,98,79],[575,82,73],[580,71,67],[579,63,60]],24,neckline),
    neck:surface([[-108,81,64],[-83,83,67],[-59,80,65],[-39,68,60],[-17,58,53],
      [7,54,50],[39,55,53],[64,59,57]],20,(p,a)=>{
        p.z+=3*bell(Math.abs(p.x)-32-p.y*.27,7)*Math.max(0,Math.cos(a));
      }),
    sleeve:surface([[-202,63,68],[-180,68,71],[-157,67,72],[-123,71,77],
      [-84,76,83],[-40,80,90],[-8,80,88],[16,73,79],[34,60,66],[47,38,46],[52,1,1]],18,
      (p,a)=>{p.z+=2*Math.sin(p.y*.14+4*a)*bell(p.y+144,44);}),
    cuff:surface([[-206,65,70],[-203,67,71],[-190,68,72],[-186,68,72]],16),
    arm:weighted(surface([[-580,18,23],[-565,26,30],[-539,27,32],[-480,32,37],
      [-416,43,48],[-375,47,51],[-343,45,48],[-312,41,44,-4],[-296,42,46],
      [-268,46,52,3],[-221,54,60,4],[-174,59,63],[-124,55,58]]),-.308,.067),
    leg:weighted(surface([[-524,45,49],[-488,53,55],[-460,54,57,2],
      [-432,55,64,7],[-406,57,65,6],[-379,62,66,3],[-351,69,72],
      [-294,76,82],[-246,82,89],[-193,85,93],[-139,84,89]],
      32,(p,a)=>{p.z+=5*bell(p.y+430,22)*Math.max(0,Math.cos(a))**6;}),-.43,.061),
    shorts:surface([[-233,89,99],[-218,94,100],[-178,96,103],[-136,97,110,-4],
      [-83,100,115,-8],[-21,96,114,-9],[34,82,97,-5],[55,64,74]],
      18,(p,a)=>{p.z+=2*Math.sin(10*a+p.y*.018)*bell(p.y+150,65);}),
    sock:surface([[-400,37,40],[-343,37,43],[-313,39,43],[-280,40,45,-3],
      [-230,48,55,-9],[-173,61,69,-14],[-125,65,71,-12],[-84,61,64,-5],[-48,53,57]],
      18,(p,a)=>{const d=1.6*bell(p.y+314,32)*Math.sin(p.y*.42+Math.sin(3*a));
        p.x+=d*Math.sin(a);p.z+=d*Math.cos(a);}),
  };
}
let shared: ReturnType<typeof buildShapes> | undefined;
type Part = THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
const part = (root:THREE.Object3D,name:string)=>root.getObjectByName(name) as Part;

function bend(upper:THREE.Object3D, lower:THREE.Object3D, shape:THREE.BufferGeometry,
              material:THREE.Material, name:string, width:number) {
  // Child bones inherit the existing animation pivots, so there is only one
  // source of pose data. Blend continuously through the elbow or kneecap.
  const a = new THREE.Bone(), b = new THREE.Bone();
  upper.add(a);
  lower.add(b);
  const skin = new THREE.SkinnedMesh(shape,material);
  skin.name=name;
  upper.add(skin);
  upper.updateWorldMatrix(true,true);
  skin.bind(new THREE.Skeleton([a,b]),skin.matrixWorld);
  // The studio replaces the separate muscle meshes with blended skin.
  // Apply girth to the skin bones only, leaving the animation pivots alone.
  a.scale.set(width,1,width);
  const taper = 1+(width-1)*.55;
  b.scale.set(taper,1,taper);
  skin.frustumCulled=false;
  return skin;
}

// Use a second, transparent pass on the exact jersey surface. The kit image
// can finish loading asynchronously without overwriting the player's name.
function surname(jersey:Part, name:string, kit:TeamKit, print?:ShirtPrint) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width=1024;
  canvas.height=512;
  const ctx=canvas.getContext("2d");
  if (!ctx) return;

  const ink = contrastingKitText(kit.shirt,kit.numberColor);
  const size = Math.round(34*THREE.MathUtils.clamp(print?.nameSize ?? 1,.65,1.4));
  const labelText = print?.name?.trim().toUpperCase() || kitSurnameFromName(name);
  ctx.font = `900 ${size}px ${shirtFonts[print?.nameFont ?? "classic"]}`;
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  if (print?.namePlate) {
    const width = Math.min(216,ctx.measureText(labelText).width)+24;
    ctx.fillStyle = contrastingKitText(ink);
    ctx.fillRect(512-width/2,107-size*.6,width,size*1.2);
  }
  ctx.fillStyle=ink;
  ctx.fillText(labelText,512,107,216);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const label=new THREE.Mesh(jersey.geometry,new THREE.MeshStandardMaterial({
    map,roughness:.84,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
  label.name="studioSurname";
  jersey.add(label);
}

// Share positions, normals and joint weights. Only the index buffers change.
const distantGeometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function distantPart(mesh: THREE.Mesh, region: "head" | "arm", mirrored = false) {
  const full = mesh.geometry;
  let reduced = distantGeometry.get(full);
  if (!reduced) {
    reduced = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(full.attributes)) reduced.setAttribute(name, attr);
    const indices = distanceIndices[region].slice();
    if (mirrored) for (let i=0; i<indices.length; i+=3) {
      [indices[i], indices[i+1]] = [indices[i+1], indices[i]];
    }
    reduced.setIndex(indices);
    distantGeometry.set(full, reduced);
  }
  return { mesh, full, reduced };
}

const figures = new WeakMap<THREE.Object3D, {
  distant: boolean;
  parts: ReturnType<typeof distantPart>[];
  label?: THREE.Object3D;
}>();

export function updateFigureDetail(root: THREE.Object3D, camera: THREE.Vector3) {
  const figure = figures.get(root);
  if (!figure) return;
  const distance = figure.distant ? 16 : 19;
  const distant = root.position.distanceToSquared(camera) > distance * distance;
  if (figure.distant === distant) return;
  figure.distant = distant;
  for (const part of figure.parts) part.mesh.geometry = distant ? part.reduced : part.full;
  if (figure.label) figure.label.visible = !distant;
}

export function disposeStudioFigure(root: THREE.Object3D) {
  root.traverse(obj => {
    if (obj instanceof THREE.SkinnedMesh && (obj.name === "armSkin" || obj.name === "legSkin")) {
      obj.skeleton.dispose();
    }
    if (obj instanceof THREE.Mesh && obj.name === "studioSurname") {
      obj.material.map.dispose();
      obj.material.dispose();
    }
  });
}

export function applyStudioFigure(rig:PlayerRig,name:string,kit:TeamKit,athlete=true,print?:ShirtPrint) {
  if (rig.group.userData.useSkinned) return;
  const shapes = shared ??= buildShapes();
  const {torso} = rig;
  const faceMesh = part(torso,"face");
  const head = faceMesh.parent!;
  faceMesh.geometry=shapes.face;
  head.position.set(0,.736,.012);
  part(torso,"collar").geometry=shapes.collar;
  part(torso,"neck").position.set(0,.605,.001);
  const jersey=part(torso,"jersey");
  jersey.geometry=rig.group.userData.female ? fittedShirt(shapes.jersey) : shapes.jersey;
  surname(jersey,name,kit,print);
  part(torso,"neck").geometry=shapes.neck;
  part(head,"nose").removeFromParent();
  const lip = part(head,"mouth");
  lip.geometry=shapes.detail;
  lip.position.set(0,-.066,.098);
  lip.scale.set(.024,.0018,.0026);
  const shade = faceMesh.material.clone();
  shade.color.multiplyScalar(.48);
  const detail = (name:string,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const m = new THREE.Mesh(shapes.detail,shade);
    m.name=name;
    m.position.set(x,y,z);
    m.scale.set(w,h,d);
    head.add(m);
    return m;
  };
  for (const child of [...head.children]) {
    const side=Math.sign(child.position.x);
    if (child.name==="eye") {
      child.position.set(side*.032,-.001,.088);
      child.scale.set(1.16,1.04,1);
      detail("lid",side*.032,.003,.088,.015,.0016,.003).rotation.y=side*.39;
      detail("nostril",side*.008,-.042,.11,.003,.0018,.002);
    } else if (child.name==="brow") {
      child.position.set(side*.034,.014,.097);
      child.rotation.z=-side*.08;
    } else if (child.name==="ear") {
      child.position.set(side*.081,-.016,-.005);
      detail("concha",side*.092,-.016,-.003,.004,.015,.008);
    }
  }
  if(athlete) fitHead(head,shapes.anatomy.head,shapes.crop);
  const parts = athlete ? [distantPart(faceMesh,"head")] : [];
  if (athlete) figures.set(rig.group, { distant:false, parts, label:jersey.getObjectByName("studioSurname") });
  for (const arm of [rig.leftArm,rig.rightArm]) {
    const fore=part(arm,"forearm").parent!;
    const upper=part(arm,"upperArm");
    part(arm,"sleeve").geometry=shapes.sleeve;
    part(arm,"cuff").geometry=shapes.cuff;
    const glove=part(fore,"glove");
    const hand=glove || part(fore,"hand");
    hand.geometry=glove ? shapes.glove : shapes.hand;
    hand.position.set(0,-.265,0);
    hand.rotation.set(-.04,hand.scale.x*.28,-hand.scale.x*.075);
    if(glove) part(fore,"gloveStrap").position.y=-.01;
    part(arm,"elbow").removeFromParent();
    part(arm,"forearm").removeFromParent();
    upper.removeFromParent();
    const anatomicalArm=athlete && !glove && upper.material===faceMesh.material;
    if(anatomicalArm) hand.removeFromParent();
    const skin = bend(arm,fore,anatomicalArm?shapes.anatomy.arms[Number(arm.position.x>0)]:shapes.arm,upper.material,"armSkin",upper.scale.x);
    if (anatomicalArm) parts.push(distantPart(skin,"arm",arm.position.x<0));
  }
  for (const leg of [rig.leftLeg,rig.rightLeg]) {
    const calf=part(leg,"knee").parent!;
    const thigh=part(leg,"thigh");
    part(leg,"shorts").geometry=shapes.shorts;
    part(calf,"sock").geometry=shapes.sock;
    part(calf,"knee").removeFromParent();
    thigh.removeFromParent();
    bend(leg,calf,athlete?shapes.anatomy.legs[Number(leg.position.x>0)]:shapes.leg,thigh.material,"legSkin",thigh.scale.x);
    leg.rotation.y=Math.sign(leg.position.x)*.105;
  }
}
