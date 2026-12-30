import * as THREE from "three";
import { panelTexture } from "./PanelTexture";
import { BALL_RADIUS } from "../constants";

export const DEFAULT_BALL_SCALE = 1;
export const MIN_BALL_SCALE = 1;
export const MAX_BALL_SCALE = 2.25;

export function clampBallScale(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_BALL_SCALE;
  return Math.min(MAX_BALL_SCALE, Math.max(MIN_BALL_SCALE, n));
}

/** Contact can change the next restart without transferring possession. */
export function recordRestartTouch(ball:Ball, player:{id:string;side:"home"|"away"}):void {
  ball.restartContact={id:player.id,side:player.side};
}

export class Ball {
  mesh: THREE.Mesh;
  private rim?: THREE.Mesh;
  private highContrast = false;
  private readonly rollAxis = new THREE.Vector3();
  goldRing: THREE.Mesh;
  x = 0;
  y = BALL_RADIUS;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Sidespin about vertical (League-Soccer / GFootball feel) — bends flight in stepBall. */
  spinY = 0;
  /** Backspin / topspin about lateral axis — lifts or dumps bounce. */
  spinX = 0;
  /** Seconds since a meaningful pitch bounce on this delivery. */
  bounceAge = Infinity;
  prevX = 0;
  prevY = BALL_RADIUS;
  prevZ = 0;
  ownerId: string | null = null;
  lastTouchId: string | null = null;
  /** A loose save may roll behind long after the keeper has recovered. */
  parriedBy: string | null = null;
  /** Attacker who collected a parry, valid only for this possession. */
  reboundOwnerId: string | null = null;
  restartContact?: {id:string;side:"home"|"away"};
  get restartSide() { return this.restartContact?.side ?? this.lastTouchSide; }
  get restartTouchId() { return this.restartContact?.id ?? this.lastTouchId; }
  // A poke changes the restart without replacing the passer in open play.
  // Every normal play supersedes any earlier deflection, even on the same side.
  private playSide: "home"|"away"|null=null;
  get lastTouchSide(){return this.playSide;}
  set lastTouchSide(s:"home"|"away"|null){this.playSide=s; this.restartContact=undefined;}
  /** Visual size multiplier (physics radius stays BALL_RADIUS). */
  visualScale = DEFAULT_BALL_SCALE;

  constructor() {
    const geo = new THREE.SphereGeometry(BALL_RADIUS, 24, 18);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f4,
      map: panelTexture,
      roughness: 0.54,
      metalness: 0.05,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.goldRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.4, 40),
      new THREE.MeshBasicMaterial({
        color: 0xc5a572,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.goldRing.rotation.x = -Math.PI / 2;
    this.goldRing.position.y = 0.035;
    this.goldRing.name = "ballGoldRing";
    this.goldRing.renderOrder = 4;
    this.goldRing.visible = false;
  }

  setVisualScale(scale: number): void {
    this.visualScale = clampBallScale(scale);
    this.mesh.scale.setScalar(this.visualScale);
  }

  setContrast(high: boolean): void {
    const mat = this.mesh.material as THREE.MeshStandardMaterial;
    this.highContrast = high;
    mat.color.setHex(high ? 0xfff7c2 : 0xf4f4f4);
    mat.emissive.setHex(high ? 0x332200 : 0x000000);
    mat.emissiveIntensity = high ? 0.22 : 0;
  }

  /** Compensate for sub-pixel detail loss in the Wide view. Scale from
   * the saved size on each frame, leaving contact and ring geometry alone. */
  updateWideContrast(camera: THREE.PerspectiveCamera, height: number, wide: boolean): void {
    if (!wide && !this.rim?.visible) return;
    // Three.js generates random IDs for meshes and materials. Only create
    // the outline during rendering so it cannot perturb seeded match setup.
    if (!this.rim) {
      this.rim = new THREE.Mesh(this.mesh.geometry, new THREE.MeshBasicMaterial({
        color: 0x102030, side: THREE.BackSide, toneMapped: false,
      }));
      this.mesh.add(this.rim);
    }
    const distance = Math.max(1, camera.position.distanceTo(this.mesh.position));
    const pixels = BALL_RADIUS*this.visualScale*height*camera.projectionMatrix.elements[5]/distance;
    const amount = wide ? 1-THREE.MathUtils.smoothstep(pixels, 4, 10) : 0;
    const boost = wide ? 1 + Math.min(.55,1.65/Math.max(1,pixels))*(1-THREE.MathUtils.smoothstep(pixels, 3, 6)) : 1;
    this.mesh.scale.setScalar(this.visualScale*boost);
    this.rim.visible = amount > 0;
    this.rim.scale.setScalar(1 + amount*Math.min(.34, 1.45/Math.max(1,pixels*boost)));
    const mat = this.mesh.material as THREE.MeshStandardMaterial;
    mat.emissive.setHex(this.highContrast ? 0x332200 : 0);
    mat.emissiveIntensity = this.highContrast ? .22 : 0;
    if (amount > 0) {
      mat.emissive.setHex(this.highContrast ? 0xffdf78 : 0xffffff);
      mat.emissiveIntensity = amount*.37 + (this.highContrast ? .01 : 0);
    }
  }

  setGoldRing(on: boolean): void {
    const mat = this.goldRing.material as THREE.MeshBasicMaterial;
    mat.opacity = on ? 0.95 : 0;
    this.goldRing.visible = on;
  }

  placeGoldRing(x = this.x, z = this.z): void {
    this.goldRing.position.set(x, 0.035, z);
  }

  syncMesh(dt = 1 / 60): void {
    const lift = BALL_RADIUS * (this.visualScale - 1) * 0.5;
    this.mesh.position.set(this.x, this.y + lift, this.z);
    this.placeGoldRing();
    // Angular displacement = distance travelled / radius, about the
    // horizontal axis perpendicular to travel. Ignore restart teleports.
    const dx = this.x - this.prevX, dz = this.z - this.prevZ;
    const travel = Math.hypot(dx, dz);
    if (travel > 1e-5 && travel < 2.5) {
      this.rollAxis.set(dz, 0, -dx).normalize();
      const roll = this.y <= BALL_RADIUS + .08 ? travel / (BALL_RADIUS * this.visualScale)
        : dt * (5 - 22 * this.spinX);
      this.mesh.rotateOnWorldAxis(this.rollAxis, roll);
    }
    if (this.spinY) this.mesh.rotateOnWorldAxis(this.rollAxis.set(0, 1, 0), this.spinY * dt * 9);
  }

  reset(x = 0, z = 0): void {
    this.restartContact = undefined;
    this.x = x;
    this.z = z;
    this.y = BALL_RADIUS;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.bounceAge = Infinity;
    this.spinY = 0;
    this.spinX = 0;
    this.ownerId = null;
    this.parriedBy = null;
    this.reboundOwnerId = null;
  }
}
