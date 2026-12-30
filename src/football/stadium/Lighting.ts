import * as THREE from "three";
import type { EnvironmentPreset } from "../environment/Environment";
import type { StadiumRecord } from "../../data/schema";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import { ONE_STAND_CROWD_INSET } from "./Crowd";

export function applyLighting(scene: THREE.Scene, stadium: StadiumRecord, env: EnvironmentPreset): THREE.Group {
  scene.background = new THREE.Color(env.skyColor);
  scene.fog = new THREE.Fog(env.fogColor, env.fogNear, env.fogFar);

  const group = new THREE.Group();
  const night = env.timeOfDay === "NIGHT" || env.sunIntensity < 0.06;
  const evening = env.timeOfDay === "EVENING";
  // Cool sky against warm floodlights. Lift shaded kits in small grounds
  // without increasing the overlapping light on the goalmouth grass.
  const park=stadium.environment==="park" || stadium.standConfiguration==="one";
  const hemi = new THREE.HemisphereLight(0xd7ecff, night ? 0x405448 : 0x1d3326,
    env.ambientIntensity * (night ? (park ? 1.34 : 1) : 1));
  group.add(hemi);
  if (env.timeOfDay !== "DAY") {
    const pitchFill = new THREE.DirectionalLight(0xfff1d0, night ? (park ? .78 : .63) : .55);
    pitchFill.position.set(6, 88, night && park ? 34 : 8);
    group.add(pitchFill);
  }
  if (!night) {
    const fill = new THREE.DirectionalLight(0xfff6ea, env.sunIntensity * (env.timeOfDay === "DAY" ? 0.4 : 0.38));
    fill.position.set(24, 18, -32);
    group.add(fill);

    const sun = new THREE.DirectionalLight(env.timeOfDay === "DAY" ? 0xfff3d6 : 0xffc48a, env.sunIntensity);
    sun.position.set(env.timeOfDay === "DAY" ? -40 : -28, env.timeOfDay === "DAY" ? 55 : 32, 28);
    sun.castShadow = env.sunIntensity > 0.25;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 220;
    sun.shadow.camera.left = -90;
    sun.shadow.camera.right = 90;
    sun.shadow.camera.top = 70;
    sun.shadow.camera.bottom = -70;
    sun.shadow.bias = -0.00018;
    sun.shadow.normalBias = 0.02;
    group.add(sun);
  }

  const flood = stadium.floodlights && env.floodlightIntensity > 0.2;
  if (flood) {
    const deluxe = stadium.standConfiguration === "deluxe";
    // The deluxe bowl already has five extra overlapping beams. Avoid
    // boosting those again at night, especially over the penalty boxes.
    const intensity =
      (env.timeOfDay === "NIGHT" ? 2.05 + env.floodlightIntensity * 2.8 : 1.7 + env.floodlightIntensity * 2.4) *
      (night ? (deluxe ? .95 : .90) : deluxe ? 1.18 : 1);
    const beams: { pos: [number, number, number]; aim: [number, number, number]; mul?: number }[] = [
      { pos: [-62, 30, -44], aim: [-40, 0, -10] },
      { pos: [62, 30, -44], aim: [40, 0, -10] },
      { pos: [-62, 30, 44], aim: [-40, 0, 10] },
      { pos: [62, 30, 44], aim: [40, 0, 10] },
      { pos: [-70, 26, 0], aim: [-HALF_LENGTH + 4, 0, 0], mul: 1.45 },
      { pos: [70, 26, 0], aim: [HALF_LENGTH - 4, 0, 0], mul: 1.45 },
      { pos: [-58, 22, -16], aim: [-HALF_LENGTH + 8, 0, -6], mul: 1.15 },
      { pos: [-58, 22, 16], aim: [-HALF_LENGTH + 8, 0, 6], mul: 1.15 },
      { pos: [58, 22, -16], aim: [HALF_LENGTH - 8, 0, -6], mul: 1.15 },
      { pos: [58, 22, 16], aim: [HALF_LENGTH - 8, 0, 6], mul: 1.15 },
      { pos: [0, 32, -50], aim: [0, 0, -8] },
      { pos: [0, 32, 50], aim: [0, 0, 8] },
    ];
    const baseCount = beams.length;
    if (deluxe) {
      beams.push(
        { pos: [-74, 36, -28], aim: [-30, 0, -8], mul: 1.35 },
        { pos: [74, 36, -28], aim: [30, 0, -8], mul: 1.35 },
        { pos: [-74, 36, 28], aim: [-30, 0, 8], mul: 1.35 },
        { pos: [74, 36, 28], aim: [30, 0, 8], mul: 1.35 },
        { pos: [0, 38, -58], aim: [0, 0, -10], mul: 1.25 },
      );
    }
    for (const [i,c] of beams.entries()) {
      const overlap = night && i >= baseCount ? .78 : 1;
      const light = new THREE.SpotLight(0xfff1d0, intensity * overlap * (c.mul ?? 1), deluxe ? 230 : 200, Math.PI / 3.05, 0.46, 0.32);
      light.userData.floodPower=light.intensity;
      light.position.set(c.pos[0], c.pos[1], c.pos[2]);
      light.target.position.set(c.aim[0], c.aim[1], c.aim[2]);
      group.add(light);
      group.add(light.target);
    }
  } else if (stadium.standConfiguration === "one" || stadium.environment === "park") {
    // Fans / community parks: always wash the pitch a bit brighter (day included).
    addParkLighting(group, night, evening, env.timeOfDay === "DAY");
  }
  return group;
}

