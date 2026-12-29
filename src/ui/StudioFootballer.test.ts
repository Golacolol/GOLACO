/** @vitest-environment jsdom */
import { prepareKick, strikeSetup } from "../football/players/KickTechnique";
import * as THREE from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PlayerAttributes } from "../data/schema";
import { Player } from "../football/players/Player";
import { createPlayerVisual, updatePlayerAnimation } from "../football/players/PlayerVisual";
import { applyStudioFigure, updateFigureDetail, disposeStudioFigure } from "./StudioFootballer";

beforeEach(()=>{
  const ctx=new Proxy({measureText:()=>({width:60}),createLinearGradient:()=>({addColorStop(){}})},{
    get:(o,k)=>Reflect.get(o,k)??(()=>undefined),
  });
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
});
afterEach(()=>{vi.restoreAllMocks();});

function figure(gk=false) {
  const kit={shirt:gk?"#e8d44d":"#005241",shorts:"#ffffff",socks:"#007a3d",trim:"#ffffff"};
  const slot=gk?"GK":"ST";
  const p=new Player({id:"test",name:"Test Player",displayName:"Test Player",shirtNumber:9,side:"home",
    position:slot,slot,attrs:{stamina:85} as PlayerAttributes,overall:75});
  const rig=createPlayerVisual(p,kit,gk);
  p.mesh=rig.group;
  return {kit,p,rig};
}

it("keeps the match rig intact, shares kit artwork and isolates name printing",()=>{
  const match=figure(),preview=figure(),keeper=figure(true);
  for(const {rig,p,kit} of [preview,keeper]) applyStudioFigure(rig,p.name,kit);
  const get=(row:ReturnType<typeof figure>,name:string)=>row.rig.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
  expect(get(match,"armSkin")).toBeUndefined();
  expect(get(match,"jersey").material.map).toBe(get(preview,"jersey").material.map);
  expect(get(preview,"jersey").geometry).not.toBe(get(match,"jersey").geometry);
  expect(get(preview,"studioSurname").material.map).not.toBe(get(keeper,"studioSurname").material.map);
  expect(get(keeper,"glove")).toBeTruthy();
  expect(get(keeper,"armSkin").material.color.getHexString()).toBe("e8d44d");
  expect(get(preview,"sock").material.color.getHexString()).toBe("007a3d");
  expect(get(keeper,"face").geometry).toBe(get(preview,"face").geometry);
});

