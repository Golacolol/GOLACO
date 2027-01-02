import { fittedShirt } from "./FittedShirt";
import { shieldSet, shoulderBase } from "./Shield";
import { defensiveStance } from "./DefensiveFootwork";
import { shirtFonts, type ShirtPrint } from "./ShirtPrint";
import { applyStudioMotion, fitStudioRig, plantBalanceStep } from "./StudioMotion";
import { contrastingKitText } from "../../ui/kitContrast";
import { paintFabric } from "./ShirtFabric";
import { kitGeometry as geo } from "./FootballerGeometry";
import * as THREE from "three";
import { assetUrl } from "../../core/assetUrl";
import { clamp, hexColor, lerp } from "../../core/math";
import type { TeamKit } from "../../data/schema";
import { kitSurnameFromName, playerImagesFor } from "../../ui/Portrait";
import type { Player } from "./Player";
import { gaitCadence, gaitFromSpeed, gaitStride } from "./PlayerAnimation";
import {
  keeperUpright,
  divePhase,
  diveRoll01,
  firstTouchCushion01,
  headerLean01,
  headerElevation,
  kickPhase,
  kickPlant01,
  kickSwing01,
  slideFlat01,
  bootExtension,
  timerProgress,
} from "./PoseMotion";
import {
  applyKitToSkinned,
  cloneSkinnedPlayer,
  DEFAULT_PLAYER_MODEL,
  resolvePlayerModelUrl,
  setSkinnedShirtMap,
  syncSkinnedAnimation,
  type SkinnedPlayerInstance,
} from "./PlayerModelLoader";

const SLIDE_FALLBACK = 0.32;
const DIVE_FALLBACK = 0.55;
const JUMP_FALLBACK = 0.24;

const portraitGeometry = new THREE.CircleGeometry(0.55, 48);

const portraitTextures = new Map<string, THREE.Texture>();
const kitShirtTextures = new Map<string, THREE.CanvasTexture>();
/**
 * Front torso panel as a fraction of cylinder circumference (~160°).
 * Sides/back retain the authored fabric.
 */
const KIT_FRONT_COVER = 0.44;
/** Vertical fill of the cylinder for the jersey face. */
const KIT_FRONT_HEIGHT = 0.88;

function skinColor(tone: number): number {
  const t = Math.min(1, Math.max(0, tone));
  const r = 78 + t * 155;
  const g = 44 + t * 125;
  const b = 30 + t * 92;
  return (r << 16) | (g << 8) | b;
}

function parseBootColor(style: string | undefined, seed: string): number {
  const s = (style ?? "").toLowerCase().trim();
  if (s.startsWith("#") && (s.length === 7 || s.length === 4)) return hexColor(s);
  if (s.includes("white") || s.includes("silver")) return 0xe8e8ec;
  if (s.includes("red")) return 0x8b1520;
  if (s.includes("blue")) return 0x1a3a7a;
  if (s.includes("green")) return 0x0d5c38;
  if (s.includes("gold") || s.includes("yellow")) return 0xc9a227;
  if (s.includes("pink")) return 0xc45a8c;
  if (s.includes("orange")) return 0xc45a18;
  // Stable per-player accent so boots aren't all identical black.
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const palette = [0x101214, 0x1a1a1e, 0x0e1520, 0x221810, 0x141816, 0x2a1014];
  return palette[Math.abs(h) % palette.length];
}

function luminance(hex: string): number {
  const c = hexColor(hex);
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function paintProceduralKitBase(ctx: CanvasRenderingContext2D, shirt: string, trim?: string, pattern?: string): void {
  ctx.fillStyle = shirt;
  ctx.fillRect(0, 0, 512, 512);

  const trimCol = trim && trim.toLowerCase() !== shirt.toLowerCase() ? trim : null;
  if (trimCol && pattern) paintFabric(ctx, shirt, trimCol, pattern);
  else if (trimCol) {
    const contrast = Math.abs(luminance(shirt) - luminance(trimCol));
    if (contrast > 0.12) {
      ctx.fillStyle = trimCol;
      // Keep the club shirt colour intact between the two side panels.
      for (const x of [122, 378]) ctx.fillRect(x, 0, 12, 512);
      ctx.fillStyle = trimCol;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(0, 0, 512, 12);
      ctx.fillRect(0, 500, 512, 12);
      ctx.globalAlpha = 1;
    }
  }

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "rgba(255,255,255,0.08)");
  grad.addColorStop(0.45, "rgba(255,255,255,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.1)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
}

function imageSourceSize(img: CanvasImageSource): { w: number; h: number } {
  if (typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap) {
    return { w: img.width || 512, h: img.height || 512 };
  }
  const el = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const w = el.naturalWidth || el.width || 512;
  const h = el.naturalHeight || el.height || 512;
  return { w, h };
}

/** Opaque / non-near-black content box for product-shot kit PNGs (transparent or black matte). */
export function kitPhotoContentBounds(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): { x: number; y: number; w: number; h: number } {
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3]!;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Keep jersey pixels; drop empty / matte black.
      if (a > 18 && lum > 14) {
        found = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) return { x: 0, y: 0, w, h };
  const pad = Math.max(2, Math.floor(Math.min(w, h) * 0.02));
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);
  return { x: minX, y: minY, w: Math.max(1, maxX - minX + 1), h: Math.max(1, maxY - minY + 1) };
}

function readKitImageData(img: CanvasImageSource): { data: Uint8ClampedArray; w: number; h: number } | null {
  const { w, h } = imageSourceSize(img);
  try {
    const probe = document.createElement("canvas");
    probe.width = w;
    probe.height = h;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    if (!pctx) return null;
    pctx.drawImage(img, 0, 0, w, h);
    return { data: pctx.getImageData(0, 0, w, h).data, w, h };
  } catch {
    return null;
  }
}

function measureKitPhotoCrop(img: CanvasImageSource, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const probed = readKitImageData(img);
  if (!probed) return { x: 0, y: 0, w, h };
  return kitPhotoContentBounds(probed.data, probed.w, probed.h);
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/**
 * Dominant fabric colour from a kit product shot (torso crop).
 * Prefers saturated jersey pixels over black matte and pale sponsor logos so a
 * yellow away PNG does not fall back to a white schema `kit.shirt`.
 */
export function sampleKitBaseColor(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  fallback: string,
): string {
  const box = kitPhotoContentBounds(data, w, h);
  const insetX = Math.floor(box.w * 0.2);
  const insetTop = Math.floor(box.h * 0.08);
  const insetBot = Math.floor(box.h * 0.12);
  const x0 = box.x + insetX;
  const y0 = box.y + insetTop;
  const x1 = Math.max(x0 + 1, box.x + box.w - insetX);
  const y1 = Math.max(y0 + 1, box.y + box.h - insetBot);

  type Bin = { weight: number; r: number; g: number; b: number };
  const bins = new Map<number, Bin>();
  const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 48));

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * w + x) * 4;
      const a = data[i + 3]!;
      if (a < 40) continue;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 28) continue;
      const sat = max === 0 ? 0 : (max - min) / max;
      // Saturated fabric outweighs near-white logos / print.
      const weight = 1 + sat * 4;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const bin = bins.get(key);
      if (bin) {
        bin.weight += weight;
        bin.r += r * weight;
        bin.g += g * weight;
        bin.b += b * weight;
      } else {
        bins.set(key, { weight, r: r * weight, g: g * weight, b: b * weight });
      }
    }
  }

  let best: Bin | null = null;
  for (const bin of bins.values()) {
    if (!best || bin.weight > best.weight) best = bin;
  }
  if (!best || best.weight <= 0) return fallback;
  return `#${toHexByte(best.r / best.weight)}${toHexByte(best.g / best.weight)}${toHexByte(best.b / best.weight)}`;
}

/** Sample fabric at the two sleeve ends, away from the crest and collar.
 * A missing sleeve or a flat atlas uses the shirt colour. */
export function sampleSleeveColor(data: Uint8ClampedArray, w: number, h: number, base: string): string {
  if (w / h > 1.45) return base;
  const box = kitPhotoContentBounds(data, w, h);
  const channels: number[][] = [[], [], []];
  for (let iy = 0; iy < 10; iy++) {
    const y = box.y + Math.floor(box.h * (.22 + .014 * iy));
    for (let ix = 0; ix < 8; ix++) {
      const d = Math.floor(box.w * (.075 + .012 * ix));
      for (const x of [box.x + d, box.x + box.w - 1 - d]) {
        const i = 4 * (w * y + x);
        if (data[i + 3] < 160 || Math.max(data[i], data[i + 1], data[i + 2]) < 16) continue;
        for (let c = 0; c < 3; ++c) channels[c].push(data[i + c]);
      }
    }
  }
  if (channels[0].length < 42) return base;
  const rgb = channels.map(values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]);
  const old = hexColor(base);
  if (Math.hypot(rgb[0] - (old >> 16), rgb[1] - ((old >> 8) & 255), rgb[2] - (old & 255)) < 60) return base;
  return "#" + rgb.map(toHexByte).join("");
}

type KitTexUserData = {
  kitBaseColor?: string;
  kitBaseWaiters?: Array<(hex: string) => void>;
};

function notifyKitBaseColor(tex: THREE.CanvasTexture, hex: string): void {
  const ud = tex.userData as KitTexUserData;
  ud.kitBaseColor = hex;
  const waiters = ud.kitBaseWaiters;
  ud.kitBaseWaiters = undefined;
  if (waiters) for (const wait of waiters) wait(hex);
}

/** Side strips (fabric + back number) when using a centered front PNG + tex.offset.x=0.5. */
export function kitSidePanelWidth(canvasW = 512): number {
  return Math.floor((canvasW * (1 - KIT_FRONT_COVER)) / 2);
}

export function kitFrontPanelBounds(canvasW = 512): { left: number; right: number; width: number } {
  const width = Math.floor(canvasW * KIT_FRONT_COVER);
  const left = Math.floor((canvasW - width) / 2);
  return { left, right: left + width, width };
}

/**
 * Paint a front jersey torso panel once (sleeves cropped out), aspect-correct.
 * Pair with texture.offset.x = 0.5 so canvas centre → cylinder +Z front.
 */
export function paintKitWrapImage(ctx: CanvasRenderingContext2D, img: CanvasImageSource, shirt: string, trim?:string, pattern?:string): "front" | "atlas" {
  const { w, h } = imageSourceSize(img);
  ctx.fillStyle = shirt;
  ctx.fillRect(0, 0, 512, 512);
  // The PNG is centred at U=.5. Rotate the repeating cloth by half
  // a wrap so the number panel remains on the back, across the seam.
  if (trim && pattern && ["Stripes","Pinstripes","Hoops","Half-and-half","Quarters"].includes(pattern)) {
    for (const shift of [-256,256]) {
      ctx.save();
      ctx.translate(shift,0);
      paintFabric(ctx,shirt,trim,pattern);
      ctx.restore();
    }
  }
  const aspect = w / Math.max(1, h);

  if (aspect > 1.45) {
    const srcW = Math.floor(w * 0.4);
    const srcH = Math.floor(h * 0.72);
    const srcX = Math.floor(w * 0.02);
    const srcY = Math.floor(h * 0.04);
    const destH = Math.floor(512 * KIT_FRONT_HEIGHT);
    const destW = Math.min(kitFrontPanelBounds(512).width, Math.floor(destH * (srcW / Math.max(1, srcH))));
    const dx = Math.floor((512 - destW) / 2);
    const dy = Math.floor((512 - destH) / 2);
    ctx.drawImage(img, srcX, srcY, srcW, srcH, dx, dy, destW, destH);
    return "atlas";
  }

  const crop = measureKitPhotoCrop(img, w, h);
  // Cut sleeve wings — product shots include arms; we only want the torso panel.
  const insetX = Math.floor(crop.w * 0.2);
  const insetTop = Math.floor(crop.h * 0.04);
  const insetBot = Math.floor(crop.h * 0.06);
  const sx = crop.x + insetX;
  const sy = crop.y + insetTop;
  const sw = Math.max(1, crop.w - insetX * 2);
  const sh = Math.max(1, crop.h - insetTop - insetBot);

  const maxW = kitFrontPanelBounds(512).width;
  // Project the flat product shot onto the cylinder. Equal arcs cover
  // more chest width near the centre than at the side seams. Use whole
  // pixels at the joins to avoid bleeding the underlying pattern through.
  const angle = Math.PI*maxW/512;
  const column = (x:number) => sx + sw*.5*(1+Math.sin((2*x/maxW-1)*angle)/Math.sin(angle));
  for (let x=0; x<maxW; x+=3) {
    const end = Math.min(x+3,maxW);
    const left = column(x);
    ctx.drawImage(img,left,sy,column(end)-left,sh,Math.floor((512-maxW)/2)+x,0,end-x,512);
  }
  return "front";
}

/**
 * Back number in the side strips (canvas edges = cylinder back with offset.x=0.5).
 */
