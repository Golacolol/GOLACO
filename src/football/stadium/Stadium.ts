import type { NetHit } from "../ball/NetContact";
import { namedVenue } from "../../data/venueNames";
import { profiles } from "./StandProfiles";
import { groundCorners } from "./GroundCorners";
import { floodlights } from "./Floodlights";
import { grounds } from "./PremierGrounds";
import { venueArchitecture } from "./VenueArchitecture";
import { playersTunnel } from "./PlayersTunnel";
import { homeStands, homeStandNames, mayflowerCentre, mayflowerDepth, ARGYLE_GREEN, hiddenSides, homeCorner, homeScreenMount, parkSurrounds, mayflowerDetails, standSign, type StandSide } from "./HomePark";
import type { Team } from "../teams/Team";
import { dressStand, dressCanopy } from "./StandDetails";
import * as THREE from "three";
import { hexColor } from "../../core/math";
import type { AdvertisingBoardRecord, StadiumRecord, TeamKit } from "../../data/schema";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import { createPitch, applyPitchWeather } from "../pitch/Pitch";
import { AdvertisingBoards } from "./AdvertisingBoards";
import { bowlCorners, Crowd, ONE_STAND_CROWD_INSET, DELUXE_BOWL_RADIUS } from "./Crowd";
import { Dugouts } from "./Dugouts";
import { createGoals, netRipple } from "./Goals";
import { createSky } from "./Sky";
import { applyLighting, alignParkLights, mountParkLamps, setLightBudget, disposeLighting } from "./Lighting";
import { Scoreboard } from "./Scoreboard";
import { Precipitation } from "../environment/Precipitation";
import { resolveEnvironment, type EnvironmentPreset } from "../environment/Environment";

export function scoreboardIsSubordinate(width: number, height: number): boolean {
  return width <= 12 && height <= 4.5 && width * height <= 40;
}

/** Footpath centre X for park venues — clear of pitch + grass apron (pad 10 → ±5). */
export function parkPathCentreX(pitchLength: number): number {
  return pitchLength / 2 + 10;
}

const namedEnds: Record<string, [string,string]> = {
  old_wembley:["WEST END","EAST END"],
  wembley:["WEST END","EAST END"],
  san_siro:["CURVA SUD","CURVA NORD"],
  stadio_olimpico:["CURVA SUD","CURVA NORD"],
  stadio_delle_alpi:["CURVA SCIREA","CURVA MARATONA"],
  anfield:["THE KOP","ANFIELD ROAD END"],
  old_trafford:["STRETFORD END","EAST STAND"],
};

export class Stadium {
  readonly group = new THREE.Group();
  readonly crowd: Crowd;
  readonly scoreboard: Scoreboard;
  readonly sky = createSky();
  readonly goals: THREE.Group;
  private ripple?: ReturnType<typeof netRipple>;

  hitNet({x,y,z,speed,panel}:NetHit): void {
    if(this.ripple?.end===Math.sign(x)){
      this.ripple.strike({x,y,z,speed,panel});
      return;
    }
    this.ripple?.(1);
    this.ripple = netRipple(this.goals, x, y, z, speed, panel);
  }
  readonly ads: AdvertisingBoards;
  readonly record: StadiumRecord;
  readonly precip: Precipitation;
  readonly dugouts: Dugouts | null;
  private cuts: { object: THREE.Object3D; sides: StandSide[] }[] = [];
  private readonly signs: ReturnType<typeof standSign>[] = [];
  private readonly architecture: ReturnType<typeof venueArchitecture>;
  openBirdView = false;
  private readonly roofs: THREE.Object3D[] = [];
  private viewKey = "";
  private readonly sightlines = new Map<StandSide, THREE.Plane>();
  private readonly benchCamera = new THREE.Vector3();
  private readonly club: THREE.Color;
  private pitch: THREE.Group;
  private scene: THREE.Scene;
  private lights: THREE.Group;

