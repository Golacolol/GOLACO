import * as THREE from "three";
import type { AdvertisingBoardRecord } from "../../data/schema";
import { GOAL_DEPTH, PITCH_LENGTH, PITCH_WIDTH } from "../constants";

export const BOARD = { offset:1.42, height:1.05, centreY:.64, thickness:.28, gap:.35 };

export interface AdSpan {
  x: number;
  z: number;
  w: number;
  rot: number;
}

export function pitchAdSpans(length = PITCH_LENGTH, width = PITCH_WIDTH, gap: number = BOARD.gap): AdSpan[] {
  const hl = length / 2;
  const hw = width / 2;
  const offset = BOARD.offset;
  // Keep the front face beyond the back net, including its full ripple.
  const endOffset = GOAL_DEPTH + .85 + BOARD.thickness/2;
  const spans: AdSpan[] = [];
  const addLine = (ax: number, az: number, bx: number, bz: number, rot: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 2) return;
    const n = Math.max(1, Math.round(len / 10.5));
    const seg = len / n;
    const ux = dx / len;
    const uz = dz / len;
    for (let i = 0; i < n; i++) {
      const mid = (i + 0.5) * seg;
      spans.push({
        x: ax + ux * mid,
        z: az + uz * mid,
        w: seg,
        rot,
      });
    }
  };
  addLine(-hl + gap, hw + offset, hl - gap, hw + offset, 0);
  addLine(hl - gap, -hw - offset, -hl + gap, -hw - offset, Math.PI);
  addLine(hl + endOffset, -hw + gap, hl + endOffset, hw - gap, Math.PI / 2);
  addLine(-hl - endOffset, hw - gap, -hl - endOffset, -hw + gap, -Math.PI / 2);
  return spans;
}

export class AdvertisingBoards {
  readonly group = new THREE.Group();
  private boards: THREE.Mesh[] = [];

  constructor(records: AdvertisingBoardRecord[], private length=PITCH_LENGTH, private width=PITCH_WIDTH) {
    const spans = pitchAdSpans(length,width);
    spans.forEach((spec, i) => {
      const rec = records[i % Math.max(1, records.length)] ?? { board: i, label: "ARGYLE", color: "#007A3D", textColor: "#FFFFFF" };
      const tex = makeAdTexture(rec, spec.w);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.45,
        metalness: 0.08,
        emissive: new THREE.Color(0x111111),
        emissiveMap: tex,
        emissiveIntensity: 0.28,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.w, BOARD.height, BOARD.thickness), mat);
      mesh.position.set(spec.x, BOARD.centreY, spec.z);
      mesh.rotation.y = spec.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.boards.push(mesh);
    });
  }

  /** Fade only where a board rises above the ray to the near pitch boundary. */
  setCamera(cam: THREE.Vector3, overhead: boolean) {
    for (const board of this.boards) {
      const {x,z} = board.position;
      const end = Math.abs(x) > this.length / 2;
      const edge = (end ? this.length : this.width) / 2;
      const axis = end ? x : z;
      const depth = (end ? cam.x : cam.z) * Math.sign(axis) - edge;
      const gap = Math.abs(axis) - edge;
      const clearance = !overhead && depth > gap ? cam.y * gap / depth : 2;
      const opacity = THREE.MathUtils.clamp(1 + clearance - (BOARD.centreY + BOARD.height/2), .42, 1);
      const mat = board.material as THREE.MeshStandardMaterial;
      if (mat.opacity === opacity) continue;
      mat.opacity = opacity;
      if (mat.transparent !== (opacity < 1)) {
        mat.transparent = opacity < 1;
        mat.depthWrite = !mat.transparent;
        mat.needsUpdate = true;
      }
    }
  }

  applyRecords(records: AdvertisingBoardRecord[]): void {
    this.boards.forEach((mesh, i) => {
      const rec = records[i % Math.max(1, records.length)];
      const tex = makeAdTexture(rec, (mesh.geometry as THREE.BoxGeometry).parameters.width);
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.emissiveMap = tex;
      mat.needsUpdate = true;
    });
  }
}

export function makeAdTexture(rec: AdvertisingBoardRecord, widthM = 13): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = rec.color;
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = rec.textColor ?? "#ffffff";
  ctx.font = "bold 58px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const repeats = Math.max(2, Math.round(widthM / 7));
  for (let i = 0; i < repeats; i++) {
    ctx.fillText(rec.label, ((i + 0.5) * 1024) / repeats, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
