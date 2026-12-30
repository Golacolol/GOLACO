import * as THREE from "three";
import type { Player } from "./Player";
import { BALL_RADIUS } from "../constants";
import type { Ball } from "../ball/Ball";

/** Soft occlusion under the boots and ball, including low graphics presets.
 * One draw call, with positions taken from the interpolated render frame. */
export class ContactShadows {
  private stamp = new THREE.Object3D();
  private sole = new THREE.Vector3();
  private worldToPitch = new THREE.Matrix4();
  private localBoot = new THREE.Matrix4();
  private texture: THREE.DataTexture;
  // RGBA vertex colours advance once per instance. This keeps the body,
  // soles and ball in one transparent draw even at different heights.
  private shade = new THREE.InstancedBufferAttribute(new Float32Array(94*4).fill(1),4);
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;

  constructor() {
    const size = 32;
    const pixels = new Uint8Array(size*size*4);
    for (let i=0;i<size*size;i++) {
      const x = (i%size+.5)/16-1, y = (Math.floor(i/size)+.5)/16-1;
      pixels.set([255,255,255,Math.round(255*Math.max(0,1-x*x-y*y)**2)],4*i);
    }
    this.texture = new THREE.DataTexture(pixels,size,size);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({map:this.texture,color:0x031414,transparent:true,vertexColors:true,opacity:.48,depthWrite:false}),31*3+1);
    this.mesh.geometry.setAttribute("color",this.shade.setUsage(THREE.DynamicDrawUsage));
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  update(players:Player[], ball:Ball) {
    const m = this.stamp;
    // SOCCER scales the whole small-sided pitch to fit the stadium.
    // Instances inherit that transform, so work in the shadow mesh's space.
    this.mesh.updateWorldMatrix(true,false);
    this.worldToPitch.copy(this.mesh.matrixWorld).invert();
    let i = 0;
    for (const p of players) {
      if (!p.mesh || !p.mesh.visible || p.sentOff || i+3 >= this.mesh.instanceMatrix.count) continue;
      const {x,y,z} = p.mesh.position;
      const low = p.sliding || p.keeperGrounded || p.prone;
      const lift = THREE.MathUtils.smoothstep(y,.045,.62);
      const scale = p.mesh.scale.y;
      this.shade.setW(i,(low ? .99 : .81)*(1-.68*lift));
      m.position.set(x,.045,z);
      m.rotation.y = p.mesh.rotation.y;
      m.scale.set((p.keeperGrounded ? 2 : 1.28)*scale,1,(low ? 1.6 : .94)*scale);
      m.updateMatrix();
      this.mesh.setMatrixAt(i++,m.matrix);

      // The sole sits 8 cm below and 6.7 cm in front of the ankle.
      // Use the rendered pose so the mark travels with the planted foot
      // through turns and tackles. Custom bodies retain the broad shadow.
      const boots: THREE.Object3D[] | undefined = p.mesh.userData.bootPivots;
      if (!boots || !p.mesh.userData.rig?.bodyRoot.visible) continue;
      for (const boot of boots) {
        if (!boot) continue;
        boot.updateWorldMatrix(true,false);
        this.localBoot.multiplyMatrices(this.worldToPitch,boot.matrixWorld);
        const sole = this.sole.set(0,-.08,.067).applyMatrix4(this.localBoot);
        const contact = THREE.MathUtils.clamp(1 - Math.max(0,sole.y-.025)/.19,0,1);
        if (contact <= 0) continue;
        const axis = this.localBoot.elements;
        m.position.set(sole.x,.046,sole.z);
        m.rotation.y = Math.atan2(axis[8],axis[10]);
        this.shade.setW(i,contact);
        m.scale.set(.29*scale,1,.51*scale);
        m.updateMatrix();
        this.mesh.setMatrixAt(i++,m.matrix);
      }
    }
    const {x,y,z} = ball.mesh.position;
    // The displayed centre includes the cosmetic size offset. A large
    // grounded ball must cast the same dense shadow as a small one.
    const height=Math.max(0,y-BALL_RADIUS*(1+(ball.visualScale??1))*.5);
    const diameter=.53+.14*THREE.MathUtils.smoothstep(height,0,3);
    this.shade.setW(i,1-.79*THREE.MathUtils.smoothstep(height,0,4));
    m.position.set(x,.047,z);
    m.scale.set(diameter,1,diameter);
    m.updateMatrix();
    this.mesh.setMatrixAt(i++,m.matrix);
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shade.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
