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
