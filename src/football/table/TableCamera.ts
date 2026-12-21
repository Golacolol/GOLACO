import * as THREE from "three";
import type { TableDims } from "./TableLayouts";

export const TABLE_VIEWS = ["CLOSE","MEDIUM","WIDE","BIRD_TILT","BIRD","BIRD_FAR"] as const;
export type TableViewMode = typeof TABLE_VIEWS[number];

// Vertical framing relative to a full-pitch view, and tilt away from overhead.
const framing: Record<TableViewMode, [number,number]> = {
  CLOSE: [.52, 50], MEDIUM: [.76, 42], WIDE: [1.23, 36],
  BIRD_TILT: [1.12, 22], BIRD: [.78, 0], BIRD_FAR: [1.29, 0],
};

export class TableCamera {
  readonly camera: THREE.PerspectiveCamera;
  view: TableViewMode = "BIRD_TILT";
  zoom = 1;
  private focus = new THREE.Vector3();
  private target = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, .3, 900);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  cycleView(): TableViewMode {
    this.view = TABLE_VIEWS[(TABLE_VIEWS.indexOf(this.view)+1)%TABLE_VIEWS.length];
    return this.view;
  }

  adjustZoom(delta: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom + delta,.7,2);
  }

  update(dims: TableDims, ballX=0, ballZ=0, scale=1, dt=1/60): void {
    const [size, tilt] = framing[this.view];
    const angle = THREE.MathUtils.degToRad(tilt);
    const span = Math.max(dims.length / this.camera.aspect, dims.width)*scale;
    const distance = span * 1.26 * size / (2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*this.zoom);
    const follow = 1-THREE.MathUtils.smoothstep(size/this.zoom,.38,1.15);
    this.target.set(ballX*scale*follow,0,ballZ*scale*follow);
    this.focus.lerp(this.target,1-Math.exp(-dt*10));
    this.camera.up.set(0,Math.sin(angle),-Math.cos(angle));
    this.camera.position.set(0,distance*Math.cos(angle),distance*Math.sin(angle)).add(this.focus);
    this.camera.lookAt(this.focus);
  }
}
