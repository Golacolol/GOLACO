/**
 * Match-day kit comparison using the live player rig and fabric textures.
 */
import { applyStudioFigure } from "./StudioFootballer";
import * as THREE from "three";
import type { SquadPlayer } from "../core/Database";
import type { TeamKit } from "../data/schema";
import { createPlayerVisual, updatePlayerAnimation } from "../football/players/PlayerVisual";
import { applyPhysicalToAppearance } from "../football/players/PlayerStats";
import { Player } from "../football/players/Player";

type Entry = {selected?:boolean; sp: SquadPlayer; kit: TeamKit; side:"home"|"away"};
export class KitPanelPreview {
  constructor(private readonly inspectPose?: (player:Player)=>void) {}

  private entries: Entry[] = [];
  private studio = true;
  private closeUp = false;

  editing = false;
  private draftShirt = new Map<string,THREE.CanvasTexture>();

  private releaseDraft() {
    this.draftShirt.forEach(texture => texture.dispose());
    this.draftShirt.clear();
    this.kitKey = "";
    this.editing = false;
  }

  beginEdit(host: HTMLElement) {
    const {studio,closeUp,mode,spin,target} = this;
    this.editing = true;
    this.studio = true;
    this.closeUp = false;
    this.mode = "front";
    this.spin = this.target = 0;
    this.mount(host);
    return () => {
      this.releaseDraft();
      Object.assign(this,{studio,closeUp,mode,spin,target});
    };
  }

  toggle(option: string) {
    if (option === "studio") {
      this.studio = !this.studio;
      this.showPlayers(this.entries);
    } else if (option === "detail") {
      this.closeUp = !this.closeUp;
      this.resize();
    }
    this.syncControls();
  }

  private syncControls() {
    this.host?.parentElement?.querySelectorAll<HTMLElement>("[data-preview]").forEach(btn=>{
      btn.setAttribute("aria-pressed", String(btn.dataset.preview==="studio" ? this.studio : this.closeUp));
    });
    this.host?.classList.toggle("close-up",this.closeUp);
  }

  private host: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private models: Player[] = [];
  private target = 0;
  private mode = "front";
  private elapsed = 0;
  private spin = 0;
  private ro: ResizeObserver | null = null;
  private kitKey = "";

  get active(): boolean {
    return !!this.renderer;
  }

  /** Attach to `.kit-preview-host` (creates canvas if needed). */
  mount(host: HTMLElement): void {
    if (this.host===host && this.renderer) return;
    this.host = host;
    this.syncControls();
    const canvas = this.renderer?.domElement ?? document.createElement("canvas");
    canvas.className = "kit-preview-canvas";
    canvas.setAttribute("aria-hidden", "true");
    host.replaceChildren(canvas);
    if (this.renderer) {
      this.ro?.disconnect();
      this.ro?.observe(host);
      this.resize();
      this.angle(this.mode);
      return;
    }
    let lastX = 0;
    canvas.onpointerdown = e => {
      canvas.setPointerCapture(e.pointerId);
      lastX = e.clientX;
      this.angle("drag");
    };
    canvas.onpointermove = e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      this.spin += (e.clientX-lastX)*.018;
      this.target = this.spin;
      lastX = e.clientX;
    };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    this.camera.position.set(0, 1.15, 4.2);
    this.camera.lookAt(0, .96, 0);

    const hemi = new THREE.HemisphereLight(0xe8f0ff, 0xada497, 1.7);
    const key = new THREE.DirectionalLight(0xfff7eb, 2.1);
    key.position.set(2.2, 4.5, 3.2);
    const fill = new THREE.DirectionalLight(0xb6d6ff, 2.35);
    fill.position.set(-2.5, 1.8, -1.5);
    this.scene.add(hemi, key, fill);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  angle(mode: string) {
    this.mode = mode;
    const delta = (mode==="back" ? Math.PI : mode==="side" ? Math.PI/2 : 0)-this.spin;
    this.target = mode==="drag" ? this.spin : this.spin+Math.atan2(Math.sin(delta),Math.cos(delta));
    this.host?.parentElement?.querySelectorAll<HTMLElement>("[data-angle]").forEach(btn=>
      btn.setAttribute("aria-pressed", String(btn.dataset.angle===mode)));
  }

