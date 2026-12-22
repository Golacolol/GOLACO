import * as THREE from "three";
import { FLICK_PITCH, type FlickPitchDims } from "./FlickPitch";

export type FlickViewMode = "BIRD" | "BIRD_TILT" | "SIDE";

const VIEW_ORDER: FlickViewMode[] = ["BIRD", "BIRD_TILT", "SIDE"];

export class FlickCamera {
  readonly camera: THREE.PerspectiveCamera;
  view: FlickViewMode = "BIRD_TILT";
  zoom = 1;
  rotation = 0;
  private angle = 0;
  private focus: THREE.Vector3 | null = null;

  get canPan(): boolean {
    return this.view !== "SIDE" && this.zoom > 1;
  }

  pan(dx: number, dz: number): void {
    if (!this.canPan || (!dx && !dz)) return;
    this.focus ??= this.look.clone();
    this.focus.x = THREE.MathUtils.clamp(this.focus.x + dx, -FLICK_PITCH.length/2, FLICK_PITCH.length/2);
    this.focus.z = THREE.MathUtils.clamp(this.focus.z + dz, -FLICK_PITCH.width/2, FLICK_PITCH.width/2);
  }

  followBall(): void {
    this.focus = null;
  }

  private vertical = new THREE.Vector3(0,1,0);

  rotate(steps: number): void {
    this.rotation = (this.rotation + steps*Math.PI/12) % (2*Math.PI);
  }
  private look = new THREE.Vector3(0, 0, 0);
  private upBird = new THREE.Vector3(0, 0, -1);

  constructor(aspect: number) {
    // Far clip covers a full stadium bowl around the REAL pitch.
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 800);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  cycleView(): FlickViewMode {
    this.followBall();
    const i = VIEW_ORDER.indexOf(this.view);
    this.view = VIEW_ORDER[(i + 1) % VIEW_ORDER.length]!;
    return this.view;
  }

  adjustZoom(delta: number): void {
    this.zoom = Math.max(0.7, Math.min(2.2, this.zoom + delta));
    if (!this.canPan) this.followBall();
  }

  update(dims: FlickPitchDims = FLICK_PITCH, ballX = 0, ballZ = 0, dt = 1/60): void {
    const cover = Math.max(dims.length, dims.width) * 1.15;
    const halfV = Math.tan((this.camera.fov * Math.PI) / 360);
    const baseH = cover / (2 * halfV);
    const h = baseH / this.zoom;
    const y0 = dims.playY;
    // At close zoom keep the touchlines and goal mouths reachable.
    const follow = THREE.MathUtils.smoothstep(this.zoom,1,2.2)*.72;
    const x = ballX*follow, z = ballZ*follow;

    if (this.view === "BIRD") {
      this.camera.up.copy(this.upBird);
      this.camera.position.set(x + ballX * 0.04, h, z + ballZ * 0.04);
      this.look.set(x + ballX * 0.08, y0, z + ballZ * 0.08);
    } else if (this.view === "BIRD_TILT") {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(x + ballX * 0.05, h * 0.82, z + h * 0.42 + ballZ * 0.03);
      this.look.set(x + ballX * 0.1, y0, z + ballZ * 0.06);
    } else {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(x, h * 0.38, z + dims.width * 0.72 + h * 0.08);
      this.look.set(x + ballX * 0.12, y0, z);
    }
    if (this.focus && this.canPan) {
      this.camera.position.x += this.focus.x - this.look.x;
      this.camera.position.z += this.focus.z - this.look.z;
      this.look.copy(this.focus);
    }
    // Follow the shortest arc, including across 0° and when a flick recentres.
    const delta=this.rotation-this.angle;
    const arc=Math.atan2(Math.sin(delta),Math.cos(delta));
    this.angle=Math.abs(arc)<.0005 ? this.rotation : this.angle+arc*(1-Math.exp(-dt*14));
    if (this.angle) {
      this.camera.position.sub(this.look).applyAxisAngle(this.vertical,this.angle).add(this.look);
      this.camera.up.applyAxisAngle(this.vertical,this.angle);
    }
    this.camera.lookAt(this.look);
  }
}
