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
export function recordTouch(ball:Ball, player:{id:string;side:"home"|"away"}):void {
  ball.lastTouchId=player.id;
  ball.lastTouchSide=player.side;
}

/** A stretched contact decides the restart but is not a controlled
 * possession or an intentional pass back to the goalkeeper. */
export function recordDeflection(ball:Ball, player:{id:string;side:"home"|"away"}):void {
  const prior=ball.beforeDeflection ?? {id:ball.lastTouchId,side:ball.lastTouchSide};
  recordTouch(ball,player);
  ball.beforeDeflection=prior;
}

export class Ball {
  mesh: THREE.Mesh;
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
  beforeDeflection?: {id:string|null;side:"home"|"away"|null};
  private touchId: string | null = null;
  get lastTouchId() { return this.touchId; }
  set lastTouchId(id:string|null) {
    this.touchId=id;
    this.beforeDeflection=undefined;
  }
  /** A loose save may roll behind long after the keeper has recovered. */
  parriedBy: string | null = null;
  /** Attacker who collected a parry, valid only for this possession. */
  reboundOwnerId: string | null = null;
  lastTouchSide: "home" | "away" | null = null;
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
    mat.color.setHex(high ? 0xfff7c2 : 0xf4f4f4);
    mat.emissive.setHex(high ? 0x332200 : 0x000000);
    mat.emissiveIntensity = high ? 0.22 : 0;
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
    this.beforeDeflection=undefined;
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