  showPlayers(entries: Entry[]) {
    this.entries = entries;
    if (!this.scene || !this.renderer) return;
    const key = JSON.stringify(entries.map(({sp,kit,side,selected})=>[selected,
      this.editing,this.studio,sp.player.id,kit,side,sp.shirtNumber,sp.membership?.shirtPrint,sp.player.appearance,sp.player.heightCm,sp.player.weightKg,
      sp.player.name,sp.player.displayName,sp.player.primaryPosition,
    ]));
    if (key===this.kitKey) return;
    this.clearModels();
    this.kitKey = key;
    for (const {sp,kit,side} of entries) {
      const appearance = applyPhysicalToAppearance({...sp.player.appearance}, sp.player.heightCm, sp.player.weightKg);
      const p = new Player({
        id: sp.player.id,
        name: sp.player.name,
        displayName: sp.player.displayName,
        shirtNumber: sp.shirtNumber,
        shirtPrint: sp.membership?.shirtPrint,
        position: sp.player.primaryPosition,
        slot: sp.player.primaryPosition,
        side,
        preferredFoot: sp.player.preferredFoot,
        weightKg: sp.player.weightKg,
        attrs: sp.attrs,
        overall: sp.overall,
        appearance,
      });
      const vis = createPlayerVisual(p, kit, p.isGK, this.editing ? this.draftShirt : undefined);
      if (this.studio) applyStudioFigure(vis,p.displayName || p.name,kit,true,p.shirtPrint);
      p.mesh = vis.group;
      this.models.push(p);
      this.scene.add(vis.group);
    }
    this.resize();
    this.tick(0);
  }

  tick(dt: number): void {
    if (!this.models.length || !this.renderer) return;
    this.elapsed += dt;
    if (this.mode==="spin") this.spin += dt*.75;
    else this.spin += (this.target-this.spin)*(1-Math.exp(-dt*12));
    for (const p of this.models) {
      p.facing = this.spin;
      updatePlayerAnimation(p,dt,this.elapsed);
      this.inspectPose?.(p);
    }
    this.renderFrame();
  }

  private clearModels() {
    for (const p of this.models) {
      if (!p.mesh) continue;
      this.scene?.remove(p.mesh);
      // Geometry and shirt maps are shared with the match renderer.
      const materials = new Set<THREE.Material>();
      p.mesh.traverse(obj=>{
        if (obj instanceof THREE.Mesh && obj.name==="studioSurname") obj.material.map.dispose();
        if (obj instanceof THREE.SkinnedMesh && !p.mesh?.userData.useSkinned) obj.skeleton.dispose();
        if (obj instanceof THREE.Mesh) {
          for (const m of [obj.material].flat()) materials.add(m);
        }
      });
      materials.forEach(m=>m.dispose());
    }
    this.models = [];
  }

  dispose(): void {
    this.releaseDraft();
    this.ro?.disconnect();
    this.ro = null;
    this.entries = [];
    this.studio = true;
    this.closeUp = false;
    this.clearModels();
    this.spin = this.target = 0;
    this.mode = "front";
    this.kitKey = "";
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    if (this.host) {
      this.host.replaceChildren();
      this.host = null;
    }
  }

  private resize(): void {
    if (!this.host || !this.renderer || !this.camera) return;
    const w = Math.max(2, this.host.clientWidth);
    const h = Math.max(2, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const pair = this.models.length===2 && !this.closeUp;
    const selected = Math.max(0,this.entries.findIndex(e=>e.selected));
    const scale = this.models[selected]?.mesh?.scale.y ?? 1;
    const height = this.closeUp ? scale*Math.max(.91,.78/this.camera.aspect)
      : Math.max(this.inspectPose ? 2.68 : 2.32, (pair ? 2.18 : this.inspectPose ? 2.35 : 1.08)/this.camera.aspect);
    const focus = this.closeUp ? 1.38*scale : .96;
    this.camera.position.y = this.closeUp ? focus : 1.15;
    this.camera.position.z = height/(2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2)));
    this.camera.lookAt(0,focus,0);
    this.models.forEach((p,i)=>{
      p.x = pair ? (i===0 ? -1 : 1)*height*this.camera!.aspect*.25 : 0;
      if (p.mesh) {
        p.mesh.visible = !this.closeUp || i===selected;
        p.mesh.position.x = p.x;
      }
    });
    this.camera.updateProjectionMatrix();
    this.renderFrame();
  }

  private renderFrame(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.renderer.render(this.scene, this.camera);
  }
}
