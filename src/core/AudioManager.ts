const STADIUM_SRC = `${import.meta.env.BASE_URL}audio/stadium.mp3`;
const WHISTLES = {
  restart:["whistle",.27], kickoff:["whistle",.72], half:["whistle-half",.78],
  full:["whistle-full",.82],
} as const;
const EFFECTS = {
  ...WHISTLES,
  chant:["chant",.28], swell:["swell",.34], gasp:["gasp",.47], applause:["applause",.51],
  goal:["goal-reaction",.594],
} as const;
type Effect = keyof typeof EFFECTS;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly effects = new Map<Effect,HTMLAudioElement>();
  private extras = false;
  private goalReactionAudio = true;
  private chantIn = 16;
  private swellCooldown = 0;
  private reactionCooldown = 0;
  private goalLevel = 1;
  private stadium: HTMLAudioElement | null = null;
  private stadiumReady: Promise<void> | null = null;
  private fadeToken = 0;
  private opened = false;
  private overlap: HTMLAudioElement | null = null;
  private blend = 0;
  /** True while a match session wants a stadium bed (even if currently paused/silent). */
  private matchAmbienceActive = false;
  /** True when gameplay has suspended the bed (pause menu / leaving play). */
  private stadiumSuspended = false;
  /**
   * User has clicked/pressed a key this session — browsers allow unmuted media after that.
   * Idle Simulator auto-start is gated on this, and we keep a silent bed warm.
   */
  private gestureUnlocked = false;
  private targetStadiumVol = 0.48 * 0.7;
  volume = 0.7;
  /** When false, SFX and stadium bed stay silent. */
  enabled = true;

  get isMatchAmbienceActive(): boolean {
    return this.matchAmbienceActive;
  }

  get isStadiumSuspended(): boolean {
    return this.stadiumSuspended;
  }

  /** True after the first click/key this page session (required for audible stadium autoplay). */
  get isGestureUnlocked(): boolean {
    return this.gestureUnlocked;
  }

  unlock(): void {
    this.gestureUnlocked = true;
    this.ensureContext();
    // Keep a silent unmuted loop running so idle Simulator kick-off only fades volume up.
    void this.warmSilentStadium();
    if (this.matchAmbienceActive && !this.stadiumSuspended) void this.retryStadiumIfNeeded();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.syncMaster();
    if (!on) {
      this.haltStadiumElement();
      return;
    }
    this.ensureContext();
    if (this.gestureUnlocked) void this.warmSilentStadium();
    if (this.matchAmbienceActive && !this.stadiumSuspended) void this.playStadiumBed();
  }

  setGoalReactionAudio(enabled: boolean): void {
    this.goalReactionAudio = enabled;
    if (!enabled) this.effects.get("goal")?.pause();
    else if (this.enabled && this.matchAmbienceActive) this.preloadGoal();
  }

  setExtraMatchSounds(enabled:boolean): void {
    this.extras=enabled;
    if (enabled) return;
    for (const [key,el] of this.effects) if (key!=="restart" && key!=="goal" && !el.paused) el.pause();
    this.chantIn=16;
    this.swellCooldown=this.reactionCooldown=0;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.targetStadiumVol = 0.48 * this.volume;
    for (const [key,el] of this.effects) {
      el.volume = EFFECTS[key][1]*this.volume*(key==="goal" ? this.goalLevel : 1);
    }
    this.syncMaster();
    if (
      this.stadium &&
      this.enabled &&
      this.matchAmbienceActive &&
      !this.stadiumSuspended &&
      !this.stadium.paused
    ) {
      this.fadeToken++;
      this.mixStadium();
    }
  }

  /**
   * Call synchronously from a click/tap handler (e.g. Start Match / Simulator)
   * so autoplay policies accept playback before kick-off async work runs.
   */
  prepareStadiumAmbience(): void {
    this.matchAmbienceActive = true;
    this.stadiumSuspended = false;
    this.syncMaster();
    this.ensureContext();
    if (!this.enabled) return;
    const el = this.ensureStadium();
    if (this.goalReactionAudio) this.preloadGoal();
    if (this.opened) return;
    // Already warmed from a menu gesture — stay live at volume 0 until fade-up.
    if (!el.paused && !el.muted) {
      el.volume = 0;
      return;
    }
    el.volume = 0;
    void this.tryPlayUnmuted(el).then((started) => {
      if (!started) return;
      if (this.stadiumSuspended || !this.matchAmbienceActive) {
        // Keep warm if the user already unlocked this session.
        if (this.gestureUnlocked && this.enabled) el.volume = 0;
        else el.pause();
      }
    });
  }

  /** Start (or restart) stadium bed for a new match — play first, then fade (no decode wait). */
  async startStadiumAmbience(): Promise<void> {
    this.matchAmbienceActive = true;
    this.stadiumSuspended = false;
    this.syncMaster();
    this.ensureContext();
    const el = this.ensureStadium();
    if (!this.enabled) {
      this.haltStadiumElement();
      return;
    }

    if (this.goalReactionAudio) this.preloadGoal();
    if (this.opened) {
      await this.retryStadiumIfNeeded();
      return;
    }
    if (el.paused || el.muted) {
      el.volume = 0;
      el.muted = false;
      const started = await this.tryPlayUnmuted(el);
      if (!started || this.stadiumSuspended || !this.matchAmbienceActive) return;
    }

    if (this.opened || !this.enabled) return;
    this.opened = true;
    // Seek without blocking kick-off audio if metadata is not ready yet.
    void this.seekStadiumRandom(el).then(() => {
      if (!this.matchAmbienceActive || this.stadiumSuspended || !this.enabled) return;
      if (el.paused) void this.tryPlayUnmuted(el);
    });

    this.fadeStadiumVolume(this.targetStadiumVol, 0.85);
  }

  pauseStadiumAmbience(): void {
    this.stadiumSuspended = true;
    this.syncMaster();
    this.haltStadiumElement();
  }

  async resumeStadiumAmbience(): Promise<void> {
    this.stadiumSuspended = false;
    this.syncMaster();
    if (this.matchAmbienceActive && this.enabled) await this.playStadiumBed();
  }

  async retryStadiumIfNeeded(): Promise<void> {
    if (!this.matchAmbienceActive || !this.enabled || this.stadiumSuspended || !this.stadium) return;
    if (!this.stadium.paused && !this.stadium.muted) return;
    const el = this.stadium;
    el.muted = false;

    const started = await this.tryPlayUnmuted(el);
    if (!started || this.stadiumSuspended || !this.matchAmbienceActive) return;
    if (!this.enabled) return;
    if (this.opened) this.mixStadium();
    else await this.startStadiumAmbience();
  }

  stopStadiumAmbience(): void {
    this.opened = false;
    this.chantIn=16;
    this.swellCooldown=this.reactionCooldown=0;
    this.matchAmbienceActive = false;
    this.stadiumSuspended = false;
    this.syncMaster();
    this.haltStadiumElement();
    if (!this.stadium) return;
    this.stadium.muted = false;
    this.stadium.volume = 0;
    try {
      this.stadium.currentTime = 0;
    } catch {
      /* ignore */
    }
    // Re-warm silently after leaving a match so the next idle Simulator can fade up again.
    if (this.gestureUnlocked && this.enabled) void this.warmSilentStadium();
  }

  kick(): void {
    if (!this.enabled) return;
    this.blip(180, 0.09, 0.2);
  }

  private preloadGoal(): void {
    if (this.effects.has("goal")) return;
    const clip = new Audio(import.meta.env.BASE_URL + "audio/" + EFFECTS.goal[0] + ".mp3");
    clip.preload = "auto";
    this.effects.set("goal", clip);
  }

  private playEffect(key: Effect): void {
    if (!this.enabled || this.stadiumSuspended) return;
    if (key === "goal" ? !this.goalReactionAudio : key !== "restart" && !this.extras) return;
    const [file,gain] = EFFECTS[key];
    let el = this.effects.get(key);
    if (!el) {
      el = new Audio(import.meta.env.BASE_URL+"audio/"+file+".mp3");
      this.effects.set(key,el);
    }
    if (key in WHISTLES) {
      for (const [other,sample] of this.effects) if (other in WHISTLES && !sample.paused) sample.pause();
    }
    el.volume = gain*this.volume*(key==="goal" ? this.goalLevel : 1);
    el.currentTime = 0;
    void el.play().catch(()=>{
      if (key in WHISTLES && this.enabled && !this.stadiumSuspended && el.error) this.blip(1850,.35,.1);
    });
  }

  private quietTerraces(): void {
    for (const [key,el] of this.effects) if (!(key in WHISTLES) && key!=="goal" && !el.paused) el.pause();
  }

  // Count live seconds only. A sustained attack earns one swell, not one per touch.
  updateCrowd(dt:number, danger:boolean): void {
    if (!this.extras || !this.matchAmbienceActive || !this.enabled || this.stadiumSuspended) return;
    this.reactionCooldown = Math.max(0,this.reactionCooldown-dt);
    this.swellCooldown = Math.max(0,this.swellCooldown-dt);
    this.chantIn -= dt;
    if (this.reactionCooldown>0) return;
    if (danger) {
      if (!this.swellCooldown) this.playEffect("swell");
      this.swellCooldown=7;
    } else if (this.chantIn<=0 && this.swellCooldown<3) {
      this.playEffect("chant");
      this.chantIn=46;
    }
  }

  crowdReaction(key:"gasp"|"applause"): void {
    if (!this.extras || !this.matchAmbienceActive || !this.enabled || this.stadiumSuspended || this.reactionCooldown>0) return;
    this.quietTerraces();
    this.playEffect(key);
    this.reactionCooldown=2.4;
    this.swellCooldown=6;
    this.chantIn=Math.max(this.chantIn,10);
  }

  whistle(phase: keyof typeof WHISTLES = "restart"): void {
    if (phase==="half" || phase==="full") this.quietTerraces();
    this.playEffect(this.extras ? phase : "restart");
  }

  goal(section: "HOME" | "AWAY"): void {
    if (!this.goalReactionAudio || !this.enabled || this.stadiumSuspended) return;
    this.quietTerraces();
    this.reactionCooldown=4;
    this.chantIn=18;
    this.goalLevel = section==="HOME" ? 1 : .64;
    this.playEffect("goal");
  }

  ui(): void {
    if (!this.enabled) return;
    this.blip(660, 0.05, 0.08);
  }

  private syncMaster(): void {
    if (this.master) this.master.gain.value = this.enabled && !this.stadiumSuspended ? this.volume : 0;
  }

  private ensureContext(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.syncMaster();
    this.master.connect(ctx.destination);
  }

  private haltStadiumElement(): void {
    for (const el of this.effects.values()) if (!el.paused) el.pause();
    this.fadeToken += 1;
    if (this.overlap) {
      if (this.blend >= .5) this.finishOverlap(this.overlap);
      else {
        this.overlap.pause();
        this.overlap = null;
        this.blend = 0;
      }
    }
    if (this.stadium) {
      this.stadium.volume = 0;
      if (!this.stadium.paused) this.stadium.pause();
    }
  }

  /**
   * Start (or resume) the stadium element at volume 0 while unmuted.
   * Must run inside a user-gesture stack the first time; later idle kick-offs only raise volume.
   */
  private async warmSilentStadium(): Promise<void> {
    if (!this.enabled || this.stadiumSuspended) return;
    const el = this.ensureStadium();
    await this.stadiumReady;
    if (!this.enabled || this.stadiumSuspended) return;
    // Match bed owns audible volume; keep-alive stays silent.
    if (!this.matchAmbienceActive) el.volume = 0;
    el.muted = false;
    if (!el.paused) return;
    await this.tryPlayUnmuted(el);
  }

  private async playStadiumBed(): Promise<void> {
    this.ensureContext();
    const el = this.ensureStadium();
    await this.stadiumReady;
    if (!this.matchAmbienceActive || !this.enabled || this.stadiumSuspended) return;
    el.muted = false;
    const started = await this.tryPlayUnmuted(el);
    if (!started || !this.enabled || this.stadiumSuspended || !this.matchAmbienceActive) return;
    this.mixStadium();
  }

  private createStadium(): HTMLAudioElement {
    const el = new Audio(STADIUM_SRC);
    el.loop = true; // Fallback if a browser refuses the second stream.
    el.preload = "auto";
    el.volume = 0;
    let tried = false;
    el.addEventListener("pause", () => { tried = false; });
    el.addEventListener("timeupdate", () => {
      if (el !== this.stadium || el.paused || !this.opened || !this.enabled ||
          this.stadiumSuspended || this.overlap || !(el.duration > 20)) return;
      if (el.duration - el.currentTime > 8) tried = false;
      else if (!tried) {
        tried = true;
        void this.overlapStadium(el);
      }
    });
    return el;
  }

  private mixStadium(): void {
    // Equal power keeps two independent stretches of crowd noise level.
    const angle = this.blend * Math.PI / 2;
    if (this.stadium) this.stadium.volume = this.targetStadiumVol * Math.cos(angle);
    if (this.overlap) this.overlap.volume = this.targetStadiumVol * Math.sin(angle);
  }

  private finishOverlap(next: HTMLAudioElement): void {
    this.stadium?.pause();
    this.stadium = next;
    this.overlap = null;
    this.blend = 0;
    this.mixStadium();
  }

  private async overlapStadium(current: HTMLAudioElement): Promise<void> {
    // The recording has its own fades. Cross between steady sections instead.
    const next = this.createStadium();
    this.overlap = next;
    next.currentTime = 5;
    const playing = await this.tryPlayUnmuted(next);
    if (this.overlap !== next || !playing) {
      next.pause();
      if (this.overlap === next) this.overlap = null;
      return;
    }
    const start = current.currentTime;
    const duration = Math.min(4, Math.max(.1, current.duration - start - 3));
    const step = () => {
      if (this.overlap !== next) return;
      const elapsed = current.currentTime - start;
      if (elapsed < 0 || elapsed >= duration || current.paused) {
        this.finishOverlap(next);
        return;
      }
      this.blend = elapsed / duration;
      this.mixStadium();
      requestAnimationFrame(step);
    };
    step();
  }

  private ensureStadium(): HTMLAudioElement {
    if (this.stadium) return this.stadium;
    const el = this.createStadium();
    this.stadium = el;
    this.stadiumReady = new Promise((resolve) => {
      if (el.readyState >= 1) {
        resolve();
        return;
      }
      const done = () => {
        el.removeEventListener("loadedmetadata", done);
        el.removeEventListener("error", done);
        resolve();
      };
      el.addEventListener("loadedmetadata", done);
      el.addEventListener("error", done);
      el.load();
    });
    return el;
  }

  private async seekStadiumRandom(el: HTMLAudioElement): Promise<void> {
    await this.stadiumReady;
    if (this.stadiumSuspended || !this.matchAmbienceActive) return;
    const dur = Number.isFinite(el.duration) && el.duration > 2 ? el.duration : 0;
    if (!(dur > 0)) return;
    const target = dur > 20 ? 5 + Math.random() * (dur - 15) : Math.random() * (dur - 1);
    if (Math.abs(el.currentTime - target) < 0.05) return;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        el.removeEventListener("seeked", finish);
        resolve();
      };
      el.addEventListener("seeked", finish);
      try {
        el.currentTime = target;
      } catch {
        finish();
        return;
      }
      if (Math.abs(el.currentTime - target) < 0.05) {
        finish();
        return;
      }
      window.setTimeout(finish, 400);
    });
  }

  private async tryPlayUnmuted(el: HTMLAudioElement): Promise<boolean> {
    el.muted = false;
    try {
      await el.play();
      return true;
    } catch {
      return false;
    }
  }

  private fadeStadiumVolume(to: number, seconds: number): void {
    const el = this.stadium;
    if (!el) return;
    const token = ++this.fadeToken;
    const from = el.volume;
    const start = performance.now();
    const ms = Math.max(16, seconds * 1000);
    const step = (now: number) => {
      if (token !== this.fadeToken || !this.stadium || this.stadiumSuspended) return;
      const t = Math.min(1, (now - start) / ms);
      el.volume = from + (to - from) * t;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  private blip(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.master || !this.enabled || this.stadiumSuspended) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = freq;
    g.gain.value = vol;
    osc.connect(g);
    g.connect(this.master);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }
}
