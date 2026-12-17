/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { MatchHUD } from "../football/ui/MatchHUD";
import type { Match } from "../football/Match";
import { MatchCard } from "./MatchCard";
import { FootballState } from "../football/FootballState";
import teams from "../../public/data/teams.json";

it("shows one live score, isolates the latest goal and restores both scorer lists at the break",()=>{
  const parent=document.createElement("div");
  const hud=new MatchHUD(parent);
  const card=new MatchCard(parent);
  const latest={scoringTeam:"away",scorerName:"A. <Walker>",gameTime:304,period:1,ownGoal:true};
  const match={
    home:{record:teams[0],kit:teams[0].defaultKit}, away:{record:teams[1],kit:teams[1].defaultKit},
    clock:{display:()=>"1ST 45:00 +2",duration:600}, homeScore:1,awayScore:1,
    goals:[{scoringTeam:"home",scorerName:"B. Pepple",gameTime:104},latest],
    lastGoal:latest,stadium:{record:{name:"Home Park"}},state:FootballState.PLAYING,
    cameraToastT:1, cameraToast:"Camera", allPlayers:()=>[],ball:{x:0,z:0}, subAnnouncements:[],
  } as unknown as Match;
  hud.show();
  hud["updateDom"](match,false);
  const score=parent.querySelector<HTMLElement>(".hud-score")!;
  expect(score.hidden).toBe(false);
  expect(score.querySelector(".clock")?.textContent).toContain("+2");
  card.show(match,"kickoff");
  const numbers = card.root.querySelector(".match-card-score");
  card.compact(match);
  expect(card.root.classList.contains("compact")).toBe(true);
  expect(card.root.querySelector(".match-card-score")).toBe(numbers);
  expect(card.root.querySelector(".match-card-clock")?.textContent).toContain("+2");
  match.state=FootballState.GOAL_CELEBRATION;
  hud["updateDom"](match,false);
  card.show(match,"goal");
  expect(score.hidden).toBe(true);
  expect(card.root.classList.contains("compact")).toBe(false);
  expect(card.root.textContent).toContain("A. <Walker>");
  expect(card.root.textContent).toContain("(OG)");
  expect(card.root.textContent).toContain("45+1'");
  expect(card.root.textContent).not.toContain("Pepple");
  for (const phase of ["half","full"] as const) {
    card.show(match,phase);
    expect(card.root.querySelectorAll(".match-card-scorers span")).toHaveLength(2);
    expect(card.root.textContent).toContain("B. Pepple");
    expect(card.root.textContent).toContain("A. <Walker>");
    expect(card.root.dataset.phase).toBe(phase);
  }
});