  constructor(
    scene: THREE.Scene,
    record: StadiumRecord,
    ads: AdvertisingBoardRecord[],
    homeColor: string,
    awayColor: string,
    env: EnvironmentPreset = resolveEnvironment("EVENING", "MILD"),
    kits?: { home: TeamKit; away: TeamKit },
    teams?: {home: Team; away: Team},
    host = teams?.home.record,
  ) {
    if (teams?.away.record.defaultStadiumId === record.id && teams.home.record.defaultStadiumId !== record.id) {
      host = teams.away.record;
    }
    record = namedVenue(record, host?.id);
    this.record = record;
    this.precip = new Precipitation(record.pitchLength, record.pitchWidth);
    this.club = new THREE.Color(grounds[record.id]?.seats ??
      (record.id==="anfield" ? 0xb20d28 : record.id==="old_trafford" ? 0xd31e29 :
      record.id === "home_park" ? ARGYLE_GREEN : hexColor(homeColor)));
    if (this.club.getHSL({h:0,s:0,l:0}).l > .78) this.club.multiplyScalar(.64);
    this.scene = scene;
    this.lights = applyLighting(scene, record, env);
    this.group.add(this.lights, this.sky.mesh);
    this.pitch = createPitch(record.pitchLength, record.pitchWidth, {
      park: record.environment === "park", weather: env.weather,
    });
    this.group.add(this.pitch);
    // Goals must sit on THIS venue's goal lines (Fans Central Park is not always 105×68).
    this.goals = createGoals(record.pitchLength / 2);
    this.group.add(this.goals);
    this.ads = new AdvertisingBoards(ads, record.pitchLength, record.pitchWidth, {
      id: record.id, name: record.name, ends: grounds[record.id]?.ends ?? namedEnds[record.id],
      accent: "#" + this.club.getHexString(),
    });
    this.group.add(this.ads.group);
    const separate=profiles[record.id]?.open ||
      (record.standConfiguration==="four" && record.id!=="home_park" && record.id!=="bickland_park");
    const corners=separate ? groundCorners(record.id) : [];
    this.crowd = new Crowd(
      record.id==="kassam_stadium" ? record.crowdSections.filter(s=>s.stand!=="west") : record.crowdSections,
      record.crowdDensity,
      hexColor(homeColor),
      hexColor(awayColor),
      record.standConfiguration,
      record.id === "home_park",
      record.id === "bickland_park",
      corners.flatMap(c=>c.seating?[c.seating]:[]),
      profiles[record.id],
      record.id,
    );
    if (host) this.crowd.flyHomeFlags(host);
    this.group.add(this.crowd.group);
    this.scoreboard = new Scoreboard(record.scoreboard, record.id === "home_park" ? homeScreenMount :
      record.id==="santiago_bernabeu" || record.id==="camp_nou" ? "suspended" : undefined);
    this.group.add(this.scoreboard.mesh);
    this.group.add(this.precip.group);
    if (record.benches) {
      const homeKit = kits?.home ?? { shirt: homeColor, shorts: "#1a1a1a", socks: homeColor };
      const awayKit = kits?.away ?? { shirt: awayColor, shorts: "#1a1a1a", socks: awayColor };
      this.dugouts = new Dugouts(homeKit, awayKit, homeColor, awayColor,teams);
      // Face the benches towards the broadcast camera on the far touchline.
      // Keep one stable world position when the camera cuts or changes ends.
      this.dugouts.group.rotation.y = Math.PI;
      // Keep the technical boxes and the fourth official's lane open.
      for (const ad of this.ads.group.children) {
        if (Math.abs(ad.position.z) > HALF_WIDTH && Math.abs(ad.position.x) < 40) {
          ad.position.z = Math.sign(ad.position.z) * (HALF_WIDTH + 7.08);
        }
      }
      this.group.add(this.dugouts.group);
    } else {
      this.dugouts = null;
    }
    const shellStart = this.group.children.length;
    this.buildShell(record);
    for (const {mesh} of this.crowd.sections) this.cuts.push({object:mesh, sides:mesh.userData.sides});
    if (record.id === "home_park") {
      this.cuts.push({object:this.scoreboard.mesh,sides:["north","east"]});
    } else {
      // Index stand groups, lamps, tunnels and screen supports once at construction.
      for (const object of [this.scoreboard.mesh,...this.group.children.slice(shellStart)]) {
        const {x,z} = object.position;
        const sides: StandSide[] = [];
        if (Math.abs(x) > HALF_LENGTH) sides.push(x > 0 ? "east" : "west");
        if (Math.abs(z) > HALF_WIDTH) sides.push(z > 0 ? "south" : "north");
        if (sides.length) this.cuts.push({object,sides});
      }
    }
    this.architecture = venueArchitecture(record.id,record.standConfiguration==="deluxe");
    this.architecture.push(...corners);
    const rigs = floodlights(record);
    for (const rig of rigs) this.roofs.push(rig.object);
    this.architecture.push(...rigs);
    for (const feature of this.architecture) {
      this.group.add(feature.object);
      if (feature.sides.length) this.cuts.push(feature);
    }
    this.group.traverse(obj => { if (obj.name === "standRoof" || obj.name === "standLights") this.roofs.push(obj); });
    this.prepareSightlines();
    if (record.environment === "park") this.buildPark();
    this.applyEnvironment(env);
    scene.add(this.group);
  }

