/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { MatchHUD } from "../football/ui/MatchHUD";
import type { Match } from "../football/Match";
import { MatchCard } from "./MatchCard";
import { DEFAULT_SETTINGS } from "../core/SaveManager";
import { FootballState } from "../football/FootballState";
import teams from "../../public/data/teams.json";

it("shows one live score, highlights the latest goal and keeps both scorer lists at the break",()=>{
  const parent=document.createElement("div");
  const hud=new MatchHUD(parent);
  const card=new MatchCard(parent);
  const latest={scoringTeam:"away",scorerId:"walker",scorerName:"A. <Walker>",gameTime:304,period:1,ownGoal:true};
  const match={
    home:{record:teams[0],kit:teams[0].defaultKit}, away:{record:teams[1],kit:teams[1].defaultKit},
    clock:{display:()=>"1ST 45:00 +2",duration:600}, homeScore:1,awayScore:1,
    goals:[{scoringTeam:"home",scorerId:"pepple",scorerName:"B. Pepple",gameTime:104},latest],
    lastGoal:latest,stadium:{record:{name:"Home Park"}},state:FootballState.PLAYING,
    cameraToastT:1, cameraToast:"Camera", allPlayers:()=>[],ball:{x:0,z:0}, subAnnouncements:[],
  } as unknown as Match;
  hud.show();
  hud["updateDom"](match,false,DEFAULT_SETTINGS);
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
  hud["updateDom"](match,false,DEFAULT_SETTINGS);
  card.show(match,"goal");
  expect(score.hidden).toBe(true);
  expect(card.root.classList.contains("compact")).toBe(false);
  expect(card.root.textContent).toContain("A. <Walker>");
  expect(card.root.textContent).toContain("(OG)");
  expect(card.root.textContent).toContain("45+1'");
  expect(card.root.textContent).toContain("Pepple");
  expect(card.root.querySelector("time.latest")?.textContent).toBe("45+1' (OG)");
  for (const phase of ["half","full"] as const) {
    card.show(match,phase);
    expect(card.root.querySelectorAll(".match-card-scorers span")).toHaveLength(2);
    expect(card.root.textContent).toContain("B. Pepple");
    expect(card.root.textContent).toContain("A. <Walker>");
    expect(card.root.dataset.phase).toBe(phase);
  }
});

it("groups repeat goals on each side without merging namesakes", () => {
  const card = new MatchCard(document.createElement("div"));
  const goals = [
    {scoringTeam:"home", scorerId:"a", scorerName:"A. Jones", gameTime:120, period:1},
    {scoringTeam:"away", scorerId:"b", scorerName:"C. Smith", gameTime:150, period:1},
    {scoringTeam:"home", scorerId:"d", scorerName:"A. Jones", gameTime:300, period:1},
    {scoringTeam:"home", scorerId:"a", scorerName:"A. Jones", gameTime:470, period:1},
    {scoringTeam:"home", scorerId:"a", scorerName:"A. Jones", gameTime:650, period:2},
    {scoringTeam:"away", scorerId:"b", scorerName:"C. Smith", gameTime:930, period:2},
  ];
  const match = {
    home:{record:teams[0],kit:teams[0].defaultKit}, away:{record:teams[1],kit:teams[1].defaultKit},
    clock:{duration:900}, homeScore:4, awayScore:2, goals, lastGoal:goals.at(-1),
    stadium:{record:{name:"Home Park"}},
  } as unknown as Match;
  for (const phase of ["goal","half","full"] as const) {
    card.show(match,phase);
    const rows = card.root.querySelectorAll(".match-card-scorers span");
    expect(Array.from(rows, row => row.textContent)).toEqual([
      "A. Jones 12', 45+2', 65'", "A. Jones 30'", "C. Smith 15', 90+3'",
    ]);
    expect(card.root.querySelectorAll("time.latest")).toHaveLength(phase === "goal" ? 1 : 0);
  }
});

it.each(["home","away"])("leaves the opposing scorer column empty for a lone %s goal",scoringTeam=>{
  const card=new MatchCard(document.createElement("div"));
  const goal={scoringTeam,scorerId:"a",scorerName:"A. Jones",gameTime:120,period:1};
  const home=scoringTeam==="home";
  const match={
    home:{record:teams[0],kit:teams[0].defaultKit},away:{record:teams[1],kit:teams[1].defaultKit},
    clock:{duration:900},homeScore:home?1:0,awayScore:home?0:1,goals:[goal],lastGoal:goal,
    stadium:{record:{name:"Home Park"}},
  } as unknown as Match;
  for(const phase of ["goal","half","full"] as const) {
    card.show(match,phase);
    const columns=card.root.querySelectorAll(".match-card-scorers > div");
    expect(columns[home?1:0].textContent).toBe("");
    expect(columns[home?0:1].textContent).toBe("A. Jones 12'");
  }
});
