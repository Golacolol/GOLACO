import * as THREE from "three";
import type { TeamRecord } from "../../data/schema";
import { teamBadgeAsset } from "../../ui/Portrait";

/** Opening broadcast graphics, independent of the turf and the stadium lighting. */
export class OpeningCrests {
  readonly group = new THREE.Group();
  private geometry = new THREE.PlaneGeometry(15, 15);
  private materials: THREE.MeshBasicMaterial[] = [];
  private elapsed = 0;

  constructor(home: TeamRecord, away: TeamRecord, homeGoalX: number) {
    this.group.name = "Opening club crests";
    this.add(home, homeGoalX * .44);
    this.add(away, -homeGoalX * .44);
  }

  private add(team: TeamRecord, x: number): void {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = team.primaryColor;
    ctx.beginPath();
    ctx.arc(256,256,220,0,2*Math.PI);
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = team.secondaryColor || "#fff";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = "bold 120px sans-serif";
    ctx.fillStyle = team.secondaryColor || "#fff";
    ctx.fillText(team.abbreviation,256,297,365);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({
      map, transparent: true, opacity: .88, depthWrite: false, toneMapped: false,
    });
    this.materials.push(material);
    const crest = new THREE.Mesh(this.geometry,material);
    crest.name = team.id;
    crest.rotation.x = -Math.PI/2;
    crest.position.set(x,.04,0);
    this.group.add(crest);

    const url = teamBadgeAsset(team);
    if (!url) return;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!this.materials.length || !image.width || !image.height) return;
      const scale = 500 / Math.max(image.width,image.height);
      const w = image.width * scale, h = image.height * scale;
      ctx.clearRect(0,0,512,512);
      ctx.drawImage(image,(512-w)/2,(512-h)/2,w,h);
      map.needsUpdate = true;
    };
    image.src = url;
  }

  fade(dt: number): boolean {
    this.elapsed += dt;
    const opacity = .88 * (1 - THREE.MathUtils.smoothstep(this.elapsed,0,1.25));
    for (const material of this.materials) material.opacity = opacity;
    return opacity === 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const material of this.materials) {
      material.map?.dispose();
      material.dispose();
    }
    this.materials.length = 0;
    this.geometry.dispose();
  }
}