/** Soft community flood wash for Central Park — day boost + evening/night fill. */
function addParkLighting(group: THREE.Group, night: boolean, evening: boolean, day: boolean): void {
  const strength = night ? 1.30 : evening ? 1.05 : day ? 0.55 : 0.72;
  const standZ = -HALF_WIDTH - ONE_STAND_CROWD_INSET;
  const beams: { pos: [number, number, number]; aim: [number, number, number]; mul?: number }[] = [
    { pos: [-32, 12.2, standZ - 0.2], aim: [-18, 0, -8], mul: 1.1 },
    { pos: [32, 12.2, standZ - 0.2], aim: [18, 0, -8], mul: 1.1 },
    { pos: [-48, 14, 10], aim: [-20, 0, 4], mul: 0.85 },
    { pos: [48, 14, 10], aim: [20, 0, 4], mul: 0.85 },
    { pos: [0, 16, 36], aim: [0, 0, 8], mul: 0.7 },
  ];
  for (const c of beams) {
    const light = new THREE.SpotLight(0xffefc8, strength * (c.mul ?? 1), 130, Math.PI / 3.6, 0.55, 0.55);
    light.position.set(c.pos[0], c.pos[1], c.pos[2]);
    light.target.position.set(c.aim[0], c.aim[1], c.aim[2]);
    if (c.pos[2]<-30) {
      light.name="Park stand beam";
      light.userData.base={position:light.position.clone(),aim:light.target.position.clone(),intensity:light.intensity};
    }
    group.add(light);
    group.add(light.target);
  }
  const glow = new THREE.PointLight(0xffe6b0, night ? 0.72 : evening ? 0.48 : day ? 0.28 : 0.32, 80, 2);
  glow.position.set(0, 9, standZ + 2);
  group.add(glow);
  if (day || evening) {
    const fill = new THREE.HemisphereLight(0xfff6e0, 0x2a4a32, day ? 0.28 : 0.22);
    group.add(fill);
  }
}

// Roof coordinates face -Z. Keep the hardware on the roof for cutaways,
// and leave the beams in the lighting group so the turf stays lit.
export function mountParkLamps(roof: THREE.Mesh<THREE.BoxGeometry>) {
  const {width, depth} = roof.geometry.parameters;
  for (const side of [-1,1]) {
    const lamp = new THREE.Group();
    lamp.name = "Central Park roof lamp";
    lamp.position.set(side*(width/2-4),0,-depth/2+.45);
    const metal = new THREE.MeshStandardMaterial({color:0x34434a,roughness:.55});
    const post = new THREE.Mesh(new THREE.BoxGeometry(.16,1.6,.16),metal);
    post.position.y=.9;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(2.3,1.02,.28),metal);
    housing.position.y=1.75;
    housing.rotation.order="YXZ";
    housing.rotation.set(-.34,side*.48,0);
    const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(.37,.34,.05),
      new THREE.MeshStandardMaterial({color:0xcbd5db,emissive:0xfff2d9}),10);
    lenses.name="Floodlight lenses";
    for(let i=0;i<10;i++) lenses.setMatrixAt(i,new THREE.Matrix4().makeTranslation(
      (i%5-2)*.43, i<5 ? -.215 : .215, -.16));
    housing.add(lenses);
    lamp.add(post,housing);
    roof.add(lamp);
  }
}

export function alignParkLights(root: THREE.Group, lights: THREE.Group, night: boolean) {
  const beams=lights.children.filter((n):n is THREE.SpotLight=>n instanceof THREE.SpotLight && n.name==="Park stand beam");
  if (!night) {
    for (const beam of beams) {
      const base=beam.userData.base;
      beam.position.copy(base.position);
      beam.target.position.copy(base.aim);
      beam.intensity=base.intensity;
    }
    return;
  }
  const lamps = root.getObjectsByProperty("name","Central Park roof lamp");
  for (const lamp of lamps) {
    const lens = lamp.getObjectByName("Floodlight lenses")!;
    const centre = lights.worldToLocal(lens.getWorldPosition(new THREE.Vector3()));
    const beam = beams.find(node=>node.position.x*centre.x>0);
    if (!beam) continue;
    beam.position.copy(centre);
    beam.target.position.set(Math.sign(centre.x)*15,0,-4);
    beam.intensity=1.85;
  }
}

// Keep both touchlines and both penalty areas covered on lower presets.
// Reuse the same objects across quality changes and preserve the original
// light count during setup so seeded fixtures consume the same random IDs.
export function setLightBudget(rig:THREE.Group, quality:"LOW"|"MEDIUM"|"HIGH"|"VERY_HIGH"){
  const poles=rig.children.filter((n):n is THREE.SpotLight=>
    n instanceof THREE.SpotLight && n.userData.floodPower!==undefined);
  const compact=quality==="LOW" || quality==="MEDIUM";
  const deluxe=poles.length>12;
  // Keep both goal-line beams even on Low. The corners alone leave
  // the six-yard boxes dark. Compensate separately for each bank.
  for(const [i,lamp] of poles.entries()){
    lamp.visible=!compact || i<6 || i===10 || i===11;
    const gain=i<4 ? (deluxe?2.39:1.38) : i<6 ? (deluxe?2.16:1.7) : (deluxe?1.72:1.16);
    lamp.intensity=lamp.userData.floodPower*(compact?gain:1);
  }
  for(const light of rig.children){
    if(!(light instanceof THREE.DirectionalLight) || !light.castShadow) continue;
    const size=compact?1024:2048;
    if(light.shadow.mapSize.x===size) continue;
    light.shadow.map?.dispose();
    light.shadow.map=null;
    light.shadow.mapSize.set(size,size);
  }
}

export function disposeLighting(rig:THREE.Group){
  for(const light of rig.children) if(light instanceof THREE.Light) light.dispose();
}
