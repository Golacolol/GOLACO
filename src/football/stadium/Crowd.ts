import type { Bowl } from "./StandProfiles";
import { HomeFlags } from "./HomeFlags";
import type { TeamRecord } from "../../data/schema";
import type { ReturnSource } from "./CrowdReturn";
import { supporters } from "./Supporters";
import { CrowdFaces } from "./CrowdFaces";
import * as THREE from "three";
import type { CrowdSectionRecord, CrowdSupport, StadiumRecord } from "../../data/schema";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";

type StandConfiguration = StadiumRecord["standConfiguration"];

interface FanSeed {
  x: number;
  y: number;
  z: number;
  phase: number;
  style: number;
  sit: boolean;
  height: number;
  facing?: number;
}

interface SectionMesh {
  mesh: THREE.InstancedMesh;
  support: CrowdSectionRecord["support"];
  fans: FanSeed[];
  intensity: number;
  mood: "idle" | "cheer" | "down";
  decay: number;
  dirty: boolean;
}

/** Matches Stadium.buildDeluxeShell bowl radius. */
export const DELUXE_BOWL_RADIUS = 10.2;

export type DeluxeCornerId = "ne" | "nw" | "se" | "sw";

export interface DeluxeCornerSpec {
  id: DeluxeCornerId;
  frontRadius?: number;
  tierLift?:(row:number)=>number;
  cx: number;
  cz: number;
  a0: number;
  a1: number;
  rows: number;
  rowDepth: number;
  rowRise: number;
  /** Prefer AWAY when the near/south stand is the away end. */
  favorAway: boolean;
}

export function deluxeCornerSpecs(): DeluxeCornerSpec[] {
  const over = 0.12;
  return [
    { id: "ne", cx: HALF_LENGTH, cz: -HALF_WIDTH, a0: -Math.PI / 2 - over, a1: over, rows: 26, rowDepth: 0.9, rowRise: 0.62, favorAway: false },
    { id: "nw", cx: -HALF_LENGTH, cz: -HALF_WIDTH, a0: Math.PI - over, a1: (Math.PI * 3) / 2 + over, rows: 26, rowDepth: 0.9, rowRise: 0.62, favorAway: false },
    { id: "se", cx: HALF_LENGTH, cz: HALF_WIDTH, a0: -over, a1: Math.PI / 2 + over, rows: 14, rowDepth: 0.85, rowRise: 0.48, favorAway: true },
    { id: "sw", cx: -HALF_LENGTH, cz: HALF_WIDTH, a0: Math.PI / 2 - over, a1: Math.PI + over, rows: 14, rowDepth: 0.85, rowRise: 0.48, favorAway: true },
  ];
}

export function goalCrowdLevels(scoring: "home" | "away"): { home: number; away: number } {
  return scoring === "home" ? { home: 1, away: 0.15 } : { home: 0.15, away: 1 };
}

/** Distance from touchline/goal-line to the front of the crowd grid. Matches terrace placement in Stadium.ts. */
export const ONE_STAND_CROWD_INSET = 6.5;

export function standCrowdInset(config: StandConfiguration = "four"): number {
  if (config === "one") return ONE_STAND_CROWD_INSET;
  if (config === "deluxe") return DELUXE_BOWL_RADIUS;
  return 8.6;
}

export function standCrowdGrid(
  stand: CrowdSectionRecord["stand"],
  config: StandConfiguration = "four",
): {
  cols: number;
  rows: number;
  colPitch: number;
  rowPitch: number;
} {
  // Community single stand: match terracedStand(70, 8, …) in Stadium.ts.
  if (config === "one") {
    if (stand === "north") return { cols: 80, rows: 8, colPitch: 0.88, rowPitch: 0.92 };
    if (stand === "south") return { cols: 72, rows: 6, colPitch: 0.88, rowPitch: 0.92 };
    return { cols: 40, rows: 6, colPitch: 0.88, rowPitch: 0.92 };
  }
  // Premiership deluxe bowl — straights stop short of the arcs; corners fill the wrap.
  if (config === "deluxe") {
    if (stand === "north") return { cols: 112, rows: 26, colPitch: 0.86, rowPitch: 0.9 };
    if (stand === "south") return { cols: 104, rows: 12, colPitch: 0.86, rowPitch: 0.9 };
    return { cols: 68, rows: 22, colPitch: 0.86, rowPitch: 0.9 };
  }
  if (stand === "north") return { cols: 108, rows: 18, colPitch: 0.88, rowPitch: 0.92 };
  if (stand === "south") return { cols: 100, rows: 14, colPitch: 0.88, rowPitch: 0.92 };
  return { cols: 70, rows: 16, colPitch: 0.88, rowPitch: 0.92 };
}

