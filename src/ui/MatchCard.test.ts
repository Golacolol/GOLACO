/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { MATCH_CARD_FADE_LEAD } from "../football/constants";
import { MatchCard, matchCardLabel, matchCardShowsScorers, shouldFadeMatchCard } from "./MatchCard";

describe("match overlay card", () => {
  it("labels kick-off, goal, half and full time", () => {
    expect(matchCardLabel("kickoff")).toBe("KICK-OFF");
    expect(matchCardLabel("goal")).toBe("GOAL");
    expect(matchCardLabel("half")).toBe("HALF TIME");
    expect(matchCardLabel("full")).toBe("FULL TIME");
  });

  it("shows scorers after kick-off, including goals", () => {
    expect(matchCardShowsScorers("kickoff")).toBe(false);
    expect(matchCardShowsScorers("goal")).toBe(true);
    expect(matchCardShowsScorers("half")).toBe(true);
    expect(matchCardShowsScorers("full")).toBe(true);
  });

  it("starts fading before the restart kick-off", () => {
    expect(shouldFadeMatchCard(5)).toBe(false);
    expect(shouldFadeMatchCard(MATCH_CARD_FADE_LEAD)).toBe(true);
    expect(shouldFadeMatchCard(0.2)).toBe(true);
  });
});

it.each([true, false])("keeps the scorer and hides the keyboard prompt on all devices, mobile=%s", mobile => {
  const card = new MatchCard(document.createElement("div"), mobile);
  const team = (name: string) => ({ record: { id: name, name, abbreviation: name }, kit: { shirt: "#005533" } });
  card.show({
    home: team("ARG"), away: team("EXE"), homeScore: 1, awayScore: 0,
    goals: [{ scoringTeam: "home", scorerName: "Smith", scorerId: "1", gameTime: 30, period: 1 }],
    clock: { duration: 90 },
  } as unknown as import("../football/Match").Match, "goal");
  expect(card.root.textContent).toContain("Smith");
  expect(card.root.textContent?.includes("Enter / Space to continue")).toBe(false);
});

it("opens the live score for five seconds and never closes a subsequent goal card", () => {
  vi.useFakeTimers();
  const card = new MatchCard(document.createElement("div"));
  try {
    const team = (name:string) => ({record:{id:name,name,abbreviation:name},kit:{shirt:"#008800"}});
    const match = {
      home:team("ARG"),away:team("EXE"),homeScore:1,awayScore:0,
      goals:[{scoringTeam:"home",scorerName:"Smith",scorerId:"1",gameTime:30,period:1}],
      stadium:{record:{name:"Home Park"}},clock:{duration:90,display:()=>"12:34"},
    } as unknown as import("../football/Match").Match;
    card.compact(match);
    card.root.querySelector<HTMLElement>(".match-card-score")!.click();
    expect(card.root.dataset.phase).toBe("live");
    expect(card.root.textContent).toContain("Smith");
    expect(card.root.textContent).not.toContain("continue");
    expect(card.root.getAttribute("aria-expanded")).toBe("true");
    vi.advanceTimersByTime(1000);
    card.root.querySelector<HTMLElement>(".match-card-scorers")!.click();
    expect(card.root.dataset.phase).toBe("compact");
    expect(card.root.getAttribute("aria-expanded")).toBe("false");
    card.root.click();
    vi.advanceTimersByTime(4999);
    card.compact(match);
    expect(card.root.classList.contains("compact")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(card.root.classList.contains("compact")).toBe(true);
    card.root.click();
    card.show(match,"goal");
    card.root.click();
    vi.advanceTimersByTime(5000);
    expect(card.root.dataset.phase).toBe("goal");
    expect(card.root.classList.contains("compact")).toBe(false);
  } finally {
    card.dispose();
    vi.useRealTimers();
  }
});

it("keeps classic dates on names and leaves the codes alone",()=>{
  const card=new MatchCard(document.createElement("div"));
  const team=(name:string,abbreviation:string)=>({record:{id:abbreviation,name,abbreviation},kit:{shirt:"#117744"}});
  const match={
    home:team("Italy — 1994","ITA"),away:team("Arsenal '03/04","ARS"),homeScore:0,awayScore:0,
    stadium:{record:{name:"Wembley"}},goals:[],clock:{duration:90,display:()=>"01:15"},
  } as unknown as import("../football/Match").Match;
  card.show(match,"kickoff");
  expect(card.root.querySelector(".match-card-club-text span")?.textContent).toBe("Italy '94");
  expect(card.root.querySelectorAll(".match-card-club-text span")[1]?.textContent).toBe("Arsenal 03/04");
  card.compact(match);
  expect(Array.from(card.root.querySelectorAll(".match-card-club strong"),el=>el.textContent))
    .toEqual(["ITA","ARS"]);
});
