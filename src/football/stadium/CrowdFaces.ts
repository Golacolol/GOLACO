import * as THREE from "three";

// Relative to the HTML document, including after inline-dist moves the JS
// out of assets/. Do not embed large portrait files in the game script.
declare const __CROWD_PHOTOS__: string[];
const photos = typeof __CROWD_PHOTOS__ === "undefined" ? [] : __CROWD_PHOTOS__;

export function sampleSeats<T>(items: T[], count: number, random = Math.random) {
  const pool = items.slice();
  const n = Math.min(count, items.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i],pool[j]] = [pool[j],pool[i]];
  }
  return pool.slice(0,n);
}

type Seat = { source: THREE.InstancedMesh; index: number };
const grid = 16, tile = 96;

// Follow the ellipsoid on the supporter model, including from oblique angles.
function faceSurface() {
  const geo = new THREE.PlaneGeometry(2, 2, 12, 12);
  const positions = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  for (let i=0; i<positions.count; i++) {
    const u = positions.getX(i), v = positions.getY(i);
    const x = u*Math.sqrt(1-v*v/2), y = v*Math.sqrt(1-u*u/2);
    const z = Math.sqrt(1-.83*(x*x+y*y));
    positions.setXYZ(i,.113*x,.67+.143*y,.035+.14*z);
    uv.setXY(i,.5+.5*x,.5+.5*y);
  }
  geo.computeVertexNormals();
  return geo;
}
export class CrowdFaces {
  private pages: { mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; seats: Seat[] }[] = [];
  private transform = new THREE.Matrix4();
  private disposed = false;

  constructor(group: THREE.Group, sources: THREE.InstancedMesh[], files?: string[]) {
    if (typeof Image === "undefined") return;
    if (files === undefined && import.meta.env.DEV && import.meta.env.MODE !== "test") {
      // Re-scan at match creation so adding/removing a file needs no server restart.
      void fetch("/api/crowd-faces", {cache:"no-store"})
        .then(response => response.ok ? response.json() : photos)
        .catch(() => photos)
        .then(names => this.assign(group, sources, names));
    } else this.assign(group, sources, files ?? photos);
  }

  private assign(group: THREE.Group, sources: THREE.InstancedMesh[], files: string[]) {
    if (this.disposed || !files.length) return;
    const seats = sampleSeats(sources.flatMap(source =>
      Array.from({ length: source.count }, (_,index) => ({ source, index }))), files.length);
    const images = sampleSeats(files, seats.length);
    // A portrait page uses the same clipping planes as its stand.
    for (const source of sources) {
      const local: Seat[] = [], files: string[] = [];
      seats.forEach((seat,i) => {
        if (seat.source === source) { local.push(seat); files.push(images[i]!); }
      });
      if (local.length) void this.load(group, local, files);
    }
  }

  private async load(group: THREE.Group, seats: Seat[], images: string[]) {
    for (let start = 0; start < seats.length && !this.disposed; start += grid * grid) {
      const batch = seats.slice(start, start + grid * grid);
      const canvas = document.createElement("canvas");
      const side = Math.ceil(Math.sqrt(batch.length));
      canvas.width = canvas.height = side * tile;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const loaded = new Set<number>();
      let next = 0;
      const worker = async () => {
        while (next < batch.length && !this.disposed) {
          const i = next++;
          const pic = new Image();
          pic.src = images[start+i];
          try { await pic.decode(); } catch { continue; }
          if (this.disposed) return;
          const size = Math.min(pic.naturalWidth, pic.naturalHeight);
          if (!size) continue;
          ctx.drawImage(pic, (pic.naturalWidth-size)/2, (pic.naturalHeight-size)/2, size, size,
            i % side * tile, Math.floor(i/side)*tile, tile, tile);
          loaded.add(i);
        }
      };
      await Promise.all(Array.from({length: 4},worker));
      if (this.disposed) return;
      if (!loaded.size) continue;
      const chosen = [...loaded];
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const geo = faceSurface();
      const offsets = new Float32Array(chosen.length * 2);
      chosen.forEach((cell,i) => {
        offsets[2*i] = cell % side;
        offsets[2*i+1] = side - 1 - Math.floor(cell/side);
      });
      geo.setAttribute("portraitCell", new THREE.InstancedBufferAttribute(offsets,2));
      const mat = new THREE.MeshBasicMaterial({ map, alphaTest: .5 });
      const source = batch[0]!.source.material;
      if (!Array.isArray(source)) mat.clippingPlanes = source.clippingPlanes;
      mat.customProgramCacheKey = () => "portraits" + side;
      mat.onBeforeCompile = shader => {
        shader.vertexShader = "attribute vec2 portraitCell;\n" + shader.vertexShader.replace("#include <uv_vertex>",
          `#include <uv_vertex>
           vMapUv = (portraitCell + .025 + vMapUv * .95) / ${side}.0;`);
      };
      const mesh = new THREE.InstancedMesh(geo, mat, chosen.length);
      mesh.name = "supporterPortraits";
      mesh.frustumCulled = false;
      this.pages.push({mesh, seats: chosen.map(i => batch[i])});
      this.sync();
      group.add(mesh);
    }
  }

  sync() {
    for (const {mesh,seats} of this.pages) {
      seats.forEach(({source,index}, i) => {
        source.getMatrixAt(index,this.transform);
        if (!source.visible) this.transform.makeScale(0,0,0);
        mesh.setMatrixAt(i,this.transform);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.disposed = true;
    for (const {mesh} of this.pages) {
      mesh.removeFromParent();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.pages = [];
  }
}
