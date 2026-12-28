import type { BufferGeometry } from "three";

const shapes = new WeakMap<BufferGeometry, BufferGeometry>();

// Both rigs use metres above the hip joint. Preserve the neckline, UVs and hem.
export function fittedShirt(source: BufferGeometry) {
  const cached = shapes.get(source);
  if (cached) return cached;
  const shirt = source.clone();
  const pos = shirt.getAttribute("position");
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const profile = (centre:number, width:number) => Math.exp(-(((y-centre)/width)**2));
    const waist=profile(.21,.105);
    pos.setX(i,x*(1+.05*profile(.06,.07)-.11*waist-.13*profile(.45,.102)));
    pos.setZ(i,z*(1-.08*waist)+Math.max(0,z)*.21*profile(.38,.073));
  }
  shirt.computeVertexNormals();
  shapes.set(source,shirt);
  return shirt;
}
