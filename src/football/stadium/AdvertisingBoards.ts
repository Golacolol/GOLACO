import stock from "../../../public/data/advertising.json";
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

interface Venue { id: string; name: string; accent: string; ends?: [string,string] }

export function venueBoards(records: AdvertisingBoardRecord[], venue: Venue) {
  const messages = [venue.name, "GOLAÇO", venue.ends?.[0] ?? "MATCHDAY", venue.name, "GOLAÇO", venue.ends?.[1] ?? "HOME END", venue.name, "GOLAÇO  •  SOCCER"];
  const ink = new THREE.Color(venue.accent).getHSL({h:0,s:0,l:0}).l > .52 ? "#071018" : "#ffffff";
  return (records.length ? records : stock).map(rec => {
    const original = stock.find(ad => ad.board === rec.board);
    if (venue.id === "home_park" || original?.label !== rec.label ||
        original.color.toLowerCase() !== rec.color.toLowerCase() || original.textColor !== rec.textColor) return rec;
    const i = rec.board - 1;
    const [color, textColor] = [[venue.accent, ink], ["#091321","#ffda75"], ["#ffffff","#101721"], ["#101721","#ffffff"]][i % 4];
    return { ...rec, label: messages[i].toUpperCase(), color, textColor };
  });
}

// All screens share one canvas. Duplicate the first row for a seamless wrap.
function makeAtlas(slides: AdvertisingBoardRecord[], accent: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 112 * (slides.length + 1);
  const ctx = canvas.getContext("2d")!;
  [...slides, slides[0]].forEach((rec, i) => {
    const y = i * 112;
    const ink = rec.textColor ?? "#fff";
    ctx.fillStyle = "#080d14";
    ctx.fillRect(0,y,1024,112);
    ctx.fillStyle = rec.color;
    ctx.fillRect(0,y+4,1024,104);
    ctx.fillStyle = accent;
    ctx.fillRect(0,y+4,1024,4);
    ctx.fillStyle = ink;
    for (let j=0; j<3; j++) {
      ctx.globalAlpha = 1 - j * .27;
      for (let line=0; line<96; line++) {
        const x = 70 - j*32 + Math.round((48-Math.abs(line-48))*.55);
        ctx.fillRect(x,y+8+line,18,1);
        ctx.fillRect(1006-x,y+8+line,18,1);
      }
    }
    ctx.globalAlpha = 1;
    ctx.font = "900 86px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rec.label,512,y+60,774);
    ctx.fillStyle = "rgba(0,0,0,.13)";
    for (let line=8; line<108; line+=4) ctx.fillRect(0,y+line,1024,1);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.y = 1 / (slides.length + 1);
  return map;
}

export class AdvertisingBoards {
  readonly group = new THREE.Group();
  private boards: THREE.Mesh<THREE.BoxGeometry,THREE.MeshBasicMaterial>[] = [];
  private screens: THREE.Texture[] = [];
  private slideCount = 0;
  private elapsed = 0;
  private digital = false;

  constructor(records: AdvertisingBoardRecord[], private length=PITCH_LENGTH, private width=PITCH_WIDTH,
    private venue: Venue = {id:"home_park", name:"Home Park", accent:"#007a3d"}) {
    pitchAdSpans(length,width).forEach(spec => {
      const mat = new THREE.MeshBasicMaterial({toneMapped:false});
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.w, BOARD.height, BOARD.thickness), mat);
      mesh.position.set(spec.x, BOARD.centreY, spec.z);
      mesh.rotation.y = spec.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.boards.push(mesh);
    });
    this.applyRecords(records);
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
      const mat = board.material;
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
    this.releaseScreens();
    const slides = venueBoards(records,this.venue);
    const atlas = makeAtlas(slides,this.venue.accent);
    // Independent UV offsets let the transition travel along each stand.
    // Preserve one texture per mesh for seeded matches, sharing the pixel source.
    this.slideCount = slides.length;
    this.screens = this.boards.map((mesh,i) => {
      const map = i ? atlas.clone() : atlas;
      mesh.material.map = map;
      return map;
    });
    this.elapsed = 0;
    this.digital = records[0]?.digital !== false && slides.length > 1 &&
      !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.positionSlides(0);
  }

  update(dt: number) {
    if (!this.digital) return;
    this.elapsed = (this.elapsed + dt) % (7 * this.slideCount);
    this.positionSlides(this.elapsed);
  }

  private positionSlides(seconds: number) {
    const step = Math.floor(seconds / 7);
    this.screens.forEach((map,i) => {
      const delay = (i % 8) * .055;
      const slide = THREE.MathUtils.smoothstep(seconds % 7 - delay, 6, 6.6);
      map.offset.y = 1 - (1 + (i + step) % this.slideCount + slide) * map.repeat.y;
    });
  }

  private releaseScreens() {
    for (const screen of this.screens) screen.dispose();
    this.screens = [];
  }

  dispose() {
    this.releaseScreens();
    for (const board of this.boards) {
      board.geometry.dispose();
      board.material.dispose();
    }
  }
}
