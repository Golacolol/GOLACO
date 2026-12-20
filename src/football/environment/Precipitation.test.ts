import { expect, it } from "vitest";
import { InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { resolveEnvironment } from "./Environment";
import { Precipitation } from "./Precipitation";

it.each(["RAINY","DRIZZLE","SNOWY"] as const)("fills the menu view with %s down to the turf",weather=>{
  const particles=new Precipitation();
  particles.configure(resolveEnvironment("NIGHT",weather));
  const camera=new PerspectiveCamera(50,16/9,.1,300);
  camera.position.set(0,26,56);
  camera.lookAt(0,13,-8);
  camera.updateMatrixWorld();
  const mesh=particles.group.children.find(obj=>(obj as InstancedMesh).count>0) as InstancedMesh;
  let top=-1,bottom=1,lowest=Infinity;
  const matrix=new Matrix4(), point=new Vector3();
  for(let step=0;step<120;step++){
    particles.update(.2,camera.position);
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      point.setFromMatrixPosition(matrix);
      lowest=Math.min(lowest,point.y);
      point.project(camera);
      if (Math.abs(point.x)>1 || Math.abs(point.y)>1 || Math.abs(point.z)>1) continue;
      top=Math.max(top,point.y);
      bottom=Math.min(bottom,point.y);
    }
  }
  expect(lowest).toBeGreaterThanOrEqual(0);
  expect(lowest).toBeLessThan(.5);
  expect(top).toBeGreaterThan(.9);
  expect(bottom).toBeLessThan(-.9);
});

it("keeps rain impacts on the field and clears them for snow and low detail", () => {
  const precipitation = new Precipitation(100, 64);
  const impacts = precipitation.group.getObjectByName("rain-impacts") as InstancedMesh;
  const cam = new Vector3(40, 25, 24);
  precipitation.configure(resolveEnvironment("DAY", "RAINY"));
  let count = 0;
  for (let i = 0; i < 70; i++) {
    precipitation.update(.04, cam);
    const m = new Matrix4();
    for (let j = 0; j < impacts.count; j++) {
      impacts.getMatrixAt(j, m);
      expect(Math.abs(m.elements[12])).toBeLessThanOrEqual(50);
      expect(Math.abs(m.elements[14])).toBeLessThanOrEqual(32);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
  precipitation.configure(resolveEnvironment("DAY", "SNOWY"));
  expect(impacts.count).toBe(0);
  precipitation.configure(resolveEnvironment("DAY", "RAINY"), "LOW");
  precipitation.update(.1, cam);
  expect(impacts.count).toBe(0);
  precipitation.dispose();
});
