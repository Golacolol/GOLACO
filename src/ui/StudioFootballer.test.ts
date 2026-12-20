/** @vitest-environment jsdom */
import * as THREE from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PlayerAttributes } from "../data/schema";
import { Player } from "../football/players/Player";
import { createPlayerVisual, updatePlayerAnimation } from "../football/players/PlayerVisual";
import { applyStudioFigure } from "./StudioFootballer";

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
