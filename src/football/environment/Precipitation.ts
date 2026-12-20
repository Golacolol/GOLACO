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

  private readonly splashes = new THREE.InstancedMesh(
    new THREE.RingGeometry(.72, 1, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc6e4ef, transparent: true, opacity: .28, depthWrite: false }),
    64,
  );
  private impacts: { x: number; z: number; age: number }[] = [];
  private elapsed = 0;

  constructor(private readonly length = 105, private readonly width = 68) {
    const rainGeo = new THREE.BoxGeometry(0.03, 0.55, 0.03);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xa8c4d8, transparent: true, opacity: 0.45, depthWrite: false });
    this.rain = new THREE.InstancedMesh(rainGeo, rainMat, 420);
    this.rain.count = 0;
    this.rain.frustumCulled = false;
    const snowGeo = new THREE.SphereGeometry(0.045, 5, 4);
    const snowMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.85, depthWrite: false });
    this.snow = new THREE.InstancedMesh(snowGeo, snowMat, 280);
    this.snow.count = 0;
    this.snow.frustumCulled = false;
    this.splashes.count = 0;
    this.splashes.name = "rain-impacts";
    this.splashes.frustumCulled = false;
    this.group.add(this.rain, this.snow, this.splashes);
    this.phases = Array.from({ length: 420 }, () => Math.random());
  }

  configure(env: EnvironmentPreset, graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" = "HIGH"): void {
    this.impacts.length = this.splashes.count = 0;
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
    this.elapsed += step;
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
      const next = this.phases[i] + step * velocity / ceiling;
      const phase = this.phases[i] = next % 1;
      const x = cx + ((i*73)%421/421-.5)*60;
      const z = cz + ((i*137)%421/421-.5)*56;
      const drift = this.wind*(phase-.5)*(snow ? 5 : 2);
      if (!snow && !this.drizzle && next >= 1 && this.impacts.length < this.splashes.instanceMatrix.count &&
          Math.abs(x) < this.length/2 && Math.abs(z + this.wind) < this.width/2) {
        this.impacts.push({ x, z: z + this.wind, age: 0 });
      }
      const gust = snow ? Math.sin(this.elapsed * .85 + i * .13) : 0;
      this.dummy.position.set(x + (snow ? .55*Math.sin(phase*24+i) + .32*gust : 0),
        .05+(1-phase)*ceiling, z + drift + .7*gust);
      this.dummy.rotation.x = snow ? 0 : -Math.atan2(this.wind*2,ceiling);
      this.dummy.scale.setScalar(snow ? 1+(i%5)*.12 : this.drizzle ? .6 : 1);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    // Keep ground contacts fixed in world space while the broadcast camera pans.
    let count = 0;
    for (const drop of this.impacts) {
      drop.age += step;
      if (drop.age >= .18) continue;
      this.impacts[count] = drop;
      const radius = .035 + drop.age * .82;
      this.dummy.position.set(drop.x, .013, drop.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(radius);
      this.dummy.updateMatrix();
      this.splashes.setMatrixAt(count++, this.dummy.matrix);
    }
    this.impacts.length = this.splashes.count = count;
    if (count) this.splashes.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [this.rain, this.snow, this.splashes]) {
      if (!mesh) continue;
      mesh.dispose();
      mesh.geometry.dispose();
      if (!Array.isArray(mesh.material)) mesh.material.dispose();
    }
  }
}
