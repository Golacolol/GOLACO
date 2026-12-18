import * as THREE from "three";
import type { EnvironmentPreset } from "./Environment";

export class Precipitation {
  readonly group = new THREE.Group();
  private rain: THREE.InstancedMesh | null = null;
  private snow: THREE.InstancedMesh | null = null;
  private dummy = new THREE.Object3D();
  private phases: number[] = [];
  private mode: "none" | "rain" | "snow" = "none";
  private density = 1;
  private drizzle = false;
  private wind = 0;
  private acc = 0;

  constructor() {
    const rainGeo = new THREE.BoxGeometry(0.03, 0.55, 0.03);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xa8c4d8, transparent: true, opacity: 0.45 });
    this.rain = new THREE.InstancedMesh(rainGeo, rainMat, 420);
    this.rain.count = 0;
    this.rain.frustumCulled = false;
    const snowGeo = new THREE.SphereGeometry(0.045, 5, 4);
    const snowMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.85 });
    this.snow = new THREE.InstancedMesh(snowGeo, snowMat, 280);
    this.snow.count = 0;
    this.snow.frustumCulled = false;
    this.group.add(this.rain, this.snow);
    this.phases = Array.from({ length: 420 }, () => Math.random());
  }

  configure(env: EnvironmentPreset, graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" = "HIGH"): void {
    this.mode = env.precipitation;
    this.drizzle = env.weather==="DRIZZLE";
    this.wind = env.windZ;
    const cap = graphics === "LOW" ? 0 : graphics === "MEDIUM" ? 0.55 : 1;
    this.density = env.precipDensity * cap;
    if (this.rain) this.rain.count = this.mode === "rain" ? Math.floor(420 * this.density) : 0;
    if (this.snow) this.snow.count = this.mode === "snow" ? Math.floor(280 * this.density) : 0;
  }

  update(dt: number, cam: THREE.Vector3): void {
    if (this.mode === "none" || this.density <= 0) return;
    this.acc += dt;
    if (this.acc < 0.032) return;
    const step = this.acc;
    this.acc = 0;
    const mesh = this.mode === "rain" ? this.rain : this.snow;
    if (!mesh) return;
    const n = mesh.count;
    // Keep the top of the shower above elevated cameras. Wrap only at the turf.
    const snow = this.mode==="snow";
    const ceiling = Math.max(32,cam.y+14);
    const speed = snow ? 2.2 : this.drizzle ? 10 : 17;
    const cx = cam.x*.68, cz = cam.z*.68;
    for (let i = 0; i < n; i++) {
      const velocity = speed*(.85+(i%7)*.05);
      const phase = this.phases[i] = (this.phases[i]+step*velocity/ceiling)%1;
      const x = cx + ((i*73)%421/421-.5)*60;
      const z = cz + ((i*137)%421/421-.5)*56;
      const drift = this.wind*(phase-.5)*(snow ? 5 : 2);
      this.dummy.position.set(x+(snow ? .5*Math.sin(phase*24+i) : 0),
        .05+(1-phase)*ceiling,z+drift);
      this.dummy.rotation.x = snow ? 0 : -Math.atan2(this.wind*2,ceiling);
      this.dummy.scale.setScalar(snow ? 1+(i%5)*.12 : this.drizzle ? .6 : 1);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