// The corner follows the lower adjoining roof, with the same geometry
// used for the crowd and the terrace. Anfield has four separate stands.
export function bowlCorners(bowl?:Bowl){
  if(!bowl) return deluxeCornerSpecs();
  if(bowl.open) return [];
  return deluxeCornerSpecs().map(c=>{
    const a=bowl[c.cx>0?"east":"west"], b=bowl[c.cz>0?"south":"north"];
    const lower=a.roof<b.roof?a:b;
    if(a.rows===b.rows && a.roof===b.roof && a.breaks.length){
      return {...c,rows:a.rows,rowDepth:.9,rowRise:.62,tierLift:a.lift};
    }
    return {...c,rows:lower.rows,rowDepth:.9,rowRise:(lower.roof-6.1)/lower.rows};
  });
}

export function deluxeCornerCrowdGrid(corner: DeluxeCornerSpec): { cols: number; rows: number } {
  // The outer arc determines the instance capacity. Keep the same seat pitch
  // as the straight stands as each successive row grows longer.
  const radius = (corner.frontRadius ?? DELUXE_BOWL_RADIUS) + (corner.rows - 1) * corner.rowDepth;
  return { cols: Math.floor((corner.a1 - corner.a0) * radius / .86), rows: corner.rows };
}

export class Crowd {
  readonly group = new THREE.Group();
  readonly sections: SectionMesh[] = [];
  private faces: CrowdFaces;
  // Seat coordinates now determine the length of a dead-ball return.
  // Use an independent repeatable stream, including during scene setup.
  private seatSeed: number;
  private seatRandom() {
    this.seatSeed = (Math.imul(1664525, this.seatSeed) + 1013904223) >>> 0;
    return this.seatSeed / 4294967296;
  }
  private attendants?: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private time = 0;
  private acc = 0;

  private readonly standConfiguration: StandConfiguration;

  constructor(
    records: CrowdSectionRecord[],
    density: number,
    homeColor: number,
    awayColor: number,
    standConfiguration: StandConfiguration = "four",
    private readonly homePark = false,
    private readonly compactTerraces = false,
    corners: DeluxeCornerSpec[] = [],
    private readonly bowl?:Bowl,
    private readonly venue="",
  ) {
    this.seatSeed = (homeColor ^ Math.imul(awayColor, 31)) >>> 0;
    this.standConfiguration = standConfiguration;
    const newcastle=venue==="st_james_park";
    const anfield=venue==="anfield";
    for (const rec of records) {
      if (standConfiguration === "none") continue;
      // Split visitor allocations leave the rest of the stand available to home fans.
      if (rec.stand === "south" && (this.homePark || anfield || newcastle)) {
        this.sections.push(this.buildSection({...rec, support:"HOME"}, density, homeColor));
        continue;
      }
      if (rec.stand === "south" && standConfiguration === "one") continue;
      const away = (anfield || newcastle || (this.homePark && standConfiguration === "four")) &&
        rec.stand === (newcastle?"west":"east") &&
        records.some(r => r.stand === "south" && r.support === "AWAY");
      if (away && rec.support === "HOME") {
        this.sections.push(this.buildSection(rec, density, homeColor, "home"));
        this.sections.push(this.buildSection({...rec,support:"AWAY"}, density, awayColor, "away"));
      } else this.sections.push(this.buildSection(rec, density, rec.support === "AWAY" ? awayColor : homeColor));
    }
    if (standConfiguration === "deluxe" || corners.length) {
      const awayStand = records.find((r) => r.support === "AWAY")?.stand ?? "south";
      const dens = records.reduce((s, r) => s + r.density, 0) / Math.max(1, records.length);
      for (const corner of standConfiguration==="deluxe" && !bowl?.open ? bowlCorners(bowl) : corners) {
        const support: CrowdSupport =
          newcastle ? "HOME" : corner.favorAway && awayStand === "south"
            ? "AWAY"
            : awayStand === "east" && (corner.id === "ne" || corner.id === "se")
              ? "AWAY"
              : awayStand === "west" && (corner.id === "nw" || corner.id === "sw")
                ? "AWAY"
                : "HOME";
        const color = support === "AWAY" ? awayColor : homeColor;
        this.sections.push(this.buildCornerSection(corner, dens * density, support, color));
      }
    }
    if (this.homePark) {
      for (const corner of deluxeCornerSpecs().slice(0,2)) {
        const section = this.buildCornerSection({...corner, frontRadius:8.6, a0:corner.a0+.12, a1:corner.a1-.12,
          rows:bowl?.north.rows??16, rowRise:bowl?.north ? .62 : .58, rowDepth:bowl?.north ? .9 : .92}, density, "HOME",homeColor);
        section.mesh.userData.sides = ["north",corner.id === "ne" ? "east" : "west"];
        this.sections.push(section);
      }
    }
    this.faces = new CrowdFaces(this.group, this.sections.map(s => s.mesh));
  }