export function paintKitNumberOnBack(ctx: CanvasRenderingContext2D, num: number, numberColor: string, print?: ShirtPrint): void {
  const side = kitSidePanelWidth(512);
  const maxW = Math.max(32, side * 2 - 28);
  const label = String(num);
  const bandTop = Math.floor(512 * 0.22);
  const bandH = Math.floor(512 * 0.55);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandTop, side, bandH);
  ctx.rect(512 - side, bandTop, side, bandH);
  ctx.clip();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = Math.round(152 * clamp(print?.numberSize ?? 1,.65,1.3));
  const family = shirtFonts[print?.numberFont ?? "block"];
  ctx.font = `bold ${size}px ${family}`;
  while (size > 56 && ctx.measureText(label).width > maxW) {
    size -= 4;
    ctx.font = `bold ${size}px ${family}`;
  }
  ctx.lineWidth = Math.max(6, Math.round(size * 0.07));
  ctx.strokeStyle = luminance(numberColor) > 0.55 ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.4)";
  ctx.fillStyle = numberColor;

  const cy = bandTop + Math.floor(bandH * 0.5);
  for (const x of [0, 512]) {
    ctx.strokeText(label, x, cy);
    ctx.fillText(label, x, cy);
  }
  ctx.restore();
}

/** Procedural kits (no PNG / no offset): number at canvas centre = cylinder back (u≈0.5). */
function paintKitNumberOnBackCentered(ctx: CanvasRenderingContext2D, num: number, numberColor: string, print?: ShirtPrint): void {
  const backL = 256 - 91;
  const backR = 256 + 91;
  const bandTop = Math.floor(512 * 0.22);
  const bandH = Math.floor(512 * 0.55);
  const label = String(num);
  ctx.save();
  ctx.beginPath();
  ctx.rect(backL, bandTop, backR - backL, bandH);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = Math.round(152 * clamp(print?.numberSize ?? 1,.65,1.3));
  const family = shirtFonts[print?.numberFont ?? "block"];
  ctx.font = `bold ${size}px ${family}`;
  while (size > 56 && ctx.measureText(label).width > backR - backL - 12) {
    size -= 4;
    ctx.font = `bold ${size}px ${family}`;
  }
  ctx.lineWidth = Math.max(6, Math.round(size * 0.07));
  ctx.strokeStyle = luminance(numberColor) > 0.55 ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.4)";
  ctx.strokeText(label, 256, bandTop + Math.floor(bandH * 0.5));
  ctx.fillStyle = numberColor;
  ctx.fillText(label, 256, bandTop + Math.floor(bandH * 0.5));
  ctx.restore();
}

// Read, crop and sample the product shot once per strip. Each squad
// member gets a separate number over the shared, unprinted artwork.
type ShirtArt = {canvas:HTMLCanvasElement; base:string; sleeves:string};
const shirtArt = new Map<string,Promise<ShirtArt>>();
function loadShirtArt(asset:string,shirt:string,trim?:string,pattern?:string) {
  const key = [asset,shirt,trim,pattern].join("|");
  const hit = shirtArt.get(key);
  if (hit) return hit;
  const pending = new THREE.ImageLoader().loadAsync(asset).then(img => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    const probe = readKitImageData(img);
    const base = pattern || !probe ? shirt : sampleKitBaseColor(probe.data,probe.w,probe.h,shirt);
    paintKitWrapImage(ctx,img,base,trim,pattern);
    const sleeves = probe ? sampleSleeveColor(probe.data,probe.w,probe.h,base) : base;
    return {canvas,base,sleeves};
  });
  // Match textures keep their own copies. Bound preview memory while
  // scrolling through clubs, and allow failed downloads to retry.
  if (shirtArt.size >= 6) shirtArt.delete(shirtArt.keys().next().value!);
  shirtArt.set(key,pending);
  pending.catch(()=>{ if (shirtArt.get(key)===pending) shirtArt.delete(key); });
  return pending;
}

