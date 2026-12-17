import * as THREE from "three";
import { clamp, hexColor } from "../../core/math";
import type { TeamKit } from "../../data/schema";
import { HALF_WIDTH } from "../constants";
import type { Team } from "../teams/Team";
import { Player } from "../players/Player";
import { createPlayerVisual, updatePlayerAnimation } from "../players/PlayerVisual";
import type { PlayerAttributes } from "../../data/schema";

const ATTRS: PlayerAttributes = {
  pace: 48,
  passing: 50,
  longPassing: 50,
  vision: 55,
  control: 50,
  dribbling: 40,
  shooting: 30,
  finishing: 28,
  shotPower: 40,
  longShots: 30,
  defending: 40,
  strength: 55,
  stamina: 70,
  composure: 60,
};

export const HOME_DUGOUT_X = -11;
export const AWAY_DUGOUT_X = 11;

export function technicalArea(side: "home" | "away"): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const cx = side === "home" ? HOME_DUGOUT_X : AWAY_DUGOUT_X;
  return {
    minX: cx - 6.4,
    maxX: cx + 6.4,
    minZ: HALF_WIDTH + 0.55,
    maxZ: HALF_WIDTH + 3.2,
  };
}

type Side = "home" | "away";
type Role = "manager" | "jog" | "stretch" | "sit";
interface SidelineActor {
  player: Player;
  kind: Role;
  index: number;
  phase: number;
  gesture: number;
}

export function benchSeat(side: Side, index: number) {
  const centre = side === "home" ? HOME_DUGOUT_X : AWAY_DUGOUT_X;
  return {x:centre+(index-5)*1.04,z:HALF_WIDTH+4.21};
}

/** A continuous shuttle with rounded ends. Slow into each turn, then
 * build up to a stride along the straight. Both halves stay behind the boards. */
export function warmupRoute(side: Side, seconds: number) {
  const sign = side === "home" ? -1 : 1;
  const length = 15, radius = 1.28;
  const bend = Math.PI*radius;
  const cycle = 2*(length+bend);
  const u = (seconds%15)/15;
  const d = cycle*(u-.26*Math.sin(u*4*Math.PI)/(4*Math.PI));
  const speed = cycle/15*(1-.26*Math.cos(u*4*Math.PI));
  let x: number, z: number, angle: number;
  if (d < length) {
    x = d; z = -radius; angle = 0;
  } else if (d < length+bend) {
    angle = (d-length)/radius;
    x = length+radius*Math.sin(angle); z = -radius*Math.cos(angle);
  } else if (d < 2*length+bend) {
    x = 2*length+bend-d; z = radius; angle = Math.PI;
  } else {
    angle = Math.PI+(d-2*length-bend)/radius;
    x = radius*Math.sin(angle); z = -radius*Math.cos(angle);
  }
  return {x:sign*(23+x),z:HALF_WIDTH+4.55+z,vx:sign*speed*Math.cos(angle),vz:speed*Math.sin(angle)};
}

function turnTo(p: Player, target: number, dt: number) {
  p.prevFacing = p.facing;
  const delta = target-p.facing;
  p.facing += Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*12));
}

export class Dugouts {
  readonly group = new THREE.Group();
  private actors: SidelineActor[] = [];
  private time = 0;
  private ballX = 0;
  private ballZ = 0;
  private goal: Side | null = null;
  private readonly shelters = new THREE.Group();

  constructor(homeKit: TeamKit, awayKit: TeamKit, homeColor: string, awayColor: string,
    teams?: {home:Team;away:Team}) {
    this.group.add(this.shelters);
    this.buildShelter("home",homeColor,teams?.home.record.name ?? "Home");
    this.buildShelter("away",awayColor,teams?.away.record.name ?? "Away");
    this.spawnSide("home",homeKit,homeColor,teams?.home);
    this.spawnSide("away",awayKit,awayColor,teams?.away);
    this.update(0);
  }

