import { describe, expect, it } from "vitest";
import { lateMatchEffort, PlayerEnergy, staminaMatchDrainScale } from "./PlayerEnergy";
import { DEFAULT_MATCH_DURATION } from "../constants";
import {
  SUB_ANNOUNCE_SECONDS,
  isSubstitutionWindow,
  subAnnounceDone,
  subAnnounceFading,
} from "../Substitution";
import { FootballState } from "../FootballState";
import { Team } from "../teams/Team";

describe("stamina scaling", () => {
  it("drains slower on a default 5-minute match than on a long match", () => {
    expect(staminaMatchDrainScale(DEFAULT_MATCH_DURATION)).toBeLessThan(staminaMatchDrainScale(2700));
    expect(staminaMatchDrainScale(DEFAULT_MATCH_DURATION)).toBeLessThan(0.85);
  });

  it("recovers while intensity is low and drains while sprinting", () => {
    const walk = new PlayerEnergy(80);
    const sprint = new PlayerEnergy(80);
    walk.value = 0.55;
    sprint.value = 0.55;
    const scale = staminaMatchDrainScale(DEFAULT_MATCH_DURATION);
    for (let i = 0; i < 80; i++) {
      walk.update(0.05, 0.12, 0.12, scale);
      sprint.update(0.05, 1.1, 0.12, scale);
    }
    expect(walk.value).toBeGreaterThan(0.55);
    expect(sprint.value).toBeLessThan(0.55);
  });

  it("restores energy at half-time", () => {
    const energy = new PlayerEnergy(75);
    energy.value = 0.35;
    energy.restoreHalfTime();
    expect(energy.value).toBeGreaterThan(0.55);
    expect(energy.value).toBeLessThanOrEqual(1);
  });
});

describe("substitutions", () => {
  it("allows at most five substitutions", () => {
    expect(Team.MAX_SUBS).toBe(5);
  });

  it("fades the sub banner in the final second of a five-second card", () => {
    expect(subAnnounceFading(SUB_ANNOUNCE_SECONDS - 0.5)).toBe(true);
    expect(subAnnounceFading(1)).toBe(false);
    expect(subAnnounceDone(SUB_ANNOUNCE_SECONDS)).toBe(true);
  });

  it("waits for kick-off after a goal rather than completing mid-celebration", () => {
    expect(isSubstitutionWindow(FootballState.GOAL_CELEBRATION)).toBe(false);
    expect(isSubstitutionWindow(FootballState.PLAYING)).toBe(false);
    expect(isSubstitutionWindow(FootballState.KICK_OFF)).toBe(true);
    expect(isSubstitutionWindow(FootballState.THROW_IN)).toBe(true);
    expect(isSubstitutionWindow(FootballState.HALF_TIME)).toBe(true);
  });
});

describe("match condition and sprint reserve", () => {
  it("rewards fitness and rest, but a break cannot erase accumulated work", () => {
    const fit = new PlayerEnergy(95,85), tired = new PlayerEnergy(45,55);
    for (const p of [fit,tired]) for(let i=0;i<100;i++) p.update(.05,.9);
    expect(fit.sprintReserve).toBeGreaterThan(tired.sprintReserve);
    expect(fit.capacity).toBeGreaterThan(tired.capacity);
    const cap = tired.capacity;
    tired.restoreHalfTime();
    expect(tired.capacity).toBe(cap);
    expect(tired.sprintReserve).toBe(tired.sprintCapacity);
    expect(tired.value).toBeLessThan(1);
    const gains = [.02,.16,.42].map(intensity => {
      const p = new PlayerEnergy(75);
      p.spend(.6);
      for (let i=0;i<50;i++) p.update(.05,intensity);
      return p.sprintReserve;
    });
    expect(gains[0]).toBeGreaterThan(gains[1]);
    expect(gains[1]).toBeGreaterThan(gains[2]);
  });

  it("accounts once per step, including rest, across different match lengths",()=>{
    const work=(duration:number)=>{
      const p = new PlayerEnergy(75);
      for(let i=0;i<duration*10;i++) {
        p.beginStep(duration,false);
        p.movement(.1,.22,false,false,1);
        p.movement(.1,.42,false,false,1);
        p.endStep(.1);
      }
      return p.capacity;
    };
    expect(work(180)).toBeCloseTo(work(2700),5);
    expect(work(600)).toBeGreaterThan(.6);
  });

  it("allows a short, non-renewable effort late in a close match",()=>{
    expect(lateMatchEffort(529,600,1)).toBe(false);
    expect(lateMatchEffort(550,600,2)).toBe(false);
    for(const margin of [-1,0,1]) expect(lateMatchEffort(550,600,margin)).toBe(true);
    const p = new PlayerEnergy(75,80,90);
    while (p.canSprint) p.update(.05,1);
    const cap = p.capacity;
    for(let i=0;i<60;i++){
      p.beginStep(600,true);
      if (i===0) {
        expect(p.secondWind).toBe(true);
        expect(p.canSprint).toBe(true);
        expect(p.canBoost).toBe(false);
      }
      if(p.canSprint) p.movement(.05,.9,true,false,1);
      p.endStep(.05);
    }
    expect(p.capacity).toBeLessThan(cap);
    expect(p.canSprint).toBe(false);
    p.beginStep(600,false);
    p.endStep(.05);
    p.beginStep(600,true);
    expect(p.secondWind).toBe(false);
  });
});