it("blends elbow and knee vertices through both bones during a turn",()=>{
  const {rig,p,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  p.facing=1.2;
  p.vx=4;
  updatePlayerAnimation(p,.04,1);
  rig.group.updateMatrixWorld(true);
  let count=0;
  rig.group.traverse(obj=>{
    if (!(obj instanceof THREE.SkinnedMesh)) return;
    count++;
    const {skinWeight,position}=obj.geometry.attributes;
    let mixed=0, error=0;
    for (let i=0;i<position.count;i++) {
      const w=skinWeight.getX(i);
      error=Math.max(error,Math.abs(1-w-skinWeight.getY(i)));
      if (w>0 && w<1) mixed++;
      const v=obj.getVertexPosition(i,new THREE.Vector3());
      if (!Number.isFinite(v.length()) || v.length()>.72) throw Error("Invalid limb position");
    }
    expect(mixed).toBeGreaterThan(30);
    expect(error).toBeLessThan(.000001);
  });
  expect(count).toBe(4);
});

it("keeps the detailed outfield player within the inspection budget and binds the fingers to the forearm",()=>{
  const {rig,p,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  let triangles=0;
  rig.group.traverseVisible(obj=>{
    if(obj instanceof THREE.Mesh && obj.material.opacity>0){
      triangles+=(obj.geometry.index?.count??obj.geometry.attributes.position.count)/3;
    }
  });
  expect(triangles).toBeGreaterThan(20000);
  expect(triangles).toBeLessThanOrEqual(35000);
  for(const arm of [rig.leftArm,rig.rightArm]){
    const skin=arm.getObjectByName("armSkin") as THREE.SkinnedMesh;
    const {position,skinWeight}=skin.geometry.attributes;
    let fingers=0;
    for(let i=0;i<position.count;i++) if(position.getY(i)<-.66){
      fingers++;
      expect(skinWeight.getY(i)).toBe(1);
    }
    expect(fingers).toBeGreaterThan(100);
    expect(arm.getObjectByName("hand")).toBeUndefined();
  }
});

it("reduces distant heads and arms without changing joint weights or other players",()=>{
  const a=figure(), b=figure();
  for(const {rig,p,kit} of [a,b]) applyStudioFigure(rig,p.name,kit);
  const root=a.rig.group;
  const head=root.getObjectByName("face") as THREE.Mesh;
  const arm=root.getObjectByName("armSkin") as THREE.SkinnedMesh;
  const original=head.geometry, weights=arm.geometry.attributes.skinWeight;
  const label=root.getObjectByName("studioSurname")!;
  updateFigureDetail(root,new THREE.Vector3(30,0,0));
  expect(head.geometry.index!.count).toBeLessThan(original.index!.count/4);
  expect(arm.geometry.attributes.skinWeight).toBe(weights);
  expect(label.visible).toBe(false);
  expect((b.rig.group.getObjectByName("face") as THREE.Mesh).geometry).toBe(original);
  updateFigureDetail(root,new THREE.Vector3(2,0,0));
  expect(head.geometry).toBe(original);
  expect(label.visible).toBe(true);
  const dispose=vi.spyOn(arm.skeleton,"dispose");
  disposeStudioFigure(root);
  expect(dispose).toHaveBeenCalledOnce();
});

it("opens the inside of either boot on a pass and swings further on a drive",()=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  for (const right of [true,false]) {
    p.kickSwingRight=right;
    const leg=right?rig.rightLeg:rig.leftLeg;
    const ankle=leg.getObjectByName("ankle")!;
    p.strike(.48,"pass",.4);
    p.kickTimer=.48*.66;
    updatePlayerAnimation(p,1/60,0);
    const pass=leg.rotation.x;
    expect(ankle.rotation.y*(right?1:-1)).toBeGreaterThan(.7);
    p.strike(.36,"shot",1);
    p.kickTimer=.36*.66;
    updatePlayerAnimation(p,1/60,0);
    expect(leg.rotation.x).toBeLessThan(pass-.35);
    expect(Math.abs(ankle.rotation.y)).toBeLessThan(.15);
  }
});

it("keeps the stride continuous at the former walk/run switch",()=>{
  const angle=(speed:number)=>{
    const {p,rig,kit}=figure();
    applyStudioFigure(rig,p.name,kit);
    p.vx=speed;
    for(let i=0;i<12;i++) updatePlayerAnimation(p,1/60,i/60);
    return rig.leftLeg.rotation.x;
  };
  expect(Math.abs(angle(2.349)-angle(2.351))).toBeLessThan(.02);
});

it("prints a custom shirt name on a backing and keeps draft numbers out of the match cache",()=>{
  const {p,kit} = figure();
  const ctx = document.createElement("canvas").getContext("2d")!;
  const letters = vi.fn(), backing = vi.fn();
  ctx.fillText = letters;
  ctx.fillRect = backing;
  const custom = new Player({id:"printed",name:p.name,displayName:p.displayName,shirtNumber:32,
    slot:"ST",position:"ST",side:"home",attrs:p.attrs,overall:75,
    appearance:{hairStyle:"bun",headScale:1.06},
    shirtPrint:{name:"Sibley",namePlate:true,nameFont:"retro",numberSize:1.1}});
  const draft = new Map<string,THREE.CanvasTexture>();
  const rig = createPlayerVisual(custom,kit,false,draft);
  expect(letters.mock.calls.some(args=>args[0]==="32")).toBe(true);
  backing.mockClear();
  applyStudioFigure(rig,custom.displayName,kit,true,custom.shirtPrint);
  expect(letters).toHaveBeenCalledWith("SIBLEY",512,107,216);
  expect(backing).toHaveBeenCalledOnce();
  expect(rig.group.getObjectByName("bun")).toBeTruthy();
  expect(rig.group.getObjectByName("face")!.parent!.scale.x).toBeCloseTo(1.06);
  const dispose = vi.spyOn([...draft.values()][0],"dispose");
  createPlayerVisual(p,kit,false,draft);
  expect(dispose).toHaveBeenCalledOnce();
  expect(draft.size).toBe(1);
});

it.each([-1,1])("keeps the support ankle planted as the hips turn, side %i",foot=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  p.vz=5;
  p.plant={foot,x:foot*.16,z:.24,cut:-foot,duration:.15,age:.05,load:1};
  const ankle=(foot<0?rig.leftLeg:rig.rightLeg).getObjectByName("ankle")!;
  for(let i=0;i<3;i++){
    p.z=.19+i*.065;
    p.facing=-foot*(.2+i*.09);
    updatePlayerAnimation(p,1/60,i/60);
    const point=ankle.getWorldPosition(new THREE.Vector3());
    expect(point.x).toBeCloseTo(p.plant.x,3);
    expect(point.z).toBeCloseTo(p.plant.z,3);
    expect(point.y).toBeCloseTo(.082*rig.group.scale.y,3);
  }
});