  dispose(): void {
    for(const roof of this.roofs) {
      for (const lamp of roof.getObjectsByProperty("name","Central Park roof lamp")) {
        lamp.traverse(part=>{
          if (!(part instanceof THREE.Mesh)) return;
          if (part instanceof THREE.InstancedMesh) part.dispose();
          part.geometry.dispose();
          part.material.dispose();
        });
      }
      const panels=roof.getObjectByName("canopy-panels");
      if(panels instanceof THREE.InstancedMesh) {
        panels.dispose();
        panels.geometry.dispose();
        panels.material.dispose();
      }
    }
    for(const sign of this.signs){
      sign.material.map?.dispose();
      sign.material.dispose();
      sign.geometry.dispose();
    }
    disposeLighting(this.lights);
    this.ads.dispose();
    this.sky.dispose();
    this.precip.dispose();
    const grass = this.pitch.getObjectByName("grass") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    grass.material.map?.dispose();
    this.crowd.dispose();
    for(const {object} of this.architecture) object.traverse(child=>{
      if(child instanceof THREE.Mesh) {
        if(child instanceof THREE.InstancedMesh) child.dispose();
        child.geometry.dispose();
        child.material.dispose();
      }
    });
    this.group.removeFromParent();
  }

  setGraphicsQuality(graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH"){
    setLightBudget(this.lights,graphics);
  }

