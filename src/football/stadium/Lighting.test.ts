import { floodlights } from "./Floodlights";
import { expect, it } from "vitest";
import * as THREE from "three";
import venues from "../../../public/data/stadiums.json";
import type { StadiumRecord } from "../../data/schema";
import { resolveEnvironment } from "../environment/Environment";
import { applyLighting, setLightBudget, disposeLighting } from "./Lighting";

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

it.each([
  ["home_park","NIGHT"],["home_park","EVENING"],
  ["san_siro","NIGHT"],["san_siro","EVENING"]
] as const)("retains coverage across the pitch when changing quality at %s in %s",(id,time)=>{
  const ground=venues.find(v=>v.id===id) as StadiumRecord;
  const rig=applyLighting(new THREE.Scene(),ground,resolveEnvironment(time,"MILD"));
  const lamps=rig.children.filter((n):n is THREE.SpotLight=>n instanceof THREE.SpotLight);
  const original=lamps.map(l=>l.intensity);
  // Relative direct illumination on a horizontal surface using the
  // spotlight cone, distance attenuation and angle of incidence.
  const sample=(x:number,z:number)=>lamps.reduce((sum,l)=>{
    if(!l.visible) return sum;
    const ray=new THREE.Vector3(x,0,z).sub(l.position);
    const distance=ray.length();
    const alignment=ray.normalize().dot(l.target.position.clone().sub(l.position).normalize());
    const cone=THREE.MathUtils.smoothstep(alignment,Math.cos(l.angle),Math.cos(l.angle*(1-l.penumbra)));
    return sum-l.intensity*cone*ray.y/Math.pow(distance,l.decay);
  },0);
  const points:number[][]=[];
  for(let x=-52;x<=52;x+=4) for(let z=-34;z<=34;z+=4) points.push([x,z]);
  const baseline=points.map(([x,z])=>sample(x,z));
  for(const quality of ["LOW","MEDIUM","HIGH","VERY_HIGH"] as const){
    setLightBudget(rig,quality);
    expect(lamps.filter(l=>l.visible)).toHaveLength(quality==="LOW"||quality==="MEDIUM"?8:lamps.length);
    points.forEach(([x,z],i)=>{
      const ratio=sample(x,z)/baseline[i];
      expect(ratio,quality+" "+x+","+z).toBeGreaterThan(.72);
      expect(ratio,quality+" "+x+","+z).toBeLessThan(1.32);
    });
  }
  expect(lamps.map(l=>l.intensity)).toEqual(original);
  disposeLighting(rig);
});

it("keeps Central Park stand lights and night fill on Low",()=>{
  const ground=venues.find(v=>v.id==="central_park_pitch") as StadiumRecord;
  const env=resolveEnvironment("NIGHT","MILD");
  const rig=applyLighting(new THREE.Scene(),ground,env);
  setLightBudget(rig,"LOW");
  expect(rig.children.filter(n=>n.visible && n.name==="Park stand beam")).toHaveLength(2);
  const sky=rig.children.find(n=>n instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
  expect(sky.intensity).toBeGreaterThan(env.ambientIntensity);
  disposeLighting(rig);
});

it("releases obsolete shadow maps and restores full daylight resolution",()=>{
  const ground=venues.find(v=>v.id==="home_park") as StadiumRecord;
  const rig=applyLighting(new THREE.Scene(),ground,resolveEnvironment("DAY","MILD"));
  const sun=rig.children.find(n=>n instanceof THREE.DirectionalLight && n.castShadow) as THREE.DirectionalLight;
  const map=new THREE.WebGLRenderTarget(8,8);
  let disposed=false;
  map.addEventListener("dispose",()=>{disposed=true;});
  sun.shadow.map=map;
  setLightBudget(rig,"MEDIUM");
  expect(disposed).toBe(true);
  expect(sun.shadow.map).toBeNull();
  expect(sun.shadow.mapSize.x).toBe(1024);
  setLightBudget(rig,"HIGH");
  expect(sun.shadow.mapSize.x).toBe(2048);
  disposeLighting(rig);
});
