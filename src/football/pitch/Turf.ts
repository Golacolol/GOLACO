import * as THREE from "three";
import {
  CENTRE_CIRCLE_RADIUS, CORNER_ARC_RADIUS, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH,
  PENALTY_SPOT, SIX_YARD_LENGTH, SIX_YARD_WIDTH,
} from "../constants";
import type { Weather } from "../environment/Environment";

// Bake surface detail once, so the match needs no extra grass geometry or per-frame repaint.
const W = 1536, H = 1024;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const field = new Float32Array(256 * 256);
let seed = 731;
for (let i = 0; i < field.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  field[i] = seed / 4294967296 - .5;
}

function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  const left = i & 255, right = (i + 1) & 255;
  const top = (j & 255) * 256, bottom = ((j + 1) & 255) * 256;
  const u = x - i, v = y - j;
  const a = field[top + left] * (1 - u) + field[top + right] * u;
  const b = field[bottom + left] * (1 - u) + field[bottom + right] * u;
  return a + (b - a) * v;
}

type Surface = "dry" | "drizzle" | "rain" | "snow";
function surface(weather: Weather): Surface {
  return weather === "SNOWY" ? "snow" : weather === "RAINY" ? "rain" : weather === "DRIZZLE" ? "drizzle" : "dry";
}

// Leave a narrow brushed strip around the paint, with feathered edges.
function snowAlongLines(x: number, z: number, goal: number, touchline: number) {
  let distance = Math.abs(Math.min(goal, touchline));
  if (goal >= 0 && touchline >= 0) {
    distance = Math.min(distance, Math.abs(x),
      Math.abs(Math.sqrt(x*x + z*z) - CENTRE_CIRCLE_RADIUS),
      Math.abs(Math.max(goal - PENALTY_AREA_LENGTH, z - PENALTY_AREA_WIDTH/2)),
      Math.abs(Math.max(goal - SIX_YARD_LENGTH, z - SIX_YARD_WIDTH/2)),
      Math.abs(Math.sqrt(goal*goal + touchline*touchline) - CORNER_ARC_RADIUS));
    const spot = Math.sqrt((goal - PENALTY_SPOT)**2 + z*z);
    distance = Math.min(distance, spot);
    if (goal >= PENALTY_AREA_LENGTH)
      distance = Math.min(distance, Math.abs(spot - CENTRE_CIRCLE_RADIUS));
  }
  return clamp01((distance - .13) / .32);
}

// Reuse the most recent bake between menu and kick-off. Each material owns its GPU texture.
let last: { key: string; pixels: Uint8Array<ArrayBuffer> } | undefined;
function bake(length: number, width: number, pad: number, mode: Surface): Uint8Array<ArrayBuffer> {
  const key = [length, width, pad, mode].join("/");
  if (last?.key === key) return last.pixels;
  const pixels = new Uint8Array(W * H * 4);
  const wet = mode === "rain" ? 1 : mode === "drizzle" ? .45 : 0;
  let random = 1337;
  for (let y = 0; y < H; y++) {
    const z = Math.abs(((y + .5) / H - .5) * (width + pad));
    const crossCut = Math.floor(z / (width / 12)) % 2 ? 2 : -2;
    for (let x = 0; x < W; x++) {
      const px = ((x + .5) / W - .5) * (length + pad);
      const goal = length / 2 - Math.abs(px);
      const apron = goal < 0 || z > width / 2;
      const cut = Math.floor((px + length / 2) / (length / 20)) % 2 ? 7 : -7;
      const broad = noise(x / 95, y / 73);
      const small = noise(x / 17, y / 14);
      const tuft = noise(x / 2.8, y / 1.4);
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const grain = random / 4294967296 - .5;
      const patch = broad * .65 + small * .35;
      // Distances are in metres so worn areas follow the goals on shorter park pitches too.
      const mouth = clamp01(1 - (goal - 1.6) ** 2 / 19 - z * z / 39);
      const spot = clamp01(1 - (goal - PENALTY_SPOT) ** 2 / 2 - z * z / 1.25);
      const centre = clamp01(1 - px * px / 30 - z * z / 17);
      const traffic = Math.max(mouth, spot * .64, centre * .48);
      const wear = traffic * clamp01(.58 + small + tuft * .65 + grain * .45);
      const shade = (apron ? -6 : cut + crossCut) + patch * 26 + tuft * 19 + grain * 20;
      const water = wet * clamp01((patch - .07) * 3 + wear * .6);
      const snow = mode === "snow" ? clamp01(.46 + patch * 1.36 + tuft * .26 +
        grain * .32 + (apron ? .29 : 0) - traffic * .48) * snowAlongLines(px, z, goal, width / 2 - z) : 0;
      const r = 34 + shade * .7 + wear * 86 + water * 5;
      const g = 123 + shade - wear * 23 - water * 22;
      const b = 58 + shade * .58 - wear * 12 + water * 12;
      const frost = 205 + grain * 24 + tuft * 12;
      const k = (y * W + x) * 4;
      pixels[k] = r + (frost - r) * snow;
      pixels[k+1] = g + (frost + 9 - g) * snow;
      pixels[k+2] = b + (frost + 16 - b) * snow;
      pixels[k+3] = 255;
    }
  }
  last = { key, pixels };
  return pixels;
}

export function turfTexture(length: number, width: number, pad: number, weather: Weather): THREE.DataTexture {
  const mode = surface(weather);
  const map = new THREE.DataTexture(bake(length, width, pad, mode), W, H);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.userData.turf = { length, width, pad, mode };
  map.needsUpdate = true;
  return map;
}

export function updateTurf(map: THREE.Texture | null, weather: Weather) {
  const turf = map?.userData.turf;
  if (!turf || !(map instanceof THREE.DataTexture) || turf.mode === surface(weather)) return;
  turf.mode = surface(weather);
  map.image.data = bake(turf.length, turf.width, turf.pad, turf.mode);
  map.needsUpdate = true;
}
