/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { AudioManager } from "./AudioManager";

function mockStadiumAudio(): HTMLAudioElement {
  const el = {
    loop: false,
    preload: "auto",
    volume: 0,
    muted: false,
    paused: true,
    currentTime: 0,
    duration: 120,
    readyState: 4,
    play: vi.fn(async () => {
      (el as { paused: boolean }).paused = false;
    }),
    pause: vi.fn(() => {
      (el as { paused: boolean }).paused = true;
    }),
    load: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  return el as unknown as HTMLAudioElement;
}

describe("AudioManager stadium bed", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "Audio",
      vi.fn(() => mockStadiumAudio()),
    );
    vi.stubGlobal(
      "AudioContext",
      vi.fn(() => ({
        state: "running",
        currentTime: 0,
        destination: {},
        resume: vi.fn(async () => undefined),
        createGain: () => ({
          gain: { value: 1, exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
        }),
        createOscillator: () => ({
          frequency: { value: 0 },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        }),
      })),
    );
  });

  it("overlaps steady crowd sections at equal power without repeating the opening fade", async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(cb => frames.push(cb));
    try {
      const audio = new AudioManager();
      audio.setVolume(1);
      await audio.startStadiumAmbience();
      const first = audio["stadium"]!;
      frames.shift()!(performance.now()+1000);
      expect(first.volume).toBeCloseTo(.48);
      first.currentTime = 112;
      const tick = vi.mocked(first.addEventListener).mock.calls.find(([key]) => key === "timeupdate")![1] as () => void;
      tick();
      await vi.waitFor(() => expect(frames.length).toBe(1));
      const second = audio["overlap"]!;
      expect(second.currentTime).toBe(5);
      first.currentTime += 2;
      frames.shift()!(performance.now());
      expect(second.volume).toBeCloseTo(first.volume);
      audio.setVolume(.5);
      expect(Math.hypot(first.volume, second.volume)).toBeCloseTo(.24);
      first.currentTime += 2;
      frames.shift()!(performance.now());
      expect(first.paused).toBe(true);
      expect(audio["stadium"]).toBe(second);
      expect(second.volume).toBeCloseTo(.24);
      second.currentTime = 77;
      await audio.startStadiumAmbience();
      expect(second.currentTime).toBe(77);
      audio.pauseStadiumAmbience();
      await audio.resumeStadiumAmbience();
      expect(second.volume).toBeCloseTo(.24);
      expect(frames).toHaveLength(0);
    } finally {
      raf.mockRestore();
    }
  });

  it("silences both streams when paused during a handover", async () => {
    const audio = new AudioManager();
    await audio.startStadiumAmbience();
    const first = audio["stadium"]!;
    first.currentTime = 112;
    const pending = audio["overlapStadium"](first);
    const next = audio["overlap"]!;
    audio.pauseStadiumAmbience();
    await pending;
    expect(next.paused).toBe(true);
    expect(first.paused).toBe(true);
    await audio.resumeStadiumAmbience();
    expect(first.volume).toBeCloseTo(.48 * audio.volume);
    expect(next.paused).toBe(true);
  });

  it("plays goal reactions by default independently of extra sounds",async()=>{
    const audio=new AudioManager();
    await audio.startStadiumAmbience();
    const effects=audio["effects"];
    audio.goal("HOME");
    audio.updateCrowd(20,false);
    audio.crowdReaction("gasp");
    audio.whistle("full");
    expect([...effects.keys()].sort()).toEqual(["goal","restart"]);
    const goal = effects.get("goal")!;
    expect(goal.paused).toBe(false);
    audio.setExtraMatchSounds(true);
    audio.setExtraMatchSounds(false);
    expect(goal.paused).toBe(false);
    audio.setGoalReactionAudio(false);
    expect(goal.paused).toBe(true);
    audio.setExtraMatchSounds(true);
    audio.goal("AWAY");
    expect(goal.play).toHaveBeenCalledTimes(1);
    audio.setGoalReactionAudio(true);
    audio.goal("AWAY");
    expect(goal.play).toHaveBeenCalledTimes(2);
    audio.setVolume(.5);
    expect(goal.volume).toBeCloseTo(.594*.5*.64);
    expect(audio["stadium"]?.paused).toBe(false);
  });

  it("builds pressure once per attack and lets the goal override other reactions",async()=>{
    const audio=new AudioManager();
    audio.setExtraMatchSounds(true);
    await audio.startStadiumAmbience();
    const effects=audio["effects"];
    audio.updateCrowd(17,false);
    expect(effects.get("chant")?.paused).toBe(false);
    for(let i=0;i<600;i++) audio.updateCrowd(1/60,true);
    expect(effects.get("swell")!.play).toHaveBeenCalledTimes(1);
    audio.crowdReaction("gasp");
    expect(effects.get("swell")!.paused).toBe(true);
    audio.whistle();
    expect(effects.get("gasp")!.paused).toBe(false);
    audio.crowdReaction("applause");
    expect(effects.has("applause")).toBe(false);
    audio.updateCrowd(3,false);
    audio.crowdReaction("applause");
    expect(effects.get("applause")!.paused).toBe(false);
    audio.goal("HOME");
    expect(effects.get("applause")!.paused).toBe(true);
    audio.pauseStadiumAmbience();
    audio.updateCrowd(60,false);
    expect(effects.get("chant")!.play).toHaveBeenCalledTimes(1);
  });

  it("layers home and away cheers with match whistles without seeking the music",async()=>{
    const audio=new AudioManager();
    audio.setExtraMatchSounds(true);
    await audio.startStadiumAmbience();
    expect(Audio).toHaveBeenCalledWith(expect.stringContaining("audio/goal-reaction.mp3"));
    expect(audio["effects"].get("goal")!.play).not.toHaveBeenCalled();
    const music=audio["stadium"]!;
    music.currentTime=33;
    audio.whistle("kickoff");
    audio.goal("HOME");
    const roar=audio["effects"].get("goal")!;
    const home=roar.volume;
    expect(home).toBeCloseTo(.594 * audio.volume);
    expect(roar.paused).toBe(false);
    expect(audio["effects"].get("kickoff")!.paused).toBe(false);
    audio.goal("AWAY");
    expect(roar.volume).toBeLessThan(home);
    expect(music.currentTime).toBe(33);
    expect(music.paused).toBe(false);
    audio.whistle("half");
    audio.whistle("full");
    expect(audio["effects"].get("half")!.paused).toBe(true);
    expect(audio["effects"].get("full")!.paused).toBe(false);
    audio.pauseStadiumAmbience();
    expect(roar.paused).toBe(true);
    audio.setEnabled(false);
    audio.goal("HOME");
    expect(roar.play).toHaveBeenCalledTimes(2);
  });

  it("does not restart stadium audio when enabling sound while gameplay-suspended (pause)", async () => {
    const audio = new AudioManager();
    audio.prepareStadiumAmbience();
    await audio.startStadiumAmbience();
    expect(audio.isMatchAmbienceActive).toBe(true);

    audio.pauseStadiumAmbience();
    expect(audio.isStadiumSuspended).toBe(true);

    audio.setEnabled(false);
    audio.setEnabled(true);
    expect(audio.isStadiumSuspended).toBe(true);
    const el = (audio as unknown as { stadium: HTMLAudioElement }).stadium;
    expect(el.paused).toBe(true);
  });

  it("silences the mixer, effects and unlock gestures until gameplay resumes", async () => {
    const audio=new AudioManager();
    await audio.startStadiumAmbience();
    audio.whistle();
    audio.pauseStadiumAmbience();
    audio.unlock();
    audio.setVolume(.35);
    audio.ui();
    audio.kick();
    await audio.retryStadiumIfNeeded();
    expect(audio["master"]!.gain.value).toBe(0);
    expect(audio["stadium"]!.paused).toBe(true);
    expect(audio["effects"].get("restart")!.paused).toBe(true);
    audio.setEnabled(false);
    await audio.resumeStadiumAmbience();
    expect(audio["master"]!.gain.value).toBe(0);
    expect(audio["stadium"]!.paused).toBe(true);
    audio.setEnabled(true);
    await vi.waitFor(()=>expect(audio["stadium"]!.paused).toBe(false));
    expect(audio["master"]!.gain.value).toBe(.35);
  });

  it("resumes on enable during live play without waiting on decode", async () => {
    const audio = new AudioManager();
    await audio.startStadiumAmbience();
    audio.setEnabled(false);
    expect(audio.isStadiumSuspended).toBe(false);
    audio.setEnabled(true);
    await vi.waitFor(() => {
      const el = (audio as unknown as { stadium: HTMLAudioElement }).stadium;
      expect(el.paused).toBe(false);
    });
  });

  it("arms playback immediately from prepareStadiumAmbience", () => {
    const audio = new AudioManager();
    audio.prepareStadiumAmbience();
    expect(audio.isMatchAmbienceActive).toBe(true);
    const el = (audio as unknown as { stadium: HTMLAudioElement }).stadium;
    expect(el.play).toHaveBeenCalled();
  });

  it("warms a silent unmuted bed on unlock so idle kick-off only fades up", async () => {
    const audio = new AudioManager();
    expect(audio.isGestureUnlocked).toBe(false);
    audio.unlock();
    expect(audio.isGestureUnlocked).toBe(true);
    await vi.waitFor(() => {
      const el = (audio as unknown as { stadium: HTMLAudioElement }).stadium;
      expect(el).toBeTruthy();
      expect(el.paused).toBe(false);
      expect(el.muted).toBe(false);
      expect(el.volume).toBe(0);
    });

    audio.prepareStadiumAmbience();
    await audio.startStadiumAmbience();
    const el = (audio as unknown as { stadium: HTMLAudioElement }).stadium;
    expect(el.paused).toBe(false);
    expect(el.muted).toBe(false);
  });
});