it("keeps the free leg cycling while the other boot cushions a running pass",()=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  p.vz=6;
  p.hasBall=true;
  p.receiveStep={marker:0,stride:.6,impact:.3,skill:.8,opening:0,push:.24,cushion:.2,brace:0,strain:0,foot:-1,across:-.16,lead:.9,durationScale:1,duration:.16};
  const angles=[];
  for(let i=0;i<8;i++){
    p.firstTouchTimer=.16-i/60;
    updatePlayerAnimation(p,1/60,i/60);
    angles.push(rig.rightLeg.rotation.x);
    expect(rig.leftLeg.getObjectByName("ankle")!.rotation.y).toBeLessThan(0);
  }
  expect(Math.max(...angles)-Math.min(...angles)).toBeGreaterThan(.3);
});

it.each([-1,1])("holds the opposite ankle through strike contact, side %i",side=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  p.x=p.z=p.facing=0;
  const setup=strikeSetup(p,{x:side*.48,z:.43},0,15,"shot",0);
  p.strike(.4,"shot",.7,setup);
  const ankle=(side>0?rig.leftLeg:rig.rightLeg).getObjectByName("ankle")!;
  for(let i=0;i<3;i++){
    p.z=i*.035;
    p.facing=side*i*.02;
    p.kickTimer=.4-i/60;
    updatePlayerAnimation(p,1/60,i/60);
    const point=ankle.getWorldPosition(new THREE.Vector3());
    expect(point.x).toBeCloseTo(setup.plantX,3);
    expect(point.z).toBeCloseTo(setup.plantZ,3);
  }
});

it.each([-1,1])("loads the knee and opens the reaching leg on defensive side %i",side=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  Object.assign(p,{facing:0,jockeying:true,vx:side*3,stridePhase:0});
  updatePlayerAnimation(p,1/60,0);
  const pose=rig.group.userData.rig;
  expect(pose.bodyRoot.position.y).toBeLessThan(0);
  expect((pose.leftCalf.rotation.x-pose.rightCalf.rotation.x)*side).toBeGreaterThan(.08);
  Object.assign(p,{pokeTimer:.32,pokeAcross:side*.6,pokeForward:.5,kickSwingRight:side>0});
  updatePlayerAnimation(p,1/60,1/60);
  const lead=side>0?rig.rightLeg:rig.leftLeg;
  expect(lead.rotation.z*side).toBeGreaterThan(.25);
});

it.each([-1,1])("transfers weight away from the swinging boot while preparing on side %i",side=>{
  const {p,rig,kit}=figure();
  applyStudioFigure(rig,p.name,kit);
  p.facing=p.x=p.z=0;
  p.hasBall=true;
  p.windUp=.48;
  const ball={x:side*.42,z:.5};
  prepareKick(p,ball,0,14,true,.3);
  updatePlayerAnimation(p,1/60,0);
  const pose=rig.group.userData.rig;
  expect(pose.bodyRoot.position.x*side).toBeLessThan(-.06);
  const swing=side>0?rig.rightLeg:rig.leftLeg;
  const support=side>0?rig.leftLeg:rig.rightLeg;
  expect(swing.rotation.x).toBeGreaterThan(support.rotation.x);
  const setup=strikeSetup(p,ball,0,14,"shot",0);
  expect(Number.isFinite(setup.quality+setup.cost+setup.recovery)).toBe(true);
  p.windUp=0;
  p.strike(.36,"shot",.8,setup);
  p.kickTimer=.24;
  updatePlayerAnimation(p,1/60,.12);
  expect(swing.rotation.x).toBeLessThan(support.rotation.x);
});

it("fits a separate shirt on both rigs and keeps the moustache above the mouth",()=>{
  const base=figure(), other=figure();
  other.p.appearance.bodyModel="female";
  other.p.appearance.beard="moustache";
  const rig=createPlayerVisual(other.p,other.kit,false);
  const shirt=(r:typeof rig)=>(r.group.getObjectByName("jersey") as THREE.Mesh).geometry;
  for(const studio of [false,true]) {
    if(studio) for(const r of [base.rig,rig]) applyStudioFigure(r,"Player",base.kit);
    expect(shirt(rig)).not.toBe(shirt(base.rig));
    expect(shirt(rig).attributes.uv.array).toEqual(shirt(base.rig).attributes.uv.array);
    expect(rig.group.getObjectByName("moustache")!.position.y).toBeGreaterThan(rig.group.getObjectByName("mouth")!.position.y);
    expect(rig.group.getObjectByName("jaw")).toBeUndefined();
  }
});
