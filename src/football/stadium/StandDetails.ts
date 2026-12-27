import { joinedCorner } from "./GroundCorners";
import { profiles } from "./StandProfiles";
import { mayflowerCentre, mayflowerDepth, whiteSeat } from "./HomePark";
import * as THREE from "three";
import { standCrowdGrid } from "./Crowd";
import type { StadiumRecord } from "../../data/schema";

/** Local +Z runs up the rake. One instanced draw per finish, per stand. */
export function dressStand(group: THREE.Group, venue: StadiumRecord, width: number, rows: number,
  depth: number, rise: number, rot: number, colour: THREE.Color, covered: boolean) {
  const side = rot === Math.PI ? "north" : rot === 0 ? "south" : rot > 0 ? "east" : "west";
  const town = venue.id === "bickland_park";
  const spec=profiles[venue.id]?.[side];
  const grid = standCrowdGrid(side, town ? "one" : venue.standConfiguration);
  const homePark = venue.id === "home_park";
  const mayflower = homePark && side === "south";
  const white: THREE.Matrix4[] = [];
  const unit = new THREE.BoxGeometry();
  const dummy = new THREE.Object3D();
  const steel: THREE.Matrix4[] = [], seats: THREE.Matrix4[] = [], lights: THREE.Matrix4[] = [];
  const trusses: THREE.Matrix4[] = [];
  const stripe: THREE.Matrix4[] = [], steps: THREE.Matrix4[] = [], glass: THREE.Matrix4[] = [];
  function box(batch: THREE.Matrix4[], x: number,y: number,z: number,w: number,h: number,d: number,
    angle = 0, pitch = 0) {
    dummy.position.set(x,y,z);
    dummy.rotation.set(pitch,0,angle);
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    batch.push(dummy.matrix.clone());
  }
  for (let c = 0; c < grid.cols; c++) {
    const x = (c - grid.cols/2) * grid.colPitch * (rot > 0 ? -1 : 1);
    for (let r = 0; r < rows; r++) {
      const upper = mayflower && r >= 8;
      if (upper && Math.abs(x)>35.6) continue;
      const y = 1.34 + r*rise + (spec?.lift(r)??0), z = r*depth + (upper ? 2.2 : 0);
      const seat = homePark && whiteSeat(side,c,r,grid.cols) ? white : seats;
      if (c % 15 === 0) {
        box(steps,x,y-.04,z,.83,.12,depth);
        box(steps,x,y+rise*.5,z+depth*.35,.83,.12,depth*.44);
        if (r%3 === 0) box(steel,x+.39,y+.44,z,.055,.92,.055);
      } else if (town && side !== "north") {
        if (r===2 && c%5===2) {
          box(steel,x,y+.84,z+.35,4.1,.07,.07);
          for(const dx of [-1.85,1.85]) box(steel,x+dx,y+.42,z+.35,.07,.84,.07);
        }
      } else {
        box(seat,x,y+.32,z+.32,.53,.49,.09,0,.14);
        box(seat,x,y+.12,z+.08,.53,.11,.46);
      }
    }
    if (c%15 === 0 && !mayflower) {
      let from=0;
      for(const to of [...(spec?.breaks??[]),rows]){
        const mid=(from+to-1)/2;
        box(steel,x+.39,2.21+mid*rise+(spec?.lift(from)??0),mid*depth,
          .05,.06,(to-from-1)*Math.hypot(rise,depth),0,-Math.atan2(rise,depth));
        from=to;
      }
    }
  }
  box(stripe,0,.68,-.48,width,1.29,.21);
  box(steps,0,1.24,-.61,width,.07,.08);
  box(steel,0,1.95,-.53,width,.06,.06);
  const canopy = mayflower ? 73 : width;
  const front = mayflower ? 3.25 : -2.2;
  const bays = Math.ceil(canopy/5), span = canopy/bays;
  const back = rows*depth + (homePark && side === "south" ? 2.5 : 0);
  const roof = spec?.roof ?? (rows*rise+6.1+(mayflower?2.5:0));
  // Close exposed end elevations. Glazed wind screens sit above the
  // stepped masonry so there is still daylight between Anfield's roofs.
  if(spec && !homePark && (venue.id==="anfield" || venue.standConfiguration==="four" || venue.id==="ewood_park")){
    const masonry:THREE.Matrix4[]=[];
    for(const sign of [-1,1]){
      if(joinedCorner(venue.id,side,sign)) continue;
      const x=sign*(width/2+.1);
      for(let r=0;r<rows;r++){
        const y=1.48+r*rise+spec!.lift(r);
        box(masonry,x,y/2,r*depth,.4,y,depth+.01);
        box(steps,x,y,r*depth,.48,.15,depth);
        const height=roof-y-.28;
        box(glass,x,y+height/2,r*depth,.16,height,depth);
        if(r%3===0) box(steel,x,y+height/2,r*depth,.32,height,.16);
      }
      box(steel,x,roof-.25,back/2,.44,.45,back+1);
      box(steel,x,roof/2,-.42,.38,roof,.33);
    }
    mount("Stand gables",masonry,venue.id==="anfield"?0x8b3d30:colour.clone().multiplyScalar(.58));
  }
  for(const r of mayflower?[]:spec?.breaks??[]){
    const top=1.15+r*rise+spec!.lift(r), z=r*depth-.38;
    box(stripe,0,top-.22,z,canopy,.64,.26);
    box(steps,0,top-.57,z-.1,canopy,.08,.15);
    box(glass,0,top-1.73,z+.13,canopy,2.3,.25);
    for(let i=0;i<=bays;i++) box(steel,i*span-canopy/2,top-1.73,z,.14,2.3,.25);
  }
  for (let i = 0; i <= bays; i++) {
    const x = i*span-canopy/2;
    box(steel,x,1.59,-.53,.055,.75,.055);
    if (!covered) continue;
    box(steel,x,roof-1.75,back-.15,.22,3.65,.22);
    if (i === bays) continue;
    box(glass,x+span/2,roof-2.67,back-.06,span-.23,1.8,.13);
    for (const sign of [-1,1]) {
      box(trusses,x+span*(sign < 0 ? .25 : .75),roof-.78,front,
        Math.hypot(span/2,1.12),.095,.12,sign*Math.atan2(1.12,span/2));
      if (sign>0) box(lights,x+span/2,roof-1.46,back-.34,span*.65,.09,.16);
    }
    if (i%2 === 0) box(trusses,x,roof-.37,mayflower ? mayflowerCentre : rows*depth*.42,.16,.4,mayflower ? mayflowerDepth-.2 : rows*depth+4);
  }
  if (covered) {
    box(trusses,0,roof-1.36,front,canopy,.15,.25);
    box(stripe,0,roof-.24,front-.16,canopy,.33,.16);
    box(steps,0,roof-.47,front-.16,canopy,.08,.16);
  }
  function mount(name: string, transforms: THREE.Matrix4[], tint: THREE.ColorRepresentation, glow = false) {
    if (!transforms.length) return;
    const material = new THREE.MeshStandardMaterial({color:tint, roughness:.64,
      emissive:glow ? 0xffedcc : 0, emissiveIntensity:glow ? .85 : 0});
    const mesh = new THREE.InstancedMesh(unit,material,transforms.length);
    mesh.name = name;
    transforms.forEach((m,i) => mesh.setMatrixAt(i,m));
    group.add(mesh);
  }
  mount("seatLettering",white,0xf8f9eb);
  mount("foldingSeats",seats,colour.clone().multiplyScalar(.69));
  mount("accessSteps",steps,0xd7d6c9);
  mount("standRoof",trusses,0x89969c);
  mount("trussAndRails",steel,0x89969c);
  mount("clubFascia",stripe,colour);
  mount("hospitalityGlass",glass,0x395261);
  mount("standLights",lights,0xfff6de,true);
}

