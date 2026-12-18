import * as THREE from "three";
import type { TeamRecord } from "../../data/schema";
import { teamBadgeAsset } from "../../ui/Portrait";

/** The badge is composited once per club. Each cloth has its own wave phase. */
export class HomeFlags {
  private readonly map: THREE.CanvasTexture;
  private readonly flags: {pole:THREE.Group; cloth:THREE.PlaneGeometry; cheer:{value:number}}[] = [];
  private disposed = false;

  constructor(team: TeamRecord) {
    const canvas=document.createElement("canvas");
    canvas.width=384;
    canvas.height=256;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle=team.primaryColor;
    ctx.fillRect(0,0,384,256);
    ctx.fillStyle=team.secondaryColor || "#fff";
    ctx.fillRect(0,16,384,13);
    ctx.fillRect(0,227,384,13);
    const field=()=>{
      ctx.fillStyle="#fff";
      ctx.beginPath();
      ctx.arc(192,128,96,0,2*Math.PI);
      ctx.fill();
    };
    field();
    ctx.fillStyle="#152535";
    ctx.font="bold 52px sans-serif";
    ctx.textAlign="center";
    ctx.fillText(team.abbreviation,192,147,161);
    this.map=new THREE.CanvasTexture(canvas);
    this.map.colorSpace=THREE.SRGBColorSpace;
    this.map.anisotropy=4;
    const url=teamBadgeAsset(team);
    if (url) {
      const image=new Image();
      image.crossOrigin="anonymous";
      image.onload=()=>{
        if(this.disposed) return;
        const scale=158/Math.max(image.width,image.height);
        const w=scale*image.width,h=scale*image.height;
        field();
        ctx.drawImage(image,192-w/2,128-h/2,w,h);
        this.map.needsUpdate=true;
      };
      image.src=url;
    }
  }

  place(stand:THREE.InstancedMesh,fan:{x:number;y:number;z:number;facing?:number}) {
    const pole=new THREE.Group();
    pole.name="Home supporter flag";
    pole.position.set(fan.x,fan.y+.42,fan.z);
    pole.rotation.order="YXZ";
    pole.rotation.y=fan.facing ?? 0;
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.024,.029,2.9,6),
      new THREE.MeshStandardMaterial({color:0xe2ded4}));
    shaft.position.y=1.45;
    const cloth=new THREE.PlaneGeometry(2.55,1.7,14,5).translate(1.275,2.02,0);
    const banner=new THREE.Mesh(cloth,new THREE.MeshStandardMaterial({
      map:this.map,side:THREE.DoubleSide,roughness:.94,
    }));
    pole.add(shaft,banner);
    stand.add(pole);
    this.flags.push({pole,cloth,cheer:stand.userData.cheer});
  }

  update(time:number) {
    this.flags.forEach(({pole,cloth,cheer},index)=>{
      const phase=time*(2.2+.13*index)+index*2.4;
      pole.rotation.z=.13+(.12+.18*cheer.value)*Math.sin(phase);
      const {position,uv}=cloth.attributes;
      for(let i=0;i<position.count;i++) {
        const u=uv.getX(i),v=uv.getY(i);
        const wave=phase*2.3-7*u+.9*v;
        position.setZ(i,u*(.28*Math.sin(wave)+.09*Math.sin(2*wave)));
        position.setY(i,1.17+1.7*v+u*(.08*Math.cos(wave)-.18*u));
      }
      position.needsUpdate=true;
      cloth.computeVertexNormals();
    });
  }

  dispose(){
    this.disposed=true;
    this.map.dispose();
    for(const {pole} of this.flags) {
      for(const child of pole.children) if(child instanceof THREE.Mesh) {
        child.geometry.dispose();
        child.material.dispose();
      }
      pole.removeFromParent();
    }
    this.flags.length=0;
  }
}
