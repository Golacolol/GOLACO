import * as THREE from "three";
import { FootballState as State, type FootballState } from "../FootballState";
import type { Match } from "../Match";

const FPS = 20;

/** A rolling set of local poses. Playback never rewinds simulation or emits events. */
export class GoalReplay {
  private nodes: THREE.Object3D[] = [];
  private frames: Float32Array[] = [];
  private capacity = 0;
  private next = 0;
  private elapsed = 0;
  private roots: THREE.Object3D[] = [];
  private live = new Float64Array();
  private turn = new THREE.Quaternion();

  get seconds() { return Math.max(0, this.frames.length - 1) / FPS; }

  record(roots: THREE.Object3D[], dt: number, force = false) {
    this.elapsed += dt;
    if (this.elapsed < 1/FPS && !force) return;
    this.elapsed %= 1/FPS;
    if (roots.length !== this.roots.length || roots.some((o,i) => o !== this.roots[i])) {
      this.roots = roots;
      this.nodes = [];
      for (const root of roots) root.traverse(node => {
        if (node === root || node instanceof THREE.Group || node instanceof THREE.Bone || node.children.length)
          this.nodes.push(node);
      });
      this.frames = [];
      this.next = 0;
      this.live = new Float64Array(this.nodes.length * 7);
      // Bound mobile memory even when more complex skeletons are loaded.
      this.capacity = Math.min(6*FPS+1, Math.floor(16*1024*1024 / (this.live.length*4)));
    }
    if (this.capacity < 2) return;
    const frame = this.frames[this.next] ??= new Float32Array(this.live.length);
    this.write(frame);
    this.next = (this.next+1) % this.capacity;
  }

  private write(out: Float32Array | Float64Array) {
    this.nodes.forEach((o,i) => {
      o.position.toArray(out,i*7);
      o.quaternion.toArray(out,i*7+3);
    });
  }

  /** Only change transforms for the duration of the draw, including on a failed draw. */
  draw(seconds: number, render: () => void) {
    if (!this.frames.length) return;
    const index = THREE.MathUtils.clamp(seconds*FPS,0,this.frames.length-1);
    const start = this.frames.length === this.capacity ? this.next : 0;
    const a = this.frames[(start+Math.floor(index))%this.frames.length];
    const b = this.frames[(start+Math.ceil(index))%this.frames.length];
    const t = index-Math.floor(index);
    this.write(this.live);
    try {
      this.nodes.forEach((o,i) => {
        const k = i*7;
        o.position.set(a[k]+(b[k]-a[k])*t,a[k+1]+(b[k+1]-a[k+1])*t,a[k+2]+(b[k+2]-a[k+2])*t);
        o.quaternion.fromArray(a,k+3).slerp(this.turn.fromArray(b,k+3),t);
      });
      render();
    } finally {
      this.nodes.forEach((o,i) => {
        o.position.fromArray(this.live,i*7);
        o.quaternion.fromArray(this.live,i*7+3);
      });
    }
  }
}

export class MatchPresentation {
  private replay?: GoalReplay;
  private camera = new THREE.PerspectiveCamera(43,1,.1,400);
  private elapsed = 0;
  private duration = 0;
  private clipStart = 0;
  private skip = false;
  private broadcastRig?: Match["camera"];
  readonly overlay = document.createElement("button");
  get active() { return this.duration > 0; }

  constructor(parent: HTMLElement) {
    this.overlay.className = "match-film";
    this.overlay.hidden = true;
    this.overlay.type = "button";
    this.overlay.onclick = () => { this.skip = true; };
    parent.appendChild(this.overlay);
  }

  reset() {
    this.broadcastRig = undefined;
    this.duration = this.elapsed = 0;
    this.skip = false;
    this.overlay.hidden = true;
    this.replay = undefined;
  }

  private show(label: string, detail: string, seconds: number) {
    this.elapsed = 0;
    this.duration = seconds;
    this.overlay.hidden = false;
    const title = document.createElement("strong"), info = document.createElement("span");
    title.textContent = label;
    info.textContent = detail;
    this.overlay.replaceChildren(title,info);
    this.overlay.setAttribute("aria-label",label + " · " + detail + " · Skip");
  }

