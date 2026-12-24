import { floodlights } from "./Floodlights";
import { expect, it } from "vitest";
import * as THREE from "three";
import venues from "../../../public/data/stadiums.json";
import type { StadiumRecord } from "../../data/schema";
import { resolveEnvironment } from "../environment/Environment";
import { applyLighting } from "./Lighting";

it.each(["white_hart_lane","san_siro"])("reduces overlapping night beams at %s without dimming evening",id=>{
  const stadium=venues.find(v=>v.id===id) as StadiumRecord;
  function beams(time:"EVENING"|"NIGHT") {
    const rig=applyLighting(new THREE.Scene(),stadium,resolveEnvironment(time,"MILD"));
    return rig.children.filter((l):l is THREE.SpotLight=>l instanceof THREE.SpotLight);
  }
  const night=beams("NIGHT"), evening=beams("EVENING");
  expect(night.length).toBe(17);
  expect(night[0].intensity).toBeLessThan(4);
  expect(night[12].intensity).toBeLessThan(night[0].intensity*1.1);
  expect(evening[0].intensity).toBeCloseTo((1.7+.52*2.4)*1.18);
});


it("uses pitched lens arrays with bounded draw calls and clear pitch edges across the database",()=>{
  const matrix=new THREE.Matrix4();
  for(const ground of venues){
    const rigs=floodlights(ground as StadiumRecord);
    expect(rigs.length,ground.id).toBe(!ground.floodlights?0:ground.id==="kassam_stadium"?3:4);
    for(const {object,sides} of rigs){
      expect(sides.length).toBeGreaterThan(0);
      expect(object.children).toHaveLength(2);
      object.updateMatrixWorld();
      const face=object.getObjectByName("Floodlight lenses") as THREE.InstancedMesh;
      let safe=true;
      for(let i=0;i<face.count;i++){
        face.getMatrixAt(i,matrix);
        matrix.premultiply(face.matrixWorld);
        const p=new THREE.Vector3().setFromMatrixPosition(matrix);
        const aim=new THREE.Vector3(0,0,1).transformDirection(matrix);
        safe &&= aim.y<0 && p.dot(aim)<0 && p.y>9 &&
          (Math.abs(p.x)>ground.pitchLength/2+2 || Math.abs(p.z)>ground.pitchWidth/2+2);
      }
      expect(safe,ground.id).toBe(true);
    }
  }
});
