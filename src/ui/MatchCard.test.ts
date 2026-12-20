/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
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

it.each([true, false])("keeps the scorer and shows the keyboard prompt only on desktop, mobile=%s", mobile => {
  const card = new MatchCard(document.createElement("div"), mobile);
  const team = (name: string) => ({ record: { id: name, name, abbreviation: name }, kit: { shirt: "#005533" } });
  card.show({
    home: team("ARG"), away: team("EXE"), homeScore: 1, awayScore: 0,
    goals: [{ scoringTeam: "home", scorerName: "Smith", scorerId: "1", gameTime: 30, period: 1 }],
    clock: { duration: 90 },
  } as unknown as import("../football/Match").Match, "goal");
  expect(card.root.textContent).toContain("Smith");
  expect(card.root.textContent?.includes("Enter / Space to continue")).toBe(!mobile);
});
