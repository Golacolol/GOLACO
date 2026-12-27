import { profiles } from "./StandProfiles";
import { playersTunnel } from "./PlayersTunnel";
import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";

export const ARGYLE_GREEN = 0x07513e;
export type StandSide = "north" | "south" | "east" | "west";

/** A camera and every point of play lie on the pitch side of a visible
 * stand's front plane. Cut away both adjacent sides for corner cameras. */
export function hiddenSides(camera: THREE.Vector3) {
  const hidden = new Set<StandSide>();
  if (camera.z > HALF_WIDTH + 3) hidden.add("south");
  if (camera.z < -HALF_WIDTH - 3) hidden.add("north");
  if (camera.x > HALF_LENGTH + 3) hidden.add("east");
  if (camera.x < -HALF_LENGTH - 3) hidden.add("west");
  return hidden;
}

const letters: Record<string, number[]> = {
  A:[14,17,17,31,17,17,17], R:[30,17,17,30,20,18,17], G:[15,16,16,23,17,17,15],
  Y:[17,17,10,4,4,4,4], L:[16,16,16,16,16,16,31], E:[31,16,16,30,16,16,31],
  P:[30,17,17,30,16,16,16], F:[31,16,16,30,16,16,16], C:[15,16,16,16,16,16,15],
};
export function whiteSeat(side: StandSide, col: number, row: number, cols: number) {
  const word = side === "north" ? "ARGYLE" : "PAFC";
  const y = (side === "north" ? 12 : side === "south" ? 16 : 11) - row;
  const x = Math.floor((col - cols / 2) * (side === "south" || side === "west" ? -1 : 1) / 2 + word.length * 3.5);
  const letter = word[Math.floor(x / 7)];
  return !!letter && y >= 0 && y < 7 && x % 7 < 5 && !!(letters[letter][y] & (16 >> (x % 7)));
}

export function standSign(label: string, width: number, background = "#053d31") {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = background;
  ctx.fillRect(0,0,2048,96);
  ctx.fillStyle = "#f5f6ed";
  ctx.fillRect(0,3,2048,3);
  ctx.fillRect(0,90,2048,3);
  ctx.font = "900 67px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label,1024,72,1980);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width,1.26),new THREE.MeshBasicMaterial({map}));
  sign.name = label;
  sign.rotation.y = Math.PI;
  return sign;
}

export const homeStands=profiles.home_park!;
export const homeStandNames:Record<StandSide,string>={
  north:"LYNDHURST ROAD STAND",south:"MAYFLOWER GRANDSTAND",west:"DEVONPORT END",east:"BARN PARK END",
};
const cornerRoofHeight=homeStands.north.roof;
export const mayflowerFront=3;
export const mayflowerDepth=homeStands.south.depth+4-mayflowerFront;
export const mayflowerCentre=mayflowerFront+mayflowerDepth/2;

/** Suspend the screen from the Lyndhurst / Barn Park canopy. */
export function homeScreenMount(screen: THREE.Mesh, steel: THREE.Material) {
  const { width, height } = (screen.geometry as THREE.PlaneGeometry).parameters;
  const rail = new THREE.Mesh(new THREE.BoxGeometry(width + .3, .2, .52), steel);
  rail.position.set(0, height / 2 + .4, -.32);
  screen.add(rail);
  for (const sign of [-1, 1]) {
    const x = sign * width * .36;
    const rise = cornerRoofHeight - screen.position.y - rail.position.y;
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(.22, rise, .26), steel);
    hanger.position.set(x, rail.position.y + rise / 2, rail.position.z);
    screen.add(hanger);
  }
}

/** Fan-shaped north corners continue the level horseshoe roof and rake between the ends. */
export function homeCorner(sign: number) {
  const group = new THREE.Group();
  group.name = sign > 0 ? "Lyndhurst / Barn Park" : "Devonport / Lyndhurst";
  const unit = new THREE.BoxGeometry();
  const dummy = new THREE.Object3D();
  const count = 18;
  const inst = new THREE.InstancedMesh(unit,new THREE.MeshStandardMaterial({roughness:.74}), count*(homeStands.north.rows+2));
  const roof = new THREE.InstancedMesh(unit,inst.material,count*5);
  roof.name = "standRoof";
  let n = 0, top = 0;
  for (let c = 0; c < count; c++) {
    const angle = (c+.5)*Math.PI/(2*count);
    let batch = inst;
    const radial = (radius: number, y: number, depth: number, height: number, tint: number) => {
      dummy.position.set(sign*(HALF_LENGTH+Math.sin(angle)*radius),y,-HALF_WIDTH-Math.cos(angle)*radius);
      dummy.rotation.y = -sign*angle;
      dummy.scale.set((radius+depth*.5)*Math.PI/(2*count)*1.04,height,depth);
      dummy.updateMatrix();
      const index = batch === roof ? top++ : n++;
      batch.setMatrixAt(index,dummy.matrix);
      batch.setColorAt(index,new THREE.Color(tint));
    };
    for (let r = 0; r < homeStands.north.rows; r++) radial(8.6+r*.9,1.15+r*.62,.92,.4,c%6 === 0 ? 0xb7b7ac : ARGYLE_GREEN);
    radial(23.8,cornerRoofHeight/2,1,cornerRoofHeight,0x38564d);
    radial(8.6,.64,1,1.28,ARGYLE_GREEN);
    batch = roof;
    radial(7.3,cornerRoofHeight-1.08,.15,.12,0xabb3ac);
    radial(21,cornerRoofHeight-1.08,.15,.12,0xabb3ac);
    radial(15,cornerRoofHeight,19.6,.36,0xb1bcb9);
    radial(5.4,cornerRoofHeight-.4,.21,.68,ARGYLE_GREEN);
    radial(5.4,cornerRoofHeight-.8,.18,.1,0xfaf5df);
  }
  inst.count=n;
  roof.count=top;
  group.add(inst,roof);
  return group;
}