function kitShirtTexture(
  num: number,
  numberColor: string,
  shirt: string,
  trim?: string,
  shirtAsset?: string | null,
  onBaseColor?: (hex: string) => void,
  pattern?: string,
  print?: ShirtPrint,
  cache = kitShirtTextures,
): THREE.CanvasTexture {
  const asset = assetUrl(shirtAsset?.trim() || "");
  const key = `shirt|v9|${pattern}|${shirt}|${trim ?? ""}|${numberColor}|${num}|${asset}|${print?.numberFont ?? "block"}|${print?.numberSize ?? 1}`;
  const hit = cache.get(key);
  if (hit) {
    if (onBaseColor) {
      const ud = hit.userData as KitTexUserData;
      if (ud.kitBaseColor) onBaseColor(ud.kitBaseColor);
      else if (asset) (ud.kitBaseWaiters ??= []).push(onBaseColor);
      else onBaseColor(shirt);
    }
    return hit;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  paintProceduralKitBase(ctx, shirt, trim, pattern);
  paintKitNumberOnBackCentered(ctx, num, numberInk(shirt, numberColor),print);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.offset.x = 0;
  // A live edit owns only the current print. Never evict match textures.
  if (cache !== kitShirtTextures) {
    cache.forEach(texture => texture.dispose());
    cache.clear();
  }
  cache.set(key, tex);

  if (asset) {
    if (onBaseColor) (tex.userData as KitTexUserData).kitBaseWaiters = [onBaseColor];
    loadShirtArt(asset,shirt,trim,pattern).then(({canvas,base,sleeves}) => {
      ctx.drawImage(canvas,0,0);
      tex.offset.x = .5;
      paintKitNumberOnBack(ctx,num,numberInk(base,numberColor),print);
      tex.needsUpdate = true;
      notifyKitBaseColor(tex,sleeves);
    }, () => {
      // Leave the procedural fabric and centred number intact.
      notifyKitBaseColor(tex,pattern==="Contrasting sleeves" && trim ? trim : shirt);
    });
  } else if (onBaseColor) {
    onBaseColor(shirt);
  }
  return tex;
}

function portraitTexture(url: string, fallback?: () => THREE.Texture): THREE.Texture {
  const hit = portraitTextures.get(url);
  if (hit) return hit;
  const tex = new THREE.TextureLoader().load(
    url,
    undefined,
    undefined,
    () => {
      if (!fallback) return;
      const badge = fallback();
      tex.image = (badge as THREE.CanvasTexture).image;
      tex.needsUpdate = true;
    },
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  portraitTextures.set(url, tex);
  return tex;
}

function badgePortraitTexture(number: number, surname: string, color: string): THREE.CanvasTexture {
  const key = `badge:${number}:${surname}:${color.toLowerCase()}`;
  const hit = portraitTextures.get(key);
  if (hit) return hit as THREE.CanvasTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(128, 128, 128, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = contrastingKitText(color);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 110px Arial Black, Impact, sans-serif";
  ctx.fillText(String(number), 128, 108);
  ctx.globalAlpha = 0.92;
  ctx.font = "bold 52px Arial, Helvetica, sans-serif";
  ctx.fillText(surname, 128, 184, 208);
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  portraitTextures.set(key, tex);
  return tex;
}

function resolvePortraitMap(player: Player, kitColor: string, images = playerImagesFor(player.teamId)): THREE.Texture {
  const surname = kitSurnameFromName(player.displayName || player.name || "?");
  const badge = () => badgePortraitTexture(player.shirtNumber, surname, kitColor);
  if (!images) return badge();
  const url = assetUrl(player.appearance.portraitAsset?.trim() || "");
  if (url) return portraitTexture(url, badge);
  return badge();
}

export interface PlayerRig {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  torso: THREE.Object3D;
}

export interface InternalRig {
  bodyRoot: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftFore: THREE.Object3D;
  rightFore: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftCalf: THREE.Object3D;
  rightCalf: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
}

function std(color: number, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.04,
    ...extra,
  });
}

function lit(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function part(parent: THREE.Object3D, name: string, shape: THREE.BufferGeometry, material: THREE.Material,
  x = 0, y = 0, z = 0) {
  const mesh = lit(new THREE.Mesh(shape, material));
  mesh.name = name;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function numberInk(fabric: string, requested: string) {
  if (Math.abs(luminance(fabric) - luminance(requested)) >= 0.31) return requested;
  return luminance(fabric) > 0.5 ? "#12161a" : "#ffffff";
}

// A single white stencil per squad number can be tinted for either kit.
const shortNumbers = new Map<number,THREE.CanvasTexture>();
function shortsStencil(num: number) {
  const cached = shortNumbers.get(num);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 78px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(num),64,51,108);
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  shortNumbers.set(num,map);
  return map;
}

// One mipmapped stencil for the whole squad. Canvas down becomes local +Z
// on the pitch, so the open end follows the player's interpolated facing.
let controlMap: THREE.CanvasTexture | undefined;
function controlTexture(): THREE.CanvasTexture {
  if (controlMap) return controlMap;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const outline of [true, false]) {
    ctx.strokeStyle = outline ? "#101822" : "#ffffff";
    ctx.lineWidth = outline ? 22 : 14;
    ctx.beginPath();
    ctx.arc(128, 128, 103, Math.PI * .65, Math.PI * 2.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(104, 222);
    ctx.lineTo(128, 243);
    ctx.lineTo(152, 222);
    ctx.stroke();
  }
  controlMap = new THREE.CanvasTexture(canvas);
  controlMap.colorSpace = THREE.SRGBColorSpace;
  return controlMap;
}

export function poseGroundMarkers(mesh: THREE.Group, _camera: THREE.Vector3): void {
  const ground = mesh.userData.groundMarkers as THREE.Group | undefined;
  if (!ground) return;
  ground.position.y = -mesh.position.y/mesh.scale.y;
  const meter=ground.getObjectByName("markerMeter");
  if (meter?.visible) meter.rotation.y=-mesh.rotation.y;
  // Counter, ring and meter share the configured world size even when
  // the portrait is hidden, upright or still loading.
  const size = ground.userData.markerSize ?? 1;
  ground.scale.set(size/mesh.scale.x,1/mesh.scale.y,size/mesh.scale.z);
}

export function createPlayerVisual(player: Player, kit: TeamKit, keeper: boolean,
  previewShirt?: Map<string, THREE.CanvasTexture>): PlayerRig {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  bodyRoot.name = "bodyRoot";
  const scale = player.appearance.heightScale;
  const wide =
    typeof player.appearance.bodyWidth === "number" && Number.isFinite(player.appearance.bodyWidth)
      ? player.appearance.bodyWidth
      : player.appearance.bodyType === "stocky"
        ? 1.1
        : player.appearance.bodyType === "lean"
          ? 0.92
          : 1;
  group.scale.setScalar(scale);

  const shirtHex = kit.shirt;
  const numberCol = kit.numberColor ?? "#ffffff";
  const trimHex = kit.trim ?? numberCol;
  // Texture contains the full shirt colour. A white multiplier avoids double tinting.
  const contrastSleeves = kit.pattern === "Contrasting sleeves";
  const shirtSolidMat = std(hexColor(contrastSleeves ? trimHex : shirtHex), { roughness: 0.78, metalness: 0 });
  const shirtMap = kitShirtTexture(
    player.shirtNumber,
    numberCol,
    shirtHex,
    kit.trim,
    kit.shirtAsset,
    kit.shirtAsset
      ? (hex) => {
          shirtSolidMat.color.setHex(hexColor(hex));
        }
      : undefined,
    kit.pattern,
    player.shirtPrint,
    previewShirt,
  );
  const shirtWrapMat = std(0xffffff, {
    roughness: 0.78,
    metalness: 0,
    map: shirtMap,
    side: THREE.FrontSide,
  });
  const shortMat = std(hexColor(kit.shorts), { roughness: 0.58, metalness: 0.03 });
  const sockMat = std(hexColor(kit.socks), { roughness: 0.68 });
  const skinMat = std(skinColor(player.appearance.skinTone), { roughness: 0.68, metalness: 0.02 });
  const bootCol = parseBootColor(player.appearance.bootStyle, player.id);
  const bootMat = std(bootCol, { roughness: 0.28, metalness: 0.22 });
  const laceMat = std(hexColor(numberInk("#"+bootCol.toString(16).padStart(6,"0"),trimHex)));
  const soleMat = std(0x1a1a1a, { roughness: 0.9, metalness: 0.02 });
  const hairMat = std(hexColor(player.appearance.hairColor), { roughness: 0.82, metalness: 0.02 });
  const trimMat = std(hexColor(trimHex), { roughness: 0.38, metalness: 0.1 });
  const eyeMat = std(0xffffff,{vertexColors:true,roughness:.35});
  const sleeveMat = player.appearance.sleeveStyle === "long" || keeper ? shirtSolidMat : skinMat;
  const hands = keeper ? std(0xf9f9ed) : skinMat;
  group.userData.useSkinned = false;
  // Pivot at the waist so the neck, head and shoulder joints follow the shirt.
  const torso = new THREE.Group();
  torso.position.y = 0.89;
  bodyRoot.add(torso);
  part(torso, "jersey", geo.shirt, shirtWrapMat);
  part(torso, "collar", geo.collar, trimMat);
  part(bodyRoot, "waist", geo.pelvis, shortMat, 0, .89);
  part(torso, "neck", geo.neck, skinMat, 0, .614, .01);
  const head = new THREE.Group();
  head.position.set(0, .741, .02);
  head.scale.setScalar(clamp(player.appearance.headScale ?? 1,.9,1.12));
  torso.add(head);
  part(head, "face", geo.head, skinMat);
  part(head, "nose", geo.nose, skinMat);
  part(head, "mouth", geo.detail, std(skinMat.color.clone().multiplyScalar(.43).getHex()), 0, -.071, .1)
    .scale.set(.026,.003,.004);
  for (const side of [-1, 1]) {
    part(head, "ear", geo.detail, skinMat, side * .085, -.02, -.004).scale.set(.014,.026,.014);
    const eye = part(head,"eye",geo.eye,eyeMat,side*.034,.001,.095);
    eye.rotation.y = side*.39;
    const brow = part(head,"brow",geo.detail,hairMat,side*.035,.015,.094);
    brow.scale.set(.021,.004,.004);
    brow.rotation.set(0,side*.4,side*.12);
  }
  const style = player.appearance.hairStyle;
  if (style !== "bald") {
    const cap = part(head, "hair", geo.hair, hairMat);
    cap.rotation.x = -.18;
    if (style === "swept") {
      const fringe = part(head, "quiff", geo.detail, hairMat, .008, .106, .041);
      fringe.scale.set(.086,.046,.066);
      fringe.rotation.z = .22;
    }
    if (style === "waves") {
      cap.scale.set(.99,.96,.99);
      for (let i=-2; i<=2; i++) {
        part(head,"ridge",geo.detail,hairMat,i*.031,.126-i*i*.008,-.007).scale.set(.012,.012,.068);
      }
    }
    if (style === "coils") {
      cap.scale.set(1.04,1.24,1.06);
      for (let i=0; i<9; i++) {
        const a = i*2*Math.PI/9;
        part(head,"coil",geo.detail,hairMat,.062*Math.sin(a),.13+.008*Math.sin(3*a),.071*Math.cos(a)).scale.set(.04,.048,.04);
      }
    }
    if (style === "curl") cap.scale.set(1.14,1.21,1.12);
    if (style === "fade") cap.scale.set(.98,.96,.99);
    if (style === "buzz") cap.scale.set(1,.91,1);
    if (style === "bun") {
      part(head,"bun",geo.detail,hairMat,0,.087,-.105).scale.set(.058,.057,.059);
    }
    if (style === "mohawk") {
      cap.scale.y = .93;
      for (let i=-3;i<=3;i++) {
        const angle = i*.38;
        const crest = part(head,"crest",geo.detail,hairMat,0,.134*Math.cos(angle),.094*Math.sin(angle));
        crest.rotation.x = angle;
        crest.scale.set(.027,.052,.035);
      }
    }
    // The low-poly locks share a single geometry and material. Anchor
    // their roots to the scalp when the volume control changes.
    const lock = (x:number,y:number,z:number,w:number,h:number,d:number,roll=0,pitch=0)=>{
      const mesh=part(head,"lock",geo.detail,hairMat,x,y,z);
      mesh.scale.set(w,h,d);
      mesh.rotation.set(pitch,0,roll);
    };
    switch(style){
      case "side part":
        lock(-.026,.109,.029,.075,.044,.076,.24);
        lock(.062,.088,.018,.029,.035,.069,-.36);
        break;
      case "curtains":
        for(const sign of [-1,1]){
          lock(sign*.05,.092,.054,.042,.075,.049,sign*.55);
          lock(sign*.084,.039,.019,.019,.072,.055,sign*.11);
        }
        break;
      case "slick back":
        cap.rotation.x=-.42;
        for(let i=-2;i<=2;i++)
          lock(.028*i,.117-.006*i*i,-.023,.032,.033,.104,0,.28);
        break;
      case "receding":
        cap.position.z=-.021;
        cap.scale.set(1,.99,.96);
        cap.rotation.x=-.36;
        break;
      case "afro":
        lock(0,.098,-.012,.13,.097,.131);
        for(let i=0;i<10;i++){
          const a=i*Math.PI/5;
          lock(.088*Math.sin(a),.078+.014*Math.cos(a)+.006*Math.cos(3*a),.088*Math.cos(a)-.016,.045,.057,.045);
        }
        break;
      case "cornrows":
        cap.scale.y=.93;
        for(let i=-3;i<=3;i++)
          lock(.024*i,.129-.0048*i*i,-.006,.011,.015,.098-.003*i*i,i*-.18,.06);
        break;
      case "locs":
        for(let i=-5;i<=5;i++){
          const a=i*.39;
          lock(.097*Math.sin(a),-.013+.014*Math.cos(4*a),-.105*Math.cos(a),.017,.112+.018*Math.sin(i*2),.02,.11*Math.sin(a),.13*Math.cos(a));
        }
        break;
      case "mullet":
        lock(0,.102,.036,.086,.044,.072);
        for(let i=-2;i<=2;i++)
          lock(.033*i,-.037+.008*i*i,-.087,.031,.111,.044,.065*i,.25);
        break;
    }
    const volume = clamp(player.appearance.hairVolume ?? 1,.85,1.4);
    for (const tuft of head.children) {
      if (tuft === cap) tuft.scale.y *= volume;
      else if (tuft.name==="lock") {
        if (tuft.position.y>.05) tuft.position.y *= volume;
        else tuft.position.y -= tuft.scale.y*(volume-1);
        tuft.scale.y *= volume;
        tuft.scale.x *= Math.sqrt(volume);
      }
      else if (["quiff","ridge","coil","crest","bun"].includes(tuft.name)) {
        tuft.position.y *= volume;
        tuft.scale.multiplyScalar(volume);
      }
    }
    if (style !== "buzz" && style !== "mohawk") part(head, "nape", geo.detail, hairMat, 0, .023, -.057).scale.set(.086,.091,.056);
    if (style === "long") part(head, "ponytail", geo.detail, hairMat, 0, -.082, -.112).scale.set(.044,.14,.047);
  }

  const beard = player.appearance.beard;
  if (beard) {
    const mat = std(hairMat.color.clone().lerp(skinMat.color, beard === "stubble" ? .52 : .1).getHex());
    const patch = beard === "goatee" || beard === "van dyke";
    const long = beard === "long";
    const thick = beard === "full" || long;
    if (beard !== "moustache") {
      part(head,"chin",geo.detail,mat,0,long ? -.122 : -.099,patch ? .085 : .055)
        .scale.set(patch ? .028 : .059,long ? .063 : thick ? .039 : .026,patch ? .021 : .045);
    }
    for (const side of [-1,1]) {
      if (!patch && beard !== "moustache") {
        const jaw = part(head,"jaw",geo.detail,mat,side*.054,-.076,.046);
        jaw.scale.set(beard==="chin strap" ? .014 : .024,thick ? .055 : .04,.046);
        jaw.rotation.z = -side*.44;
      }
      if (thick || ["short boxed","moustache","van dyke"].includes(beard)) {
        const lip = part(head,"moustache",geo.detail,mat,side*.016,-.059,.103);
        lip.scale.set(.019,.0065,.006);
        lip.rotation.set(0,side*.22,-side*.2);
      }
    }
  }

  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * .198, .469, -.006);
    arm.rotation.z = side * .16;
    torso.add(arm);
    part(arm, "sleeve", geo.sleeve, shirtSolidMat);
    part(arm, "cuff", geo.cuff, trimMat);
    part(arm, "upperArm", geo.upperArm, sleeveMat);
    const fore = new THREE.Group();
    fore.position.y = -.308;
    arm.add(fore);
    part(fore, "elbow", geo.joint, sleeveMat).scale.set(.77,.83,.81);
    part(fore, "forearm", geo.forearm, sleeveMat);
    const hand = part(fore,keeper ? "glove" : "hand",keeper ? geo.glove : geo.hand,hands,0,-.295);
    hand.scale.x = side;
    if (keeper) part(fore,"gloveStrap",geo.gloveStrap,trimMat);
    return { arm, fore };
  };

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * .096, .89, 0);
    part(leg, "shorts", geo.shorts, shortMat);
    part(leg, "hem", geo.hem, trimMat);
    if (side < 0) {
      const ink = std(hexColor(numberInk(kit.shorts,numberCol)),{
        map:shortsStencil(player.shirtNumber), alphaTest:.4,roughness:.8,
      });
      const badge = part(leg,"shortsNumber",geo.shortsNumber,ink,0,-.157,-.002);
      badge.rotation.y = -.18;
      badge.castShadow = false;
    }
    part(leg, "thigh", geo.thigh, skinMat);
    const calf = new THREE.Group();
    calf.position.y = -.43;
    leg.add(calf);
    part(calf, "knee", geo.joint, skinMat, 0, -.004, .004).scale.set(1,1.26,1.07);
    part(calf, "sock", geo.sock, sockMat);
    part(calf, "sockBand", geo.sockBand, trimMat);
    part(calf, "boot", geo.boot, bootMat);
    part(calf, "sole", geo.sole, soleMat);
    part(calf, "laces",geo.laces,laceMat).castShadow = false;
    return { leg, calf };
  };
  const leftA = makeArm(-1), rightA = makeArm(1);
  const leftL = makeLeg(-1), rightL = makeLeg(1);
  bodyRoot.add(leftL.leg, rightL.leg);
  group.add(bodyRoot);

  const ground = new THREE.Group();
  group.add(ground);
  group.userData.groundMarkers = ground;
  const marker = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      map: controlTexture(), transparent: true, opacity: .82, depthWrite: false, toneMapped: false,
    }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.045;
  marker.name = "controlMarker";
  marker.visible = false;
  marker.renderOrder = 4;
  ground.add(marker);

  const hudMarker = new THREE.Mesh(
    new THREE.RingGeometry(.72, .86, 64),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  hudMarker.rotation.x = -Math.PI / 2;
  hudMarker.position.y = 0.04;
  hudMarker.name = "hudMarker";
  hudMarker.renderOrder = 3;
  ground.add(hudMarker);

  const passTargetMarker = new THREE.Mesh(
    new THREE.RingGeometry(.71, .82, 48),
    new THREE.MeshBasicMaterial({
      color: 0x7dffc2,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  passTargetMarker.rotation.x = -Math.PI / 2;
  passTargetMarker.position.y = 0.045;
  passTargetMarker.name = "passTargetMarker";
  passTargetMarker.renderOrder = 4;
  passTargetMarker.visible = false;
  ground.add(passTargetMarker);

  const portraitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  portraitMat.map = resolvePortraitMap(player, shirtHex);
  portraitMat.needsUpdate = true;
  const portrait = new THREE.Mesh(portraitGeometry, portraitMat);
  portrait.position.set(0, 0.1, 0);
  portrait.rotation.x = -Math.PI / 2;
  portrait.userData.shirtHex = shirtHex;
  portrait.userData.images = playerImagesFor(player.teamId);
  portrait.name = "portraitDecal";
  portrait.visible = false;
  portrait.frustumCulled = false;
  portrait.renderOrder = 4;
  group.add(portrait);

  const rig: InternalRig = {
    bodyRoot,
    leftArm: leftA.arm,
    rightArm: rightA.arm,
    leftFore: leftA.fore,
    rightFore: rightA.fore,
    leftLeg: leftL.leg,
    rightLeg: rightL.leg,
    leftCalf: leftL.calf,
    rightCalf: rightL.calf,
    torso,
    head,
  };
  group.userData.rig = rig;
  fitStudioRig(rig);
  // Cache both pivots once, outside the render loop.
  group.userData.bootPivots = [rig.leftCalf.getObjectByName("ankle"), rig.rightCalf.getObjectByName("ankle")];
  if (player.appearance.bodyModel === "female") {
    group.userData.female = true;
    const jersey = torso.getObjectByName("jersey") as THREE.Mesh;
    jersey.geometry = fittedShirt(jersey.geometry);
    for (const arm of [rig.leftArm,rig.rightArm]) arm.position.x *= .88;
    for (const leg of [rig.leftLeg,rig.rightLeg]) leg.position.x *= 1.06;
    bodyRoot.traverse(node=>{
      const scale = ["shorts","hem","shortsNumber","thigh"].includes(node.name) ? 1.05 :
        ["neck","sleeve","cuff","upperArm","elbow","forearm","armSkin"].includes(node.name) ? .89 : 1;
      node.scale.x *= scale;
      node.scale.z *= scale;
    });
  }
  // Shape the clothing and muscle around unchanged joint pivots. Scaling
  // the parent would also stretch the face, feet and ground markers.
  const build = clamp(wide,.82,1.32)-1;
  const girth: Record<string,number> = {
    jersey:1, waist:.83, collar:.34, neck:.45, sleeve:.8, cuff:.8, upperArm:.85,
    elbow:.46, forearm:.55, shorts:.86, hem:.86, shortsNumber:.86,
    thigh:.92, knee:.47, sock:.56, sockBand:.56,
  };
  bodyRoot.traverse(node=>{
    const amount = girth[node.name];
    if (!amount) return;
    node.scale.x *= 1 + build*amount;
    node.scale.z *= 1 + build*amount*(node.name==="jersey" ? 1.18 : 1);
  });
  for (const arm of [rig.leftArm,rig.rightArm]) arm.position.x *= 1+.94*build;
  for (const leg of [rig.leftLeg,rig.rightLeg]) leg.position.x *= 1+.68*build;

  // Only explicitly selected custom meshes override the football rig.
  const modelUrl = resolvePlayerModelUrl(player);
  try {
    const skinned = modelUrl === DEFAULT_PLAYER_MODEL ? null : cloneSkinnedPlayer(modelUrl);
    if (skinned) {
      skinned.root.scale.x *= wide;
      skinned.root.scale.z *= wide;
      attachSkinnedBody(group, bodyRoot, skinned, player, kit, shirtMap, bootCol);
    } else {
      bodyRoot.visible = true;
    }
  } catch (err) {
    console.warn("[PlayerVisual] skinned clone failed — using procedural body", err);
    bodyRoot.visible = true;
  }

  return {
    group,
    leftArm: leftA.arm,
    rightArm: rightA.arm,
    leftLeg: leftL.leg,
    rightLeg: rightL.leg,
    torso,
  };
}

function attachSkinnedBody(
  group: THREE.Group,
  bodyRoot: THREE.Group,
  skinned: SkinnedPlayerInstance,
  player: Player,
  kit: TeamKit,
  shirtMap: THREE.Texture,
  bootCol: number,
): void {
  try {
    const skinHex = skinColor(player.appearance.skinTone);
    // Same kit colours / wrap texture as the procedural (referee) path — painted onto
    // the existing skinned mesh only. Never parent kit cylinders/boxes onto the GLB.
    const applyWrap = () =>
      applyKitToSkinned(skinned, kit, skinHex, bootCol, skinned.bodyTintFallback ? shirtMap : null);
    applyWrap();
    if (skinned.bodyTintFallback) {
      const ud = shirtMap.userData as { kitBaseWaiters?: Array<(hex: string) => void>; kitBaseColor?: string };
      if (ud.kitBaseColor) applyWrap();
      else (ud.kitBaseWaiters ??= []).push(() => applyWrap());
    } else if ((kit.pattern || kit.shirtAsset) && skinned.kitMaterials.shirt.length > 0) {
      const hasDedicatedShirt = skinned.kitMaterials.shirt.some((m) =>
        /shirt|jersey|cloth|outfit|gear/i.test(m.name || ""),
      );
      if (hasDedicatedShirt) setSkinnedShirtMap(skinned, shirtMap);
    }
    skinned.root.name = "skinnedBody";
    // Mixamo Vanguard faces −Z; gameplay yaw assumes mannequin forward = +Z.
    skinned.root.rotation.y = Math.PI;
    skinned.root.visible = true;
    bodyRoot.visible = false;
    group.add(skinned.root);
    group.userData.skinned = skinned;
    group.userData.useSkinned = true;
    // Kick an idle pose immediately so the first frame isn't an unbound T-pose flash.
    syncSkinnedAnimation(skinned, player, 0);
  } catch (err) {
    console.warn("[PlayerVisual] skinned attach failed — keeping procedural body", err);
    bodyRoot.visible = true;
    group.userData.useSkinned = false;
    group.userData.skinned = null;
  }
}

function asRig(mesh: THREE.Group): InternalRig | null {
  return (mesh.userData.rig as InternalRig) ?? null;
}

// Keep previous rendered joint angles separate from the target pose. Blend
// once per tick even when a strike overrides the running cycle.
const poseHistory = new WeakMap<InternalRig, Float32Array>();
const joints = ["leftArm","rightArm","leftFore","rightFore","leftLeg","rightLeg",
  "leftCalf","rightCalf","torso","head"] as const;

export function updatePlayerAnimation(player: Player, dt: number, time: number, strideAdvanced = false, runThrough = false): void {
  if (!strideAdvanced) player.stride.advance(player,dt);
  animateTarget(player,dt,time,runThrough);
  const mesh = player.mesh;
  if (!mesh || mesh.userData.useSkinned) return;
  const rig = asRig(mesh);
  if (!rig) return;
  rig.head.rotation.y = player.lookYaw;
  if (player.disappointment > 0) {
    const weight = player.disappointment;
    rig.head.rotation.x += .46 * weight;
    rig.torso.rotation.x += .13 * weight;
    if (player.isGK || player.shirtNumber % 3 === 0) {
      rig.leftArm.rotation.z -= .82 * weight;
      rig.rightArm.rotation.z += .82 * weight;
      rig.leftFore.rotation.x -= .55 * weight;
      rig.rightFore.rotation.x -= .55 * weight;
    }
  }
  let previous = poseHistory.get(rig);
  const urgent = player.kickDuration > 0 || player.diveTimer > 0 || player.sliding || player.pokeTimer > 0;
  const blend = previous ? 1 - Math.exp(-dt * (urgent ? 48 : player.speed > 4 ? 32 : 21)) : 1;
  if (!previous) {
    previous = new Float32Array(joints.length + 9);
    poseHistory.set(rig, previous);
  }
  for (let i = 0; i < joints.length; i++) {
    const rotation = rig[joints[i]].rotation;
    previous[i] = rotation.x = lerp(previous[i], rotation.x, blend);
  }
  const yaw = player.facing - player.prevFacing;
  const lean = player.sliding || player.slideRecoverTimer > 0 || player.pokeTimer>0 ? rig.torso.rotation.z : player.diveTimer > 0 || player.celebrating ? 0
    : clamp(player.contactLean - Math.sin(yaw) * player.speed / Math.max(.001, dt) * .008,-.29,.29);
  previous[10] = rig.torso.rotation.z = lerp(previous[10], lean, blend*.56);
  previous[11] = rig.torso.rotation.y = lerp(previous[11], rig.torso.rotation.y, blend);
  // Tilt the body inside the facing transform, leaving control rings level.
  const rootBlend = 1 - Math.exp(-dt * (player.sliding || player.diveTimer > 0 ? 28 : 17));
  previous[12] = rig.bodyRoot.rotation.x = lerp(previous[12],mesh.rotation.x,rootBlend);
  previous[13] = rig.bodyRoot.rotation.z = lerp(previous[13],mesh.rotation.z,rootBlend);
  previous[14] = rig.bodyRoot.position.y = lerp(previous[14],rig.bodyRoot.position.y,rootBlend);
  previous[15] = rig.leftArm.rotation.z = lerp(previous[15],rig.leftArm.rotation.z,blend);
  previous[16] = rig.rightArm.rotation.z = lerp(previous[16],rig.rightArm.rotation.z,blend);
  // Split-step and push laterally when facing play. The planted foot
  // stays wider than the trailing foot, including during a change of side.
  const ready = (player.jockeying || (player.isGK && !player.hasBall && player.speed<3)) &&
    !urgent && !player.getUpTimer && !player.jumpTimer && !player.celebrating && !player.slideRecoverTimer;
  const lateral = player.vx*Math.cos(player.facing)-player.vz*Math.sin(player.facing);
  const reach = ready ? clamp(lateral*.055,-.17,.17) : 0;
  const beat = Math.sin(player.stridePhase);
  const stance = ready && !player.hasBall && !player.isGK ? defensiveStance(player) : 0;
  const width = ready && !player.hasBall && !player.isGK ? -.035*player.style.shuffle : 0;
  const spread = ready ? .095 + width + .055*stance + Math.abs(reach)*.56 : 0;
  const poke = player.pokeTimer>0 ? clamp(player.pokeAcross*.85,-.74,.74) *
    THREE.MathUtils.smoothstep(player.pokeTimer/player.pokeDuration,0,1) : 0;
  // Open the leading hip on entry and draw the boot back under the knee.
  const arc = player.slideStyle==="sweep" && player.sliding && !player.tripSide
    ? player.slideFoot*.38*Math.sin(Math.PI*timerProgress(player.slideTimer,player.slideDuration || SLIDE_FALLBACK)) : 0;
  previous[17] = rig.leftLeg.rotation.z = lerp(previous[17],(arc<0 ? arc : 0)-spread+reach*beat+(player.kickSwingRight ? 0 : poke),blend);
  previous[18] = rig.rightLeg.rotation.z = lerp(previous[18],(arc>0 ? arc : 0)+spread-reach*beat+(player.kickSwingRight ? poke : 0),blend);
  mesh.rotation.x = mesh.rotation.z = 0;
  if (player.fallTime > 0 || player.foulReaction?.kind==="fall") return;
  applyStudioMotion(player,rig,dt,runThrough);
  if(player.celebrating && player.celebrationKind==="ears"){
    // Rotate the shoulders inward after the locomotion layer resets yaw.
    const cup=THREE.MathUtils.smoothstep(player.celebrationPoseTime,0,.38);
    rig.leftArm.rotation.y=.8*cup;
    rig.rightArm.rotation.y=-.8*cup;
  }
  if (player.aerialFinish || player.throwTimer>0 || player.throwCollection || player.claimJump) return;
  if (player.getUpTimer && player.recoveryLean && !player.hasBall) {
    const shift=-player.attackSign*player.recoveryLean*Math.sin(Math.PI*player.getUpTimer/player.getUpDuration);
    rig.head.rotation.y+=shift*.46;
    rig.torso.rotation.z-=shift*.21;
    rig.torso.rotation.y+=shift*.38;
    const glove=shift>0 ? rig.rightArm : rig.leftArm;
    glove.rotation.z+=shift*.54;
  }
  const block=player.reflexBlock;
  if (block && !player.hasBall && !player.celebrating) {
    // Layer a short reflex reach over the existing dive or push off the turf.
    const weight=clamp(block.remaining/.18,0,1);
    const right=block.side>0;
    const arm=right ? rig.rightArm : rig.leftArm;
    const fore=right ? rig.rightFore : rig.leftFore;
    const leg=right ? rig.rightLeg : rig.leftLeg;
    const low=block.height<.56 && keeperUpright(player)>.45;
    arm.rotation.x=lerp(arm.rotation.x,low ? -.76 : -1.2-.65*Math.min(2,block.height),weight);
    arm.rotation.z=lerp(arm.rotation.z,block.side*.68,weight);
    fore.rotation.x=lerp(fore.rotation.x,-.24,weight);
    rig.torso.rotation.y+=block.side*.23*weight;
    if (low) {
      leg.rotation.z=lerp(leg.rotation.z,block.side*.71,weight);
      leg.rotation.x=lerp(leg.rotation.x,-.42,weight);
    }
  }
  if (!player.isGK && !player.sliding && !player.slideRecoverTimer && !player.celebrating &&
      !player.jumpTimer && !player.kickDuration) {
    // Head yaw and leg spread are resolved after the base pose. Widen the
    // stance on the contact side while the player looks back towards the exit.
    if(player.hasBall && player.jockeying && !player.skillMove && !player.stumble) {
      const side=player.shieldSide;
      const nearLeg=side>0 ? rig.rightLeg : rig.leftLeg;
      const brace=shieldSet(player);
      const base=shoulderBase(player,Math.sign(side));
      nearLeg.rotation.z+=side*.17*brace;
      rig.bodyRoot.position.y-=.025*brace*(1-.5*base);
      rig.torso.rotation.y-=side*.13*brace;
      rig[side>0?"rightFore":"leftFore"].rotation.x-=.28*brace;
      rig.bodyRoot.position.x+=side*.036*brace;
      rig.torso.rotation.z-=side*.105*brace;
      rig[side>0?"leftArm":"rightArm"].rotation.x-=.27*brace;
      rig.head.rotation.y+=side*.24;
    }
    if (player.stumble > 0) {
      const phase=1-player.stumble/player.stumbleDuration;
      const catchAt=player.catchPhase;
      const t=phase<catchAt ? .36*phase/catchAt : .36+.64*(phase-catchAt)/(1-catchAt);
      // Catch the weight with a short step, then counter-rotate back over the hips.
      const load = Math.sin(Math.PI*t)*player.stumblePeak;
      const sway = Math.sin(2*Math.PI*t)*player.stumblePeak;
      const side = player.stumbleSide;
      rig.torso.rotation.x += .53*load;
      rig.torso.rotation.z += side*.31*sway;
      rig.head.rotation.x -= .27*load;
      rig.leftArm.rotation.z -= .88*load;
      rig.rightArm.rotation.z += .88*load;
      const leg = side>0 ? rig.leftLeg : rig.rightLeg;
      const knee = side>0 ? rig.leftCalf : rig.rightCalf;
      leg.rotation.x -= .32*load;
      knee.rotation.x += .46*load;
      // Step wide on the first beat, then bring the opposite foot under the hips.
      const catchStep=Math.sin(Math.PI*Math.min(1,t*1.85))*player.stumblePeak;
      leg.rotation.z-=side*.36*catchStep;
      const trailing=side>0 ? rig.rightLeg : rig.leftLeg;
      trailing.rotation.x-=.32*Math.max(0,-sway);
      rig.bodyRoot.position.x-=side*.085*catchStep;
      rig.head.rotation.z-=.18*sway*side;
      rig.bodyRoot.position.y -= .064*load;
      rig.torso.rotation.y+=side*.24*sway;
      const caught=(player.balanceStep?.load??0)*player.stumblePeak;
      knee.rotation.x+=.19*caught;
      rig.bodyRoot.position.y-=.023*caught;
      rig[side>0?"rightArm":"leftArm"].rotation.x+=.36*caught;
      rig[side>0?"leftArm":"rightArm"].rotation.x-=.53*catchStep;
      plantBalanceStep(player,rig);
    }
    if (player.pressPose && player.pressPose.carrying===player.hasBall && !player.stumble &&
        !player.reachTime && !player.getUpTimer && !player.bodyTouch && !player.windUp &&
        !player.passWindUp && !player.pokeTimer && !player.kickTimer) {
      pressArms(player.pressPose,rig);
    }
    if (player.reachTime > 0) {
      const side = player.reachSide;
      const arm = side>0 ? rig.rightArm : rig.leftArm;
      const fore = side>0 ? rig.rightFore : rig.leftFore;
      const reach = Math.sin(Math.PI*(1-player.reachTime/.32));
      arm.rotation.x = lerp(arm.rotation.x,-1.4,reach);
      arm.rotation.z = lerp(arm.rotation.z,side*.72,reach);
      fore.rotation.x = lerp(fore.rotation.x,-.48,reach);
      rig.torso.rotation.y -= side*.39*reach;
    }
  }
  // Layer gestures over the normal gait so signalling never changes stride.
  if (!player.hasBall && !player.celebrating && !player.sliding && !player.isGK &&
      !player.kickTimer && !player.jumpTimer && !player.slideRecoverTimer) {
    if (player.trackedRunnerId) {
      const turn=player.lookYaw*.23;
      rig.torso.rotation.y+=turn;
      rig.head.rotation.y-=turn;
    }
    if (Math.abs(player.signal)>.01) {
      const arm=player.signal>0 ? rig.rightArm : rig.leftArm;
      const fore=player.signal>0 ? rig.rightFore : rig.leftFore;
      const weight=Math.abs(player.signal);
      const checking=player.supportRun?.kind==="check";
      arm.rotation.z+=player.signal*(checking ? .85 : 1.98);
      arm.rotation.x=lerp(arm.rotation.x,checking ? -.65 : -.18,weight);
      fore.rotation.x=lerp(fore.rotation.x,checking ? .8 : .17,weight);
    }
  }
  if (player.restartGesture && !player.shotReaction && !player.foulReaction && !player.prone &&
      !player.hasBall && !player.throwCollection && !player.throwTimer && !player.celebrating && !player.sliding)
    animateRestartGesture(player,rig,player.restartGesture);
  const response=player.shotReaction;
  if(response && !player.hasBall && !player.kickTimer && !player.celebrating && !player.sliding && !player.foulReaction){
    const {kind,age,side}=response;
    const penalty=kind==="penalty", ignored=kind==="ignored", wide=kind==="wide";
    const w=THREE.MathUtils.smoothstep(age,.06,.36)*(1-THREE.MathUtils.smoothstep(age,penalty?1.36:.9,penalty?1.95:1.45));
    // Keep the legs free to recover. A missed penalty starts with disbelief, then a bowed head.
    const bow=THREE.MathUtils.smoothstep(age,.55,1.12);
    rig.head.rotation.x+=w*(ignored ? 0 : wide ? .38 : penalty ? -.25+.83*bow : -.32);
    rig.head.rotation.y+=w*(ignored ? side*.68 : .24*Math.sin(age*10));
    rig.torso.rotation.x+=w*(penalty ? .31*bow : wide ? .16 : -.08);
    for(const sign of [-1,1]){
      const arm=sign>0 ? rig.rightArm : rig.leftArm;
      const fore=sign>0 ? rig.rightFore : rig.leftFore;
      const raise=penalty ? 2.35 : ignored ? (sign===side ? 1.67 : 1.06) : wide ? .41 : 1.05;
      arm.rotation.z=lerp(arm.rotation.z,sign*raise,w);
      arm.rotation.x=lerp(arm.rotation.x,penalty ? -.28 : -.52,w);
      fore.rotation.x=lerp(fore.rotation.x,penalty ? -1.48 : wide ? -.18 : -.85,w);
    }
  }
  const reaction=player.foulReaction;
  if (reaction && !player.hasBall && !player.kickTimer) {
    const {age,side}=reaction;
    if (reaction.kind==="appeal") {
      // Open both hands, sweep one higher and shake the head on the way back.
      const w=THREE.MathUtils.smoothstep(age,.12,.42)*(1-THREE.MathUtils.smoothstep(age,1.13,1.65));
      const wave=Math.sin((age-.38)*10);
      for(const sign of [-1,1]){
        const arm=sign>0 ? rig.rightArm : rig.leftArm;
        const fore=sign>0 ? rig.rightFore : rig.leftFore;
        const high=sign===side;
        arm.rotation.z=lerp(arm.rotation.z,sign*(high ? 1.75+.32*wave : 1.18-.13*wave),w);
        arm.rotation.x=lerp(arm.rotation.x,-.56,w);
        fore.rotation.x=lerp(fore.rotation.x,-.72-.21*wave,w);
      }
      rig.head.rotation.y+=w*(.36*side+.22*wave);
      rig.torso.rotation.y+=.22*w*side;
    } else {
      // A glancing foul breaks the stride without taking the player down.
      const w=Math.sin(Math.PI*clamp(age/.74,0,1));
      rig.torso.rotation.x+=.39*w;
      rig.torso.rotation.z-=.26*side*w;
      rig.head.rotation.y+=.55*side*w;
      rig.leftArm.rotation.z-=.68*w;
      rig.rightArm.rotation.z+=.68*w;
    }
  }
  if (player.cornerRally && !player.keeperGrounded && !player.hasBall)
    directCornerDefence(player, rig, player.cornerRally);
}

function pressArms(pose:NonNullable<Player["pressPose"]>,r:InternalRig) {
  const {weight,front,side,carrying}=pose;
  const flank=Math.abs(side);
  const phase=pose.recovering ? 1-pose.recovering/pose.duration : 0;
  const turn=Math.sin(Math.PI*phase);
  const check=turn*pose.wrongFoot;
  for(const sign of [-1,1]){
    const arm=sign>0 ? r.rightArm : r.leftArm;
    const elbow=sign>0 ? r.rightFore : r.leftFore;
    // The near elbow stays bent. Preserve the opposite running swing as
    // counterbalance, with both forearms low for a head-on approach.
    const near=Math.max(0,side*sign);
    const brace=weight*(near+.42*(1-flank));
    const counter=weight*Math.max(0,-side*sign);
    const forward=carrying ? -.49-.68*front : -.92-.31*front;
    const spread=carrying ? .52+.63*flank : .38+.45*flank;
    arm.rotation.x=lerp(arm.rotation.x,forward,brace);
    arm.rotation.z=lerp(arm.rotation.z,sign*spread,brace)+sign*.2*counter;
    elbow.rotation.x=lerp(elbow.rotation.x,carrying ? -1.12 : -.72,brace);
    if(turn>0){
      const trailing=pose.turnSide===sign;
      arm.rotation.z+=sign*(trailing ? .48 : .25)*check;
      arm.rotation.x+=(trailing ? .55 : -.44)*check;
      elbow.rotation.x-=.17*turn;
    }
  }
  r.torso.rotation.y+=weight*side*(carrying ? -.19 : .14)+pose.turnSide*.29*turn;
  r.torso.rotation.z+=weight*side*.11-pose.turnSide*.19*check;
  r.head.rotation.y+=side*weight*.15+pose.turnSide*.39*turn;
  if(turn>0){
    // Drop over the planting leg, then drive the opposite arm into pursuit.
    r.bodyRoot.position.y-=.055*check;
    r.torso.rotation.x+=.17*check;
    const leg=pose.turnSide>0 ? r.leftLeg : r.rightLeg;
    const calf=pose.turnSide>0 ? r.leftCalf : r.rightCalf;
    leg.rotation.x-=.17*check;
    calf.rotation.x+=.34*check;
  }
}

// Layer signals over the walking pose so feet keep following the restart run.
function animateRestartGesture(p: Player, rig: InternalRig, g: NonNullable<Player["restartGesture"]>): void {
  const { age:t, kind, side } = g;
  const ease = THREE.MathUtils.smoothstep;
  const w = ease(t,0,.27)*(1-ease(t,1.02,1.55));
  if (!w) return;
  const { head, torso, leftArm, rightArm, leftFore, rightFore } = rig;
  const yaw = Math.atan2(g.x-p.x,g.z-p.z)-p.facing;
  const turn = clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw)),-1.6,1.6);
  const pulse = Math.sin(12*t);
  if (kind === "frustration") {
    head.rotation.x += .54*w;
    head.rotation.y += .27*pulse*w;
    torso.rotation.x += .16*w;
    return;
  }
  head.rotation.y = lerp(head.rotation.y,.54*turn,w);
  torso.rotation.y += .29*turn*w;
  if (kind === "call" || kind === "point") {
    const arm = side > 0 ? rightArm : leftArm;
    const fore = side > 0 ? rightFore : leftFore;
    const call = kind === "call";
    arm.rotation.x = lerp(arm.rotation.x,call ? -.38 : -1.65,w);
    arm.rotation.z = lerp(arm.rotation.z,side*(call ? 2.55+.26*pulse : .63),w);
    fore.rotation.x = lerp(fore.rotation.x,call ? -.38 : -.08,w);
    return;
  }
  const push = kind === "push";
  for (const arm of [leftArm,rightArm]) {
    const sign = arm === rightArm ? 1 : -1;
    const fore = sign > 0 ? rightFore : leftFore;
    arm.rotation.x = lerp(arm.rotation.x,push ? -1.28-.39*pulse : -.52,w);
    arm.rotation.z = lerp(arm.rotation.z,sign*(push ? .39 : 1.08+.12*pulse),w);
    fore.rotation.x = lerp(fore.rotation.x,push ? -.62+.45*pulse : -.84,w);
  }
  if (!push) head.rotation.y += .21*pulse*w;
}