  private buildShelter(side: Side, color: string, club: string) {
    const cx = side === "home" ? HOME_DUGOUT_X : AWAY_DUGOUT_X;
    const group = new THREE.Group();
    group.name = side + " technical area";
    group.position.set(cx,0,HALF_WIDTH);
    this.shelters.add(group);
    const dark = new THREE.MeshStandardMaterial({color:0x16242d,roughness:.58});
    const seat = new THREE.MeshStandardMaterial({color:hexColor(color),roughness:.8});
    const trim = new THREE.MeshStandardMaterial({color:0xc7d4d6,metalness:.48,roughness:.3});
    const glass = new THREE.MeshStandardMaterial({color:0xb5e3ed,transparent:true,opacity:.21,roughness:.24,
      side:THREE.DoubleSide,depthWrite:false});
    const white = new THREE.MeshBasicMaterial({color:0xf4f7ef});
    const unit = new THREE.BoxGeometry();
    const pose = new THREE.Object3D();
    const batches = new Map<THREE.Material,THREE.Matrix4[]>();
    function box(mat: THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0) {
      pose.position.set(x,y,z);
      pose.rotation.x = tilt;
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      if (!batches.has(mat)) batches.set(mat,[]);
      batches.get(mat)!.push(pose.matrix.clone());
    }
    box(dark,0,.068,4.47,12.8,.13,2.94);
    box(seat,0,.57,5.76,12.7,1.06,.12);
    box(glass,0,1.34,5.77,12.7,.56,.06);
    box(dark,0,2.52,3.9,12.92,.11,1.95);
    box(seat,0,2.55,2.9,12.96,.4,.12);
    const fascia = document.createElement("canvas");
    fascia.width = 1024;
    fascia.height = 64;
    const ctx = fascia.getContext("2d")!;
    ctx.fillStyle = "#11202a";
    ctx.fillRect(0,0,1024,64);
    ctx.fillStyle = "#fafafa";
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(club.toUpperCase(),512,48,965);
    const map = new THREE.CanvasTexture(fascia);
    map.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4,.4),new THREE.MeshBasicMaterial({map}));
    sign.position.set(0,2.55,2.83);
    sign.rotation.y = Math.PI;
    sign.name = side + " bench fascia";
    group.add(sign);
    for (const end of [-1,1]) {
      box(trim,end*6.39,1.33,4.36,.11,.11,2.78);
      box(seat,end*6.39,.6,4.36,.12,.84,2.66);
      box(white,end*6.39,1.06,4.36,.125,.055,2.66);
      box(white,end*4.75,2.29,3.43,2.24,.05,.22);
    }
    box(white,0,2.35,2.9,12.96,.033,.13);
    // Glazed rolled canopy with transverse ribs.
    for (let i=0;i<6;i++) {
      const angle = (i+.5)*Math.PI/12;
      const y = 1.62+.9*Math.sin(angle), z = 4.87+.9*Math.cos(angle);
      box(glass,0,y,z,12.7,.246,.046,-angle);
      for (let post=-3;post<=3;post++) box(trim,post*2.11,y,z,.055,.25,.064,-angle);
    }
    for (let i=-3;i<=3;i++) {
      box(trim,i*2.11,1,5.77,.055,1.6,.065);
      box(trim,i*2.11,2.47,3.9,.055,.055,2);
    }
    for (const sign of [-1,1]) {
      box(glass,sign*6.32,1.26,4.03,.046,2.28,2.05);
      box(trim,sign*6.32,1.25,3.04,.075,2.41,.075);
      box(dark,sign*6.32,.46,4.36,.13,.75,2.66);
      box(white,sign*6.4,.023,1.875,.065,.025,2.65);
      for (let c=0;c<8;c++) box(white,sign*(c*.8+.4),.023,.55,.57,.025,.06);
    }
    for (let i=0;i<11;i++) {
      const x = benchSeat(side,i).x-cx;
      box(dark,x,.31,4.24,.46,.37,.36);
      box(seat,x,.50,4.19,.66,.13,.62);
      box(dark,x,.95,4.55,.65,.94,.159,.13);
      box(seat,x,1.22,4.52,.53,.54,.105,.13);
      box(dark,x,1.56,4.62,.38,.25,.18,.08);
      for (const s of [-1,1]) box(dark,x+s*.365,.73,4.19,.069,.115,.52);
    }
    box(white,5.1,.36,3.4,1.02,.46,.51);
    box(seat,5.1,.61,3.4,1.05,.08,.53);
    for (let i=0;i<5;i++) {
      box(white,4.76+.17*i,.77,3.4,.095,.24,.095);
      box(dark,4.76+.17*i,.91,3.4,.066,.045,.066);
    }
    for (const [mat,matrices] of batches) {
      const parts = new THREE.InstancedMesh(unit,mat,matrices.length);
      matrices.forEach((m,i)=>parts.setMatrixAt(i,m));
      group.add(parts);
    }
    const cones = new THREE.InstancedMesh(new THREE.CylinderGeometry(.038,.145,.105,10),
      new THREE.MeshStandardMaterial({color:0xff6c22}),6);
    for (let i=0;i<6;i++) cones.setMatrixAt(i,new THREE.Matrix4().makeTranslation(
      (side==="home"?-1:1)*(23+3*i),.055,HALF_WIDTH+4.55));
    this.shelters.add(cones);
  }

  private spawnSide(side: Side, kit: TeamKit, color: string, team?: Team) {
    const cx = side === "home" ? HOME_DUGOUT_X : AWAY_DUGOUT_X;
    const manager = dummyPlayer(side+"-mgr",0,side,"CM");
    manager.x = cx;
    manager.z = HALF_WIDTH+1.55;
    manager.facing = Math.PI;
    manager.appearance.sleeveStyle = "long";
    manager.appearance.bootStyle = "#171e24";
    const suit = {shirt:"#1b2734",shorts:"#1b2734",socks:"#1b2734",trim:color};
    manager.mesh = createPlayerVisual(manager,suit,false).group;
    manager.mesh.name = side+" manager";
    const fabric = new THREE.MeshStandardMaterial({color:0x1b2734,roughness:.85});
    manager.mesh.traverse(obj=>{
      if (obj instanceof THREE.Mesh && ["jersey","thigh","knee","hem","sockBand","boot"].includes(obj.name))
        obj.material = fabric;
    });
    this.group.add(manager.mesh);
    this.actors.push({player:manager,kind:"manager",index:0,phase:side==="home"?0:5.4,gesture:0});

    // Keep identifiers, physical profiles and shirt numbers from the actual bench.
    const reserves = team?.bench.slice().sort((a,b) => Number(a.player.primaryPosition==="GK")
      - Number(b.player.primaryPosition==="GK") || b.overall-a.overall);
    for (let i=0;i<Math.min(8,reserves?.length ?? 8);i++) {
      const sp = reserves?.[i];
      const p = sp && team ? team.makePlayer(sp,sp.player.primaryPosition) :
        dummyPlayer(side+"-sub"+i,12+i,side,"CM");
      const kind = p.isGK || i>=3 ? "sit" : i===2 ? "stretch" : "jog";
      const bib = side==="home" ? "#fbb833" : "#54deef";
      const training = {...kit,shirt:kind==="sit"?"#253342":bib,trim:kit.shirt,pattern:undefined,shirtAsset:null,numberColor:"#142536"};
      p.appearance.sleeveStyle = "long";
      p.mesh = createPlayerVisual(p,training,false).group;
      p.mesh.name = side+" reserve "+p.id;
      p.mesh.userData.activity = kind;
      const sleeves = new THREE.MeshStandardMaterial({color:hexColor(kit.shirt),roughness:.8});
      p.mesh.traverse(obj=>{
        if (obj instanceof THREE.Mesh && ["sleeve","upperArm","elbow","forearm"].includes(obj.name)) obj.material = sleeves;
      });
      this.group.add(p.mesh);
      this.actors.push({player:p,kind,index:i,phase:(side==="home"?0:2.1)+i*7.5,gesture:0});
    }
  }

  removeReserve(side: Side, id: string) {
    const actor = this.actors.find(a=>a.player.id===id && a.player.side===side && a.kind!=="manager");
    if (!actor) return;
    if (actor.player.mesh) this.group.remove(actor.player.mesh);
    this.actors.splice(this.actors.indexOf(actor),1);
  }

  followPlay(x: number,z: number,goal: Side | null) {
    this.ballX = x;
    this.ballZ = z;
    this.goal = goal;
  }

  setCamera(camera: THREE.Vector3) {
    const behind = camera.z-HALF_WIDTH;
    this.shelters.visible = behind < 2.6 || camera.y > behind*1.04;
    for (const a of this.actors) {
      const p = a.player;
      if (!p.mesh) continue;
      const depth = Math.max(.25,p.z-HALF_WIDTH-.4);
      p.mesh.visible = behind < depth || camera.y*depth > behind*2.1;
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (const a of this.actors) {
      const p = a.player;
      if (!p.mesh) continue;
      const t = this.time + a.phase;
      const side = p.side;
      const sign = side === "home" ? -1 : 1;
      const rig = p.mesh.userData.rig;
      if (a.kind === "manager") {
        const area = technicalArea(side);
        const target = (area.maxX+area.minX)/2+clamp((this.ballX-p.x)*.18,-4.7,4.7);
        const walking = t%10 < 5.8 && !this.goal;
        const velocity = walking ? clamp((target-p.x)*1.4,-1.45,1.45) : 0;
        p.vx += (velocity-p.vx)*(1-Math.exp(-dt*5));
        p.x = clamp(p.x+p.vx*dt,area.minX+.45,area.maxX-.45);
        const gaze = Math.atan2(this.ballX-p.x,this.ballZ-p.z);
        const stride = p.vx*.41;
        turnTo(p,gaze-stride,dt || 1);
        updatePlayerAnimation(p,dt,this.time);
        const winning = this.goal===side;
        const gesture = winning ? 1 : !this.goal && t%8 > 6.2 ? .65 : 0;
        a.gesture += (gesture-a.gesture)*(1-Math.exp(-dt*6));
        rig.rightArm.rotation.x -= a.gesture*2.45;
        rig.leftArm.rotation.x -= winning ? a.gesture*2.45 : 0;
        rig.head.rotation.y = stride;
        rig.head.rotation.x += this.goal && !winning ? .35 : 0;
        continue;
      }
      if (a.kind === "jog") {
        Object.assign(p,warmupRoute(side,t));
        turnTo(p,Math.atan2(p.vx,p.vz),dt || 1);
        updatePlayerAnimation(p,dt,this.time);
        continue;
      }
      if (a.kind === "stretch") {
        p.x = sign*19.65;
        p.z = HALF_WIDTH+4.45;
        p.facing = Math.PI;
        p.vx = p.vz = 0;
        updatePlayerAnimation(p,dt,this.time);
        // Alternate knee drives with a two-foot squat and a recovery pause.
        const cycle = t%12;
        const squat = cycle>6 && cycle<10 ? Math.sin((cycle-6)*Math.PI/2)**2 : 0;
        const lift = cycle<6 ? Math.sin(cycle*Math.PI) : 0;
        rig.leftLeg.rotation.x = -.62*squat-1.3*Math.max(0,lift);
        rig.rightLeg.rotation.x = -.62*squat-1.3*Math.max(0,-lift);
        rig.leftCalf.rotation.x = 1.24*squat+1.1*Math.max(0,lift);
        rig.rightCalf.rotation.x = 1.24*squat+1.1*Math.max(0,-lift);
        rig.torso.rotation.x = .38*squat;
        rig.leftArm.rotation.x = -.85*squat-.6*lift;
        rig.rightArm.rotation.x = -.85*squat+.6*lift;
        p.mesh.position.y = -.16*squat;
        continue;
      }
      const seat = benchSeat(side,a.index < 3 ? a.index : 1+(a.index-3)*2);
      p.x = seat.x; p.z = seat.z; p.facing = Math.PI;
      const scale = p.mesh.scale.y;
      p.mesh.position.set(p.x,.64-.89*scale,p.z);
      p.mesh.rotation.y = p.facing;
      rig.head.rotation.y = clamp(Math.atan2(p.x-this.ballX,p.z-this.ballZ),-.86,.86);
      rig.torso.rotation.x = .13+.045*Math.sin(t*1.3);
      rig.leftLeg.rotation.x = rig.rightLeg.rotation.x = -1.47;
      rig.leftCalf.rotation.x = rig.rightCalf.rotation.x = 1.47;
      rig.leftArm.rotation.x = rig.rightArm.rotation.x = -.45;
      rig.leftFore.rotation.x = rig.rightFore.rotation.x = -.85;
    }
  }
}

function dummyPlayer(id: string, number: number, side: "home" | "away", slot: string): Player {
  return new Player({
    id,
    name: id,
    displayName: id,
    shirtNumber: number,
    position: slot === "ST" ? "ST" : "CM",
    slot,
    side,
    attrs: ATTRS,
    overall: 62,
    appearance: {
      skinTone: 0.35 + Math.random() * 0.45,
      hairStyle: Math.random() > 0.7 ? "short" : "fade",
      hairColor: "#1a140f",
      heightScale: 0.96 + Math.random() * 0.08,
    },
  });
}