  /** Pick an occupied seat at the correct end, including split away sections. */
  returnSource(x:number,z:number,end:boolean): ReturnSource {
    const side = end ? (x>0 ? "east":"west") : (z>0 ? "south":"north");
    let best = Infinity;
    let result: ReturnSource | undefined;
    for (const section of this.sections) {
      if (!section.mesh.userData.sides.includes(side)) continue;
      for (const fan of section.fans) {
        const score = (fan.x-x)**2 + (fan.z-z)**2 + (fan.sit ? 8 : 0);
        if (score >= best) continue;
        best = score;
        const yaw = fan.facing ?? 0;
        result = {
          x:fan.x+Math.sin(yaw)*.22, z:fan.z+Math.cos(yaw)*.22,
          y:fan.y-(fan.sit ? .28 : 0)+.99*fan.height,
          pose: amount => section.mesh.userData.thrower.value.set(fan.x,fan.z,amount),
        };
      }
    }
    if (result) return result;
    // Uncovered park ends have a pitchside attendant instead of terraces.
    if (!this.attendants) {
      this.attendants = supporters(1);
      this.attendants.name = "Ball attendant";
      this.attendants.frustumCulled = false;
      this.attendants.setColorAt(0,new THREE.Color(0xff8637));
      this.group.add(this.attendants);
    }
    const mesh = this.attendants;
    const ax = end ? Math.sign(x)*(HALF_LENGTH+5) : x;
    const az = end ? z : Math.sign(z)*(HALF_WIDTH+5);
    this.dummy.position.set(ax,.74,az);
    this.dummy.rotation.set(0,Math.atan2(end ? -ax : 0,end ? 0 : -az),0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(0,this.dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    return {x:ax,y:1.74,z:az,pose:amount => mesh.userData.thrower.value.set(ax,az,amount)};
  }

  private flags?: HomeFlags;

  flyHomeFlags(team:TeamRecord) {
    if(this.flags || typeof document==="undefined") return;
    const stands = this.sections.filter(({mesh, support, fans}) =>
      support === "HOME" && mesh.userData.sides.length === 1 && fans.length >= 32);
    if (!stands.length) return;
    const flags = this.flags = new HomeFlags(team);
    const occupied: FanSeed[] = [];
    function place(section: SectionMesh, fan: FanSeed) {
      flags.place(section.mesh, fan);
      occupied.push(fan);
    }
    for (const section of stands) {
      for (const fraction of [.21, .56]) {
        place(section, section.fans[Math.floor(section.fans.length * fraction)]);
      }
    }

    // Two extra supporters per stadium. Keep cosmetic randomness outside the match RNG.
    const draw = crypto.getRandomValues(new Uint32Array(3));
    for (let i = 0; i < 2; i++) {
      const section = stands[(draw[0] + i) % stands.length];
      const clear = section.fans.filter(fan => !fan.sit && occupied.every(other =>
        (fan.x - other.x) ** 2 + (fan.z - other.z) ** 2 >= 25));
      const choices = clear.length ? clear : section.fans.filter(fan => !occupied.includes(fan));
      place(section, choices[draw[i + 1] % choices.length]);
    }
  }

  syncFaces() { this.faces.sync(); }

  dispose() {
    this.flags?.dispose();
    this.faces.dispose();
    if (this.attendants) {
      this.attendants.geometry.dispose();
      (this.attendants.material as THREE.Material).dispose();
      this.attendants.dispose();
    }
    for (const {mesh} of this.sections) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }

  private tintFan(color: number, support: CrowdSupport, style: number): THREE.Color {
    const shade = new THREE.Color(color);
    if (style < 0.24) shade.setHex(0xf3f6f0);
    else if (style < 0.36) shade.setHex(0x1a1f24);
    else if (style < 0.44) shade.setHex(support === "AWAY" ? 0xe8e0d4 : 0xc5a572);
    else if (style < 0.52) shade.setHex(0x2f4a3a);
    else shade.offsetHSL(0, 0, (this.seatRandom() - 0.35) * 0.28);
    return shade;
  }

  private buildSection(rec: CrowdSectionRecord, density: number, color: number, split?: "home" | "away"): SectionMesh {
    const { cols, rows:defaultRows, colPitch, rowPitch } = standCrowdGrid(rec.stand, this.compactTerraces ? "one" : this.standConfiguration);
    const spec=this.bowl?.[rec.stand];
    const rows=spec?.rows??defaultRows;
    const seats = cols * rows;
    const mesh = supporters(seats);
    mesh.userData.sides = [rec.stand];
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    const fans: FanSeed[] = [];
    const { origin, u, v } = standFrame(rec.stand, this.standConfiguration);
    const inset = standCrowdInset(this.standConfiguration);
    let placed = 0;
    for (let i = 0; i < seats; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      if (col % 15 === 0) continue;
      if (split) {
        const visitors=this.venue==="st_james_park" ? row>=(spec?.breaks[1]??rows) && col<cols*.46 :
          this.venue==="anfield" ? row<(spec?.breaks[0]??0) && col<cols*.42 : col>=cols*.68;
        if (visitors !== (split === "away")) continue;
      }
      // Keep straight-stand fans out of the curved corner zones on deluxe bowls.
      if (this.standConfiguration === "deluxe" && !this.bowl?.open) {
        const along = (col - cols / 2) * colPitch;
        if (rec.stand === "north" || rec.stand === "south") {
          if (Math.abs(along) > HALF_LENGTH - inset * 0.55) continue;
        } else if (Math.abs(along) > HALF_WIDTH - inset * 0.55) continue;
      }
      const cluster = 0.94 + 0.06 * Math.sin(row * 0.45 + col * 0.21);
      const occupy = rec.density * density * cluster;
      if (this.seatRandom() > occupy) continue;
      const jitterU = (this.seatRandom() - 0.5) * 0.28;
      const jitterV = (this.seatRandom() - 0.5) * 0.14;
      const x = origin.x + u.x * (col - cols / 2) * colPitch + v.x * row * (spec ? .9 : rowPitch) + jitterU;
      const upper = this.homePark && rec.stand === "south" && row >= 8;
      if (upper && Math.abs(x)>35.6) continue;
      const y = 2.05 + (spec?.lift(row)??(upper?2.5:0)) + row * (spec ? .62 : this.standConfiguration === "deluxe" ? (rec.stand === "south" ? .48 : .62) : .58);
      const z = origin.z + u.z * (col - cols / 2) * colPitch + v.z * row * (spec ? .9 : rowPitch) + jitterV + (upper ? 2.2 : 0);
      const seed: FanSeed = {
        facing: Math.atan2(-v.x, -v.z),
        x,
        y,
        z,
        phase: this.seatRandom() * Math.PI * 2,
        style: this.seatRandom(),
        sit: this.seatRandom() < 0.08,
        height: 0.92 + this.seatRandom() * 0.22,
      };
      fans.push(seed);
      mesh.setColorAt(placed, this.tintFan(color, rec.support, seed.style));
      placed += 1;
    }
    mesh.count = placed;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    const section: SectionMesh = { mesh, support: rec.support, fans, intensity: 0.22, mood: "idle", decay: 0, dirty: false };
    this.poseIdle(section);
    return section;
  }

  private buildCornerSection(
    corner: DeluxeCornerSpec,
    density: number,
    support: CrowdSupport,
    color: number,
  ): SectionMesh {
    const { cols, rows } = deluxeCornerCrowdGrid(corner);
    const seats = cols * rows;
    const mesh = supporters(seats);
    mesh.userData.sides = [corner.cx > 0 ? "east" : "west",corner.cz > 0 ? "south" : "north"];
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    const fans: FanSeed[] = [];
    const sweep = corner.a1 - corner.a0;
    const frontR = corner.frontRadius ?? DELUXE_BOWL_RADIUS;
    let placed = 0;
    for (let row = 0; row < rows; row++) {
      const rowCols = Math.floor(sweep * (frontR + row * corner.rowDepth) / .86);
      for (let col = 0; col < rowCols; col++) {
        // Keep two radial stairways aligned even as the row length changes.
        if (col === Math.floor(rowCols / 3) || col === Math.floor(2 * rowCols / 3)) continue;
        const cluster = 0.94 + 0.06 * Math.sin(row * 0.45 + col * 0.21);
        if (this.seatRandom() > density * cluster) continue;
        const mid = corner.a0 + sweep * ((col + 0.5) / rowCols);
        const radius = frontR + row * corner.rowDepth + (this.seatRandom() - 0.5) * 0.2;
        const x = corner.cx + Math.cos(mid) * radius;
        const z = corner.cz + Math.sin(mid) * radius;
        const y = 2.05 + row * corner.rowRise + (corner.tierLift?.(row)??0);
        // Face the pitch (inward along -radial).
        const facing = Math.PI / 2 - mid + Math.PI;
        const seed: FanSeed = {
          x,
          y,
          z,
          phase: this.seatRandom() * Math.PI * 2,
          style: this.seatRandom(),
          sit: this.seatRandom() < 0.08,
          height: 0.92 + this.seatRandom() * 0.22,
          facing,
        };
        fans.push(seed);
        mesh.setColorAt(placed, this.tintFan(color, support, seed.style));
        placed += 1;
      }
    }
    mesh.count = placed;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    const section: SectionMesh = { mesh, support, fans, intensity: 0.22, mood: "idle", decay: 0, dirty: false };
    this.poseIdle(section);
    return section;
  }

  private poseIdle(s: SectionMesh): void {
    const n = s.fans.length;
    for (let i = 0; i < n; i++) {
      const f = s.fans[i];
      const sitDrop = f.sit ? 0.28 : 0;
      this.dummy.position.set(f.x, f.y - sitDrop, f.z);
      this.dummy.rotation.set(0, f.facing ?? 0, 0);
      this.dummy.scale.setScalar(f.height);
      this.dummy.updateMatrix();
      s.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    s.mesh.instanceMatrix.needsUpdate = true;
    s.dirty = false;
  }

  setReaction(support: CrowdSectionRecord["support"], mood: "cheer" | "down" | "idle", intensity: number): void {
    for (const s of this.sections) {
      if (s.support === support) {
        s.mesh.userData.cheer.value = mood === "cheer" ? intensity : 0;
        s.mood = mood;
        s.intensity = intensity;
        s.decay = mood === "idle" ? 0 : 6;
        s.dirty = mood !== "idle";
        if (mood === "idle") { this.poseIdle(s); this.faces.sync(); }
      }
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.flags?.update(this.time);
    this.acc += dt;
    let anyLive = false;
    let reset = false;
    for (const s of this.sections) {
      s.mesh.userData.clock.value = this.time;
      if (s.decay > 0) {
        if (s.mood === "cheer") s.mesh.userData.cheer.value = s.intensity * Math.min(1,s.decay);
        s.decay -= dt;
        if (s.decay <= 0) {
          reset = true;
          s.mesh.userData.cheer.value = 0;
          s.mood = "idle";
          this.poseIdle(s);
        }
      }
      if (s.mood !== "idle") anyLive = true;
    }
    if (reset) this.faces.sync();
    if (!anyLive) return;
    if (this.acc < 1/20) return;
    this.acc = 0;

    for (const s of this.sections) {
      if (s.mood === "idle") continue;
      const strength = s.intensity * Math.min(1,s.decay);
      const n = s.fans.length;
      for (let i = 0; i < n; i++) {
        const f = s.fans[i];
        const hop =
          s.mood === "cheer" ? Math.abs(Math.sin(this.time * (6.4 + f.style * 4) + f.phase)) * 0.3 * strength : 0;
        const sitDrop = f.sit && s.mood !== "cheer" ? 0.28 : 0;
        const wave = s.mood === "cheer" ? Math.sin(this.time * 3.2 + f.x * 0.08) * 0.06 * strength : 0;
        this.dummy.position.set(f.x + wave, f.y + hop - sitDrop, f.z);
        this.dummy.rotation.set(0, (f.facing ?? 0) + wave * 0.8, 0);
        this.dummy.scale.setScalar(f.height * (s.mood === "down" ? 0.9 : 1));
        this.dummy.updateMatrix();
        s.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    }
    this.faces.sync();
  }
}

function standFrame(
  stand: CrowdSectionRecord["stand"],
  config: StandConfiguration = "four",
): {
  origin: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
} {
  const inset = standCrowdInset(config);
  if (stand === "north") {
    return {
      origin: new THREE.Vector3(0, 0, -HALF_WIDTH - inset),
      u: new THREE.Vector3(1, 0, 0),
      v: new THREE.Vector3(0, 0, -1),
    };
  }
  if (stand === "south") {
    return {
      origin: new THREE.Vector3(0, 0, HALF_WIDTH + inset),
      u: new THREE.Vector3(1, 0, 0),
      v: new THREE.Vector3(0, 0, 1),
    };
  }
  if (stand === "east") {
    return {
      origin: new THREE.Vector3(HALF_LENGTH + inset, 0, 0),
      u: new THREE.Vector3(0, 0, 1),
      v: new THREE.Vector3(1, 0, 0),
    };
  }
  return {
    origin: new THREE.Vector3(-HALF_LENGTH - inset, 0, 0),
    u: new THREE.Vector3(0, 0, 1),
    v: new THREE.Vector3(-1, 0, 0),
  };
}