/** Keep the keeper's footwork intact while the upper body organises the box. */
function directCornerDefence(p: Player, rig: InternalRig, rally: NonNullable<Player["cornerRally"]>): void {
  const t = rally.elapsed;
  const ease = THREE.MathUtils.smoothstep;
  const { leftArm, rightArm, leftFore, rightFore, torso, head } = rig;
  if (t < 1.14) {
    // Two sharp contacts at chest height, with a slower opening between them.
    const weight = ease(t,0,.23) * (1-ease(t,.88,1.14));
    const contact = 1-ease(Math.min(Math.abs(t-.38), Math.abs(t-.76)),.024,.185);
    const spread = .47-.53*contact;
    leftArm.rotation.set(lerp(leftArm.rotation.x,-.94,weight),.48*weight*contact,lerp(leftArm.rotation.z,-spread,weight));
    rightArm.rotation.set(lerp(rightArm.rotation.x,-.94,weight),-.48*weight*contact,lerp(rightArm.rotation.z,spread,weight));
    leftFore.rotation.x = lerp(leftFore.rotation.x,-1.45,weight);
    rightFore.rotation.x = lerp(rightFore.rotation.x,-1.45,weight);
    torso.rotation.x -= .1*weight;
    head.rotation.x -= .16*weight;
    return;
  }

  // Beckon the line forward, then turn and point. On long collections
  // repeat the instructions with a pause to watch the corner taker.
  const phase = (t-1.14) % 4.1;
  const beckon = ease(phase,0,.27)*(1-ease(phase,.59,.95));
  const point = ease(phase,.7,1.12)*(1-ease(phase,2.24,2.72));
  const look = ease(phase,.52,.95)*(1-ease(phase,2.34,3.1));
  const target = rally.target;
  const yaw = Math.atan2((target?.x ?? p.x+p.attackSign*6)-p.x, (target?.z ?? -rally.flank*4)-p.z) - p.facing;
  const direction = clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw)),-1.65,1.65);
  const arm = direction < 0 ? leftArm : rightArm;
  const fore = direction < 0 ? leftFore : rightFore;
  torso.rotation.y += direction*.32*look;
  head.rotation.y = lerp(head.rotation.y,direction*.56,look);
  head.rotation.x -= .17*beckon + .08*look;
  leftArm.rotation.z = lerp(leftArm.rotation.z,-1.15,beckon);
  rightArm.rotation.z = lerp(rightArm.rotation.z,1.15,beckon);
  leftArm.rotation.x = lerp(leftArm.rotation.x,-1.42,beckon);
  rightArm.rotation.x = lerp(rightArm.rotation.x,-1.42,beckon);
  arm.rotation.x = lerp(arm.rotation.x,-1.76,point);
  arm.rotation.z = lerp(arm.rotation.z,direction*.68,point);
  fore.rotation.x = lerp(fore.rotation.x,-.08,point);
}