/** Standing seams, rooflights, end caps and guttering in one draw per canopy.
 * The parent carries the venue's sightline clipping and roof visibility. */
export function dressCanopy(roof: THREE.Mesh<THREE.BoxGeometry>, trim: THREE.Color) {
  const {width,depth,height}=roof.geometry.parameters;
  const bays=Math.max(4,Math.round(width/4.6));
  const pitch=width/bays;
  const parts=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({roughness:.64,metalness:.14}),bays*9+8);
  parts.name="canopy-panels";
  const transform=new THREE.Matrix4();
  let count=0;
  function strip(x:number,z:number,w:number,h:number,d:number,tint:THREE.ColorRepresentation) {
    transform.makeScale(w,h,d).setPosition(x,height/2+h/2,z);
    parts.setMatrixAt(count,transform);
    parts.setColorAt(count++,new THREE.Color(tint));
  }
  for(let i=0;i<bays;i++) {
    const x=-width/2+(i+.5)*pitch;
    strip(x,0,pitch-.085,.038,depth-.28,[0xb6c2c9,0xa6b5bf,0xb0bec5,0x9fadb7][i%4]);
    strip(x-pitch/2+.04,0,.08,.14,depth-.15,0x738791);
    for(const offset of [-.25,0,.25]) strip(x+pitch*offset,0,.055,.085,depth-.3,0xdce3e6);
    if(i%3===1){
      strip(x,-depth*.12,pitch*.55,.14,depth*.46,0x4f6a78);
      for(const offset of [-1,0,1]) strip(x,-depth*.12+offset*depth*.15,pitch*.48,.17,depth*.135,0x92b4c2);
    }
  }
  for(const side of [-1,1]){
    strip(side*(width/2-.09),0,.18,.16,depth,0xe0e6e8);
    strip(0,side*(depth/2-.1),width,.16,.2,0x627580);
  }
  strip(0,-depth/2+.39,width,.1,.36,trim);
  strip(0,depth*.26,width,.095,.12,0xe2eaeb);
  parts.count=count;
  roof.add(parts);
}