export function mayflowerDetails(group: THREE.Group) {
  const steel = new THREE.MeshStandardMaterial({color:0xf1f3e8});
  const green = new THREE.MeshStandardMaterial({color:ARGYLE_GREEN});
  const glass = new THREE.MeshStandardMaterial({color:0x244456,metalness:.35,roughness:.2});
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
    mesh.position.set(x,y,z);
    group.add(mesh);
  }
  box(0,6.75,8.22,74,2.66,2.7,green);
  box(0,6.81,6.83,73.8,1.75,.15,glass);
  for (let i=-12; i<=12; i++) box(i*3,6.81,6.72,.1,1.82,.13,steel);
  box(0,7.95,6.75,75,.32,.6,steel);
  const strip = standSign("P L Y M O U T H    A R G Y L E    F C",29);
  strip.position.set(0,6.8,6.67);
  group.add(strip);
  const top=homeStands.south.roof-.25;
  for(const x of [-33,-11,11,33]){
    box(x,(top+8)/2,8.3,.2,top-8,.2,steel);
    for(const sign of [-1,1]){
      const brace=new THREE.Mesh(new THREE.BoxGeometry(.17,4.55,.17),steel);
      brace.rotation.z=-sign*.78;
      brace.position.set(x+sign*1.6,top-1.6,8.3);
      group.add(brace);
    }
  }
  for(const sign of [-1,1]){
    box(sign*36.6,13.95,13.4,.32,12,12.8,green);
    box(sign*36.6,top-.12,11.5,.42,.35,17,steel);
  }
  // Players' entrance in the gap beside the two-tier grandstand.
  const entrance = playersTunnel(green.color);
  entrance.position.set(48,0,-2.1);
  group.add(entrance);
}

/** Distant planting and service buildings seen through the open south corners. */
export function parkSurrounds() {
  const group = new THREE.Group();
  group.name = "Central Park boundary";
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
    new THREE.MeshStandardMaterial({roughness:1,flatShading:true}),144);
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),56);
  const m = new THREE.Object3D();
  let count = 0;
  function block(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    m.position.set(x,y,z);
    m.rotation.set(0,0,0);
    m.scale.set(w,h,d);
    m.updateMatrix();
    blocks.setMatrixAt(count,m.matrix);
    blocks.setColorAt(count++,new THREE.Color(color));
  }
  for (let i=0; i<144; i++) {
    const angle = i*2.4;
    const height = 4+Math.sin(angle*1.14)*1.8;
    m.position.set((i%2 ? 1 : -1)*(39+i%31*1.74),height+1,75+Math.sin(angle)*12);
    m.scale.set(5+Math.sin(i),height+3,5.6);
    m.rotation.y = angle;
    m.updateMatrix();
    trees.setMatrixAt(i,m.matrix);
    trees.setColorAt(i,new THREE.Color().setHSL(.24+.06*Math.cos(i),.38,.075+.035*Math.sin(angle)));
  }
  // The open Mayflower corners look across the paths into Central Park.
  block(0,-.36,65,156,.52,48,0x385537);
  block(0,-.21,54,155,.28,19,0x515b57);
  for (const sign of [-1,1]) {
    block(sign*58,2.75,53,22,5.5,11,0x3b5049);
    block(sign*58,5.6,53,23,.4,12,0xb7c2bb);
    block(sign*58,3.7,47.4,21,1.8,.2,0x203036);
    block(sign*58,1.4,43,22,2.8,1,ARGYLE_GREEN);
    for (let i=0;i<12;i++) block(sign*(48+i*1.8),3.8,47.2,.12,2,.2,0xb4c8c5);
  }
  for (const sign of [-1,1]) {
    for (let i=0;i<12;i++) block(sign*(38+i*3.3),2.6,83,3.4,5.2+Math.cos(i),4,0x324e36);
  }
  blocks.count = count;
  group.add(trees,blocks);
  return group;
}
