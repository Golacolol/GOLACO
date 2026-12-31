import * as THREE from "three";
import { lerp } from "../../core/math";
import type { Ball } from "../ball/Ball";
import type { Player } from "../players/Player";
import { FootballState } from "../FootballState";
import { isRestartState } from "../Restarts";
import { predictLanding } from "../ball/StuckBall";
import { DEFAULT_CAMERA_ZOOM, PITCH_LENGTH, PITCH_WIDTH } from "../constants";

export type ViewMode = "CLOSE" | "MEDIUM" | "WIDE" | "PLAYER" | "BIRD" | "BIRD_FAR";
export type TrackMode = "BALL" | "PLAYER" | "DYNAMIC";

const VIEW: Record<ViewMode, { y: number; z: number; fov: number }> = {
  CLOSE: { y: 17, z: 26, fov: 52 },
  MEDIUM: { y: 24, z: 40, fov: 44 },
  WIDE: { y: 34, z: 52, fov: 38 },
  PLAYER: { y: 1.72, z: 0.28, fov: 70 },
  BIRD: { y: 46, z: 0, fov: 48 },
  BIRD_FAR: { y: 118, z: 0, fov: 42 },
};

/** Player view sits after the two bird's-eye framings in the cycle. */
export const VIEW_ORDER: ViewMode[] = ["WIDE", "CLOSE", "MEDIUM", "BIRD", "BIRD_FAR", "PLAYER"];
export const TRACK_ORDER: TrackMode[] = ["BALL", "PLAYER", "DYNAMIC"];

/** Sideline views that support +/- zoom (the first three broadcast framings). */
export const ZOOMABLE_VIEWS: ViewMode[] = ["CLOSE", "MEDIUM", "WIDE"];

const BIRD_UP = new THREE.Vector3(0, 0, -1);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const KICKOFF_GLIDE = 2.4;
const WHISTLE_GLIDE = 3;
const PLAYER_DIVE_SECONDS = 1.28;
const ease = (t:number) => t*t*t*(10+t*(6*t-15));

export function isBirdView(mode: ViewMode): boolean {
  return mode === "BIRD" || mode === "BIRD_FAR";
}

export function isPlayerView(mode: ViewMode): boolean {
  return mode === "PLAYER";
}

export function supportsViewZoom(mode: ViewMode): boolean {
  return ZOOMABLE_VIEWS.includes(mode) || mode === "BIRD";
}

export function viewLabel(mode: ViewMode): string {
  if (mode === "BIRD") return "BIRD'S EYE";
  if (mode === "BIRD_FAR") return "BIRD'S EYE FAR";
  if (mode === "PLAYER") return "PLAYER";
  return mode;
}

export function trackLabel(mode: TrackMode): string {
  if (mode === "BALL") return "BALL";
  if (mode === "PLAYER") return "PLAYER";
  return "DYNAMIC";
}

export function nextView(current: ViewMode): ViewMode {
  const i = VIEW_ORDER.indexOf(current);
  return VIEW_ORDER[(i < 0 ? 0 : i + 1) % VIEW_ORDER.length];
}

export function nextTrack(current: TrackMode): TrackMode {
  return TRACK_ORDER[(TRACK_ORDER.indexOf(current) + 1) % TRACK_ORDER.length];
}

export function overheadHeight(coverX: number, coverZ: number, fovDeg: number, aspect: number): number {
  const halfV = Math.tan((fovDeg * Math.PI) / 360);
  const halfH = halfV * Math.max(0.55, aspect);
  return Math.max(coverZ / (2 * halfV), coverX / (2 * halfH));
}

export interface CameraFocus {
  x: number;
  z: number;
  hasBall?: boolean;
  facing?: number;
}

