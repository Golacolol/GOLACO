import { renderSupport } from "./StudioMotion";
/** @vitest-environment jsdom */
import { updateBoxDuels } from "./BoxDuel";
import { poseKeeperCatch } from "./KeeperMotion";
import { advanceKeeperPose, startDive } from "./PoseMotion";
import { receivingStep } from "./Footwork";
import { Ball } from "../ball/Ball";
import { stepDribble } from "../ball/DribbleModel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createPlayerVisual, poseGroundMarkers, sampleSleeveColor, setControlledMarker, setMarkerMeter, setHudMarker, setPortraitDecal, updatePlayerAnimation } from "./PlayerVisual";
import { stagger, tickDuel, updatePressPoses } from "./Duel";
import { updateFootballAnimation } from "./FootballMotion";
import { Player } from "./Player";
import type { PlayerAttributes } from "../../data/schema";

beforeEach(() => {
  const ctx = new Proxy({
    measureText: () => ({ width: 65 }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => undefined) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
});
afterEach(() => { vi.restoreAllMocks(); });

function kitPlayer(keeper: boolean, shirt: string, skinTone = .55, attrs: Partial<PlayerAttributes> = {}) {
  const p = new Player({ id: shirt, name: "Player", displayName: "Player", shirtNumber: 9,
    position: keeper ? "GK" : "ST", slot: keeper ? "GK" : "ST", side: "home",
    appearance: {skinTone}, attrs: { stamina: 85, ...attrs } as PlayerAttributes, overall: 72 });
  p.mesh = createPlayerVisual(p, { shirt, shorts: "#223344", socks: "#bbee22", trim: "#ffa012" }, keeper).group;
  return p;
}

describe("default footballer", () => {
  it("raises a hand for a pass without freezing the stride, then lowers it",()=>{
    const p=kitPlayer(false,"#126532");
    const rig=p.mesh!.userData.rig;
    p.vz=3;
    const stride=[];
    for(let i=0;i<120;i++){
      p.restartGesture={kind:"call",age:i/60,x:1,z:8,side:1};
      updatePlayerAnimation(p,1/60,i/60);
      if(i>=24 && i<60){
        expect(rig.rightArm.rotation.z).toBeGreaterThan(1.8);
        stride.push(rig.leftLeg.rotation.x);
      }
    }
    expect(Math.max(...stride)-Math.min(...stride)).toBeGreaterThan(.2);
    expect(Math.abs(rig.rightArm.rotation.z)).toBeLessThan(.8);
  });

  it("can show the kit badge on the pitch independently of the image preference",()=>{
    const p=kitPlayer(false,"#005544");
    const decal=p.mesh!.getObjectByName("portraitDecal") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
    setPortraitDecal(p,true,.8,"under",1,0,true);
    expect(decal.visible).toBe(true);
    expect(decal.userData.images).toBe(false);
    expect(decal.material.map).toBeInstanceOf(THREE.CanvasTexture);
    p.mesh!.position.y=.65;
    setPortraitDecal(p,true,.8,"under",1,1399,true);
    expect(decal.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(.035,5);
    expect(decal.renderOrder).toBe(1419);
    setPortraitDecal(p,false,.8);
    expect(decal.visible).toBe(false);
  });

  it("keeps the directional ring grounded through jumps, zoom and player switches", () => {
    const p = kitPlayer(false, "#124633");
    const mesh = p.mesh!;
    const ring = mesh.getObjectByName("controlMarker") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    const hud = mesh.getObjectByName("hudMarker")!;
    expect(ring.visible).toBe(false);
    setControlledMarker(p, true, 0xffdd55);
    setHudMarker(p, true, 0x124633, true);
    expect(ring.visible).toBe(true);
    expect(ring.material.color.getHex()).toBe(0xffdd55);
    expect(ring.material.opacity).toBeCloseTo(.82);
    expect(ring.material.depthWrite).toBe(false);
    expect(hud.scale.x).toBeGreaterThan(1);
    mesh.position.y = .65;
    mesh.rotation.y = Math.PI / 2;
    poseGroundMarkers(mesh, new THREE.Vector3(0, 10, 0));
    const tip = ring.localToWorld(new THREE.Vector3(0, -.79, 0));
    expect(tip.x).toBeCloseTo(.79);
    expect(tip.y).toBeCloseTo(.045);
    poseGroundMarkers(mesh, new THREE.Vector3(0, 100, 0));
    expect(ring.localToWorld(new THREE.Vector3(0, -.79, 0)).x).toBeCloseTo(.79);
    setControlledMarker(p, false, 0xffffff);
    setHudMarker(p, true, 0x124633);
    expect(ring.visible).toBe(false);
    expect(hud.scale.x).toBe(1);
  });

  it("keeps each studio figure's skin colour across the face and limbs", () => {
    const a = kitPlayer(false,"#123456",.15).mesh!;
    const b = kitPlayer(false,"#123456",.92).mesh!;
    const colour = (group: THREE.Group, name: string) =>
      (group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>).material.color.getHex();
    expect(colour(a,"face")).not.toBe(colour(b,"face"));
    for (const player of [a,b]) for (const part of ["neck","thigh","knee"])
      expect(colour(player,part)).toBe(colour(player,"face"));
  });

  it("shares boot details and number stencils, with independent kit ink and padded gloves",()=>{
    const a = kitPlayer(false,"#124633").mesh!;
    const b = kitPlayer(true,"#ffe811").mesh!;
    const mesh = (g:THREE.Group,name:string)=>g.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    expect(mesh(a,"laces").geometry).toBe(mesh(b,"laces").geometry);
    expect(mesh(a,"shortsNumber").material.map).toBe(mesh(b,"shortsNumber").material.map);
    expect(mesh(a,"shortsNumber").material.color.getHexString()).toBe("ffffff");
    expect(a.getObjectByName("gloveStrap")).toBeUndefined();
    expect(mesh(b,"gloveStrap").material.color.getHexString()).toBe("ffa012");
    expect(mesh(b,"glove").geometry.attributes.position.count).toBeGreaterThan(300);
  });
  it("keeps the chin just above the collar and the neck tucked into the shirt", () => {
    const mesh = kitPlayer(false,"#143221").mesh!;
    mesh.updateMatrixWorld(true);
    const bounds = (name:string) => new THREE.Box3().setFromObject(mesh.getObjectByName(name)!);
    const neck = bounds("neck"), face = bounds("face"), collar = bounds("collar");
    expect(neck.min.y).toBeLessThan(collar.max.y);
    expect(neck.max.y).toBeGreaterThan(face.min.y);
    expect(face.min.y-collar.max.y).toBeGreaterThan(0);
    expect(face.min.y-collar.max.y).toBeLessThan(.035);
  });
  it("keeps shirt, trim, sleeve, shorts, socks and keeper gloves independent", () => {
    const player = kitPlayer(false, "#125839");
    const keeper = kitPlayer(true, "#ff7700");
    const colour = (p: Player, name: string) =>
      (p.mesh!.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.color.getHexString();
    expect(colour(player, "jersey")).toBe("ffffff");
    expect(colour(player, "sleeve")).toBe("125839");
    expect(colour(player, "shorts")).toBe("223344");
    expect(colour(player, "sock")).toBe("bbee22");
    expect(colour(player, "collar")).toBe("ffa012");
    expect(colour(keeper, "sleeve")).toBe("ff7700");
    expect(colour(keeper, "forearm")).toBe("ff7700");
    expect(colour(keeper, "glove")).toBe("f9f9ed");
    expect(colour(player, "forearm")).toBe(colour(player, "face"));
  });

  it("animates distinct stride rhythms and arm widths at the same speed", () => {
    const run = (strength: number) => {
      const p = kitPlayer(false, "#223399", .55, {strength, agility:75, acceleration:75, pace:75});
      p.vz = 7;
      p.sprinting = true;
      const rig = p.mesh!.userData.rig;
      let cycles = 0;
      for (let i=0; i<480; i++) {
        const before = rig.leftLeg.rotation.x;
        updatePlayerAnimation(p,1/60,i/60);
        if (before < 0 && rig.leftLeg.rotation.x >= 0) cycles++;
      }
      return {cycles, spread:Math.abs(rig.leftArm.rotation.z)};
    };
    const quick = run(41), strong = run(99);
    expect(quick.cycles).toBeGreaterThan(strong.cycles);
    expect(quick.spread).toBeLessThan(strong.spread);
  });

  it("loads a longer backswing and rotates further for a power specialist", () => {
    function swing(shotPower: number, finishing: number) {
      const p = kitPlayer(false,"#223399",.55,{shotPower,finishing});
      const rig = p.mesh!.userData.rig;
      p.hasBall = true;
      p.windUp = .6;
      updatePlayerAnimation(p,1/60,0);
      const load = rig.rightCalf.rotation.x;
      p.strike(.36,"shot",1);
      p.kickTimer = .36*.66;
      updatePlayerAnimation(p,1/60,.12);
      return {load, twist:Math.abs(rig.torso.rotation.y)};
    }
    const drive = swing(95,65), placed = swing(65,95);
    expect(drive.load).toBeGreaterThan(placed.load);
    expect(drive.twist).toBeGreaterThan(placed.twist);
  });

  it("plants the boots at turf level and keeps the head and shirt aligned during a sprint", () => {
    const p = kitPlayer(false, "#223399");
    const bounds = new THREE.Box3().setFromObject(p.mesh!.getObjectByName("bodyRoot")!);
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(bounds.max.y).toBeCloseTo(p.height, 1);
    p.vz = 8;
    p.sprinting = true;
    const face = p.mesh!.getObjectByName("face")!;
    const hair = p.mesh!.getObjectByName("hair")!;
    for (let i = 0; i < 60; ++i) {
      updatePlayerAnimation(p, 1 / 60, i / 60);
      expect(hair.getWorldPosition(new THREE.Vector3()).distanceTo(face.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.01);
    }
  });

  it("keeps contrasting white sleeves on red shirt photographs", () => {
    const data = new Uint8ClampedArray(100 * 100 * 4);
    for (let i = 0; i < 10000; ++i)
      data.set(i % 100 < 19 || i % 100 > 80 ? [247,247,247,255] : [181,0,0,255], i * 4);
    expect(sampleSleeveColor(data, 100, 100, "#b50000")).toBe("#f7f7f7");
  });
});

it("updates 22 independent rigs and follows match actions without moving the simulation",()=>{
  const players=Array.from({length:22},(_,i)=>kitPlayer(i%11===0,i<11?"#005241":"#991133"))
  for(let frame=0;frame<132;frame++){
    for(const [index,p] of players.entries()){
      p.vz=index%2?1.25:4
      updatePlayerAnimation(p,1/60,frame/60)
      p.mesh!.updateMatrixWorld(true)
      const ankle=p.mesh!.getObjectByName("ankle")!
      if(!ankle.matrixWorld.elements.every(Number.isFinite))throw Error('Invalid ankle')
    }
  }
  const [keeper,player]=players
  const rig=player.mesh!.userData.rig
  player.throwPreparing=true
  player.throwTimer=.18
  updatePlayerAnimation(player,1/60,3)
  expect(rig.leftArm.rotation.x).toBeLessThan(-2.5)
  player.throwPreparing=false
  player.throwTimer=.12
  updatePlayerAnimation(player,1/60,3.1)
  expect(rig.leftArm.rotation.x).toBeGreaterThan(-1)
  player.throwTimer=0
  player.jumpDuration=.5
  player.jumpTimer=.29
  updatePlayerAnimation(player,1/60,4)
  expect(player.mesh!.position.y).toBeGreaterThan(.2)
  expect(rig.rightArm.rotation.z).toBeGreaterThan(.8)
  keeper.diveDuration=.6
  keeper.diveTimer=.29
  keeper.diveDirZ=-1
  updatePlayerAnimation(keeper,1/60,5)
  expect(keeper.mesh!.userData.rig.leftArm.rotation.x).toBeLessThan(-2)
  keeper.diveTimer=0
  keeper.hasBall=true
  for(let frame=0;frame<24;frame++)updatePlayerAnimation(keeper,1/60,6+frame/60)
  expect(keeper.mesh!.userData.rig.leftFore.rotation.x).toBeLessThan(-1.5)
  expect(keeper.vz).toBe(4)
})

it("keeps one arm aloft during a running salute and recovers from a prone slide", () => {
  const player = kitPlayer(false, "#126532");
  const rig = player.mesh!.userData.rig;
  player.celebrating = true;
  player.celebrationKind = "salute";
  player.vx = 7;
  const stride: number[] = [];
  for (let i=0;i<38;i++) {
    updatePlayerAnimation(player,1/60,i/60);
    expect(rig.rightArm.rotation.x).toBeLessThan(-2.7);
    stride.push(rig.leftLeg.rotation.x);
  }
  expect(Math.max(...stride)-Math.min(...stride)).toBeGreaterThan(.5);
  player.celebrationKind = "chest";
  player.vx = 0;
  for (let i=1;i<=144;i++) {
    player.celebrationPoseTime = i/60;
    updatePlayerAnimation(player,1/60,i/60);
    if (i === 55) {
      expect(rig.torso.rotation.x).toBeGreaterThan(1.4);
      expect(rig.bodyRoot.position.y).toBeLessThan(-.68);
      expect(rig.leftLeg.rotation.x).toBeGreaterThan(1.4);
    }
  }
  expect(rig.bodyRoot.position.y).toBeCloseTo(0,2);
  expect(rig.torso.rotation.x).toBeCloseTo(0,2);
});

it("brings both gloves together twice before pointing",()=>{
  const p=kitPlayer(true,"#123456");
  const rig=p.mesh!.userData.rig;
  function gap(elapsed:number) {
    p.cornerRally={elapsed,target:undefined,flank:1};
    updatePlayerAnimation(p,1/60,elapsed);
    const glove=(fore:THREE.Group)=>fore.getObjectByName("glove")!.getWorldPosition(new THREE.Vector3());
    return glove(rig.leftFore).distanceTo(glove(rig.rightFore));
  }
  expect(gap(.38)).toBeLessThan(.16);
  expect(gap(.56)).toBeGreaterThan(.4);
  expect(gap(.76)).toBeLessThan(.16);
  gap(2.6);
  expect(rig.rightFore.rotation.x).toBeCloseTo(-.08);
});

it("transfers weight across the keeper stance without crossing the feet",()=>{
  const keeper=kitPlayer(true,"#123456");
  keeper.keeperAlert=1;
  keeper.facing=0;
  const rig=keeper.mesh!.userData.rig;
  for (const sign of [-1,1]) {
    keeper.vx=sign*2.5;
    keeper.stridePhase=0;
    updatePlayerAnimation(keeper,1/60,0);
    expect(rig.bodyRoot.position.x*sign).toBeGreaterThan(.02);
    expect(rig.leftLeg.rotation.z).toBeLessThan(0);
    expect(rig.rightLeg.rotation.z).toBeGreaterThan(0);
  }
});

it("follows a headed touch with the shoulders and recovers on landing",()=>{
  const p=kitPlayer(false,"#005544");
  const rig=p.mesh!.userData.rig;
  p.jumpDuration=.5;
  p.jumpTimer=.3;
  p.headerFollow=.24;
  p.headerTurn=.8;
  updatePlayerAnimation(p,1/60,0);
  expect(rig.torso.rotation.y).toBeGreaterThan(.25);
  const height=p.mesh!.position.y;
  p.headerTurn=-.8;
  updatePlayerAnimation(p,1/60,0);
  expect(rig.torso.rotation.y).toBeLessThan(-.25);
  expect(p.mesh!.position.y).toBeCloseTo(height);
  p.jumpTimer=.05;
  p.headerFollow=0;
  updatePlayerAnimation(p,1/60,.25);
  expect(rig.bodyRoot.position.y).toBeLessThan(0);
  expect(p.mesh!.position.y).toBeLessThan(height);
});

it.each(["volley","half-volley","overhead"] as const)("drives the boot to %s contact and recovers",kind=>{
  const p=kitPlayer(false,"#123456");
  const r=p.mesh!.userData.rig;
  const height=kind==="overhead"?1.72:kind==="volley"?.82:.28;
  p.aerialFinish={kind,height,right:true,preparation:.25,time:0,recovery:.9,resolved:true,source:"10"};
  updatePlayerAnimation(p,1/60,0);
  const foot=r.rightCalf.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
  expect(Math.abs(foot.y-height)).toBeLessThan(.2);
  if(kind==="overhead"){
    expect(r.torso.rotation.x).toBeLessThan(-1);
    p.aerialFinish.time=.36;
    updatePlayerAnimation(p,1/60,.36);
    expect(r.bodyRoot.position.y).toBeLessThan(-.5);
    expect(r.head.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(.1);
  }
  p.aerialFinish.time=.9;
  updatePlayerAnimation(p,1/60,.9);
  expect(r.bodyRoot.position.y).toBeCloseTo(0,2);
});

it.each(["chest","thigh"] as const)("prepares the rig for a %s reception", kind=>{
  const p=kitPlayer(false,"#123456");
  const r=p.mesh!.userData.rig;
  p.bodyRead={kind,right:false,height:kind==="chest"?1.35:.93,across:-.1,forward:.32,lead:.01,since:0};
  updatePlayerAnimation(p,1/60,0);
  if(kind==="chest") expect(r.torso.rotation.x).toBeLessThan(-.18);
  else {
    expect(r.leftLeg.rotation.x).toBeLessThan(-1.25);
    expect(r.rightLeg.rotation.x).toBeGreaterThan(-.8);
  }
  expect(r.rightArm.rotation.z).toBeGreaterThan(.5);
});

it.each(["stepover","drag","feint","cut","fakeShot","hook"] as const)("animates a %s over the supporting boot",kind=>{
  const p=kitPlayer(false,"#123456");
  const r=p.mesh!.userData.rig;
  p.hasBall=p.jockeying=true;
  p.skillMove={kind,age:.32,duration:1,quality:.85,foot:1,fx:0,fz:1,exitX:-1,exitZ:0,automatic:false};
  updatePlayerAnimation(p,1/60,0);
  const foot=(side:string)=>r[side+"Calf"].getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
  expect(r.torso.rotation.z*(kind==="hook"?-1:1)).toBeLessThan(-.1);
  expect(foot("left").y).toBeLessThan(.21);
  if(kind==="stepover") expect(foot("right").y).toBeGreaterThan(.28);
  if(kind==="fakeShot") expect(foot("right").z).toBeLessThan(-.1);
});

it.each([-1,1])("shifts the torso from the dummy into the first stride on side %i",side=>{
  const p=kitPlayer(false,"#123456");
  const rig=p.mesh!.userData.rig;
  p.hasBall=p.jockeying=true;
  p.skillMove={kind:"feint",age:.31,duration:1,quality:.9,foot:side,fx:0,fz:1,
    exitX:-side,exitZ:0,automatic:false,turn:{brake:.85,drive:.91,disguise:.9,timing:1}};
  for(let frame=0;frame<=41;frame++){
    p.skillMove.age=frame/60;
    updatePlayerAnimation(p,1/60,frame/60);
    if(frame===19) expect(rig.bodyRoot.position.x*side).toBeGreaterThan(.03);
  }
  expect(rig.bodyRoot.position.x*side).toBeLessThan(-.02);
  expect(rig.torso.rotation.z*side).toBeGreaterThan(.08);
});

it.each([-1,1])("catches a shoulder impact on the opposite boot on side %i",side=>{
  const p=kitPlayer(false,"#123456",.55,{strength:70,balance:70,agility:75,reactions:80});
  const rig=p.mesh!.userData.rig;
  p.facing=0;
  stagger(p,6,side);
  tickDuel(p,p.stumbleDuration*(p.catchPhase+.09),true);
  updatePlayerAnimation(p,1/60,0);
  const boot=rig[side>0?"leftCalf":"rightCalf"].getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
  expect(boot.y).toBeGreaterThan(0);
  expect(boot.y).toBeLessThan(.16);
  expect(boot.x*side).toBeLessThan(-.1);
  expect(rig.bodyRoot.position.x*side).toBeLessThan(0);
  tickDuel(p,1,false);
  updatePlayerAnimation(p,1/60,.5);
  expect(p.balanceStep).toBeUndefined();
  expect(rig.bodyRoot.position.x).toBeCloseTo(0);
});

it.each([-1,1])("widens the planted stance and braces the near arm on side %i",side=>{
  const p=kitPlayer(false,"#123456");
  Object.assign(p,{hasBall:true,jockeying:true,shieldSide:side,shieldTime:.22});
  const r=p.mesh!.userData.rig;
  for(let i=0;i<15;i++) updatePlayerAnimation(p,1/60,i/60);
  const near=side>0?"right":"left";
  expect(side*r[near+"Leg"].rotation.z).toBeGreaterThan(.2);
  expect(side*r[near+"Arm"].rotation.z).toBeGreaterThan(.5);
  expect(side*r.head.rotation.y).toBeGreaterThan(.1);
  expect(r.bodyRoot.position.y).toBeGreaterThan(-.2);
});

it("extends the blocking boot or punching gloves while staying upright",()=>{
  const keeper=kitPlayer(true,"#123456");
  const rig=keeper.mesh!.userData.rig;
  keeper.keeperReset=1.2;
  keeper.kickTimer=.3;
  keeper.saveSide=1;
  keeper.saveAction="foot";
  updatePlayerAnimation(keeper,1/60,0);
  expect(rig.rightLeg.rotation.z).toBeGreaterThan(.5);
  expect(rig.leftCalf.rotation.x).toBeGreaterThan(rig.rightCalf.rotation.x);
  keeper.saveAction="punch";
  keeper.saveHeight=2.3;
  updatePlayerAnimation(keeper,1/60,1);
  expect(rig.rightArm.rotation.x).toBeLessThan(-2);
  expect(rig.leftArm.rotation.x).toBeGreaterThan(-1);
  keeper.saveAction="doublePunch";
  updatePlayerAnimation(keeper,1/60,2);
  expect(rig.leftArm.rotation.x).toBeCloseTo(rig.rightArm.rotation.x);
  expect(rig.leftArm.rotation.x).toBeLessThan(-2);
});

it.each([-1,1])("bends the near arm in a running press without stopping the legs (%i)",side=>{
  const p=kitPlayer(false,"#112233",.55,{strength:80});
  const d=kitPlayer(false,"#334455",.55,{defending:80});
  Object.assign(p,{hasBall:true,x:0,z:0,vz:5,facing:0});
  Object.assign(d,{side:"away",x:side*.9,z:0,vz:4,facing:Math.PI});
  const rig=p.mesh!.userData.rig;
  const near=side>0 ? rig.rightArm : rig.leftArm;
  const far=side>0 ? rig.leftArm : rig.rightArm;
  const leg:number[]=[];
  for(let i=0;i<40;i++){
    updatePressPoses([p,d],p,1/60);
    updatePlayerAnimation(p,1/60,i/60);
    leg.push(rig.leftLeg.rotation.x);
  }
  expect(Math.abs(near.rotation.z)).toBeGreaterThan(Math.abs(far.rotation.z)+.25);
  expect(Math.max(...leg)-Math.min(...leg)).toBeGreaterThan(.35);
  expect(Math.abs(rig.head.rotation.y)).toBeLessThan(.5);
});

it.each([-1,1])("mirrors hooks, braced tackles and sliding recoveries on boot %i",side=>{
  function pose(changes:Record<string,unknown>) {
    const p=kitPlayer(false,"#112233",.55,{defending:80});
    Object.assign(p,{kickSwingRight:side>0,slideFoot:side},changes);
    updatePlayerAnimation(p,1/60,0);
    const rig=p.mesh!.userData.rig;
    return {hip:(side>0 ? rig.rightLeg : rig.leftLeg).rotation.z,
      knee:(side>0 ? rig.rightCalf : rig.leftCalf).rotation.x,
      twist:rig.torso.rotation.y,lean:rig.torso.rotation.x};
  }
  const poke={pokeTimer:.16,pokeDuration:.32,pokeForward:.8};
  const straight=pose(poke);
  const hook=pose({...poke,pokeAcross:side*.6});
  expect(hook.hip*side).toBeGreaterThan(.15);
  expect(hook.knee).toBeGreaterThan(straight.knee+.5);
  expect(pose({...poke,pokeForward:.4}).knee).toBeGreaterThan(straight.knee+.15);
  const slide={sliding:true,slideDuration:.6,slideTimer:.3};
  const normal=pose(slide);
  const sweep=pose({...slide,slideStyle:"sweep"});
  expect(sweep.hip*side).toBeGreaterThan(.3);
  expect(sweep.twist*side).toBeGreaterThan(normal.twist*side);
  expect(pose({...slide,slideStyle:"stretch"}).lean).toBeLessThan(normal.lean-.1);
});

it.each([.4,1,2,5])("keeps the energy and power meter between the counter and team ring at %sx",size=>{
  const p=kitPlayer(false,"#123456");
  const mesh=p.mesh!;
  mesh.scale.set(1.15,.92,1.15);
  mesh.position.y=.7;
  mesh.rotation.y=1.1;
  setPortraitDecal(p,true,.85,"under",size,0,true);
  setControlledMarker(p,true,0x123456);
  p.energy.value=.64;
  setMarkerMeter(p,true,true,true,0,0,false);
  poseGroundMarkers(mesh,new THREE.Vector3(0,100,0));
  const meter=mesh.getObjectByName("markerMeter")!;
  const fill=meter.children[1] as THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
  const outer=mesh.getObjectByName("controlMarker")!;
  expect(outer.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(size);
  expect(fill.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(size);
  expect(fill.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(.043);
  expect(fill.geometry.parameters.innerRadius).toBeGreaterThan(.55);
  expect(fill.geometry.parameters.outerRadius).toBeLessThan((103-11)/128);
  expect(fill.geometry.drawRange.count).toBe(64*6);
  setMarkerMeter(p,true,true,true,.51,0,true);
  expect(fill.geometry.drawRange.count).toBe(51*6);
  expect(fill.material.color.getHex()).toBe(0xff453b);
  setMarkerMeter(p,true,false,true,0,.25,false);
  expect(fill.geometry.drawRange.count).toBe(25*6);
  setMarkerMeter(p,true,true,false,.9,0,true);
  expect(fill.geometry.drawRange.count).toBe(64*6);
  setMarkerMeter(p,true,false,false,.5,0,false);
  expect(meter.visible).toBe(false);
  setMarkerMeter(p,false,true,true,0,0,false);
  expect(meter.visible).toBe(false);
});

it("leans into a cross and keeps the head steadier than the shoulders",()=>{
  const k=kitPlayer(true,"#117722");
  const rig=k.mesh!.userData.rig;
  for(const side of [-1,1]) {
    k.claimJump={age:.3,duration:.6,lift:.44,side,lean:side*.8};
    updatePlayerAnimation(k,1/60,.3);
    expect(rig.torso.rotation.z*side).toBeLessThan(-.1);
    expect(rig.head.rotation.z*side).toBeGreaterThan(0);
    expect(Math.abs(rig.head.rotation.z)).toBeLessThan(Math.abs(rig.torso.rotation.z));
  }
});

it("lifts a knee and both gloves on a cross, then tucks the ball in on landing",()=>{
  const k=kitPlayer(true,"#117722");
  k.claimJump={age:.3,duration:.6,lift:.44,side:1};
  k.y=.44;
  updatePlayerAnimation(k,1/60,0);
  const rig=k.mesh!.userData.rig;
  expect(k.mesh!.position.y).toBeCloseTo(.44);
  expect(rig.leftArm.rotation.x).toBeLessThan(-2.5);
  expect(rig.rightArm.rotation.x).toBeLessThan(-2.5);
  expect(rig.rightLeg.rotation.x).toBeLessThan(rig.leftLeg.rotation.x-.5);
  k.claimJump.caught={at:.3,lift:.44};
  k.claimJump.age=.59;
  k.hasBall=true;
  updatePlayerAnimation(k,1/60,.29);
  expect(rig.leftArm.rotation.x).toBeGreaterThan(-1.1);
  expect(rig.rightFore.rotation.x).toBeLessThan(-1);
});

it("loads the throwing arm, bends low to roll and swings the preferred leg on a punt",()=>{
  const k=kitPlayer(true,"#121281");
  const rig=k.mesh!.userData.rig;
  k.hasBall=true;
  k.distribution={kind:"throw",age:.16,duration:.32,x:0,z:0,halfway:false,counter:false};
  updatePlayerAnimation(k,1/60,0);
  expect(rig.rightArm.rotation.x).toBeLessThan(-2.8);
  k.distribution.kind="roll";
  k.distribution.age=.30;
  updatePlayerAnimation(k,1/60,.1);
  expect(rig.torso.rotation.x).toBeGreaterThan(.65);
  k.distribution.kind="punt";
  k.kickSwingRight=false;
  k.distribution.age=.16;
  updatePlayerAnimation(k,1/60,.2);
  expect(rig.leftCalf.rotation.x).toBeGreaterThan(rig.rightCalf.rotation.x+.55);
});

it("varies heel recovery and shoulder rotation without shifting the opposite boot",()=>{
  const pose=(strength:number)=>{
    const p=kitPlayer(false,"#223399",.55,{pace:75,agility:75,acceleration:75,strength});
    p.vz=6;
    p.facing=p.prevFacing=0;
    p.stride.phase=.54;
    p.stride.rate=2;
    updatePlayerAnimation(p,1/60,0,true);
    const rig=p.mesh!.userData.rig;
    const ankle=(leg:THREE.Object3D)=>leg.getObjectByName("ankle")!.getWorldPosition(new THREE.Vector3());
    return {heel:ankle(rig.rightCalf).y, support:ankle(rig.leftCalf), twist:Math.abs(rig.torso.rotation.y)};
  };
  const long=pose(98), compact=pose(45);
  expect(long.heel).toBeGreaterThan(compact.heel+.02);
  expect(long.twist).toBeGreaterThan(compact.twist);
  expect(long.support.distanceTo(compact.support)).toBeLessThan(.001);
});

it.each([30,60,120])("keeps loaded ankles planted and uses the swinging boot on sprint touches at %i Hz",hz=>{
  const p=kitPlayer(false,"#223399",.55,{pace:88,control:83,dribbling:86,strength:75,agility:82,balance:80});
  const rig=p.mesh!.userData.rig;
  const ankle=(foot:number)=> (foot>0 ? rig.rightCalf : rig.leftCalf)
    .getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
  p.hasBall=p.sprinting=true;
  p.vz=8;
  p.facing=p.prevFacing=0;
  p.touchTimer=0;
  const b=new Ball();
  b.reset(0,.69);
  b.vz=p.vz;
  let contacts=0, plants=0, worst=0, far=0;
  for(let i=0;i<4*hz;i++){
    p.z+=p.vz/hz;
    p.stride.advance(p,1/hz);
    expect(stepDribble(b,p,{dt:1/hz,pressure:0,rng:()=>.5})).toBe("keep");
    const phase=p.stride.phase;
    updatePlayerAnimation(p,1/hz,i/hz,true);
    expect(p.stride.phase).toBe(phase);
    const anchor=p.stride.support;
    if(anchor && anchor.load===1 && p.touchAge>=.025) {
      const a=ankle(anchor.foot);
      worst=Math.max(worst,Math.hypot(a.x-anchor.x,a.z-anchor.z));
      plants++;
    }
    if(p.touchAge===0) {
      const a=ankle(p.stride.contactFoot);
      if(contacts) expect(Math.abs(phase-(p.stride.contactFoot>0?.91:.41))).toBeLessThan(.1);
      far=Math.max(far,Math.hypot(a.x-b.x,a.z-b.z));
      if(anchor && anchor.load>.35) expect(anchor.foot).not.toBe(p.stride.contactFoot);
      contacts++;
    }
  }
  expect(contacts).toBeGreaterThan(4);
  expect(plants).toBeGreaterThan(2);
  expect(worst).toBeLessThan(.025);
  expect(far).toBeLessThan(.32);
});

it.each([1.4,2.6,4.8])("holds a support foot in world space while turning at %i m/s",speed=>{
  const p=kitPlayer(false,"#145544");
  const rig=p.mesh!.userData.rig;
  let samples=0;
  for(let i=0;i<180;i++){
    p.prevFacing=p.facing;
    p.facing+=.008;
    p.vx=speed*Math.sin(p.facing);
    p.vz=speed*Math.cos(p.facing);
    p.x+=p.vx/60;
    p.z+=p.vz/60;
    updatePlayerAnimation(p,1/60,i/60);
    const support=p.stride.support;
    if(support?.load!==1) continue;
    const leg=support.foot>0 ? rig.rightCalf : rig.leftCalf;
    const a=leg.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
    expect(Math.hypot(a.x-support.x,a.z-support.z)).toBeLessThan(.025);
    expect(Math.abs(a.y-.082*p.appearance.heightScale)).toBeLessThan(.015);
    samples++;
  }
  expect(samples).toBeGreaterThan(10);
  p.vx=p.vz=0;
  updatePlayerAnimation(p,1/60,3);
  expect(p.stride.support).toBeUndefined();
});

it("reaches with the free glove while getting up from a save",()=>{
  const keeper=kitPlayer(true,"#ffa900");
  keeper.getUpTimer=.36;
  keeper.getUpDuration=.45;
  keeper.diveDirZ=1;
  const arm=keeper.mesh!.userData.rig.rightArm;
  updatePlayerAnimation(keeper,1/60,1);
  const before=arm.rotation.x;
  keeper.reflexBlock={remaining:.27,side:1,height:.85};
  updatePlayerAnimation(keeper,1/60,1.02);
  expect(arm.rotation.x).toBeLessThan(before-.4);
});

it.each([-1,1])("loads the outside leg and looks into the close turn on side %i",side=>{
  const p=kitPlayer(false,"#125839");
  Object.assign(p,{facing:0,hasBall:true,jockeying:true,closeExit:side,vz:3,
    plant:{x:p.x-side*.14,z:p.z+.04,foot:-side,cut:side,load:1,age:.05,duration:.13,close:true}});
  updatePlayerAnimation(p,1/60,0);
  const rig=p.mesh!.userData.rig;
  expect(rig.bodyRoot.position.y).toBeLessThan(-.08);
  expect(rig.head.rotation.y*side).toBeGreaterThan(.1);
  expect(rig[side>0?"leftArm":"rightArm"].rotation.z*side).toBeLessThan(-.25);
});

it.each([-1,1])("shifts the hips over the braking boot on jockey side %i",side=>{
  const p=kitPlayer(false,"#125839");
  Object.assign(p,{facing:0,jockeying:true,vx:side*1.8,
    plant:{x:p.x+side*.19,z:p.z,foot:side,cut:-side,load:1,age:.05,duration:.15,defensive:true}});
  updatePlayerAnimation(p,1/60,0);
  const rig=p.mesh!.userData.rig;
  expect(rig.bodyRoot.position.x*side).toBeGreaterThan(.03);
  expect(rig.bodyRoot.position.y).toBeLessThan(-.08);
  expect(rig[side>0?"rightCalf":"leftCalf"].rotation.x).toBeGreaterThan(.55);
});

it.each([-1,1])("bends the push-off knee and shifts over the keeper's loaded boot %i",side=>{
  const keeper=kitPlayer(true,"#ffa900");
  keeper.keeperLoad=side;
  keeper.keeperReadTime=.24;
  updatePlayerAnimation(keeper,1/60,0);
  const rig=keeper.mesh!.userData.rig;
  expect(rig.bodyRoot.position.x*side).toBeGreaterThan(.06);
  expect((rig.rightCalf.rotation.x-rig.leftCalf.rotation.x)*side).toBeGreaterThan(.3);
  expect(rig.bodyRoot.position.y).toBeLessThan(-.12);
});

it.each([-1,1])("prepares for a header and drives the free knee on side %i",lead=>{
  const p=kitPlayer(false,"#125839");
  const rig=p.mesh!.userData.rig;
  p.headerLoad=.9;
  updatePlayerAnimation(p,1/60,0);
  expect(rig.bodyRoot.position.y).toBeLessThan(-.045);
  Object.assign(p,{jumpDuration:.5,jumpTimer:.3,headerLoad:0,headerLeap:{lead,spring:1,peak:.4},
    kickSwingRight:lead<0,headerBrace:.6*lead});
  updatePlayerAnimation(p,1/60,.2);
  expect((rig.leftLeg.rotation.x-rig.rightLeg.rotation.x)*lead).toBeGreaterThan(.35);
  expect(rig.torso.rotation.z*lead).toBeLessThan(-.1);
  const miss=rig.head.rotation.x;
  p.headerFollow=.24;
  updatePlayerAnimation(p,1/60,.21);
  expect(rig.head.rotation.x).toBeGreaterThan(miss+.35);
});

describe("aerial boot contact",()=>{
  for(const kind of ["volley","half-volley","overhead"] as const){
    it.each([-1,1])("meets a "+kind+" on the planned side %i without sliding the support foot",side=>{
      const p=kitPlayer(false,"#125839");
      p.x=p.z=p.facing=0;
      const r=p.mesh!.userData.rig;
      const overhead=kind==="overhead";
      const height=overhead?1.62:kind==="volley"?.84:.28;
      const forward=overhead?.22:.52;
      const across=side*(overhead?.23:.36);
      const setup={forward,across,strain:.2,plantX:-side*.18,plantZ:0};
      p.aerialFinish={kind,height,right:side>0,preparation:.25,time:0,recovery:.9,resolved:true,source:"10",setup};
      updatePlayerAnimation(p,1/60,0);
      const foot=(s:number)=>r[s>0?"rightCalf":"leftCalf"].getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
      const boot=foot(side);
      expect(boot.distanceTo(new THREE.Vector3(across,height,forward))).toBeLessThan(.2);
      if(!overhead){
        const support=foot(-side);
        expect(support.x).toBeCloseTo(setup.plantX,2);
        expect(support.y).toBeCloseTo(.082*p.mesh!.scale.y,2);
        p.aerialFinish.time=.04;
        p.z+=.045;
        updatePlayerAnimation(p,1/60,.04);
        expect(foot(-side).distanceTo(support)).toBeLessThan(.015);
      }
    });
  }
});

it.each(["chest","thigh"] as const)("absorbs a %s touch and turns over the chosen shoulder",kind=>{
  for (const side of [-1,1]) {
    const p=kitPlayer(false,"#125839");
    p.hasBall=true;
    const r=p.mesh!.userData.rig;
    p.bodyTouch={kind,right:side>0,height:kind==="chest"?1.34:.93,forward:.32,
      across:.15*side,lead:0,quality:.85,turn:side*.65,timing:1,impact:12,
      elapsed:0,duration:.35,vx:0,vy:-1,vz:1};
    updatePlayerAnimation(p,1/60,0);
    const surface=kind==="chest"?r.torso:r[side>0?"rightLeg":"leftLeg"];
    const angle=surface.rotation.x;
    expect(r.torso.rotation.y*side).toBeGreaterThan(.2);
    p.bodyTouch.elapsed=.1;
    updatePlayerAnimation(p,1/60,.1);
    expect(surface.rotation.x).toBeGreaterThan(angle+.15);
    expect(r.bodyRoot.position.y).toBeLessThan(-.06);
  }
});

it("sets both knees and brings the gloves forward before the shot",()=>{
  const k=kitPlayer(true,"#123456");
  const rig=k.mesh!.userData.rig;
  k.keeperAlert=1;
  updatePlayerAnimation(k,1/60,0);
  const knee=rig.leftCalf.rotation.x, glove=rig.rightFore.rotation.x;
  k.keeperPreparation={attacker:"nine",ready:1};
  updatePlayerAnimation(k,1/60,0);
  expect(rig.leftCalf.rotation.x).toBeGreaterThan(knee+.1);
  expect(rig.rightCalf.rotation.x).toBeGreaterThan(knee+.1);
  expect(rig.rightFore.rotation.x).toBeLessThan(glove-.15);
});

it("widens the keeper's arms and lowers both hips to block a close finish",()=>{
  const k=kitPlayer(true,"#123456");
  const rig=k.mesh!.userData.rig;
  k.keeperAlert=1;
  updatePlayerAnimation(k,1/60,0);
  const height=rig.bodyRoot.position.y,arm=rig.rightArm.rotation.z,leg=rig.leftLeg.rotation.z;
  k.keeperSpread=1;
  updatePlayerAnimation(k,1/60,0);
  expect(rig.bodyRoot.position.y).toBeLessThan(height-.04);
  expect(rig.rightArm.rotation.z).toBeGreaterThan(arm+.35);
  expect(rig.leftLeg.rotation.z).toBeLessThan(leg-.1);
});

describe("Football movement transitions", () => {
  const figure = (attrs: Partial<PlayerAttributes> = {}) => kitPlayer(false, "#123456", .55, attrs);
  const rig = (p: Player) => p.mesh!.userData.rig as import("./PlayerVisual").InternalRig;
  const arms = (p: Player) => [rig(p).leftArm, rig(p).rightArm].map(a => a.quaternion.clone());
  const gap = (a: THREE.Quaternion[], b: THREE.Quaternion[]) => Math.max(...a.map((q,i) => q.angleTo(b[i])));

  it.each([30, 60, 120])("softens the sprint to jockey switch at %i Hz without delaying the legs", hz => {
    const dt = 1 / hz;
    const smooth = figure(), raw = figure();
    for (const p of [smooth,raw]) Object.assign(p, {vz: 7.8, sprinting: true});
    const step = () => {
      updateFootballAnimation(smooth, dt, 0);
      updatePlayerAnimation(raw, dt, 0);
    };
    for (let i=0; i<hz/2; i++) step();
    const before = arms(smooth), baseline = arms(raw);
    for (const p of [smooth,raw]) Object.assign(p, {vz: 0, vx: 2, sprinting: false, jockeying: true});
    step();
    const armsAtSwitch = arms(raw);
    expect(gap(before, arms(smooth))).toBeLessThan(.55 * gap(baseline, armsAtSwitch));
    for (const joint of ["leftLeg","rightLeg","leftCalf","rightCalf"] as const)
      expect(rig(smooth)[joint].quaternion.angleTo(rig(raw)[joint].quaternion)).toBeLessThan(.00001);
    // Measure the whole handover so a snap cannot simply move a few frames later.
    let peak = gap(before, arms(smooth));
    for (let i=0; i<hz/4; i++) {
      const previous = arms(smooth);
      step();
      peak = Math.max(peak, gap(previous, arms(smooth)));
    }
    expect(peak).toBeLessThan(.65 * gap(baseline, armsAtSwitch));
    expect(gap(arms(smooth), arms(raw))).toBeLessThan(.00001);
  });

  it.each([30,60,120])("blends a receive into pass preparation and releases on contact at %i Hz",hz=>{
    const smooth=figure(),raw=figure(),dt=1/hz;
    const step=()=>{
      updateFootballAnimation(smooth,dt,0);
      updatePlayerAnimation(raw,dt,0);
      for(const name of ["leftLeg","rightLeg","leftCalf","rightCalf"] as const)
        expect(rig(smooth)[name].quaternion.angleTo(rig(raw)[name].quaternion)).toBeLessThan(.00001);
      expect(smooth.stride.phase).toBe(raw.stride.phase);
    };
    for(const p of [smooth,raw]) Object.assign(p,{vz:5,hasBall:true,touchTimer:0});
    // Compare a soft reception with an uninterrupted run on the same stride.
    smooth.firstTouchTimer=.1;
    for(let i=0;i<8;i++) step();
    const before=arms(smooth),baseline=arms(raw);
    for(const p of [smooth,raw]) Object.assign(p,{firstTouchTimer:0,passWindUp:.8});
    step();
    expect(gap(before,arms(smooth))).toBeLessThan(gap(baseline,arms(raw)));
    for(const p of [smooth,raw]) {
      p.passWindUp=0;
      p.hasBall=false;
      p.strike(.3,"pass");
    }
    step();
    expect(gap(arms(smooth),arms(raw))).toBeLessThan(.00001);
  });

  it.each([30,60,120])("absorbs forward momentum in the facing frame then settles at %i Hz",hz=>{
    const runner=figure(),control=figure();
    const step=()=>{
      for(const p of [runner,control]) updateFootballAnimation(p,1/hz,0);
      return rig(runner).torso.rotation.x-rig(control).torso.rotation.x;
    };
    for(const p of [runner,control]) p.facing=Math.PI/2;
    step();
    runner.carryX=.9;
    for(let i=0;i<hz/10;i++) step();
    const lean=rig(runner).torso.rotation.x-rig(control).torso.rotation.x;
    expect(lean).toBeCloseTo(.105*.9*(1-Math.exp(-.2/runner.style.settle)),4);
    expect(rig(runner).head.rotation.x).toBeLessThan(rig(control).head.rotation.x);
    runner.carryX=0;
    expect(step()).toBeGreaterThan(0);
    for(let i=0;i<hz;i++) step();
    expect(step()).toBeCloseTo(0,5);
    expect(runner.x).toBe(control.x);
    expect(runner.energy.value).toBe(1);
  });

  it.each([0,5])("preserves measured receiving footwork at %i m/s",vz=>{
    const attrs={control:81,agility:80,dribbling:78,passing:80,strength:80,balance:80,pace:75,composure:80,vision:82};
    const smooth=figure(attrs),raw=figure(attrs);
    for(const p of [smooth,raw]){
      Object.assign(p,{vz,x:0,z:0,facing:0,hasBall:true,firstTouchTimer:.12});
      p.receiveStep={...receivingStep(p,{x:0,z:.34,vx:0,vz:-13},.4,{x:1,z:0}),duration:.15};
    }
    updateFootballAnimation(smooth,1/60,0);
    updatePlayerAnimation(raw,1/60,0);
    for(const name of ["leftLeg","rightLeg","leftCalf","rightCalf"] as const)
      expect(rig(smooth)[name].quaternion.angleTo(rig(raw)[name].quaternion)).toBeLessThan(.00001);
  });

  it("keeps the arms in recovery longer on tired legs without consuming stamina",()=>{
    const release=(energy:number)=>{
      const p=figure();
      p.energy.value=energy;
      Object.assign(p,{pokeTimer:.15,pokeDuration:.3});
      for(let i=0;i<8;i++) updateFootballAnimation(p,1/60,0);
      const start=arms(p);
      p.pokeTimer=0;
      for(let i=0;i<5;i++) updateFootballAnimation(p,1/60,0);
      expect(p.energy.value).toBe(energy);
      return gap(start,arms(p));
    };
    expect(release(.3)).toBeLessThan(release(1));
  });

  it("settles a light, agile player faster than a powerful player after the same tackle", () => {
    const release = (agility: number, strength: number) => {
      const p = figure({agility, acceleration: agility, balance: agility, strength});
      p.pokeTimer = .15;
      p.pokeDuration = .3;
      for(let i=0;i<8;i++) updateFootballAnimation(p,1/60,0);
      const start = arms(p);
      p.pokeTimer = 0;
      for(let i=0;i<5;i++) updateFootballAnimation(p,1/60,0);
      return gap(start,arms(p));
    };
    expect(release(95,58)).toBeGreaterThan(release(58,95));
  });

  it("carries exertion into a stop, recovers and retains accumulated fatigue", () => {
    const p = figure();
    p.vz = 8;
    const advance = (frames: number) => {
      for(let i=0;i<frames;i++) updateFootballAnimation(p,1/60,0);
      return rig(p).torso.rotation.x;
    };
    advance(120);
    p.vz = 0;
    const stop = advance(16), recovered = advance(480);
    expect(stop).toBeGreaterThan(recovered + .02);
    p.energy.value = .35;
    expect(advance(30)).toBeGreaterThan(recovered + .035);
    expect(p.energy.value).toBe(.35);
  });

  it("mirrors the upper-body correction while leaving the planted legs alone", () => {
    const left = figure(), right = figure();
    left.carryX = -.6;
    right.carryX = .6;
    for (const p of [left,right]) {
      p.facing = 0;
      updateFootballAnimation(p,1/60,0);
    }
    expect(rig(left).torso.rotation.z - rig(right).torso.rotation.z).toBeCloseTo(.156,4);
    expect(gap(arms(left),arms(right))).toBeGreaterThan(.1);
    for (const leg of ["leftLeg","rightLeg"] as const)
      expect(rig(left)[leg].quaternion.angleTo(rig(right)[leg].quaternion)).toBeLessThan(.00001);
  });

  it("hands a live shot the full pose even mid-transition and discards momentum on repositioning", () => {
    const smooth = figure(), raw = figure();
    const step = () => {
      updateFootballAnimation(smooth,1/60,0);
      updatePlayerAnimation(raw,1/60,0);
    };
    step();
    for (const p of [smooth,raw]) p.vz = 5;
    step();
    for (const p of [smooth,raw]) {
      p.strike(.36, "shot");
      p.kickTimer = .24;
    }
    step();
    expect(gap(arms(smooth),arms(raw))).toBeLessThan(.00001);
    expect(rig(smooth).rightLeg.quaternion.angleTo(rig(raw).rightLeg.quaternion)).toBeLessThan(.00001);
    for (const p of [smooth,raw]) Object.assign(p,{x:25, kickTimer:0, kickDuration:0, jockeying:true});
    step();
    expect(gap(arms(smooth),arms(raw))).toBeLessThan(.00001);
  });
});

it.each([-1,1])("tracks a rebound on side %i without drifting during the knee plant",side=>{
  const k=kitPlayer(true,"#ffa900");
  Object.assign(k,{getUpTimer:.2,getUpDuration:.4,recoveryLean:side});
  const rig=k.mesh!.userData.rig;
  for(let i=0;i<5;i++) updatePlayerAnimation(k,1/60,i/60);
  expect(rig.head.rotation.y*side*k.attackSign).toBeCloseTo(-.46);
  expect(rig.torso.rotation.z*side*k.attackSign).toBeCloseTo(.21);
});

it("widens the kit and thighs without stretching the head, boots or pitch markers",()=>{
  const figure=(bodyWidth:number)=>{
    const p=kitPlayer(false,"#003322");
    p.appearance.bodyWidth=bodyWidth;
    const {group}=createPlayerVisual(p,{shirt:"#003322",shorts:"#ffffff",socks:"#003322"},false);
    group.updateMatrixWorld(true);
    return (name:string)=>group.getObjectByName(name)!.getWorldScale(new THREE.Vector3()).x;
  };
  const base=figure(1), heavy=figure(1.22);
  for(const name of ["jersey","thigh","shorts","sleeve"]) expect(heavy(name)).toBeGreaterThan(base(name));
  for(const name of ["face","boot","controlMarker"]) expect(heavy(name)).toBeCloseTo(base(name),6);
});

it.each([-1,1])("distinguishes a low stopper from a mobile marker shuffling to side %i",side=>{
  const pose=(strength:number)=>{
    const p=kitPlayer(false,"#112233",.55,{strength,agility:78,reactions:78,balance:75,defending:78});
    Object.assign(p,{jockeying:true,vx:side*2.2,facing:0});
    updatePlayerAnimation(p,1/60,0);
    const rig=p.mesh!.userData.rig;
    expect(p.stridePhase).toBeCloseTo(p.stride.phase*2*Math.PI);
    return {width:rig.rightLeg.rotation.z-rig.leftLeg.rotation.z,
      depth:rig.bodyRoot.position.y, twist:-side*rig.torso.rotation.y};
  };
  const stopper=pose(98),marker=pose(50);
  expect(stopper.width).toBeGreaterThan(marker.width);
  expect(stopper.depth).toBeLessThan(marker.depth);
  expect(marker.twist).toBeGreaterThan(stopper.twist);
});

it("sets a reflex keeper lower and wider than a handling specialist",()=>{
  const pose=(gkHandling:number,gkReflexes:number)=>{
    const k=kitPlayer(true,"#123456",.55,{gkHandling,gkReflexes,gkPositioning:78,gkDiving:78});
    k.keeperAlert=1;
    updatePlayerAnimation(k,1/60,0);
    const r=k.mesh!.userData.rig;
    return {height:r.bodyRoot.position.y,arm:r.rightArm.rotation.z};
  };
  const reflex=pose(65,95),gather=pose(95,65);
  expect(reflex.height).toBeLessThan(gather.height);
  expect(reflex.arm).toBeGreaterThan(gather.arm);
});

it.each([-1,1])("opens the torso and balances with the opposite arm on receiving side %i",side=>{
  const pose=(vision:number,pressure:number)=>{
    const p=kitPlayer(false,"#112233",.55,{control:81,agility:80,dribbling:78,passing:80,
      strength:80,balance:80,pace:75,composure:80,vision});
    Object.assign(p,{x:0,z:0,facing:0,hasBall:true,firstTouchTimer:.12});
    const step=receivingStep(p,{x:0,z:.34,vx:0,vz:-13},pressure,{x:side,z:0});
    p.receiveStep={...step,duration:.15,exit:{x:side,z:0,lead:.5,side}};
    updatePlayerAnimation(p,1/60,0);
    const rig=p.mesh!.userData.rig;
    return {twist:side*rig.torso.rotation.y,arm:side*(side>0?rig.rightArm:rig.leftArm).rotation.z};
  };
  const open=pose(95,0);
  expect(open.twist).toBeGreaterThan(pose(45,0).twist);
  expect(pose(95,.9).arm).toBeGreaterThan(open.arm);
});

describe("Football keeper transitions", () => {
  const keeper = () => kitPlayer(true,"#ffa900");
  const rig = (p: Player) => p.mesh!.userData.rig as import("./PlayerVisual").InternalRig;

  it.each([30,60,120])("carries the landing into the knee plant even during a parry cooldown at %i Hz", hz => {
    const p=keeper(), dt=1/hz;
    startDive(p,1,.6);
    p.diveTimer=dt;
    p.kickTimer=.16;
    updateFootballAnimation(p,dt,0);
    const knee=rig(p).rightCalf.quaternion.clone();
    advanceKeeperPose(p,dt);
    const duration=p.getUpTimer;
    updateFootballAnimation(p,dt,dt);
    expect(rig(p).rightCalf.quaternion.angleTo(knee)).toBeLessThan(.18);
    expect(p.getUpTimer).toBe(duration);
    expect(duration).toBeGreaterThan(.3);
    for(let i=1;i<=hz/5;i++){
      advanceKeeperPose(p,dt);
      updateFootballAnimation(p,dt,(i+1)*dt);
    }
    expect(rig(p).rightCalf.quaternion.angleTo(knee)).toBeGreaterThan(.29);
  });

  it.each([true,false])("draws a secured ball between the gloves during recovery (smother %s)",smothering=>{
    const p=keeper();
    p.hasBall=true;
    p.smothering=smothering;
    p.getUpDuration=.5;
    p.getUpTimer=.25;
    p.diveDirZ=1;
    const parent=new THREE.Group();
    parent.position.set(2,1,3);
    parent.add(p.mesh!);
    updateFootballAnimation(p,1/60,0);
    const ball=new THREE.Vector3(0,.65,.32);
    poseKeeperCatch(p,ball,.11);
    const hands=[rig(p).leftFore,rig(p).rightFore].map(fore=>
      parent.worldToLocal(fore.getObjectByName("glove")!.getWorldPosition(new THREE.Vector3())));
    expect(ball.distanceTo(hands[0].lerp(hands[1],.5))).toBeLessThan(.001);
    p.hasBall=false;
    ball.set(0,0,0);
    poseKeeperCatch(p,ball,.11);
    expect(ball.length()).toBe(0);
  });

  it("keeps a caught ball tucked through recovery and standing",()=>{
    const p=keeper();
    startDive(p,-1,.6);
    p.hasBall=true;
    p.diveTimer=.35;
    for(let i=0;i<80;i++){
      advanceKeeperPose(p,1/60);
      updateFootballAnimation(p,1/60,i/60);
      if(i>=20) expect(rig(p).leftFore.rotation.x).toBeLessThan(-1.6);
    }
    expect(p.getUpTimer).toBe(0);
  });

  it.each([-1,1])("lets a rebound reach and knee launch interrupt the blend on side %i",side=>{
    const p=keeper(), raw=keeper();
    for(const k of [p,raw]){
      startDive(k,-side,.6);
      k.diveTimer=.01;
      const render=k===p ? updateFootballAnimation : updatePlayerAnimation;
      render(k,1/60,0);
      advanceKeeperPose(k,1/60);
      render(k,1/60,1/60);
      k.reflexBlock={side,remaining:.18,height:1.2};
      render(k,1/60,2/60);
    }
    const glove=side>0 ? "rightArm" : "leftArm";
    expect(rig(p)[glove].quaternion.angleTo(rig(raw)[glove].quaternion)).toBeLessThan(.00001);
    for(const k of [p,raw]){
      k.getUpTimer=0;
      k.reflexBlock=undefined;
      startDive(k,side,.45);
      k.kneeLaunch={roll:.35,crouch:.18};
      advanceKeeperPose(k,.04);
      (k===p ? updateFootballAnimation : updatePlayerAnimation)(k,.04,.09);
    }
    expect(rig(p)[glove].quaternion.angleTo(rig(raw)[glove].quaternion)).toBeLessThan(.00001);
    expect(rig(p).bodyRoot.position.y).toBeCloseTo(rig(raw).bodyRoot.position.y);
  });

  it("settles faster with balance and energy and discards momentum after a reset",()=>{
    function brake(side:number,skill:number,energy:number,reset=false) {
      const p=kitPlayer(true,"#ffa900",.55,{balance:skill,agility:skill});
      p.energy.value=energy;
      p.keeperAlert=1;
      p.facing=p.prevFacing=0;
      p.vx=side*3;
      updateFootballAnimation(p,1/60,0);
      p.vx=0;
      if(reset) p.x+=10;
      for(let i=1;i<=6;i++) updateFootballAnimation(p,1/60,i/60);
      return rig(p).torso.rotation.z;
    }
    expect(brake(1,90,1)).toBeLessThan(0);
    expect(brake(-1,90,1)).toBeCloseTo(-brake(1,90,1));
    expect(brake(1,90,1)).toBeGreaterThan(brake(1,40,.35));
    expect(brake(1,40,.35,true)).toBeCloseTo(0);
  });
});

it("braces with the near forearm and leaves the planted feet alone",()=>{
  const p=kitPlayer(false,"#006144",.55,{strength:80,balance:85,vision:75,composure:80});
  const rival=kitPlayer(false,"#fff111",.55,{strength:75,balance:70,defending:75,composure:80});
  Object.assign(p,{x:44,z:0,facing:0,prevFacing:0});
  Object.assign(rival,{side:"away",x:44.76,z:0,facing:0});
  const rig=p.mesh!.userData.rig;
  const ball=new Ball();
  updateFootballAnimation(p,1/60,0);
  const foot=rig.rightLeg.rotation.x;
  for(let i=1;i<=30;i++){
    updateBoxDuels([p,rival],ball,1/60,true);
    updateFootballAnimation(p,1/60,i/60);
  }
  expect(rig.rightFore.rotation.x).toBeLessThan(rig.leftFore.rotation.x-.35);
  expect(rig.rightLeg.rotation.x).toBeCloseTo(foot,1);
  expect(p.x).toBe(44);
});

it("balances into either side of a spill without shifting the planted leg",()=>{
  function pose(side:number) {
    const p=kitPlayer(false,"#006144",.55,{balance:85,composure:80});
    const rig=p.mesh!.userData.rig;
    updateFootballAnimation(p,1/60,0);
    const foot=rig.rightLeg.rotation.x;
    p.spillStep={load:1,side};
    for(let i=1;i<=15;i++) updateFootballAnimation(p,1/60,i/60);
    expect(rig.rightLeg.rotation.x).toBeCloseTo(foot,1);
    return rig.torso.rotation.z;
  }
  expect(pose(-1)-pose(1)).toBeGreaterThan(.2);
});

it("keeps the 155% ring and meter size when switching off the marker in Wide",()=>{
  const p=kitPlayer(false,"#123456"), mesh=p.mesh!;
  mesh.scale.set(1.1,.92,1.1);
  for (const visible of [true,false,true]) {
    setPortraitDecal(p,visible,.85,"under",1.55,0,true);
    poseGroundMarkers(mesh,new THREE.Vector3(0,100,0));
    expect(mesh.getObjectByName("portraitDecal")?.visible).toBe(visible);
    expect(mesh.userData.groundMarkers.scale.x*mesh.scale.x).toBeCloseTo(1.55);
  }
});

it.each([-1,1])("braces the arm facing pressure on side %i as the touch goes away",side=>{
  const pose=(marker:number)=>{
    const p=kitPlayer(false,"#112233",.55,{control:81,agility:80,dribbling:78,passing:80,
      strength:80,balance:80,pace:75,composure:80,vision:80});
    Object.assign(p,{x:0,z:0,facing:0,hasBall:true,firstTouchTimer:.12});
    const step=receivingStep(p,{x:0,z:.34,vx:0,vz:-13},.8,{x:-side,z:0},undefined,marker);
    p.receiveStep={...step,duration:.15,exit:{x:-side,z:0,lead:.5,side:-side}};
    updatePlayerAnimation(p,1/60,0);
    const rig=p.mesh!.userData.rig;
    return side*(side>0?rig.rightArm:rig.leftArm).rotation.z;
  };
  expect(pose(side)).toBeGreaterThan(pose(0)+.05);
});

it.each([-1,1])("braces, kneels and rises after a foul, then gestures on side %i",side=>{
  const p=kitPlayer(false,"#225577");
  const rig=p.mesh!.userData.rig;
  const pose=(kind:"fall"|"appeal"|"check",age:number)=>{
    p.foulReaction={kind,age,side};
    updatePlayerAnimation(p,.18,age);
  };
  pose("fall",.47);
  expect(rig.bodyRoot.position.y).toBeLessThan(-.54);
  expect(rig.torso.rotation.x).toBeGreaterThan(1);
  pose("fall",.94);
  expect(side*(rig.rightLeg.rotation.x-rig.leftLeg.rotation.x)).toBeGreaterThan(.8);
  pose("fall",1.41);
  expect(rig.bodyRoot.position.y).toBeGreaterThan(-.09);
  pose("appeal",.54);
  const arm=side>0 ? rig.rightArm : rig.leftArm;
  const raised=side*arm.rotation.z;
  expect(raised).toBeGreaterThan(1.65);
  pose("appeal",.85);
  expect(side*arm.rotation.z).toBeLessThan(raised-.3);
  pose("check",.37);
  expect(rig.torso.rotation.x).toBeGreaterThan(.3);
});

it.each([1.4,4.8,7.8])("holds an off-ball boot between simulation ticks at %i m/s",speed=>{
  const p=kitPlayer(false,"#115544");
  const rig=p.mesh!.userData.rig;
  let samples=0;
  for(let i=0;i<120;i++){
    p.facing=0;
    p.z+=speed/60;
    p.vz=speed;
    updateFootballAnimation(p,1/60,i/60);
    const anchor=p.stride.support;
    if(anchor?.load!==1 || Math.abs(anchor.z-p.z)>.12) continue;
    const ankle=(anchor.foot>0 ? rig.rightCalf : rig.leftCalf).getObjectByName("ankle");
    for(const alpha of [.5,.75,1]){
      p.mesh!.position.z=p.z-(1-alpha)*speed/60;
      renderSupport(p,rig);
      const pos=ankle.getWorldPosition(new THREE.Vector3());
      expect(Math.hypot(pos.x-anchor.x,pos.z-anchor.z)).toBeLessThan(.025);
      expect(Math.abs(pos.y-.082*p.appearance.heightScale)).toBeLessThan(.015);
    }
    samples++;
  }
  expect(samples).toBeGreaterThan(8);
});

it("shows a missed penalty with raised arms and a bowed head, distinct from a wide shot",()=>{
  const pose=(kind:"wide"|"saved"|"ignored"|"penalty",age:number)=>{
    const p=kitPlayer(false,"#225577");
    p.shotReaction={kind,age,side:1};
    updatePlayerAnimation(p,.1,age);
    const r=p.mesh!.userData.rig;
    return {arm:r.rightArm.rotation.z,head:r.head.rotation.x};
  };
  expect(pose("penalty",1.2).head).toBeGreaterThan(pose("penalty",.4).head+.5);
  expect(pose("penalty",.5).arm).toBeGreaterThan(pose("ignored",.5).arm);
  expect(pose("ignored",.5).arm).toBeGreaterThan(pose("saved",.5).arm);
  expect(pose("wide",.5).head).toBeGreaterThan(pose("saved",.5).head);
});

it.each([-1,1] as const)("advances, beckons or bounces in bounds facing %i",async dir=>{
  const {advanceCarry,carryBall}=await import("./KeeperCarry");
  const {HALF_LENGTH,PENALTY_AREA_LENGTH,BALL_RADIUS}=await import("../constants");
  for(const sequence of [1,2,3]){
    const p=kitPlayer(true,"#225577");
    Object.assign(p,{attackSign:dir,x:dir*(3-HALF_LENGTH),z:2,hasBall:true});
    const b={x:0,y:0,z:0};
    let low=2,raised=0;
    for(let i=0;i<240;i++){
      advanceCarry(p,1/60,4-i/60,sequence);
      carryBall(p,b,BALL_RADIUS);
      updatePlayerAnimation(p,1/60,i/60);
      const rig=p.mesh!.userData.rig;
      raised=Math.max(raised,-rig.leftArm.rotation.x,-rig.rightArm.rotation.x);
      low=Math.min(low,b.y);
      expect(b.x*dir+HALF_LENGTH+BALL_RADIUS).toBeLessThan(PENALTY_AREA_LENGTH);
    }
    expect(p.x*dir+HALF_LENGTH).toBeCloseTo(PENALTY_AREA_LENGTH-1.2,1);
    expect(b.y).toBeCloseTo(1.08);
    if(sequence===1) expect(raised).toBeGreaterThan(1.6);
    if(sequence===2) expect(low).toBeLessThan(.18);
    else expect(low).toBeCloseTo(1.08);
  }
});

it("cups both ears, reaches above the head and returns upright from a bow",()=>{
  const p=kitPlayer(false,"#126532");
  const r=p.mesh!.userData.rig;
  p.celebrating=true;
  const pose=(kind:Player["celebrationKind"],seconds=1)=>{
    p.celebrationKind=kind;
    for(let j=1;j<=60*seconds;j++){
      p.celebrationPoseTime=j/60;
      updatePlayerAnimation(p,1/60,j/60);
    }
    p.mesh!.updateMatrixWorld(true);
    return [r.leftFore,r.rightFore].map(f=>r.head.worldToLocal(f.getObjectByName("hand").getWorldPosition(new THREE.Vector3())));
  };
  const hands=pose("ears");
  hands.forEach((hand,i)=>expect(hand.distanceTo(new THREE.Vector3(i ? .145 : -.145,.073,0))).toBeLessThan(.06));
  for(const hand of pose("sky")) expect(hand.y).toBeGreaterThan(.2);
  expect(r.leftArm.rotation.y).toBe(0);
  pose("bow");
  expect(r.torso.rotation.x).toBeGreaterThan(.85);
  pose("bow",2.5);
  expect(r.torso.rotation.x).toBeLessThan(.08);
});

it.each([30,60,120])("keeps both hands high and moving during the run to the scorer at %i Hz",hz=>{
  const p=kitPlayer(false,"#126532");
  const r=p.mesh!.userData.rig;
  Object.assign(p,{celebrating:true,celebrationKind:"cheer",vx:6});
  const heights:number[]=[], stride:number[]=[];
  for(let i=0;i<2*hz;i++){
    updatePlayerAnimation(p,1/hz,i/hz);
    const hand=(fore:THREE.Group)=>fore.getObjectByName("hand")!.getWorldPosition(new THREE.Vector3()).y;
    const shoulder=r.leftArm.getWorldPosition(new THREE.Vector3()).y;
    expect(Math.min(hand(r.leftFore),hand(r.rightFore))).toBeGreaterThan(shoulder+.13);
    heights.push(hand(r.rightFore));
    stride.push(r.leftLeg.rotation.x);
  }
  expect(Math.max(...heights)-Math.min(...heights)).toBeGreaterThan(.12);
  expect(Math.max(...stride)-Math.min(...stride)).toBeGreaterThan(.5);
});

describe("Stage 4 ground contact",()=>{
  it.each([30,60,120])("interpolates curved runs without accumulating foot corrections at %i Hz",hz=>{
    const p=kitPlayer(false,"#115544");
    const mesh=p.mesh!, rig=mesh.userData.rig;
    const boot=(side:number)=> (side>0 ? rig.rightCalf : rig.leftCalf)
      .getObjectByName("ankle").getWorldPosition(new THREE.Vector3()) as THREE.Vector3;
    let partial=0,loaded=0;
    for(let i=0;i<3*hz;i++){
      const speed=Math.min(8,.5+i*6/hz,.5+(3*hz-i)*6/hz);
      const last=p.stride.support,load=last?.load;
      p.prevFacing=p.facing;
      p.facing+=1.35/hz;
      p.vx=speed*Math.sin(p.facing);
      p.vz=speed*Math.cos(p.facing);
      p.x+=p.vx/hz;
      p.z+=p.vz/hz;
      updateFootballAnimation(p,1/hz,i/hz);
      const anchor=p.stride.support;
      if(!anchor || anchor!==last) continue;
      const display=(t:number)=>{
        mesh.position.set(p.x-(1-t)*p.vx/hz,0,p.z-(1-t)*p.vz/hz);
        mesh.rotation.y=p.prevFacing+t*1.35/hz;
        renderSupport(p,rig,t);
        return boot(anchor.foot);
      };
      const mid=display(.5);
      const end=display(1);
      expect(display(.5).distanceTo(mid)).toBeLessThan(1e-7);
      if(load===1 && anchor.load===1){
        expect(Math.hypot(mid.x-anchor.x,mid.z-anchor.z)).toBeLessThan(.015);
        expect(Math.abs(mid.y-.082*mesh.scale.y)).toBeLessThan(.01);
        loaded++;
      } else {
        expect(mid.distanceTo(end)).toBeLessThan(.14);
        partial++;
      }
    }
    expect(loaded).toBeGreaterThan(4);
    expect(partial).toBeGreaterThan(4);
  });

  it("compresses the knees under braking and settles without lifting either boot",()=>{
    const p=kitPlayer(false,"#115544");
    const rig=p.mesh!.userData.rig;
    const pose=(load:number)=>{
      p.brakeLoad=load;
      updateFootballAnimation(p,1/60,0);
      for(const calf of [rig.leftCalf,rig.rightCalf]){
        const pos=calf.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
        expect(pos.y).toBeCloseTo(.082*p.mesh!.scale.y,3);
      }
      return rig.rightCalf.rotation.x;
    };
    expect(pose(.85)).toBeGreaterThan(pose(0)+.1);
  });
});

describe("challenge and recovery poses",()=>{
  it("absorbs chest contact on both players and settles after separation",async()=>{
    const {separatePlayers,settleContact}=await import("./PlayerMovement");
    const attrs={balance:75,strength:75,pace:75,defending:70};
    const a=kitPlayer(false,"#112233",.55,attrs),b=kitPlayer(false,"#ff4455",.55,attrs);
    Object.assign(a,{x:0,z:0,vz:4,facing:0,prevFacing:0});
    Object.assign(b,{x:0,z:.35,vz:-4,facing:Math.PI,prevFacing:Math.PI,side:"away"});
    separatePlayers([a,b],true);
    for(const p of [a,b]){
      expect(p.contactPitch).toBeGreaterThan(.15);
      expect(Math.abs(p.contactLean)).toBeLessThan(.001);
      updateFootballAnimation(p,1/60,0);
      const rig=p.mesh!.userData.rig;
      const pitch=rig.torso.rotation.x;
      for(let i=0;i<40;i++) settleContact(p,1/60);
      updateFootballAnimation(p,1/60,1);
      expect(rig.torso.rotation.x).toBeGreaterThan(pitch+.12);
    }
  });

  it.each([-1,1])("anchors the opposite boot during a standing tackle and slide recovery on side %i",side=>{
    for(const slide of [false,true]){
      const p=kitPlayer(false,"#112233");
      Object.assign(p,{facing:0,prevFacing:0,slideFoot:side,kickSwingRight:side>0,
        slideDuration:slide?.45:0,slideRecoverMax:.6,pokeDuration:.3,pokeForward:.85});
      const rig=p.mesh!.userData.rig;
      const support=side>0?rig.leftCalf:rig.rightCalf;
      const sample=(i:number)=>{
        if(slide) p.slideRecoverTimer=.6*(.34-.03*i);
        else p.pokeTimer=.3*(.86-.05*i);
        p.z=.008*i;
        updatePlayerAnimation(p,1/60,i/60);
        return support.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
      };
      const start=sample(0);
      expect(start.y).toBeCloseTo(.082*p.mesh!.scale.y,3);
      expect(sample(3).distanceTo(start)).toBeLessThan(.005);
      p.mesh!.position.z-=.012;
      for(const alpha of [.5,.7,.5]){
        renderSupport(p,rig,alpha);
        const pos=support.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
        expect(pos.distanceTo(start)).toBeLessThan(.005);
      }
    }
  });

  it("keeps an early interception continuous into recovery",()=>{
    const p=kitPlayer(false,"#112233");
    Object.assign(p,{sliding:true,slideTimer:.45,slideDuration:.5});
    const r=p.mesh!.userData.rig;
    for(let i=0;i<10;i++) updatePlayerAnimation(p,1/60,0);
    const y=r.bodyRoot.position.y;
    Object.assign(p,{sliding:false,slideExitPhase:.1,slideTimer:0,slideRecoverMax:.42,slideRecoverTimer:.42});
    updatePlayerAnimation(p,1/60,.1);
    expect(Math.abs(r.bodyRoot.position.y-y)).toBeLessThan(.015);
  });

  it("distinguishes glancing flicks, clearances, nods and driven headers at the same elevation",()=>{
    const pose=(headerKind:string)=>{
      const p=kitPlayer(false,"#112233");
      Object.assign(p,{headerKind,jumpDuration:.5,jumpTimer:.3,headerFollow:.24,headerTurn:.7});
      updatePlayerAnimation(p,1/60,0);
      const r=p.mesh!.userData.rig;
      return {pitch:r.torso.rotation.x,turn:r.head.rotation.y,y:p.mesh!.position.y};
    };
    const flick=pose("flick"),clear=pose("clear"),nod=pose("nod"),shot=pose("goal");
    expect(flick.pitch).toBeLessThan(clear.pitch);
    expect(clear.pitch).toBeLessThan(nod.pitch);
    expect(nod.pitch).toBeLessThan(shot.pitch);
    expect(flick.turn).toBeGreaterThan(shot.turn);
    expect(flick.y).toBeCloseTo(shot.y);
  });

  it.each([-1,1])("lands on the supporting side after a contested leap with lead %i",lead=>{
    const p=kitPlayer(false,"#112233");
    const r=p.mesh!.userData.rig;
    p.landing={lead,strain:.75,duration:.2};
    p.jumpRecovery=.14;
    updatePlayerAnimation(p,1/60,0);
    expect(r.bodyRoot.position.x*lead).toBeLessThan(-.025);
    expect(r.bodyRoot.position.y).toBeLessThan(-.1);
    for(const calf of [r.leftCalf,r.rightCalf]){
      const pos=calf.getObjectByName("ankle").getWorldPosition(new THREE.Vector3());
      expect(pos.y).toBeCloseTo(.082*p.mesh!.scale.y,3);
    }
    p.jumpRecovery=.01;
    updatePlayerAnimation(p,1/60,.13);
    expect(r.bodyRoot.position.y).toBeGreaterThan(-.025);
  });
});
