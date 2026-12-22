import * as THREE from "three";
import type { TeamKit } from "../../data/schema";
import { CORNER_RUN,CORNER_RISE,cornerHeight,type TableLayout } from "./TableLayouts";
import type { TableRodState } from "./TableRod";
import type { TableBallState } from "./TableBall";

const enamel = (color: string | number) => new THREE.MeshStandardMaterial({color,roughness:.37,metalness:.06});

function part(parent: THREE.Group, geometry: THREE.BufferGeometry, mat: THREE.Material,
  x: number, y: number, z: number, name=""): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry,mat);
  mesh.name = name;
  mesh.position.set(x,y,z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

// Each mould is cloned along its rod, sharing the paint and geometry.
function striker(kit: TeamKit, split: boolean, keeper: boolean): THREE.Group {
  const model = new THREE.Group();
  model.name = "foosball-striker";
  const shirt = enamel(keeper ? "#f1ae29" : kit.shirt);
  const shorts = enamel(kit.shorts), socks = enamel(kit.socks);
  const trim = enamel(kit.trim || "#ffffff"), boots = enamel(0x17212b);
  const skin = enamel(0xc38660), hair = enamel(0x302720);
  const torso = part(model,new THREE.CylinderGeometry(.193,.142,.38,12),shirt,0,.05,0);
  torso.scale.x = .77;
  part(model,new THREE.CylinderGeometry(.15,.155,.13,12),shorts,0,-.18,0).scale.x=.8;
  part(model,new THREE.CylinderGeometry(.095,.124,.055,12),trim,0,.255,0);
  part(model,new THREE.SphereGeometry(.128,14,10),skin,0,.38,0).scale.y=1.13;
  part(model,new THREE.SphereGeometry(.135,14,7,0,Math.PI*2,0,1.3),hair,-.008,.392,0);
  part(model,new THREE.BoxGeometry(.04,.046,.04),skin,.124,.38,0);
  for (const side of [-1,1]) {
    part(model,new THREE.CapsuleGeometry(.066,.14,3,8),shirt,0,.082,.18*side).rotation.x=.22*side;
    part(model,new THREE.CapsuleGeometry(.046,.093,3,8),skin,.033,-.07,.181*side).rotation.z=.32;
    part(model,new THREE.SphereGeometry(.014,6,5),boots,.116,.416,.051*side);
  }
  for (const side of split ? [-1,1] : [0]) {
    const z = .105*side;
    part(model,new THREE.BoxGeometry(.133,.245,split?.09:.19),socks,0,-.36,z);
    part(model,new THREE.BoxGeometry(.143,.036,split?.095:.20),trim,0,-.322,z);
    part(model,new THREE.BoxGeometry(.202,.135,split?.115:.294),boots,.022,-.54,z,"kick-foot");
  }
  return model;
}

export class TableVisual {
  readonly group = new THREE.Group();
  private ballMesh: THREE.Mesh;
  private rows: THREE.Group[] = [];
  private sleeves: THREE.MeshStandardMaterial[] = [];
  private shadow: THREE.Mesh;
  private rollAxis = new THREE.Vector3();

  constructor(private layout: TableLayout, kits: {home:TeamKit;away:TeamKit}) {
    const {dims} = layout;
    const bank=new THREE.MeshStandardMaterial({color:0x276948,side:THREE.DoubleSide,roughness:.75});
    for(const sx of [-1,1]) for(const sz of [-1,1]){
      const geo=new THREE.BufferGeometry();
      geo.setAttribute("position",new THREE.Float32BufferAttribute([
        0,CORNER_RISE,0,-sx*CORNER_RUN,0,0,0,0,-sz*CORNER_RUN,
      ],3));
      geo.computeVertexNormals();
      part(this.group,geo,bank,sx*dims.length/2,.006,sz*dims.width/2,"corner-ramp");
    }
    const chrome = new THREE.MeshStandardMaterial({color:0xcedbe4,metalness:.48,roughness:.25});
    const split = layout.id==="SPANISH_CLASSIC" || layout.id==="VALENCIAN";
    const bars = new THREE.CylinderGeometry(dims.rodRadius,dims.rodRadius,dims.width+.68,12);
    const bearing = new THREE.CylinderGeometry(.14,.14,.24,14);
    const hub = new THREE.CylinderGeometry(.092,.092,.54,12);
    for (const spec of layout.rods) {
      const axis = new THREE.Group();
      axis.position.set(spec.x,dims.playY+.65,0);
      this.group.add(axis);
      part(axis,bars,chrome,0,0,0,"steel-rod").rotation.x = Math.PI/2;
      const kit = kits[spec.side];
      const paint = enamel(kit.shirt);
      this.sleeves.push(paint);
      for (const end of [-1,1]) {
        part(axis,bearing,paint,0,0,end*(dims.width/2+.12)).rotation.x=Math.PI/2;
      }
      const row = new THREE.Group();
      axis.add(row);
      this.rows.push(row);
      const mould = striker(kit,split,spec.role==="GK");
      part(mould,hub,paint,0,0,0).rotation.x=Math.PI/2;
      if (spec.side==="away") mould.rotation.y = Math.PI;
      for (let i=0;i<spec.men;i++) row.add(mould.clone());
    }
    this.ballMesh = part(this.group,new THREE.SphereGeometry(dims.ballRadius,24,16),enamel(0xfffbe9),0,0,0,"foosball");
    // Twelve dark panels give the small ball a readable rolling motion.
    const patches = new THREE.IcosahedronGeometry(1,0);
    const normals = patches.getAttribute("position");
    const unique = new Set<string>();
    const panel = new THREE.CircleGeometry(dims.ballRadius*.32,5);
    const ink = enamel(0x20323e);
    for (let i=0;i<normals.count;i++) {
      const dir = new THREE.Vector3().fromBufferAttribute(normals,i);
      const key = dir.toArray().join(",");
      if (unique.has(key)) continue;
      unique.add(key);
      const patch = new THREE.Mesh(panel,ink);
      patch.position.copy(dir).multiplyScalar(dims.ballRadius*1.004);
      patch.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),dir);
      this.ballMesh.add(patch);
    }
    patches.dispose();
    this.shadow = part(this.group,new THREE.CircleGeometry(dims.ballRadius*1.14,20),
      new THREE.MeshBasicMaterial({color:0x05140c,transparent:true,opacity:.43,depthWrite:false}),0,.025,0);
    this.shadow.castShadow=false;
    this.shadow.rotation.x=-Math.PI/2;
  }

  sync(rods: TableRodState[], ball: TableBallState, home: number[], away: number[]): void {
    const dx = ball.x-this.ballMesh.position.x, dz = ball.z-this.ballMesh.position.z;
    const travel = Math.hypot(dx,dz);
    if (travel > 0 && travel < 1) {
      this.ballMesh.rotateOnWorldAxis(this.rollAxis.set(dz,0,-dx).normalize(),travel/ball.radius);
    }
    this.ballMesh.position.set(ball.x,ball.y,ball.z);
    this.shadow.position.set(ball.x,.025+cornerHeight(this.layout.dims,ball.x,ball.z),ball.z);
    this.shadow.visible = ball.y>0 && Math.abs(ball.x)<this.layout.dims.length/2;
    rods.forEach((rod,i)=>{
      const row=this.rows[i];
      row.rotation.z=rod.angle;
      row.position.z=rod.slide*rod.maxSlide;
      row.children.forEach((man,j)=>{ man.position.z=rod.manZs[j]; });
      const active=(rod.spec.side==="home"?home:away).includes(rod.spec.index);
      this.sleeves[i].emissive.setHex(active ? 0xffb224 : 0);
    });
  }

  dispose(): void {
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    this.group.traverse(obj=>{
      if (obj instanceof THREE.Mesh) {
        resources.add(obj.geometry);
        for (const mat of [obj.material].flat()) resources.add(mat);
      }
    });
    resources.forEach(x=>x.dispose());
    this.group.removeFromParent();
  }
}
