import * as THREE from "three";

/** Local -Z opens towards the pitch. Repeated ribs give the walkway visible depth. */
export function playersTunnel(club: THREE.Color) {
  const group = new THREE.Group();
  group.name = "Players' tunnel";
  const trim = new THREE.MeshStandardMaterial({ color: 0xd1d9d7, metalness: .4 });
  const panels = new THREE.MeshStandardMaterial({ color: club, emissive: club, emissiveIntensity: .32 });
  const lining = new THREE.MeshStandardMaterial({ color: 0xbacaca, emissive: 0x354443 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x354948, roughness: .94 });
  const light = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const box = (x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
    mesh.position.set(x,y,z);
    group.add(mesh);
  };
  box(0,.045,1.5,5,.09,3.6,rubber);
  box(0,3.14,1.6,5.4,.32,3.45,panels);
  box(0,1.5,3.2,5,3,.14,lining);
  for (const side of [-1,1]) {
    box(side*2.51,1.5,1.6,.32,3,3.36,panels);
    box(side*2.33,1.94,1.6,.06,1.96,3.26,lining);
    box(side*2.25,1.06,1.6,.12,.09,3.25,trim);
    box(side*1.93,.1,1.5,.08,.015,3.5,light);
    box(side*.68,1.36,3.09,1.31,2.56,.12,panels);
    box(side*.68,1.86,3,.61,.68,.08,lining);
    for (const z of [0,1.5,3]) box(side*2.31,1.52,z,.12,2.98,.12,trim);
  }
  for (const z of [0,1.45,2.85]) box(0,2.94,z,4.56,.08,.18,light);
  return group;
}