function animateTarget(player: Player, dt: number, time: number, runThrough: boolean): void {
  const mesh = player.mesh;
  if (!mesh) return;
  mesh.position.set(player.x, player.y, player.z);
  mesh.rotation.y = player.facing;

  const gait = gaitFromSpeed(player.speed, player.sprinting || player.boosting, player.jockeying);
  player.gait = gait;

  const skinned = mesh.userData.skinned as SkinnedPlayerInstance | undefined;
  if (mesh.userData.useSkinned && skinned) {
    // Root yaw already set; Mixer drives limbs. Soft bob from speed for grounded feel.
    const bob =
      gait === "IDLE"
        ? 0
        : Math.abs(Math.sin(player.stridePhase += dt * Math.min(14, 3.9 + player.speed * 0.98))) *
          (gait === "SPRINT" || player.boosting ? 0.03 : 0.015);
    if (player.jumpTimer <= 0 && !player.sliding) {
      player.y = bob;
      mesh.position.y = bob;
    }
    syncSkinnedAnimation(skinned, player, dt);
    return;
  }

  const rig = asRig(mesh);
  if (!rig) return;
  rig.bodyRoot.position.y = 0;
  if (player.claimJump) return;
  rig.leftArm.rotation.z = -.16;
  rig.rightArm.rotation.z = .16;
  rig.torso.rotation.y = rig.torso.rotation.z = 0;
  const cadence = gait === "IDLE" ? gaitCadence(gait) : Math.min(14, 3.9 + player.speed * 0.98);
  const amp = gaitStride(gait);

  const poseLimbs = (opts: {
    la: number;
    ra: number;
    ll: number;
    rl: number;
    lf?: number;
    rf?: number;
    lc?: number;
    rc?: number;
    lean?: number;
    headPitch?: number;
  }) => {
    rig.leftArm.rotation.x = opts.la;
    rig.rightArm.rotation.x = opts.ra;
    rig.leftLeg.rotation.x = opts.ll;
    rig.rightLeg.rotation.x = opts.rl;
    rig.leftFore.rotation.x = -(opts.lf ?? Math.max(0.15, Math.abs(opts.la) * 0.35));
    rig.rightFore.rotation.x = -(opts.rf ?? Math.max(0.15, Math.abs(opts.ra) * 0.35));
    rig.leftCalf.rotation.x = opts.lc ?? Math.max(0, -opts.ll * 0.55);
    rig.rightCalf.rotation.x = opts.rc ?? Math.max(0, -opts.rl * 0.55);
    const lean = opts.lean ?? 0.02;
    rig.torso.rotation.x = lean;
    rig.head.rotation.x = opts.headPitch ?? -lean * 0.35;
  };

  if (player.foulReaction?.kind==="fall") {
    // Catch the fall on the hands, tuck one knee and push back to standing.
    const {age,side}=player.foulReaction;
    const ease=THREE.MathUtils.smoothstep;
    const land=ease(age,0,.37), stand=ease(age,.78,1.42);
    const low=land*(1-stand);
    const reach=Math.sin(Math.PI*ease(age,0,.37));
    const kneel=ease(age,.61,.94)*(1-ease(age,1.01,1.42));
    rig.bodyRoot.position.y=-.66*low+.12*kneel;
    rig.torso.rotation.y=.26*side*low;
    rig.leftArm.rotation.z=-.18-.37*low;
    rig.rightArm.rotation.z=.18+.37*low;
    poseLimbs({la:-2.4*low-reach+.9*kneel,ra:-2.32*low-reach+.78*kneel,
      lf:.22+.46*low,rf:.22+.51*low,
      ll:1.45*low-(side>0 ? 2.15 : .85)*kneel,rl:1.45*low-(side<0 ? 2.15 : .85)*kneel,
      lc:.16+.39*low+1.15*kneel,rc:.16+.45*low+1.12*kneel,
      lean:1.4*low+.32*reach-.34*kneel,headPitch:-.48*low});
    return;
  }
  if (player.fallTime>0) {
    const t = clamp(player.fallTime/.38,0,1);
    const flat = t*t*(3-2*t);
    const brace = Math.sin(Math.PI*t);
    rig.bodyRoot.position.y = -.64*flat;
    rig.leftArm.rotation.z = -.43*flat;
    rig.rightArm.rotation.z = .43*flat;
    poseLimbs({la:-2.53*flat-.8*brace,ra:-2.41*flat-.8*brace,
      lf:.42*flat,rf:.51*flat,ll:1.47*flat,rl:1.5*flat,lc:.55*flat,rc:.8*flat,
      lean:1.39*flat+.35*brace,headPitch:-.55*flat});
    return;
  }
  if (player.celebrating) {
    const t = player.celebrationPoseTime;
    const pose = player.celebrationKind;
    const smooth = (v: number) => { const u = clamp(v,0,1); return u*u*(3-2*u); };
    mesh.rotation.x = mesh.rotation.z = 0;
    player.stridePhase += dt * cadence;
    const swing = t > 0 ? 0 : Math.sin(player.stridePhase) * amp;
    player.y = Math.abs(swing) * .04;
    const wave = Math.sin(t * 4.2);
    if (pose === "retrieve" && t > 0) {
      const bend = smooth(t/.32) * (1-smooth((t-.32)/.42));
      rig.bodyRoot.position.y = -.81*(1-Math.cos(.94*bend));
      rig.leftArm.rotation.z = .19;
      rig.rightArm.rotation.z = -.19;
      poseLimbs({la:-.48-.6*bend, ra:-.48-.6*bend, lf:1.38-1.23*bend, rf:1.38-1.23*bend,
        ll:-.91*bend,rl:-1.03*bend,lc:1.83*bend,rc:1.76*bend,lean:.1+1.07*bend,headPitch:.24-.49*bend});
    } else if (pose === "salute") {
      poseLimbs({la:.1+swing*.8,ra:-2.93+.06*wave,lf:1.2,rf:.15,ll:-swing,rl:swing,lean:t ? .02 : .13,headPitch:-.16});
      rig.rightArm.rotation.z = .22;
    } else if (pose === "chest" && t > 0) {
      const flat = smooth(t/.38)*(1-smooth((t-1.35)/.72));
      const push = Math.sin(Math.PI*clamp((t-1.32)/.78,0,1));
      // Keep the knees and boots above the turf as the leading leg folds under.
      const left = 1.53*flat-1.08*push, right = 1.53*flat-.52*push;
      const leftKnee = (.36+.17*wave)*flat+1.55*push;
      const rightKnee = (.36-.17*wave)*flat+1.15*push;
      const support = (hip: number, knee: number) =>
        .43*Math.cos(hip) + Math.max(0, .38*Math.cos(hip+knee)) - .81;
      rig.bodyRoot.position.y = Math.max(-.695*flat-.1*push, support(left,leftKnee), support(right,rightKnee));
      rig.leftArm.rotation.z = -.48*flat;
      rig.rightArm.rotation.z = .48*flat;
      poseLimbs({la:-2.91*flat+1.48*push,ra:-2.91*flat+1.48*push,
        lf:.12+.78*push,rf:.12+.78*push,ll:left,rl:right,lc:leftKnee,rc:rightKnee,
        lean:1.49*flat+.34*push,headPitch:-.64*flat});
    } else if (pose==="cheer" || pose==="punch" || (pose==="jump" && !t)) {
      // Different shirt numbers offset the beat even on remote clients,
      // where FOOTBALL only replicates pose and elapsed time.
      const beat=time*(5.6+.16*(player.shirtNumber%5))+player.shirtNumber*2.4;
      const lift=.5+.5*Math.sin(beat);
      const reply=.5+.5*Math.sin(beat+1.85);
      const both=pose!=="punch";
      rig.leftArm.rotation.z=both ? -.49-.24*reply : -.22;
      rig.rightArm.rotation.z=.27+.22*lift;
      rig.torso.rotation.y=.13*Math.sin(beat-.5);
      poseLimbs({la:both ? -2.33-.51*reply : -.48+.65*swing,ra:-1.84-1.19*lift,
        lf:both ? .68-.45*reply : 1.12,rf:1.38-1.23*lift,ll:-swing,rl:swing,
        lean:t ? -.06 : .08,headPitch:-.16});
    } else if (!t) {
      // Only the chosen arms-out run holds the shoulders horizontal.
      if(pose==="arms"){
        rig.leftArm.rotation.z=-1.47;
        rig.rightArm.rotation.z=1.47;
        poseLimbs({la:-.16,ra:-.16,ll:-swing,rl:swing,lean:.13});
      } else {
        poseLimbs({la:-.28+.86*swing,ra:-.28-.86*swing,lf:1.15,rf:1.15,
          ll:-swing,rl:swing,lean:.13});
      }
    } else if (pose==="ears") {
      const cup=smooth(t/.38);
      rig.leftArm.rotation.z=-1.05*cup;
      rig.rightArm.rotation.z=1.05*cup;
      rig.torso.rotation.y=.32*cup*Math.sin(2.8*t);
      poseLimbs({la:-.32-1.58*cup,ra:-.32-1.58*cup,lf:.9+1.02*cup,rf:.9+1.02*cup,
        ll:-.15,rl:.1,lean:.18*cup,headPitch:-.2*cup});
    } else if (pose==="sky") {
      const lift=smooth(t/.58);
      rig.leftArm.rotation.z=-.24-.12*lift;
      rig.rightArm.rotation.z=.24+.12*lift;
      poseLimbs({la:-.41-2.58*lift,ra:-.41-2.58*lift,lf:1.35-1.23*lift,rf:1.35-1.23*lift,
        ll:-.07,rl:.07,lean:-.1*lift,headPitch:-.5*lift});
    } else if (pose==="bow") {
      const dip=smooth((t-.16)/.55)*(1-smooth((t-1.27)/.62));
      rig.leftArm.rotation.z=-.22-.18*dip;
      rig.rightArm.rotation.z=.18;
      poseLimbs({la:.18+.36*dip,ra:-.38-.75*dip,lf:.28,rf:1.12+.68*dip,
        ll:-.17*dip,rl:-.17*dip,lc:.32*dip,rc:.32*dip,lean:.95*dip,headPitch:.19*dip});
      rig.bodyRoot.position.y=-.011*dip;
    } else if (pose === "slide" || pose === "knee") {
      const down = smooth(t/.26) * (1-smooth((t-(pose === "slide" ? 1.16 : 1.8))/.62));
      rig.bodyRoot.position.y = -.398 * down;
      rig.leftArm.rotation.z = -1.42 * down;
      rig.rightArm.rotation.z = 1.42 * down;
      poseLimbs({la:-2.45*(1-down)-.22*down,ra:-2.36*(1-down)-.22*down,
        ll:-.12*down,rl:-.12*down,lc:1.64*down,rc:1.64*down,
        lean:-.27*down,headPitch:-.12});
    } else if (pose === "jump") {
      const air = clamp((t-.18)/.56,0,1);
      player.y = 4 * .385 * air * (1-air);
      const load = Math.sin(Math.PI*clamp(t/.18,0,1)) + Math.sin(Math.PI*clamp((t-.74)/.24,0,1));
      rig.bodyRoot.position.y = -.1*load;
      const punch = smooth(t/.26);
      poseLimbs({la:-.9-.6*punch,ra:-.6-2.3*punch,ll:-player.y*2.3-.48*load,
        rl:-.48*load,lc:.94*load+.45,rc:.94*load+player.y*1.6,lean:.24*load,headPitch:-.15});
    } else if (pose === "point") {
      poseLimbs({la:-.5,ra:-1.83+.06*wave,ll:-.16,rl:.1,lf:.85,rf:.04,lean:.07});
    } else if (pose === "team") {
      rig.leftArm.rotation.z = -.84;
      rig.rightArm.rotation.z = .84;
      poseLimbs({la:-1.45,ra:-1.45,ll:-.08,rl:.08,lean:.13,lf:.5,rf:.5});
    } else {
      poseLimbs({la:-2.52+.18*wave,ra:-2.52-.18*wave,ll:-.09,rl:.09,lf:.38,rf:.38,headPitch:-.14});
    }
    mesh.position.y = player.y;
    return;
  }

  if (player.sliding || player.slideRecoverTimer > 0) {
    const recovery = player.sliding ? 0 : timerProgress(player.slideRecoverTimer, player.slideRecoverMax);
    // An early interception can occur before the hips reach the turf.
    // Carry the contact pose into the first beat of the get-up.
    const progress = player.sliding ? timerProgress(player.slideTimer,player.slideDuration || SLIDE_FALLBACK)
      : lerp(player.slideExitPhase,1,THREE.MathUtils.smoothstep(recovery,0,.24));
    const rise = player.sliding ? 1 : slideFlat01(false,1,recovery);
    const flat = player.slideDuration > 0 ? slideFlat01(true,progress,0)*rise : 0;
    player.y = mesh.position.y = 0;
    mesh.rotation.z = mesh.rotation.x = 0;
    const sweep = player.kickTimer > 0 && !player.kickDuration
      ? Math.sin(Math.PI * clamp(player.kickTimer/.23, 0, 1)) : 0;
    if (player.tripSide) {
      // Pitch over the trapped leg, brace with the hands, then bring one knee underneath.
      const ease = THREE.MathUtils.smoothstep;
      const down = ease(recovery, 0, .29) * (1-ease(recovery, .49, 1));
      const plant = ease(recovery, .3, .58) * (1-ease(recovery, .67, 1));
      const right = player.tripSide > 0;
      rig.bodyRoot.position.y = -.69*down - .11*plant;
      rig.torso.rotation.z = .34*player.tripSide*down;
      rig.torso.rotation.y = -.24*player.tripSide*plant;
      rig.leftArm.rotation.z -= .43*down;
      rig.rightArm.rotation.z += .43*down;
      const brace = -.76*down - .26*plant;
      const tucked = -.55*down - .91*plant;
      const free = .55*down - .82*sweep;
      poseLimbs({la:brace,ra:brace,lf:.47*down,rf:.47*down,
        ll:right ? free : tucked,rl:right ? tucked : free,
        lc:right ? .91*down : 1.6*down,rc:right ? 1.6*down : .91*down,
        lean:1.12*down-.26*plant,headPitch:-.46*down});
      return;
    }
    if (!player.slideDuration) {
      // Stumble after contact or a cancelled tackle, without a full slide.
      const buckle = 1 - recovery;
      rig.bodyRoot.position.y = -.12 * buckle;
      poseLimbs({la:-.9*buckle,ra:.5*buckle,ll:-.64*buckle,rl:.25*buckle,lc:buckle,lean:.51*buckle});
      return;
    }
    // Lower the pelvis, extend the leading boot forwards (+Z) and brace on
    // the opposite hand. The tucked foot plants before the player rises.
    const right = player.slideFoot > 0;
    const plant = Math.sin(Math.PI * recovery);
    rig.bodyRoot.position.y = -.68 * flat;
    rig.torso.rotation.y = player.slideFoot * .32 * flat;
    rig.torso.rotation.z = player.slideFoot * .24 * flat;
    const extension = rise*bootExtension(progress,player.slideReadiness);
    const stretch = player.slideStyle==="stretch" ? flat : 0;
    const hook = player.slideStyle==="sweep" ? flat*Math.sin(Math.PI*progress) : 0;
    rig.torso.rotation.y += player.slideFoot*(.42*hook-.14*stretch);
    rig.torso.rotation.z += player.slideFoot*.27*hook;
    const lead = -1.38 * extension - .48*sweep - .11*stretch;
    const trail = -1.84 * flat - .26 * plant + .48*stretch;
    const tucked = 1.55*flat-.62*stretch;
    const knee = .08*flat+.24*hook;
    rig.leftArm.rotation.z -= (right ? .69 : .31) * flat;
    rig.rightArm.rotation.z += (right ? .31 : .69) * flat;

    const brace=.74*flat+.32*stretch, reach=-.88*flat-.36*hook;
    poseLimbs({la:right ? brace : reach,ra:right ? reach : brace,
      ll:right ? trail : lead,rl:right ? lead : trail,
      lc:(right ? tucked : knee)+.52*plant,rc:(right ? knee : tucked)+.52*plant,
      lean:-.66*flat-.25*stretch+.58*plant, headPitch:.37*flat});
    return;
  }

  if (player.pokeTimer > 0) {
    // The poke is resolved on contact. Extend immediately, plant, then recover.
    const t = clamp(1-player.pokeTimer/player.pokeDuration,0,1);
    const reach = 1 - Math.pow(t,2)*(3-2*t);
    const plant = Math.sin(Math.PI*t);
    const right = player.kickSwingRight;
    player.y = mesh.position.y = 0;
    mesh.rotation.z = mesh.rotation.x = 0;
    if (player.blockRecoil) {
      // Tuck the arms, absorb the strike through bent knees and rock back.
      rig.bodyRoot.position.y = -.09*reach;
      rig.torso.rotation.y = (right ? -1 : 1)*.24*reach;
      poseLimbs({la:-.35*reach,ra:-.35*reach,ll:-.36*reach,rl:-.36*reach,
        lc:.64*reach,rc:.64*reach,lean:-.25*reach+.12*plant,headPitch:.22*reach});
      return;
    }
    // Use the same local contact point as the ground contest. A lateral
    // challenge hooks back, a close frontal challenge braces on both knees.
    const style=player.pokeStyle ?? (Math.abs(player.pokeAcross)>.42 ? "hook" : player.pokeForward<.58 ? "brace" : "jab");
    if (style==="hook") {
      const fold = .17*reach+.82*plant;
      const leg = -.73*reach-.35*plant;
      rig.bodyRoot.position.y=-.145*reach-.04*plant;
      rig.torso.rotation.y=(right ? -1 : 1)*(.58*reach-.3*plant);
      rig.torso.rotation.z=(right ? 1 : -1)*.26*reach;
      rig.leftArm.rotation.z-=(right ? .95 : .33)*reach;
      rig.rightArm.rotation.z+=(right ? .33 : .95)*reach;
      poseLimbs({la:(right ? -.55 : .65)*reach,ra:(right ? .65 : -.55)*reach,
        ll:right ? -.58*reach : leg,rl:right ? leg : -.58*reach,
        lc:right ? 1.06*reach : fold,rc:right ? fold : 1.06*reach,lean:.29*reach});
      return;
    }
    if (style==="brace") {
      rig.bodyRoot.position.y=-.16*reach;
      rig.torso.rotation.y=(right ? -1 : 1)*.19*reach;
      rig.leftArm.rotation.z-=.44*reach;
      rig.rightArm.rotation.z+=.44*reach;
      poseLimbs({la:-.37*reach,ra:-.37*reach,lf:.9*reach,rf:.9*reach,
        ll:(right ? -.64 : -.81)*reach,rl:(right ? -.81 : -.64)*reach,
        lc:(right ? 1.22 : .57)*reach,rc:(right ? .57 : 1.22)*reach,
        lean:.46*reach-.18*plant,headPitch:-.22*reach});
      return;
    }
    rig.bodyRoot.position.y = -.105 * reach - .06 * plant;
    rig.leftArm.rotation.z -= (right ? .72 : .24)*reach;
    rig.rightArm.rotation.z += (right ? .24 : .72)*reach;
    rig.torso.rotation.y = (right ? -1 : 1) * .38 * reach;
    const lead = -.52-.62*clamp(player.pokeForward,0,1);
    poseLimbs({la:(right ? -.8 : .55)*reach,ra:(right ? .55 : -.8)*reach,
      ll:(right ? -.5 : lead)*reach, rl:(right ? lead : -.5)*reach,lc:(right ? .94 : .15)*reach,
      rc:(right ? .15 : .94)*reach,lean:.38*reach});
    return;
  }

  if (player.throwTimer > 0) {
    // Overhead throw-in: both arms up and forward, plant the feet.
    mesh.rotation.z = 0;
    mesh.rotation.x = 0;
    mesh.position.y = 0;
    poseLimbs({ la: -2.55, ra: -2.55, ll: -0.08, rl: 0.06, lf: 0.2, rf: 0.18, lean: -0.12 });
    rig.leftFore.rotation.x = -0.55;
    rig.rightFore.rotation.x = -0.55;
    return;
  }

  if (player.getUpTimer > 0) {
    const side = player.diveDirZ*player.attackSign;
    const upright = keeperUpright(player);
    const t = timerProgress(player.getUpTimer,player.getUpDuration);
    const plant = Math.sin(t*Math.PI);
    const brace = player.hasBall ? 0 : plant;
    player.y = mesh.position.y = 0;
    mesh.rotation.z = player.smothering ? 0 : side*1.34*(1-upright);
    mesh.rotation.x = (player.smothering ? 1.35 : .22)*(1-upright);
    rig.bodyRoot.position.y = -.28*plant;
    rig.torso.rotation.y = side*.32*plant;
    rig.leftArm.rotation.z -= side > 0 ? .6*brace : 0;
    rig.rightArm.rotation.z += side < 0 ? .6*brace : 0;
    const hug = player.hasBall ? -1.15 : -.44;
    poseLimbs({la:hug + (side>0 ? .86 : -.28)*brace,ra:hug + (side<0 ? .86 : -.28)*brace,
      lf:player.hasBall ? 1.28 : .44,rf:player.hasBall ? 1.28 : .44,
      ll:-.13-(side>0 ? 1.04 : .32)*plant,rl:-.13-(side<0 ? 1.04 : .32)*plant,
      lc:.24+(side>0 ? .74 : 1.42)*plant,rc:.24+(side<0 ? .74 : 1.42)*plant,
      lean:.16+.52*plant,headPitch:-.12-.26*plant});
    return;
  }

  if (player.diveTimer > 0) {
    const side = (player.diveDirZ || 1) * player.attackSign;
    const prog = timerProgress(player.diveTimer, player.diveDuration || DIVE_FALLBACK);
    const phase = divePhase(prog);
    const roll = diveRoll01(prog);
    mesh.rotation.z = side * 1.35 * roll;
    const high = clamp((player.saveHeight - .25) / 1.95, 0, 1);
    const flight = Math.sin(Math.PI * Math.min(1, prog / .82));
    mesh.rotation.x = .22 + (.26 - .18*high)*flight;
    // Keep low blocks close to the grass and delay the roll on high tips.
    mesh.rotation.z *= 1 - .32*high*flight;
    // Carry the planted knee and shoulder through the second push.
    if (player.kneeLaunch) {
      const weight=clamp(1-prog/.26,0,1);
      mesh.rotation.z+=player.kneeLaunch.roll*weight;
      rig.bodyRoot.position.y-=player.kneeLaunch.crouch*weight;
    }
    if (player.smothering) {
      mesh.rotation.z = 0;
      mesh.rotation.x = .22 + 1.13*roll;
    }
    player.y = (.085 + .39*high*player.divePush*(.8+.0025*(player.attrs.jumping ?? 70))) * flight;
    mesh.position.y = player.y;
    if (player.hasBall) {
      poseLimbs({la:-1.12,ra:-1.12,lf:1.32,rf:1.32,ll:.15,rl:.28,lc:.5,rc:.54,lean:.25,headPitch:.08});
    } else if (phase === "launch") {
      poseLimbs({
        la: side > 0 ? -1.55 : 0.55,
        ra: side > 0 ? 0.55 : -1.55,
        ll: side > 0 ? 0.35 : -0.25,
        rl: side > 0 ? -0.25 : 0.35,
        lean: 0.28,
        lc: 0.3,
        rc: 0.3,
        headPitch: -0.15,
      });
    } else if (phase === "stretch") {
      // Full reach — near arm toward ball, far arm brace, legs scissor.
      poseLimbs({
        la: side > 0 ? -2.45 : 1.05,
        ra: side > 0 ? 1.05 : -2.45,
        ll: side > 0 ? 0.85 : -0.35,
        rl: side > 0 ? -0.35 : 0.85,
        lean: 0.22,
        lc: 0.45,
        rc: 0.45,
        lf: 0.35,
        rf: 0.35,
        headPitch: side * 0.25,
      });
      if (side > 0) rig.leftFore.rotation.x = -0.85;
      else rig.rightFore.rotation.x = -0.85;
    } else {
      // Land / smother — gather, elbows in.
      poseLimbs({
        la: side > 0 ? -1.35 : 0.45,
        ra: side > 0 ? 0.45 : -1.35,
        ll: 0.35,
        rl: 0.25,
        lean: 0.18,
        lc: 0.35,
        rc: 0.3,
        headPitch: -0.08,
      });
    }
    return;
  }

  if (player.isGK && player.hasBall && !player.keeperAtFeet && player.kickTimer <= 0) {
    // Cradle the ball in both hands at chest height.
    mesh.rotation.z = 0;
    mesh.rotation.x = 0;
    player.stridePhase += dt*cadence;
    const step=player.speed>.18 ? amp : 0;
    const stride=step*Math.sin(player.stridePhase);
    const lift=step*Math.cos(player.stridePhase);
    poseLimbs({la:-1.15,ra:-1.15,ll:-.06-stride*.79,rl:.06+stride*.79,
      lc:.16+Math.max(0,lift),rc:.16+Math.max(0,-lift),lf:.22,rf:.22,lean:.02});
    rig.leftFore.rotation.x = -1.35;
    rig.rightFore.rotation.x = -1.35;
    player.y = 0.02;
    mesh.position.y = player.y;
    return;
  }

  if (player.jumpTimer > 0) {
    // Aerial challenge — quick spring, brief peak, snappy land (no float).
    const prog = timerProgress(player.jumpTimer, player.jumpDuration || JUMP_FALLBACK);
    const lift = headerElevation(player);
    const leanAmt = headerLean01(prog);
    // Lean torso toward facing / attack so the header reads as directed contact.
    const sideLean = Math.sin(player.facing) * leanAmt * 0.18;
    mesh.rotation.z = sideLean;
    mesh.rotation.x = prog < 0.5 ? -0.08 - leanAmt * 0.1 : 0.04;
    const armsUp = prog < 0.55 ? -1.75 : -1.15;
    const knees = prog < 0.48 ? -0.95 : lerp(-0.95, -0.25, (prog - 0.48) / 0.52);
    poseLimbs({
      la: armsUp,
      ra: armsUp * 0.95,
      ll: knees,
      rl: knees * 0.92,
      lf: 0.55,
      rf: 0.5,
      lean: (prog < 0.4 ? 0.16 : 0.06) + leanAmt * 0.14,
      headPitch: -0.12 - leanAmt * 0.22,
    });
    player.y = lift;
    mesh.position.y = lift;
    return;
  }

  mesh.rotation.x = 0;

  mesh.rotation.z = 0;
  const defensiveShuffle = player.jockeying && !player.hasBall && player.speed>=.45;
  if (!player.isGK && (defensiveShuffle || (gait !== "IDLE" && !player.jockeying))) {
    player.stridePhase = player.stride.phase * Math.PI * 2;
  } else {
    player.stridePhase += dt * cadence * (player.boosting ? 1.12 : 1);
  }
  const swing = Math.sin(player.stridePhase) * amp;
  // Softer vertical bob — less "bobble" bounce at match camera distance.
  const bob =
    gait === "IDLE"
      ? 0
      : Math.abs(Math.sin(player.stridePhase)) *
        (gait === "SPRINT" || player.boosting ? 0.045 : gait === "RUN" ? 0.028 : 0.016);
  player.y = bob;
  mesh.position.y = bob;
  const lean = player.boosting ? 0.22 : player.sprinting ? 0.16 : player.speed > 5 ? 0.1 : 0.02;
  // Subtle torso twist opposite the lead leg.
  const torsoTwist = gait === "IDLE" ? 0 : -swing * 0.12;
  rig.torso.rotation.y = torsoTwist;

  if (player.plant || player.receiveStep) player.y = mesh.position.y = 0;
  if (player.firstTouchTimer > 0 && player.kickTimer <= 0 && !player.receiveStep && !runThrough) {
    const cush = firstTouchCushion01(player.firstTouchTimer, 0.4);
    poseLimbs({
      la: 0.55 + cush * 0.35,
      ra: 0.5 + cush * 0.3,
      ll: -0.12,
      rl: 0.08,
      lf: 0.35,
      rf: 0.3,
      lean: 0.1 + cush * 0.12,
      headPitch: -0.08,
    });
    player.y = 0.02;
    mesh.position.y = player.y;
    return;
  }

  if (player.isGK && gait === "IDLE" && !player.hasBall && player.kickTimer <= 0) {
    const breath = .018 * Math.sin(player.stridePhase);
    player.y = mesh.position.y = -.036;
    poseLimbs({
      la: -.17, ra: -.17, lf: .69, rf: .69,
      ll: -.33 + breath, rl: -.28 + breath, lc: .62, rc: .59,
      lean: .21 - breath, headPitch: -.16,
    });
  } else if (player.jockeying && !player.hasBall && !player.isGK) {
    // Load the outside knee on a shuffle. Reverse the stride when retreating.
    const fx=Math.sin(player.facing), fz=Math.cos(player.facing);
    const lateral=clamp((player.vx*fz-player.vz*fx)/3.5,-1,1);
    const forward=clamp((player.vx*fx+player.vz*fz)/3.5,-1,1);
    const {shuffle,patience}=player.style;
    const bend=.46+.23*defensiveStance(player)-.095*shuffle;
    const guard=.22-.09*shuffle;
    const transfer=Math.cos(player.stridePhase)*lateral;
    const stride=.24*Math.sin(player.stridePhase)*forward;
    const left=bend+.22*Math.max(0,transfer), right=bend+.22*Math.max(0,-transfer);
    player.y=mesh.position.y=0;
    rig.bodyRoot.position.y=-.11*bend-.018*Math.abs(transfer);
    rig.leftArm.rotation.z-=guard+.16*Math.max(0,lateral);
    rig.rightArm.rotation.z+=guard+.16*Math.max(0,-lateral);
    rig.torso.rotation.y=-(.19+.095*shuffle)*lateral+.09*stride;
    poseLimbs({la:-.22+stride,ra:-.22-stride,lf:.79,rf:.79,
      ll:-.48*left+stride,rl:-.48*right-stride,lc:left,rc:right,
      lean:.18+.055*forward-.055*patience,headPitch:-.14+.055*patience});
  } else if (player.jockeying) {
    poseLimbs({
      la: -.1 + swing * .28,
      ra: -.1 - swing * .28,
      lc: .5, rc: .5,
      ll: -0.25 + swing * 0.35,
      rl: -0.25 - swing * 0.35,
      lf: 0.55,
      rf: 0.55,
      lean: 0.08,
    });
  } else if (gait === "IDLE") {
    const idle = Math.sin(player.stridePhase * .35 + player.shirtNumber*1.46) * .04;
    rig.torso.rotation.y += idle*.76;
    rig.bodyRoot.position.y -= .009+idle*.2;
    poseLimbs({
      la: 0.12 + idle,
      ra: 0.1 - idle,
      ll: -0.04,
      rl: 0.04,
      lf: 0.2,
      rf: 0.2,
      lean: 0.01,
      headPitch: idle * 0.5,
    });
  } else {
    // The recovering boot folds behind the knee. Reverse the cycle
    // when backpedalling, with arms counterbalancing the planted foot.
    const forward = player.vx * Math.sin(player.facing) + player.vz * Math.cos(player.facing);
    const stride = (forward < -0.3 ? -1 : 1) * swing;
    const recovery = Math.cos(player.stridePhase) * (forward < -0.3 ? -1 : 1);
    const pump = .26 + amp * .78;
    poseLimbs({
      la: .12 + stride * .74, ra: .12 - stride * .74,
      ll: -.14 - stride * .79, rl: -.14 + stride * .79,
      lf: pump - stride * .23, rf: pump + stride * .23,
      lc: .19 + amp * 1.22 * Math.max(0, recovery),
      rc: .19 + amp * 1.22 * Math.max(0, -recovery),
      lean,
    });
  }

  if (player.hasBall && !player.stumble && !player.skillMove && Math.abs(player.shieldSide) > .02) {
    const shoulder = player.shieldSide;
    const set=shieldSet(player);
    const arm=shoulder>0 ? rig.rightArm : rig.leftArm;
    const fore=shoulder>0 ? rig.rightFore : rig.leftFore;
    const nearLeg=shoulder>0 ? rig.rightLeg : rig.leftLeg;
    const nearKnee=shoulder>0 ? rig.rightCalf : rig.leftCalf;
    rig.torso.rotation.y -= shoulder*.42;
    arm.rotation.x+=.33*set;
    fore.rotation.x-=.63*set;
    nearLeg.rotation.x-=.16*set;
    nearKnee.rotation.x+=.32*set;
    rig.bodyRoot.position.y -= .065*Math.abs(shoulder);
    rig.leftArm.rotation.z += Math.min(0, shoulder)*.88;
    rig.rightArm.rotation.z += Math.max(0, shoulder)*.88;

  }
  if (player.hasBall && player.windUp > 0 && !player.sliding && player.kickTimer <= 0) {
    const lift = player.windUp;
    const right = player.kickSwingRight;
    poseLimbs({
      la:.48*lift, ra:-.44*lift,
      ll:(right ? -.2 : .65)*lift, rl:(right ? .65 : -.2)*lift,
      lf:(right ? .2 : .48)*lift, rf:(right ? .48 : .2)*lift,
      lc:(right ? .16 : .86)*lift, rc:(right ? .86 : .16)*lift,
      lean:.15*lift, headPitch:-.05*lift,
    });
  }
  if (player.kickTimer > 0 && (player.kickDuration > 0 || player.handRelease)) {
    if (player.handRelease) {
      const t = timerProgress(player.kickTimer, .72);
      const swing = 1 - (1-t)**3;
      const throwOut = player.handThrow;
      rig.torso.rotation.y = (throwOut ? .52 : .24) * Math.sin(Math.PI * t);
      rig.rightArm.rotation.z = .32 * (1-t);
      poseLimbs({
        la: -0.35,
        ra: throwOut ? -2.85 + swing*2.5 : -1.32 + swing*1.1,
        ll: -.32*(1-t),
        rl: 0.08,
        lf: 0.2,
        rf: 0.2,
        lean: (throwOut ? .28 : .64)*(1-t),
      });
      rig.rightFore.rotation.x = -.25 - .48*(1-t);
      rig.leftFore.rotation.x = -0.25;
    } else {
      // Phased kick: wind-up → strike → follow-through. Swing the chosen foot.
      // Start near contact on release, then follow through once.
      const p = .38 + .62 * timerProgress(player.kickTimer, player.kickDuration);
      const phase = kickPhase(p);
      const plant = kickPlant01(p);
      const swingLeg = -kickSwing01(p);
      const right = player.kickSwingRight;
      const plantLeg = -plant * 0.42;
      const followArm = phase === "windup" ? 0.55 : phase === "strike" ? 0.35 : 0.2;
      const driveArm = phase === "windup" ? -0.45 : phase === "strike" ? -0.25 : 0.1;
      poseLimbs({
        la: right ? followArm : driveArm,
        ra: right ? driveArm : followArm,
        ll: right ? plantLeg : swingLeg,
        rl: right ? swingLeg : plantLeg,
        lf: right ? 0.25 + plant * 0.28 : phase === "strike" ? 0.55 : 0.3,
        rf: right ? (phase === "strike" ? 0.55 : 0.3) : 0.25 + plant * 0.28,
        lc: right ? plant * 0.45 : phase === "strike" ? 0.65 : Math.max(0.1, Math.abs(swingLeg) * 0.35),
        rc: right ? (phase === "strike" ? 0.65 : Math.max(0.1, Math.abs(swingLeg) * 0.35)) : plant * 0.45,
        lean: 0.1 + plant * 0.22,
        headPitch: phase === "strike" ? -0.14 : -0.04,
      });
    }
  }
}