export interface CameraTarget {
  targetX: number;
  targetY: number;
  targetZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

export function computeCameraTarget(
  viewMode: ViewMode,
  trackMode: TrackMode,
  ball: { x: number; z: number; vx?: number },
  focus: CameraFocus | null,
  state: FootballState,
  extras?: {
    landing?: { x: number; z: number } | null;
    aerial?: { x: number; z: number } | null;
    aspect?: number;
    birdZoom?: number;
    viewZoom?: number;
    manualCelebration?: boolean;
  },
): CameraTarget {
  const framing = VIEW[viewMode] ?? VIEW.WIDE;
  const aspect = extras?.aspect ?? 16 / 9;

  // The ball stays in the net. Track the celebration leader vertically
  // without changing the selected view, tracking preference or stored zoom.
  if (isBirdView(viewMode) && state === FootballState.GOAL_CELEBRATION && focus) {
    const zoom = viewMode === "BIRD" ? clampBirdZoom(extras?.birdZoom ?? 1) : .78;
    const y = overheadHeight(48 / zoom, 32 / zoom, framing.fov, aspect);
    return {targetX: focus.x, targetY: y, targetZ: focus.z, lookX: focus.x, lookY: 0, lookZ: focus.z};
  }
  if (viewMode === "BIRD_FAR") {
    const y = overheadHeight(PITCH_LENGTH + 10, PITCH_WIDTH + 10, framing.fov, aspect);
    return { targetX: 0, targetY: y, targetZ: 0, lookX: 0, lookY: 0, lookZ: 0 };
  }
  if (viewMode === "BIRD") {
    const zoom = clampBirdZoom(extras?.birdZoom ?? 1);
    const coverX = 48 / zoom;
    const coverZ = 32 / zoom;
    const y = overheadHeight(coverX, coverZ, framing.fov, aspect);
    return {
      targetX: ball.x,
      targetY: y,
      targetZ: ball.z,
      lookX: ball.x,
      lookY: 0,
      lookZ: ball.z,
    };
  }

  if (viewMode === "PLAYER" && focus) {
    return playerHeadTarget(framing, trackMode, ball, focus);
  }

  const zoom = ZOOMABLE_VIEWS.includes(viewMode) ? clampViewZoom(extras?.viewZoom ?? 1) : 1;
  const ballX = extras?.landing?.x ?? extras?.aerial?.x ?? ball.x + (ball.vx ?? 0) * 0.28;
  const px = focus?.x ?? ball.x;
  const pz = focus?.z ?? ball.z;

  let lookX = ball.x;
  let lookZ = ball.z;
  if (trackMode === "PLAYER" && focus) {
    const pull = Math.min(1, Math.hypot(focus.x - ball.x, focus.z - ball.z) / 28) * 0.28;
    lookX = px * (1 - pull) + ball.x * pull;
    lookZ = pz * (1 - pull) + ball.z * pull;
  } else if (trackMode === "DYNAMIC") {
    const w = focus?.hasBall ? 0.55 : 0.32;
    lookX = px * w + ball.x * (1 - w);
    lookZ = pz * w + ball.z * (1 - w);
  }

  let targetX = lookX;
  let targetY = framing.y / zoom;
  let targetZ = lookZ + framing.z / zoom;
  let lookY = 0.85;
  if (viewMode === "CLOSE" && focus) {
    targetX = trackMode === "BALL" ? ballX : px * 0.72 + ballX * 0.28;
    lookX = trackMode === "BALL" ? ball.x : lookX;
  }
  if (state === FootballState.GOAL_CELEBRATION && focus) {
    // Keep the stick axes stable when the scorer reverses direction.
    if (extras?.manualCelebration) {
      return {targetX: focus.x, targetY: 9, targetZ: focus.z + 13,
        lookX: focus.x, lookY: 1, lookZ: focus.z};
    }
    const fx = Math.sin(focus.facing ?? Math.PI / 2);
    const fz = Math.cos(focus.facing ?? Math.PI / 2);
    targetX = focus.x - fx * 9;
    targetY = 8.2;
    targetZ = focus.z - fz * 9;
    lookX = focus.x + fx * 3.5;
    lookZ = focus.z + fz * 3.5;
    lookY = 1.05;
  }
  return { targetX, targetY, targetZ, lookX, lookY, lookZ };
}

/** Eye-level forward look — pitch stays level even when tracking the ball horizontally. */
export function playerHeadTarget(
  framing: { y: number; z: number },
  trackMode: TrackMode,
  ball: { x: number; z: number },
  focus: CameraFocus,
): CameraTarget {
  const eyeY = framing.y;
  const fx = Math.sin(focus.facing ?? Math.PI / 2);
  const fz = Math.cos(focus.facing ?? Math.PI / 2);
  const targetX = focus.x - fx * framing.z;
  const targetY = eyeY;
  const targetZ = focus.z - fz * framing.z;

  let dirX = fx;
  let dirZ = fz;
  if (trackMode === "BALL" || trackMode === "DYNAMIC") {
    const bx = ball.x - focus.x;
    const bz = ball.z - focus.z;
    const len = Math.hypot(bx, bz);
    if (len > 0.35) {
      const mix = trackMode === "BALL" ? 0.9 : 0.4;
      dirX = fx * (1 - mix) + (bx / len) * mix;
      dirZ = fz * (1 - mix) + (bz / len) * mix;
      const n = Math.hypot(dirX, dirZ) || 1;
      dirX /= n;
      dirZ /= n;
    }
  }

  const lookDist = 14;
  return {
    targetX,
    targetY,
    targetZ,
    lookX: focus.x + dirX * lookDist,
    lookY: eyeY,
    lookZ: focus.z + dirZ * lookDist,
  };
}

export class MatchCamera {
  readonly camera: THREE.PerspectiveCamera;
  viewMode: ViewMode = "WIDE";
  trackMode: TrackMode = "DYNAMIC";
  mode: "BROADCAST" | "TACTICAL" | "CLOSE" = "BROADCAST";
  /** Closer bird's-eye only: 1 = default framing; higher = zoomed in. */
  birdZoom = 1;
  /** Sideline CLOSE/MEDIUM/WIDE zoom: 1 = original framing; higher = closer. */
  viewZoom = DEFAULT_CAMERA_ZOOM;
  private look = new THREE.Vector3();
  private ballRay = new THREE.Vector3();
  private groundRay = new THREE.Vector3();
  private inverseView = new THREE.Quaternion();
  private pos = new THREE.Vector3(0, VIEW.WIDE.y / DEFAULT_CAMERA_ZOOM, VIEW.WIDE.z / DEFAULT_CAMERA_ZOOM);
  // Tracking runs independently of the pose shown during a view change.
  private previous = new THREE.PerspectiveCamera();
  private current = new THREE.PerspectiveCamera();
  private source = new THREE.PerspectiveCamera();
  private transitionTime = 0;
  private transitionDuration = 0;
  private atWhistle = false;
  private seedView = false;
  private playerFocus: Player | null = null;
  private playerYaw = 0;
  private handoverFrom = new THREE.Vector3();
  private handoverTime = 0;
  private handoverDuration = 0;
  private softBallX = 0;
  private softBallZ = 0;
  private softBallVx = 0;
  private softFocusX = 0;
  private softFocusZ = 0;
  private softReady = false;
  private broadcastPace = 0;
  private wideLeadX = 0;
  private wideLeadZ = 0;
  private aerialLatch = false;
  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 420);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.capture(this.current, this.camera);
    this.snapshot();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private capture(to: THREE.PerspectiveCamera, from: THREE.PerspectiveCamera): void {
    to.position.copy(from.position);
    to.quaternion.copy(from.quaternion);
    to.up.copy(from.up);
    to.fov = from.fov;
  }

  setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.beginTransition(mode);
  }

  private beginTransition(mode: ViewMode, seconds?: number): void {
    // Start at the displayed frame, even halfway through a previous switch.
    this.capture(this.source, this.camera);
    this.capture(this.current, this.source);
    this.snapshot();
    this.transitionTime = 0;
    this.transitionDuration = seconds ?? (mode === "PLAYER" ? PLAYER_DIVE_SECONDS
      : this.viewMode === "PLAYER" || isBirdView(mode) !== isBirdView(this.viewMode) ? 1.12 : .78);
    this.softReady = false;
    this.wideLeadX = this.wideLeadZ = 0;
    this.playerFocus=null;
    this.handoverDuration=0;
    this.seedView = true;
    this.viewMode = mode;
  }

  adjustBirdZoom(delta: number): void {
    this.birdZoom = clampBirdZoom(this.birdZoom + delta);
  }

  adjustViewZoom(delta: number): void {
    this.viewZoom = clampViewZoom(this.viewZoom + delta);
  }

  /** Apply a shared zoom factor to both sideline and bird framings (settings). */
  setCameraZoom(zoom: number): void {
    const z = clampCameraZoom(zoom);
    this.viewZoom = clampViewZoom(z);
    this.birdZoom = clampBirdZoom(z);
  }

  getCameraZoom(): number {
    if (this.viewMode === "BIRD") return this.birdZoom;
    if (ZOOMABLE_VIEWS.includes(this.viewMode)) return this.viewZoom;
    return this.viewZoom;
  }

  /** Apply +/- zoom for the active zoomable view. */
  adjustZoom(delta: number): void {
    if (this.viewMode === "BIRD") this.adjustBirdZoom(delta);
    else if (ZOOMABLE_VIEWS.includes(this.viewMode)) this.adjustViewZoom(delta);
  }

  private behindTaker = false;

  get overhead() {
    return !this.behindTaker && isBirdView(this.viewMode);
  }

  update(
    dt: number,
    ball: Ball,
    focus: Player | null,
    state: FootballState,
    extras?: { carrier?: Player | null; landing?: { x: number; z: number } | null; freeKickTaker?: Player | null; manualCelebration?: boolean },
  ): void {
    const taker = state === FootballState.FREE_KICK && extras?.freeKickTaker;
    const whistle = state === FootballState.HALF_TIME || state === FootballState.FULL_TIME;
    if (whistle !== this.atWhistle) {
      this.atWhistle = whistle;
      this.behindTaker = !!taker;
      this.beginTransition(this.viewMode, whistle ? WHISTLE_GLIDE : KICKOFF_GLIDE);
    } else if (!!taker !== this.behindTaker) {
      this.behindTaker = !!taker;
      this.beginTransition(this.viewMode);
    }
    if (whistle) {
      // Hold a centred overview while players walk off, independent of the
      // last ball position. Keep an overhead camera overhead.
      const bird = isBirdView(this.viewMode);
      const wide = computeCameraTarget(bird ? "BIRD_FAR" : "WIDE", "BALL",
        { x: 0, z: 0 }, null, FootballState.KICK_OFF,
        { aspect: this.camera.aspect, viewZoom: Math.min(1, this.viewZoom) });
      this.camera.position.set(wide.targetX, wide.targetY, wide.targetZ);
      this.camera.up.copy(bird ? BIRD_UP : WORLD_UP);
      this.camera.lookAt(wide.lookX, wide.lookY, wide.lookZ);
    } else if (taker) {
      const dx = taker.oppGoalX() - ball.x;
      const distance = Math.hypot(dx, ball.z) || 1;
      const x = dx / distance, z = -ball.z / distance;
      const back = this.camera.aspect < 1 ? 9 : 7;
      this.camera.up.set(0,1,0);
      this.camera.position.set(ball.x - x*back - z*1.1, 3.1, ball.z - z*back + x*1.1);
      this.camera.lookAt(ball.x + 6*x, 1, ball.z + 6*z);
    } else {
      this.track(dt, ball, focus, state, extras);
    }
    const playing = state === FootballState.PLAYING || state === FootballState.AUTOPLAY;
    const tightWide = this.viewMode === "WIDE" && this.viewZoom > DEFAULT_CAMERA_ZOOM &&
      this.trackMode !== "PLAYER" && !taker && (playing || isRestartState(state));
    if (tightWide) {
      // Pan with the play on the grass. Chasing the apex of a clearance
      // along the pitch can push the entire aerial contest off the bottom.
      this.keepBallInFrame(ball, Math.min(ball.y, 1));
    } else if (!taker && supportsViewZoom(this.viewMode) && (playing || state === FootballState.GOAL_KICK)) {
      this.keepBallInFrame(ball);
    }
    this.seedView = false;
    const targetFov = whistle ? VIEW[isBirdView(this.viewMode) ? "BIRD_FAR" : "WIDE"].fov
      : taker ? 50 : VIEW[this.viewMode].fov;
    if (this.transitionDuration > 0) {
      this.transitionTime += dt;
      const t = Math.min(1, this.transitionTime / this.transitionDuration);
      const mix = ease(t);
      this.camera.position.lerp(this.source.position, 1 - mix);
      this.camera.quaternion.slerp(this.source.quaternion, 1 - mix);
      this.camera.up.lerp(this.source.up, 1 - mix).normalize();
      this.camera.fov = lerp(this.source.fov, targetFov, mix);
      if (t === 1) this.transitionDuration = 0;
    } else {
      this.camera.fov = lerp(this.current.fov, targetFov, 1 - Math.exp(-3 * dt));
    }
    if (tightWide) this.frameWideAction(ball);
    this.camera.updateProjectionMatrix();
    this.capture(this.current, this.camera);
  }

  /** Check the blended lens, including the return from a set piece.
   * In camera space the ball and the grass below it each allow a range
   * of camera offsets. Use the smallest correction that satisfies both.
   * Only pull back if the span cannot fit at the current depth. */
  private frameWideAction(ball: Ball): void {
    const c = this.camera;
    const inv = this.inverseView.copy(c.quaternion).invert();
    const high = this.ballRay.set(ball.x, ball.y, ball.z).sub(c.position).applyQuaternion(inv);
    const low = this.groundRay.set(ball.x, 0, ball.z).sub(c.position).applyQuaternion(inv);
    const tan = Math.tan(THREE.MathUtils.degToRad(c.fov) / 2);
    const top = .74 * tan, bottom = .51 * tan;
    // At high zoom on a phone, a percentage margin can be less than a
    // single stride. Reserve space for the next touch on either side so
    // a deflection doesn't flip the camera lead in one frame.
    const halfWidth = Math.max(.01, -low.z * tan * c.aspect);
    const side = tan * c.aspect * THREE.MathUtils.clamp(1 - 3.6 / halfWidth, .32, .74);
    // A blend from another view can tilt the screen axes relative to the pitch.
    const minX = Math.max(high.x + side * high.z, low.x + side * low.z);
    const maxX = Math.min(high.x - side * high.z, low.x - side * low.z);
    const minY = Math.max(high.y + top * high.z, low.y + top * low.z);
    const maxY = Math.min(high.y - bottom * high.z, low.y - bottom * low.z);
    const back = Math.max(0, (minY - maxY) / (top + bottom), (minX - maxX) / (2 * side));
    const dy = THREE.MathUtils.clamp(0, minY - top * back, maxY + bottom * back);
    const dx = THREE.MathUtils.clamp(0, minX - side * back, maxX + side * back);
    // Leave the tracking target and user zoom untouched as the ball drops.
    if (dx || dy || back) c.position.add(high.set(dx, dy, back).applyQuaternion(c.quaternion));
  }

  /** Move the rig parallel to the grass only when the real ball crosses a safe
   * screen edge. Reserve extra room at the bottom for the radar and controls. */
  private keepBallInFrame(ball: Ball, height = ball.y): void {
    const camera = this.camera;
    const ray = this.ballRay.set(ball.x,height,ball.z).sub(camera.position)
      .applyQuaternion(this.inverseView.copy(camera.quaternion).invert());
    const tan = Math.tan(THREE.MathUtils.degToRad(Math.min(camera.fov,VIEW[this.viewMode].fov)) / 2);
    const depth = Math.max(.01,-ray.z);
    const x = ray.x / (depth*tan*camera.aspect), y = ray.y / (depth*tan);
    const safeX = THREE.MathUtils.clamp(x,-.79,.79);
    const safeY = THREE.MathUtils.clamp(y,-.55,.79);
    if (safeX === x && safeY === y) return;
    // Intersect the safe edge ray with the horizontal plane through the ball.
    ray.set(safeX*tan*camera.aspect,safeY*tan,-1).applyQuaternion(camera.quaternion);
    if (ray.y >= -.05 || height >= camera.position.y) return;
    const distance = (height-camera.position.y)/ray.y;
    const dx = ball.x-camera.position.x-ray.x*distance;
    const dz = ball.z-camera.position.z-ray.z*distance;
    this.pos.x += dx;
    this.pos.z += dz;
    this.look.x += dx;
    this.look.z += dz;
    camera.position.copy(this.pos);
  }

  private track(dt: number, ball: Ball, focus: Player | null, state: FootballState,
    extras?: { carrier?: Player | null; landing?: { x: number; z: number } | null; manualCelebration?: boolean }): void {
    const bird = isBirdView(this.viewMode);
    const playerView = isPlayerView(this.viewMode);
    const aerialLive = ball.y > (this.aerialLatch ? 0.9 : 1.25);
    const aerial = aerialLive ? predictLanding(ball) : null;
    this.aerialLatch = !!(aerial && aerial.t > 0.12);

    const focusIn = this.smoothFocus(dt, ball, focus, bird || playerView);
    const framed = computeCameraTarget(this.viewMode, this.trackMode, focusIn.ball, focusIn.focus, state, {
      manualCelebration: extras?.manualCelebration,
      landing: bird ? extras?.landing : extras?.landing ?? null,
      aerial: bird ? aerial : aerial && aerial.t > 0.2 ? aerial : null,
      aspect: this.camera.aspect,
      birdZoom: this.birdZoom,
      viewZoom: this.viewZoom,
    });

    if (this.seedView) {
      this.pos.set(framed.targetX, framed.targetY, framed.targetZ);
      this.look.set(framed.lookX, framed.lookY, framed.lookZ);
    }
    if (bird) {
      const snap = this.viewMode === "BIRD_FAR" ? 4.2 : 5.5;
      this.pos.x = lerp(this.pos.x, framed.targetX, Math.min(1, dt * snap));
      this.pos.y = lerp(this.pos.y, framed.targetY, Math.min(1, dt * 3.4));
      this.pos.z = lerp(this.pos.z, framed.targetZ, Math.min(1, dt * snap));
      this.camera.position.copy(this.pos);
      this.look.set(this.pos.x, 0, this.pos.z);
      this.camera.up.copy(BIRD_UP);
      this.camera.lookAt(this.look);
      return;
    }

    if (playerView && focus) {
      const yaw=Math.atan2(framed.lookX-framed.targetX,framed.lookZ-framed.targetZ);
      if (!this.playerFocus) {
        this.playerYaw=yaw;
        this.pos.set(framed.targetX,framed.targetY,framed.targetZ);
      } else if (this.playerFocus!==focus) {
        this.handoverFrom.copy(this.pos);
        const gap=Math.hypot(framed.targetX-this.pos.x,framed.targetZ-this.pos.z);
        this.handoverTime=0;
        this.handoverDuration=Math.min(1.35,.32+gap*.021);
      }
      this.playerFocus=focus;
      if (this.handoverDuration>0) {
        this.handoverTime+=dt;
        const t=Math.min(1,this.handoverTime/this.handoverDuration);
        this.pos.set(framed.targetX,framed.targetY,framed.targetZ).lerp(this.handoverFrom,1-ease(t));
        if (t===1) this.handoverDuration=0;
      } else {
        const follow=1-Math.exp(-dt*10);
        this.pos.x=lerp(this.pos.x,framed.targetX,follow);
        this.pos.z=lerp(this.pos.z,framed.targetZ,follow);
      }
      // Smooth heading separately from travel. Opposite headings otherwise
      // interpolate through a zero-length look vector and flip the lens.
      const delta=Math.atan2(Math.sin(yaw-this.playerYaw),Math.cos(yaw-this.playerYaw));
      const turn=delta*(1-Math.exp(-dt*6));
      this.playerYaw+=Math.max(-4.5*dt,Math.min(4.5*dt,turn));
      this.look.set(this.pos.x+14*Math.sin(this.playerYaw),this.pos.y,this.pos.z+14*Math.cos(this.playerYaw));
      this.camera.position.copy(this.pos);
      this.camera.up.copy(WORLD_UP);
      this.camera.lookAt(this.look);
      return;
    }

    // Side / broadcast views: damp both rig and look so stride/track noise cannot yaw the lens.
    const airFollow = !!(aerial && aerial.t > 0.5);
    const tracking = state === FootballState.PLAYING || state === FootballState.AUTOPLAY;
    const speed = tracking ? Math.min(1, Math.hypot(ball.vx, ball.vz) / 21) : 0;
    this.broadcastPace += (speed - this.broadcastPace) * (1 - Math.exp(-dt * (speed > this.broadcastPace ? 6 : 2)));
    const pace = this.broadcastPace;
    const wide = tracking && this.viewMode === "WIDE" && this.trackMode !== "PLAYER";
    if (!wide) this.wideLeadX = this.wideLeadZ = 0;
    if (wide) {
      const carrier = extras?.carrier;
      const vx = carrier?.vx ?? ball.vx, vz = carrier?.vz ?? ball.vz;
      const clamp = THREE.MathUtils.clamp;
      const box = THREE.MathUtils.smoothstep(Math.abs(ball.x), 20, 46);
      const end = Math.sign(ball.x);
      const remaining = Math.max(0, PITCH_LENGTH / 2 - Math.abs(ball.x));
      // Lead a sustained run from the carrier's stride. During a switch
      // follow the flight, limiting the lead to the receiving point.
      const landing = carrier ? null : extras?.landing ?? aerial;
      const ahead = (v:number, gap?:number) => {
        const limit = gap === undefined ? 9 : clamp(Math.sign(v)*gap*.55,0,9);
        return clamp(v*(carrier ? .83 : .55),-limit,limit);
      };
      const x = ahead(vx, landing ? landing.x-ball.x : undefined);
      const z = ahead(vz, landing ? landing.z-ball.z : undefined);
      const follow = 1-Math.exp(-dt*7);
      this.wideLeadX += (x-this.wideLeadX)*follow;
      this.wideLeadZ += (z-this.wideLeadZ)*follow;
      // A distant selected player must not pull the keeper out of frame.
      const bias = .45*(1-box);
      const lateral = box*(ball.z < 0 ? .46 : .32);
      const centreX = this.softBallX + (framed.lookX-this.softBallX)*bias;
      const centreZ = this.softBallZ + (framed.lookZ-this.softBallZ)*bias;
      const pan = end*box*remaining*.42;
      framed.lookX = framed.targetX = centreX + pan + this.wideLeadX*(1-.65*box);
      // Ease off near the touchlines so the roof does not displace the
      // playing surface. Allow more travel at tighter user zooms.
      const zoom = clampViewZoom(this.viewZoom);
      const side = centreZ*(1-lateral) + this.wideLeadZ*(1-.45*box);
      const travel = (side > 0 ? 12 : 16) * zoom / DEFAULT_CAMERA_ZOOM;
      framed.lookZ = travel * Math.tanh(side / travel);
      const widen = 1 + pace*(airFollow ? .14 : .065) + box*.055;
      framed.targetY *= widen;
      framed.targetZ = framed.lookZ + VIEW.WIDE.z / zoom * widen;
    } else if (tracking && this.trackMode !== "PLAYER") {
      // Show the goalmouth and space for the cutback as the camera
      // arrives in the final third. Preserve manual player tracking.
      const box = Math.min(1, Math.max(0, (Math.abs(ball.x) - 28) / 17));
      const lead = .2 * pace * (1 - .55 * box);
      framed.lookX += ball.vx * lead;
      framed.lookZ += ball.vz * lead;
      const pan = Math.sign(ball.x) * box * (PITCH_LENGTH / 2 - Math.abs(ball.x)) * .29;
      framed.lookX += pan;
      framed.targetX += pan;
      framed.lookZ *= 1 - box * .21;
      framed.targetZ -= ball.z * box * .21;
      // Keep both the passer and receiving space visible during a switch.
      const widen = pace * (airFollow ? 0.14 : 0.065) + box * .055;
      framed.targetY *= 1 + widen;
      framed.targetZ += (framed.targetZ - framed.lookZ) * widen;
    }
    const posSnap = wide ? 3.6 + pace * 2 : 2.35 + pace * 1.45;
    const lookSnap = wide ? posSnap : 3.2 + pace * 2.1;
    this.pos.x = lerp(this.pos.x, framed.targetX, Math.min(1, dt * posSnap));
    this.pos.y = lerp(this.pos.y, framed.targetY, Math.min(1, dt * 1.65));
    this.pos.z = lerp(this.pos.z, framed.targetZ, Math.min(1, dt * posSnap));
    this.look.x = lerp(this.look.x, framed.lookX, Math.min(1, dt * lookSnap));
    this.look.y = lerp(this.look.y, framed.lookY, Math.min(1, dt * lookSnap));
    this.look.z = lerp(this.look.z, framed.lookZ, Math.min(1, dt * lookSnap));
    this.camera.position.copy(this.pos);
    this.camera.up.copy(WORLD_UP);
    this.camera.lookAt(this.look);
  }

  /** Low-pass ball/player follow points so running gait and tiny track flips do not jitter framing. */
  private smoothFocus(
    dt: number,
    ball: Ball,
    focus: Player | null,
    raw: boolean,
  ): { ball: { x: number; z: number; vx?: number }; focus: CameraFocus | null } {
    if (raw) {
      return {
        ball: { x: ball.x, z: ball.z, vx: ball.vx },
        focus: focus ? { x: focus.x, z: focus.z, hasBall: focus.hasBall, facing: focus.facing } : null,
      };
    }
    if (!this.softReady) {
      this.softBallX = ball.x;
      this.softBallZ = ball.z;
      this.softBallVx = ball.vx;
      this.softFocusX = focus?.x ?? ball.x;
      this.softFocusZ = focus?.z ?? ball.z;
      this.softReady = true;
    }
    const ballJump = Math.hypot(ball.x - this.softBallX, ball.z - this.softBallZ);
    const ballRate = Math.min(1, dt * (ballJump > 14 ? 7.5 : 4.2));
    this.softBallX = lerp(this.softBallX, ball.x, ballRate);
    this.softBallZ = lerp(this.softBallZ, ball.z, ballRate);
    this.softBallVx = lerp(this.softBallVx, ball.vx, Math.min(1, dt * 3.5));

    let softFocus: CameraFocus | null = null;
    if (focus) {
      const focusJump = Math.hypot(focus.x - this.softFocusX, focus.z - this.softFocusZ);
      const focusRate = Math.min(1, dt * (focusJump > 10 ? 8.5 : 3.6));
      this.softFocusX = lerp(this.softFocusX, focus.x, focusRate);
      this.softFocusZ = lerp(this.softFocusZ, focus.z, focusRate);
      softFocus = {
        x: this.softFocusX,
        z: this.softFocusZ,
        hasBall: focus.hasBall,
        facing: focus.facing,
      };
    } else {
      this.softFocusX = this.softBallX;
      this.softFocusZ = this.softBallZ;
    }
    return {
      ball: { x: this.softBallX, z: this.softBallZ, vx: this.softBallVx },
      focus: softFocus,
    };
  }

  resumeFromBroadcast(frame: THREE.PerspectiveCamera): void {
    this.capture(this.camera, frame);
    this.camera.updateProjectionMatrix();
    this.beginTransition(this.viewMode, this.atWhistle ? WHISTLE_GLIDE : KICKOFF_GLIDE);
  }

  preMatch(t: number): void {
    this.camera.up.copy(WORLD_UP);
    this.camera.position.set(Math.sin(t * 0.18) * 16, 26, 56);
    this.camera.lookAt(0, 13, -8);
    this.atWhistle = this.behindTaker = false;
    this.beginTransition(this.viewMode, KICKOFF_GLIDE);
  }

  snapshot(): void {
    this.capture(this.previous, this.current);
  }

  pose(alpha: number): void {
    const t = Math.min(1, Math.max(0, alpha));
    this.camera.position.lerpVectors(this.previous.position, this.current.position, t);
    this.camera.quaternion.slerpQuaternions(this.previous.quaternion, this.current.quaternion, t);
    this.camera.up.lerpVectors(this.previous.up, this.current.up, t).normalize();
    const fov = lerp(this.previous.fov, this.current.fov, t);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  establish(): void {
    this.atWhistle = this.behindTaker = false;
    this.camera.up.copy(WORLD_UP);
    this.camera.position.set(0, 26, 56);
    this.camera.lookAt(0, 3.5, -6);
    this.pos.copy(this.camera.position);
    this.look.set(0, 3.5, -6);
    this.capture(this.current, this.camera);
    this.snapshot();
    this.softReady = false;
    this.wideLeadX = this.wideLeadZ = 0;
    this.aerialLatch = false;
    this.playerFocus=null;
    this.handoverDuration=0;
    this.transitionDuration = 0;
    this.seedView = false;
  }
}

const BIRD_ZOOM_MIN = 0.55;
const BIRD_ZOOM_MAX = 2.4;
const VIEW_ZOOM_MIN = 0.7;
const VIEW_ZOOM_MAX = 1.85;
const CAMERA_ZOOM_MIN = 0.7;
const CAMERA_ZOOM_MAX = 1.85;

export function clampBirdZoom(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(BIRD_ZOOM_MAX, Math.max(BIRD_ZOOM_MIN, n));
}

export function clampViewZoom(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(VIEW_ZOOM_MAX, Math.max(VIEW_ZOOM_MIN, n));
}

export function clampCameraZoom(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, n));
}
