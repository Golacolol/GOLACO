import * as THREE from "three";

/** Project the twelve corners and twenty face centres of an icosahedron
 * onto the sphere to form pentagonal and hexagonal panel boundaries. */
function panels() {
  const phi = (1 + Math.sqrt(5)) / 2;
  const corners: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) {
    corners.push(new THREE.Vector3(0,a,b), new THREE.Vector3(a,b,0), new THREE.Vector3(b,0,a));
  }
  const centres = corners.map(v => v.clone().normalize().multiplyScalar(.972));
  for (let i = 0; i < 12; ++i) for (let j = i + 1; j < 12; ++j) {
    if (corners[i].distanceToSquared(corners[j]) > 4.01) continue;
    for (let k = j + 1; k < 12; ++k) {
      if (corners[i].distanceToSquared(corners[k]) > 4.01 ||
          corners[j].distanceToSquared(corners[k]) > 4.01) continue;
      centres.push(corners[i].clone().add(corners[j]).add(corners[k]).normalize());
    }
  }
  const w = 512, h = 256;
  const pixels = new Uint8Array(w * h * 4);
  const n = new THREE.Vector3();
  for (let y = 0; y < h; ++y) {
    const lat = Math.PI * ((y + .5) / h - .5);
    for (let x = 0; x < w; ++x) {
      const lon = Math.PI * 2 * (x + .5) / w;
      n.set(-Math.cos(lat)*Math.cos(lon), Math.sin(lat), Math.cos(lat)*Math.sin(lon));
      let first = -2, second = -2, id = 0;
      for (let k = 0; k < centres.length; ++k) {
        const d = n.dot(centres[k]);
        if (d > first) { second = first; first = d; id = k; }
        else if (d > second) second = d;
      }
      const gap = first - second;
      const rgb = gap < .004 ? 0x858e97 : id >= 12 ? 0xffffff :
        gap > .023 && gap < .036 ? 0x64dfbd : 0x101d36;
      const i = (y * w + x) * 4;
      pixels[i] = rgb >> 16;
      pixels[i+1] = rgb >> 8;
      pixels[i+2] = rgb;
      pixels[i+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, w, h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
export const panelTexture = panels();
