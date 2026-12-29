import * as THREE from "three";
import type { Player } from "./Player";
import type { Ball } from "../ball/Ball";

/** Soft occlusion under the boots and ball, including low graphics presets.
 * One draw call, with positions taken from the interpolated render frame. */
export class ContactShadows {
  private stamp = new THREE.Object3D();
  private sole = new THREE.Vector3();
  private worldToPitch = new THREE.Matrix4();
  private localBoot = new THREE.Matrix4();
  private texture: THREE.DataTexture;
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
      new THREE.MeshBasicMaterial({map:this.texture,color:0x031414,transparent:true,opacity:.48,depthWrite:false}),31*3+1);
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
      const low = p.sliding || p.keeperGrounded;
      const fade = Math.max(.5,1-y*.68);
      m.position.set(x,.045,z);
      m.rotation.y = p.mesh.rotation.y;
      m.scale.set((p.keeperGrounded ? 2 : 1.28)*fade,1,(low ? 1.6 : .94)*fade);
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
        m.scale.set(.29*contact,1,.51*contact);
        m.updateMatrix();
        this.mesh.setMatrixAt(i++,m.matrix);
      }
    }
    const {x,y,z} = ball.mesh.position;
    const diameter = Math.max(.22,.53-.08*y);
    m.position.set(x,.047,z);
    m.scale.set(diameter,1,diameter);
    m.updateMatrix();
    this.mesh.setMatrixAt(i++,m.matrix);
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