  kickoff(m: Match) {
    this.reset();
    if (m.broadcastEnabled) this.show(m.stadium.record.name,
      [m.home.record.name, m.homeScore + " – " + m.awayScore, m.away.record.name].join("   "), 2.6);
  }

  afterUpdate(m: Match, previous: FootballState, dt: number) {
    if (m.state === State.KICK_OFF && previous !== State.KICK_OFF) {
      this.kickoff(m);
      return;
    }
    if (m.broadcastEnabled && previous !== m.state && (m.state === State.HALF_TIME || m.state === State.FULL_TIME)) {
      this.reset();
      this.show(m.state === State.HALF_TIME ? "Half time" : "Full time",
        [m.home.record.name, m.homeScore + " – " + m.awayScore, m.away.record.name].join("   "), 2.4);
      return;
    }
    const goal = m.state === State.GOAL_CELEBRATION && previous !== m.state;
    const setPiece = m.state === State.FREE_KICK || m.state === State.PENALTY || m.state === State.CORNER;
    if (!m.replaysEnabled || (!goal && !setPiece && m.state !== State.PLAYING && m.state !== State.AUTOPLAY)) {
      this.replay = undefined;
      return;
    }
    this.replay ??= new GoalReplay();
    const roots = [m.ball.mesh as THREE.Object3D];
    for (const p of [...m.allPlayers(), ...m.officials.players()]) if (p.mesh) roots.push(p.mesh);
    this.replay.record(roots, dt, goal);
    if (goal && this.replay.seconds >= .45) {
      this.clipStart = Math.max(0,this.replay.seconds-4.5);
      this.show("Goal replay",m.lastGoal?.scorerName ?? "",(this.replay.seconds-this.clipStart)/.8+.28);
    }
  }

  tick(dt: number, skip: boolean) {
    this.elapsed += dt;
    if (skip || this.skip || this.elapsed >= this.duration) {
      this.broadcastRig?.resumeFromBroadcast(this.camera);
      this.reset();
    }
  }

  draw(m: Match, render: (camera: THREE.PerspectiveCamera) => void) {
    const cam = this.camera;
    if (this.replay) cam.fov = 43;
    cam.aspect = m.camera.camera.aspect;
    cam.updateProjectionMatrix();
    const hidden: THREE.Object3D[] = m.presentationMarkers().filter(o => o.visible);
    for (const p of m.allPlayers()) {
      const markers = p.mesh?.userData.groundMarkers;
      if (markers?.visible) hidden.push(markers);
      const portrait = p.mesh?.children.find(o => o.name === "portraitDecal");
      if (portrait?.visible) hidden.push(portrait);
    }
    for (const o of hidden) o.visible = false;
    try {
      if (this.replay) {
        this.replay.draw(this.clipStart+this.elapsed*.8, () => {
          const b = m.ball.mesh.position;
          const end = Math.tanh(b.x/10);
          cam.position.set(b.x*.72, 12, 29+b.z*.5);
          cam.lookAt(b.x*.9+end*2,1,b.z*.86);
          m.refreshShadows();
          render(cam);
        });
      } else {
        const progress = this.elapsed/this.duration;
        // Ease out of the frozen match frame and hand the last displayed
        // pose back to the rig, even when the broadcast is skipped.
        this.broadcastRig = m.camera;
        const from = m.camera.camera;
        const mix = progress * progress * (3 - 2 * progress);
        cam.position.set(-12, 32, 54);
        cam.lookAt(0,0,0);
        cam.position.lerp(from.position, 1 - mix);
        cam.quaternion.slerp(from.quaternion, 1 - mix);
        cam.fov = from.fov + (44 - from.fov) * mix;
        cam.updateProjectionMatrix();
        render(cam);
      }
    } finally {
      if (this.replay) m.refreshShadows();
      for (const o of hidden) o.visible = true;
    }
  }
}