/** One arc per highlighted player. Adjust the index count instead of rebuilding the geometry. */
export function setMarkerMeter(player:Player, active:boolean, energy:boolean, power:boolean,
    shot:number, pass:number, late:boolean) {
  const ground=player.mesh?.userData.groundMarkers as THREE.Group | undefined;
  if (!ground) return;
  let meter=ground.getObjectByName("markerMeter");
  const charging=power && (shot>0 || pass>0);
  if (!active || !(energy || charging)) {
    if (meter) meter.visible=false;
    return;
  }
  if (!meter) {
    meter=new THREE.Group();
    meter.name="markerMeter";
    for (const track of [true,false]) {
      const band=new THREE.Mesh(
        new THREE.RingGeometry(track ? .566 : .582,track ? .692 : .676,100,1,Math.PI/2,-Math.PI*2),
        new THREE.MeshBasicMaterial({color:0x07121a,transparent:true,opacity:track ? .74 : .96,
          depthWrite:false,toneMapped:false,side:THREE.DoubleSide}));
      band.rotation.x=-Math.PI/2;
      band.position.y=.043;
      band.renderOrder=track ? 5 : 6;
      meter.add(band);
    }
    ground.add(meter);
  }
  meter.visible=true;
  const fill=meter.children[1] as THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
  const level=charging ? (shot>0 ? shot : pass) : player.energy.value;
  fill.geometry.setDrawRange(0,6*Math.round(100*clamp(level,0,1)));
  fill.material.color.setHex(charging
    ? shot>0 ? (late ? 0xff453b : 0xffde55) : 0x52ceff
    : level<.25 ? 0xff614a : level<.5 ? 0xffbc42 : 0x56ed98);
}