  applyEnvironment(env: EnvironmentPreset, graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" = "HIGH"): void {
    this.setGraphicsQuality(graphics);
    this.sky.configure(env);
    applyPitchWeather(this.pitch, env);
    this.scoreboard.setEmissive(env.scoreboardEmissive);
    this.precip.configure(env, graphics);
    if (this.record.id==="central_park_pitch") alignParkLights(this.group,this.lights,env.timeOfDay==="NIGHT");
    const nightish = env.timeOfDay === "NIGHT" || env.timeOfDay === "EVENING";
    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "Floodlight lenses") {
        obj.material.emissiveIntensity = nightish ? env.floodlightIntensity * 3.4 : 0;
        return;
      }
      if (obj.name !== "standLights") return;
      const mat = obj.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = nightish ? env.floodlightIntensity * .65 : 0;
    });
  }

  setLighting(env: EnvironmentPreset, graphics: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" = "HIGH"): void {
    disposeLighting(this.lights);
    this.group.remove(this.lights);
    this.lights = applyLighting(this.scene, this.record, env);
    this.group.add(this.lights);
    this.applyEnvironment(env, graphics);
  }

  update(dt: number, cam?: THREE.Vector3, overhead = false, hideRoofs = false): void {
    if (this.ripple && !this.ripple(dt)) this.ripple = undefined;
    this.ads.update(dt);
    this.sky.update(dt);
    this.crowd.update(dt);
    this.dugouts?.update(dt);
    if (cam) {
      this.precip.update(dt, cam);
      this.syncRoofVisibility(cam, overhead, hideRoofs);
    }
  }

  /** Share a plane across every finish and crowd instance on a terrace.
   * Materials reused on another stand need independent clipping uniforms. */
  private prepareSightlines() {
    const copies = new Map<string,THREE.Material>();
    for (const {object,sides} of this.cuts) {
      const planes = sides.map(side => {
        if (!this.sightlines.has(side)) this.sightlines.set(side,new THREE.Plane(new THREE.Vector3(0,1,0),100));
        return this.sightlines.get(side)!;
      });
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        const clip = (mat:THREE.Material) => {
          const key = mat.uuid + sides.join("/");
          const cached = copies.get(key);
          if (cached) return cached;
          const result = mat.clippingPlanes ? mat.clone() : mat;
          result.clippingPlanes = planes;
          copies.set(key,result);
          return result;
        };
        child.material = Array.isArray(child.material) ? child.material.map(clip) : clip(child.material);
      });
    }
  }

  /** Keep the lower terraces below the ray from the lens to the near touchline. */
  syncRoofVisibility(cam: THREE.Vector3, overhead = false, hideRoofs = false): void {
    this.ads.setCamera(cam, overhead);
    this.dugouts?.setCamera(this.benchCamera.set(-cam.x,cam.y,overhead ? 0 : -cam.z));
    // A vertical lens can cross a touchline without looking through a stand.
    const hidden = overhead ? new Set<StandSide>() : hiddenSides(cam);
    const edgeX = Math.abs(cam.x) - HALF_LENGTH;
    const edgeZ = Math.abs(cam.z) - HALF_WIDTH;
    for (const [side,plane] of this.sightlines) {
      if (!hidden.has(side)) {
        plane.setComponents(0,1,0,100);
        continue;
      }
      const end = side === "east" || side === "west";
      const slope = Math.max(0,cam.y - 1.2) / Math.max(1,end ? edgeX : edgeZ);
      const axis = side === "east" || side === "south" ? slope : -slope;
      plane.setComponents(end ? axis : 0,-1,end ? 0 : axis,-slope*(end ? HALF_LENGTH : HALF_WIDTH)-.45).normalize();
    }
    const key = (hideRoofs ? "open:" : "") + [...hidden].join(",");
    if (this.viewKey === key) return;
    this.viewKey = key;
    for (const roof of this.roofs) roof.visible = !hideRoofs;
    this.crowd.syncFaces();
  }

  private buildShell(record: StadiumRecord): void {
    const conc = new THREE.MeshStandardMaterial({ color: 0xd5cec2, roughness: 0.88 });
    const zinc = new THREE.MeshStandardMaterial({color:0x889aa4,roughness:.68,metalness:.14});
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.62, metalness: 0.08 });
    const greenSeat = new THREE.MeshStandardMaterial({ color: this.club, roughness: 0.7 });
    const whiteAcc = new THREE.MeshStandardMaterial({ color: 0xf2f4f0, roughness: 0.55 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.4, metalness: 0.3 });
    if (record.standConfiguration === "none") return;

    const profile=grounds[record.id];
    const trim=profile ? new THREE.MeshStandardMaterial({color:profile.trim,roughness:.6}) : greenSeat;
    const terracedStand = (
      w: number,
      rows: number,
      x: number,
      z: number,
      rot: number,
      seatColor: THREE.Material,
      opts?: {
        rowDepth?: number;
        rowRise?: number;
        fascia?: THREE.Material;
        cladding?: THREE.Material;
        roofMetal?: THREE.Material;
        /** Skip roof mesh (camera-side stand). */
        omitRoof?: boolean;
        /** Mark roof as the near-camera side — always culled. */
        cameraNearRoof?: boolean;
      },
    ) => {
      const g = new THREE.Group();

      const wall = opts?.cladding ?? conc;
      const roofMat = opts?.roofMetal ?? zinc;
      const fasciaMat = opts?.fascia ?? trim;
      const mayflower = record.id === "home_park" && rot === 0;
      const side=rot===Math.PI?"north":rot===0?"south":rot>0?"east":"west";
      const spec=profiles[record.id]?.[side];
      if(record.id==="san_siro"){
        const sector={north:0xb52c35,south:0xef7926,west:0x1959ab,east:0x16805a}[side];
        seatColor=new THREE.MeshStandardMaterial({color:sector,roughness:.65});
      }
      const rowDepth = opts?.rowDepth ?? (spec ? .9 : .92);
      const rowRise = opts?.rowRise ?? (spec ? .62 : .58);
      if(spec){
        rows=spec.rows;
        g.name="Terrace "+side;
      }
      const canopyWidth = mayflower ? 73 : w;
      for (let r = 0; r < rows; r++) {
        const upper = mayflower && r >= 8;
        const aisle = r % 6 === 5;
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(upper ? canopyWidth : w - r * 0.12, aisle ? 0.18 : 0.38, rowDepth * 0.92),
          aisle ? whiteAcc : seatColor,
        );
        deck.position.set(0, 1.15 + r * rowRise + (spec?.lift(r)??0), r * rowDepth + (upper ? 2.2 : 0));
        deck.receiveShadow = true;
        g.add(deck);
      }
      const extra = spec?.lift(rows)??0;
      const backH = rows * rowRise + 5.2 + extra;
      // Camera-side stand: seats only — back wall / concourse / fascia are long boxes that
      // sit in front of the broadcast lens even after the roof is omitted.
      if (!opts?.omitRoof && !opts?.cameraNearRoof) {
        const back = new THREE.Mesh(new THREE.BoxGeometry(canopyWidth + 2.2, backH, 2.4), wall);
        back.position.set(0, backH / 2, rows * rowDepth + 1.4 + (mayflower?extra:0));
        back.castShadow = true;
        g.add(back);
        // Return the exposed end of a third deck into the shallower corner.
        const milanEnd=record.id==="san_siro" && (side==="east" || side==="west");
        const turinSide=record.id==="stadio_delle_alpi" && (side==="north" || side==="south");
        const bocaEnd=record.id==="la_bombonera" && (side==="east" || side==="west");
        if(spec && (milanEnd || turinSide || bocaEnd)){
          const start=bocaEnd?profiles.la_bombonera!.north.depth:spec.breaks[1]*rowDepth;
          const length=spec.depth+2.5-start;
          const returns=milanEnd?[side==="east"?-1:1]:bocaEnd?[side==="east"?1:-1]:[-1,1];
          for(const sign of returns){
            const panel=new THREE.Mesh(new THREE.BoxGeometry(.55,backH,length),wall);
            panel.position.set(sign*(w/2-.3),backH/2,start+length/2);
            g.add(panel);
          }
        }
        const concourse = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 2.2, 4.2), wall);
        concourse.position.set(0, 3.4, rows * rowDepth + 4.2);
        g.add(concourse);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(canopyWidth + 2.8, 0.32, mayflower ? mayflowerDepth : rows * rowDepth + 5.5), roofMat);
        roof.position.set(0, rows * rowRise + 6.1 + extra, mayflower ? mayflowerCentre : rows * rowDepth * 0.42);
        roof.name = "standRoof";
        dressCanopy(roof,fasciaMat instanceof THREE.MeshStandardMaterial ? fasciaMat.color : this.club);
        if (record.id==="central_park_pitch") mountParkLamps(roof);
        g.add(roof);
        // Stand-local -Z faces the pitch. The canopy overhang grows with the
        // seating depth, so attach each board directly to its own leading edge.
        const mountSign = (sign: ReturnType<typeof standSign>) => {
          // Low gantries have lamps above the eaves. Bickland has an amber
          // bargeboard ahead of the roof. Keep the lettering in front of both.
          const lip = roof.position.z - roof.geometry.parameters.depth / 2;
          const front = record.id === "bickland_park" ? -3.65 :
            spec && spec.roof < 11.3 ? -4.95 : lip;
          sign.position.set(0, 0, Math.min(front, lip) - roof.position.z - .08);
          if (record.id !== "home_park") {
            // Reuse the fascia as a solid backing out to the face of the board.
            const depth = lip - Math.min(front, lip) + .16;
            const fascia = new THREE.Mesh(new THREE.BoxGeometry(sign.geometry.parameters.width, sign.geometry.parameters.height, depth), fasciaMat);
            fascia.position.set(0, 0, sign.position.z + .02 + depth / 2);
            roof.add(fascia);
          }
          roof.add(sign);
          this.signs.push(sign);
        };
        if (record.id === "home_park") {
          mountSign(standSign(homeStandNames[side], mayflower ? 35 : 26));
        } else {
          const ground=grounds[record.id];
          const endNames=ground?.ends ?? namedEnds[record.id];
          const label=record.id==="st_james_park" && side==="north" ? "MILBURN STAND" :
            record.id==="st_james_park" && side==="south" ? "EAST STAND" :
            record.id==="anfield" && side==="south" ? "SIR KENNY DALGLISH STAND" :
            record.id==="anfield" && side==="north" ? "MAIN STAND" :
            rot===Math.PI ? record.name.toUpperCase() :
            rot===-Math.PI/2 ? endNames?.[0] : rot===Math.PI/2 ? endNames?.[1] : undefined;
          if (label) {
            const tint = this.club.clone().multiplyScalar(.48);
            const backdrop=ground ? "#" + new THREE.Color(ground.trim).getHexString() :
              endNames ? "#a20920" : "#" + tint.getHexString();
            mountSign(standSign(label, Math.min(w * .39, 32), backdrop));
          } else {
            const fascia = new THREE.Mesh(new THREE.BoxGeometry(w * .42, 1.05, .22), fasciaMat);
            fascia.position.set(0, -.9, -.55 - roof.position.z);
            roof.add(fascia);
          }
        }
      }
      if(record.id==="camp_nou" && side==="south" && spec){
        const row=spec.breaks[1];
        const motto=standSign("MÉS QUE UN CLUB",40,"#862344");
        motto.position.set(0,row*rowRise+spec.lift(row)-.63,row*rowDepth-.6);
        this.signs.push(motto);
        g.add(motto);
      }
      dressStand(g, record, w, rows, rowDepth, rowRise, rot,
        record.id==="san_siro" ? (seatColor as THREE.MeshStandardMaterial).color : this.club, !opts?.omitRoof);
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      this.group.add(g);
      return g;
    };

    if (record.standConfiguration === "one") {
      terracedStand(70, 8, 0, -HALF_WIDTH - ONE_STAND_CROWD_INSET, Math.PI, greenSeat);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(100, 1.1, 0.12), dark);
      rail.position.set(0, 0.7, HALF_WIDTH + 3.4);
      this.group.add(rail);
      return;
    }

    if (record.standConfiguration === "deluxe") {
      this.buildDeluxeShell(record, terracedStand, { dark, steel });
      return;
    }

    if (record.id === "home_park") {
      const green = new THREE.MeshStandardMaterial({color:ARGYLE_GREEN});
      const canopy = new THREE.MeshStandardMaterial({color:0xb5bdb9, roughness:.62});
      const stand = (side: StandSide, width: number, x: number, z: number, rot: number) => {
        const name=homeStandNames[side], {rows}=homeStands[side];
        const group = terracedStand(width,rows,x,z,rot,green,{roofMetal:canopy,cladding:dark});
        group.name = name;
        this.cuts.push({object:group,sides:[side]});
        return group;
      };
      stand("north",105,0,-HALF_WIDTH-8.6,Math.PI);
      stand("west",68,-HALF_LENGTH-8.6,0,-Math.PI/2);
      stand("east",68,HALF_LENGTH+8.6,0,Math.PI/2);
      const surrounds = parkSurrounds();
      this.group.add(surrounds);
      this.cuts.push({object:surrounds,sides:["south"]});
      mayflowerDetails(stand("south",92,0,HALF_WIDTH+8.6,0));
      for (const sign of [-1,1]) {
        const corner = homeCorner(sign);
        this.group.add(corner);
        this.cuts.push({object:corner,sides:["north",sign>0?"east":"west"]});
      }
      return;
    }

    const town=record.id==="bickland_park";
    if(town){
      const finish={cladding:dark,fascia:trim,roofMetal:zinc};
      terracedStand(72,8,0,-HALF_WIDTH-8.6,Math.PI,greenSeat,finish);
      terracedStand(66,6,0,HALF_WIDTH+8.6,0,conc,finish);
      for(const sign of [-1,1]){
        terracedStand(38,6,sign*(HALF_LENGTH+8.6),0,sign*Math.PI/2,conc,finish);
      }
      const bank=new THREE.Mesh(new THREE.BoxGeometry(96,6,14),new THREE.MeshStandardMaterial({color:0x466637}));
      bank.rotation.x=.4;
      bank.position.set(0,.1,-HALF_WIDTH-24);
      this.group.add(bank);
    } else {
      terracedStand(94, 14, 0, HALF_WIDTH + 8.6, 0, greenSeat);
      terracedStand(98, 18, 0, -HALF_WIDTH - 8.4, Math.PI, greenSeat);
      terracedStand(64, 16, HALF_LENGTH + 8.4, 0, Math.PI / 2, greenSeat);
      if(record.id!=="kassam_stadium") {
        terracedStand(64, 16, -HALF_LENGTH - 8.4, 0, -Math.PI / 2, greenSeat);
      } else {
        const boundary=new THREE.Mesh(new THREE.BoxGeometry(.25,3.1,76),trim);
        boundary.name="Kassam west boundary";
        boundary.position.set(-HALF_LENGTH-11,1.55,0);
        this.group.add(boundary);
      }

    }
    this.mountScoreboard(record, dark, steel);

    if (record.tunnel) {
      const tun = playersTunnel(this.club);
      tun.position.set(0,0,-HALF_WIDTH - 4.9);
      tun.rotation.y = Math.PI;
      this.group.add(tun);
    }
  }

  /** Per-venue decks with the legacy bowl retained for unprofiled venues. */
  private buildDeluxeShell(
    record: StadiumRecord,
    terracedStand: (
      w: number,
      rows: number,
      x: number,
      z: number,
      rot: number,
      seatColor: THREE.Material,
      opts?: {
        rowDepth?: number;
        rowRise?: number;
        fascia?: THREE.Material;
        cladding?: THREE.Material;
        roofMetal?: THREE.Material;
        omitRoof?: boolean;
        cameraNearRoof?: boolean;
      },
    ) => THREE.Group,
    mats: {
      dark: THREE.MeshStandardMaterial;
      steel: THREE.MeshStandardMaterial;
    },
  ): void {
    const concrete=profiles[record.id]?.open || [
      "maracana","stade_de_france","old_wembley","wembley","olympic_stadium_athens",
      "olympiastadion_munich","la_bombonera","signal_iduna_park","san_siro","stadio_olimpico","stadio_delle_alpi",
    ].includes(record.id);
    const cladding = new THREE.MeshStandardMaterial({ color: concrete?0x939793:0x1a2228, roughness: 0.48, metalness: 0.22 });
    const roofMetal = new THREE.MeshStandardMaterial({ color: 0x99aab4, roughness: 0.62, metalness: 0.16 });
    const venueSeats:Record<string,number> = {wembley:0xbc2635,stadio_olimpico:0x407ab3,san_siro:0xd36c31,
      anfield:0xb20d28,old_trafford:0xd31e29,stadio_delle_alpi:0x497c99,old_wembley:0x376591};
    const premiumSeat = new THREE.MeshStandardMaterial({
      color:grounds[record.id]?.seats ?? venueSeats[record.id] ?? this.club.clone().multiplyScalar(.76),roughness:.62,
    });
    const whiteAcc = new THREE.MeshStandardMaterial({ color: 0xf2f4f0, roughness: 0.55 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x8ec8e8,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.42,
    });
    const fascia:Record<string,number> = {wembley:0xbc152a,stadio_olimpico:0x1862ad,san_siro:0xab151c,
      anfield:0x970c1e,old_trafford:0xb40818,stadio_delle_alpi:0x275461,old_wembley:0xb62535};
    const goldTrim = new THREE.MeshStandardMaterial({ color: grounds[record.id]?.trim ?? fascia[record.id] ?? 0xc5a572, roughness: 0.45, metalness: 0.35 });
    const opts = { rowDepth: 0.9, rowRise: 0.62, fascia: goldTrim, cladding, roofMetal };

    // Front of the bowl sits on a rounded-rectangle path: straights meet quarter-circle corners.
    // Arc centres sit on the pitch corners; straights meet the arcs at (±HALF_LENGTH, ±HALF_WIDTH∓R)
    // and (±HALF_LENGTH±R, ±HALF_WIDTH).
    const R = DELUXE_BOWL_RADIUS;
    const bowl=profiles[record.id];
    // Extend past the theoretical join so seats/cladding overlap the first arc segment (kills the gap).
    const sideLen = 2 * HALF_LENGTH + 5.5;
    const endLen = 2 * HALF_WIDTH + 5.5;
    terracedStand(sideLen,bowl?.north.rows??26,0,-HALF_WIDTH-R,Math.PI,premiumSeat,opts);
    terracedStand(endLen,bowl?.east.rows??22,HALF_LENGTH+R,0,Math.PI/2,premiumSeat,opts);
    terracedStand(endLen,bowl?.west.rows??22,-HALF_LENGTH-R,0,-Math.PI/2,premiumSeat,opts);
    terracedStand(sideLen,bowl?.south.rows??12,0,HALF_WIDTH+R,0,premiumSeat,
      bowl ? opts : {...opts,rowRise:.48,rowDepth:.85});

    const cornerMats = { seat: premiumSeat, aisle: whiteAcc, cladding, roof: roofMetal, fascia: goldTrim };
    for(const corner of bowlCorners(bowl)){
      if(record.id==="san_siro"){
        cornerMats.seat=new THREE.MeshStandardMaterial({color:corner.cx<0?0x1959ab:0x16805a});
      }
      this.buildDeluxeCornerArc(corner.cx,corner.cz,corner.a0,corner.a1,corner.rows,R,
        corner.rowDepth,corner.rowRise,cornerMats,!bowl && corner.cz>0,corner.tierLift);
    }

    if(!bowl){
      // Upper hospitality ribbon on the main (north) stand.
      const suite = new THREE.Mesh(new THREE.BoxGeometry(sideLen * 0.95, 3.2, 6.5), cladding);
      suite.position.set(0, 18.5, -HALF_WIDTH - R - 14);
      this.group.add(suite);
      const suiteGlass = new THREE.Mesh(new THREE.BoxGeometry(sideLen * 0.9, 2.4, 0.35), glass);
      suiteGlass.position.set(0, 18.6, -HALF_WIDTH - R - 10.6);
      this.group.add(suiteGlass);
    }
    this.mountScoreboard(record, mats.dark, mats.steel);

    if (record.tunnel) {
      const tun = playersTunnel(this.club);
      tun.position.set(0,0,-HALF_WIDTH - R + 3.6);
      tun.rotation.y = Math.PI;
      this.group.add(tun);
    }
  }

  /**
   * Quarter-circle terrace that joins a sideline stand to an end stand as one continuous bowl.
   * Seat decks, cladding and roof all follow the same arc so the corner reads as a wrap, not a block.
   */
  private buildDeluxeCornerArc(
    cx: number,
    cz: number,
    a0: number,
    a1: number,
    rows: number,
    frontR: number,
    rowDepth: number,
    rowRise: number,
    mats: {
      seat: THREE.Material;
      aisle: THREE.Material;
      cladding: THREE.Material;
      roof: THREE.Material;
      fascia: THREE.Material;
    },
    omitRoof = false,
    tierLift?:(row:number)=>number,
  ): void {
    const sweep = a1 - a0;
    const steps = 16;
    const g = new THREE.Group();

    this.cuts.push({object:g,sides:[cx > 0 ? "east" : "west",cz > 0 ? "south" : "north"]});
    // Shared geometry and one draw per material for the curved terrace.
    const unit = new THREE.BoxGeometry();
    const aisleRows = Math.floor(rows / 6);
    const seats = new THREE.InstancedMesh(unit, mats.seat, (rows - aisleRows) * steps);
    const aisles = new THREE.InstancedMesh(unit, mats.aisle, aisleRows * steps);
    seats.receiveShadow = aisles.receiveShadow = true;
    seats.count = aisles.count = 0;
    const deck = new THREE.Object3D();
    for (let r = 0; r < rows; r++) {
      const radius = frontR + r * rowDepth;
      const aisle = r % 6 === 5;
      const batch = aisle ? aisles : seats;
      const lift=tierLift?.(r)??0;
      const face=lift-(tierLift?.(r-1)??0);
      deck.scale.set(Math.abs(sweep)*radius*1.18/steps,(aisle?.18:.38)+face,rowDepth*.94);
      for (let i = 0; i < steps; i++) {
        const mid = a0 + sweep * ((i + .5) / steps);
        deck.position.set(cx + Math.cos(mid) * radius, 1.15 + r * rowRise + lift - face/2, cz + Math.sin(mid) * radius);
        deck.rotation.y = Math.PI / 2 - mid;
        deck.updateMatrix();
        batch.setMatrixAt(batch.count++, deck.matrix);
      }
    }
    g.add(seats, aisles);

    const backR = frontR + rows * rowDepth + 1.6;
    const backH = rows * rowRise + (tierLift?.(rows)??0) + 5.2;
    const wallSteps = steps + 2;
    // Older bowls omit the near canopy. Profiled grounds use sightline clipping.
    if (!omitRoof) {
      for (let i = 0; i < wallSteps; i++) {
        const mid = a0 + sweep * ((i + 0.5) / wallSteps);
        const wallChord = (Math.abs(sweep) / wallSteps) * backR * 1.14;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(wallChord, backH, 2.5), mats.cladding);
        wall.position.set(cx + Math.cos(mid) * (backR + 0.6), backH / 2, cz + Math.sin(mid) * (backR + 0.6));
        wall.rotation.y = Math.PI / 2 - mid;
        wall.castShadow = true;
        g.add(wall);

        const roofR = frontR + rows * rowDepth * 0.55;
        const roofChord = (Math.abs(sweep) / wallSteps) * (roofR + 4) * 1.12;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(roofChord, 0.34, rows * rowDepth + 5.2), mats.roof);
        roof.position.set(
          cx + Math.cos(mid) * roofR,
          backH+.9,
          cz + Math.sin(mid) * roofR,
        );
        roof.rotation.y = Math.PI / 2 - mid;
        roof.name = "standRoof";
        g.add(roof);
      }

      for (let i = 0; i < steps; i++) {
        const mid = a0 + sweep * ((i + 0.5) / steps);
        const fascia = new THREE.Mesh(
          new THREE.BoxGeometry(((Math.abs(sweep) / steps) * frontR) * 1.05, 1.0, 0.22),
          mats.fascia,
        );
        fascia.position.set(
          cx + Math.cos(mid) * (frontR - 0.35),
          backH-.2,
          cz + Math.sin(mid) * (frontR - 0.35),
        );
        fascia.rotation.y = Math.PI / 2 - mid;
        g.add(fascia);
      }
    }

    this.group.add(g);
  }

  private mountScoreboard(record: StadiumRecord, dark: THREE.Material, steel: THREE.Material): void {
    const cfg = record.scoreboard;
    if (cfg.type === "NONE") return;
    const main=profiles[record.id]?.north;
    if(main && (record.id==="santiago_bernabeu" || record.id==="camp_nou")){
      // Share the live canvas across every face, with individual sightline clipping.
      const madrid=record.id==="santiago_bernabeu";
      for(const side of (madrid?[0,1,2,3]:[0,1,3])){
        const screen=side===0?this.scoreboard.mesh:this.scoreboard.mirror();
        const angle=side*Math.PI/2;
        const distance=(side%2?HALF_LENGTH:HALF_WIDTH)+(madrid?4.85:6);
        screen.rotation.set(0,angle,0);
        screen.position.set(-Math.sin(angle)*distance,main.roof-3.7,-Math.cos(angle)*distance);
        screen.name="Live roof display";
        this.roofs.push(screen);
        if(side!==0) this.group.add(screen);
      }
      return;
    }
    if(main){
      // Hang from a side bay, clear of the upper seats and central sign.
      this.scoreboard.mesh.position.set(34,main.roof-cfg.height/2-1.6,-HALF_WIDTH-(record.standConfiguration==="deluxe"?DELUXE_BOWL_RADIUS:8.4)+5);
    }
    const {x,y,z}=this.scoreboard.mesh.position;
    const house = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width + 2.4, cfg.height + 2.6, 1.8),
      dark,
    );
    house.position.set(x, y - 0.2, z - 1.15);
    this.group.add(house);
    if(main) return;
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.2, 0.32), steel);
    const strutR = strutL.clone();
    strutL.position.set(x - cfg.width * 0.32, y - cfg.height * 0.5 - 2.4, z - 0.7);
    strutR.position.set(x + cfg.width * 0.32, y - cfg.height * 0.5 - 2.4, z - 0.7);
    this.group.add(strutL, strutR);
  }

  private buildPark(): void {
    const halfL = this.record.pitchLength / 2;
    const halfW = this.record.pitchWidth / 2;
    const treeGeo = new THREE.ConeGeometry(2.2, 6, 7);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x1d5c32, roughness: 0.9 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22 });
    for (let i = 0; i < 18; i++) {
      // Keep trees off the grass — ring outside the pitch apron.
      const x = (i % 2 === 0 ? 1 : -1) * (halfL + (this.record.id==="bickland_park"?23:8) + (i % 5) * 3);
      const z = i < 8 ? -halfW + 4 + i * 6.5 : halfW * 0.15 + ((i - 8) % 5) * 7;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 2.4, 6), trunkMat);
      trunk.position.set(x, 1.2, z);
      const crown = new THREE.Mesh(treeGeo, treeMat);
      crown.position.set(x, 5.2, z);
      this.group.add(trunk, crown);
    }
    // Footpath outside the +X goal line — clear of pitch + grass apron (park pad = 10).
    const path = new THREE.Mesh(
      new THREE.PlaneGeometry(8, Math.min(80, this.record.pitchWidth + 12)),
      new THREE.MeshStandardMaterial({ color: 0xb7a48a, roughness: 1 }),
    );
    path.rotation.x = -Math.PI / 2;
    path.position.set(this.record.id==="bickland_park"?halfL+26:parkPathCentreX(this.record.pitchLength), 0.02, 0);
    path.name = "parkPath";
    this.group.add(path);
  }
}