export function setControlledMarker(player: Player, active: boolean, color: number): void {
  const marker = player.mesh?.getObjectByName("controlMarker") as THREE.Mesh | undefined;
  if (!marker) return;
  const mat = marker.material as THREE.MeshBasicMaterial;
  marker.visible = active;
  if (active) mat.color.setHex(color);
}

export function setHudMarker(player: Player, active: boolean, color: number, controlled = false): void {
  const marker = player.mesh?.getObjectByName("hudMarker") as THREE.Mesh | undefined;
  if (!marker) return;
  const mat = marker.material as THREE.MeshBasicMaterial;
  mat.color.setHex(color);
  // Keep the optional kit colour outside the control ring.
  marker.scale.setScalar(controlled ? 1.25 : 1);
  mat.opacity = controlled ? 0.70 : 0.95;
  marker.visible = active;
}

export function setPassTargetMarker(player: Player, active: boolean): void {
  const marker = player.mesh?.getObjectByName("passTargetMarker") as THREE.Mesh | undefined;
  if (!marker) return;
  const mat = marker.material as THREE.MeshBasicMaterial;
  mat.opacity = active ? 0.9 : 0;
  marker.visible = active;
}

const _parentPos = new THREE.Vector3();
const _parentQuat = new THREE.Quaternion();
const _parentScale = new THREE.Vector3();
const _desiredQuat = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);

/** Stable 0–199 stack index so overlapping portraits keep a fixed draw order. */
export function portraitStackIndex(player: Player): number {
  let h = 2166136261;
  for (let i = 0; i < player.id.length; i++) {
    h ^= player.id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) + player.shirtNumber * 13) % 200;
}

/**
 * Circular portrait at the player.
 * - `under`: flat on the pitch (world +Y normal) — correct for bird's-eye
 * - `avatar`: upright, world-locked so it does not spin with the player
 * `stack` orders overlapping discs so they do not flicker.
 */
export function setPortraitDecal(
  player: Player,
  show: boolean,
  opacity: number,
  mode: "under" | "avatar" = "under",
  scale = 1,
  stack = 0,
  counter = false,
): void {
  const mesh = player.mesh;
  const decal = mesh?.getObjectByName("portraitDecal") as THREE.Mesh | undefined;
  if (!decal || !mesh) return;
  const mat = decal.material as THREE.MeshBasicMaterial;
  const images = !counter && playerImagesFor(player.teamId);
  if (show && decal.userData.images !== images && decal.userData.shirtHex) {
    mat.map = resolvePortraitMap(player, decal.userData.shirtHex, images);
    decal.userData.images = images;
    mat.needsUpdate = true;
  }
  const hasMap = !!mat.map;
  const alpha = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 0.85;
  const size = Number.isFinite(scale) ? Math.min(5, Math.max(0.4, scale)) : 1;
  const on = show && hasMap && alpha > 0.01;
  const ground=mesh.userData.groundMarkers;
  if (ground) {
    ground.userData.markerSize=size;
  }
  decal.visible = on;
  mat.opacity = on ? alpha : 0;
  if (!on) return;

  const layer = Math.max(0, Math.floor(stack));
  decal.renderOrder = 20 + layer;
  mat.depthTest = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;

  mesh.updateWorldMatrix(true, false);
  mesh.matrixWorld.decompose(_parentPos, _parentQuat, _parentScale);

  // Undo parent non-uniform scale so the disc stays circular in world space.
  const sx = Math.max(0.001, Math.abs(_parentScale.x));
  const sy = Math.max(0.001, Math.abs(_parentScale.y));
  const sz = Math.max(0.001, Math.abs(_parentScale.z));

  if (mode === "avatar") {
    // Slight depth separation when upright cutouts overlap.
    const zBias = (layer % 200) * 0.002;
    decal.position.set(0, (0.55 * size) / sy, zBias / sz);
    decal.quaternion.copy(_parentQuat).invert();
    decal.scale.set(size / sx, size / sy, size / sz);
    return;
  }

  // Render order handles overlaps. Stay just below the selection ring even during jumps.
  const yWorld = .035;
  _desiredQuat.setFromAxisAngle(_xAxis, -Math.PI / 2);
  decal.quaternion.copy(_parentQuat).invert().multiply(_desiredQuat);
  decal.position.set(0, (yWorld - _parentPos.y) / sy, 0);
  decal.scale.set(size / sx, size / sy, size / sz);
}

export function setBodyVisible(player: Player, visible: boolean): void {
  const mesh = player.mesh;
  if (!mesh) return;
  const body = mesh.getObjectByName("bodyRoot");
  const skinned = mesh.getObjectByName("skinnedBody");
  if (mesh.userData.useSkinned && skinned) {
    skinned.visible = visible;
    if (body) body.visible = false;
  } else if (body) {
    body.visible = visible;
  }
}
