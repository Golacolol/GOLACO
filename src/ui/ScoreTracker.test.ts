/** @vitest-environment jsdom */
import {expect,it,vi} from "vitest";
import {orderedScores,readScores, scoreStrip, ScoreTracker} from "./ScoreTracker";

const game = {
  date:"2026-12-20T15:00Z",
  competitions:[{competitors:[
    {homeAway:"away",team:{shortDisplayName:"Away"},score:"0"},
    {homeAway:"home",team:{shortDisplayName:"Home"},score:"2"},
  ]}],
  status:{type:{completed:true}},
};
it("uses home/away flags, accepts zero and excludes incomplete and cancelled games",()=>{
  expect(readScores([game, {...game,status:{type:{state:"pre"}}},
    {...game,status:{type:{completed:true,name:"STATUS_CANCELLED"}}},
    {...game,competitions:[]}],"League One")).toMatchObject([{home:"Home",away:"Away",score:"2 – 0"}]);
});
it("prioritises live scores, supports browsing and drops stale clocks after a failed update",async()=>{
  const feed = vi.fn().mockRejectedValue(new Error("offline")).mockResolvedValueOnce({
    ok:true, json:async()=>({events:[game,{...game,status:{type:{state:"in"},displayClock:"64'"}}]}),
  });
  vi.stubGlobal("fetch",feed);
  const tracker = new ScoreTracker();
  try {
    document.body.innerHTML = scoreStrip;
    const el = document.querySelector<HTMLElement>(".score-tracker")!;
    tracker.mount(el,new Map());
    tracker.tick(0);
    await vi.waitFor(()=>expect(el.textContent).toContain("LIVE 64'"));
    el.querySelectorAll<HTMLButtonElement>(".score-nav")[1].click();
    expect(el.textContent).toContain("20 Dec · FT");
    el.querySelectorAll<HTMLButtonElement>(".score-nav")[0].click();
    expect(el.textContent).toContain("LIVE");
    tracker.tick(61000);
    expect(el.textContent).not.toContain("LIVE");
    expect(el.textContent).toContain("2 – 0");
  } finally { tracker.dispose(); vi.unstubAllGlobals(); }
});

it("shows dated results from the official data while offline", async()=>{
  const {default: clubs} = await import("../../public/data/teams.json");
  const tracker = new ScoreTracker();
  document.body.innerHTML = scoreStrip;
  const el = document.querySelector<HTMLElement>(".score-tracker")!;
  tracker.mount(el,new Map(clubs.map(t=>[t.id,t as import("../data/schema").TeamRecord])));
  expect(el.querySelector("[title]")).toBeNull();
  expect(el.querySelectorAll('[data-id="sim"][aria-label="Start next simulation"]')).toHaveLength(2);
  expect(el.textContent).toContain("· FT");
  expect(el.querySelector("strong")?.textContent).toMatch(/^\d+ – \d+$/);
  expect(el.querySelector(".score-line > span")?.getAttribute("data-name")).toBeTruthy();
  tracker.dispose();
});

it("scrolls left, recycles the leading result and keeps SIM fixed to the idle clock",async()=>{
  const {default: clubs}=await import("../../public/data/teams.json");
  vi.stubGlobal("fetch",undefined);
  const tracker=new ScoreTracker();
  try {
    document.body.innerHTML=scoreStrip;
    const el=document.querySelector<HTMLElement>(".score-tracker")!;
    tracker.mount(el,new Map(clubs.map(t=>[t.id,t as import("../data/schema").TeamRecord])));
    const track=el.querySelector<HTMLElement>(".score-track")!;
    const clock=el.firstElementChild!;
    const next=track.children[1];
    Object.defineProperty(track.children[0],"offsetWidth",{value:8});
    const now=performance.now();
    tracker.tick(now+100,59.1);
    expect(track.style.transform).toContain("translate3d(-4.6px");
    expect(clock.textContent).toBe("SIM1:00");
    tracker.tick(now+200,9.4);
    expect(track.firstElementChild).toBe(next);
    expect(el.firstElementChild).toBe(clock);
    expect(clock.textContent).toBe("SIM0:10");
    tracker.tick(now+300,null);
    expect(clock.textContent).toBe("SIMⅡ");
  } finally {tracker.dispose();vi.unstubAllGlobals();}
});

it("prioritises the selected club even ahead of live games elsewhere, then its league, then the rest",()=>{
  const team={name:"Plymouth Argyle",abbreviation:"ARG",league:"LEAGUE_ONE"} as import("../data/schema").TeamRecord;
  const base=readScores([game],"League One")[0];
  const argyle={...base,away:"Plymouth",awayCode:"PLY"};
  const newer={...argyle,date:base.date+1000};
  const live={...base,live:true};
  const other={...live,league:"La Liga"};
  const rows=orderedScores([other,base,live,argyle,newer],[],team);
  expect(rows).toEqual([newer,argyle,live,base,other]);
});

it("starts again at the selected team's real result when the club dial changes offline",async()=>{
  const {default: clubs}=await import("../../public/data/teams.json");
  const teams=new Map(clubs.map(t=>[t.id,t as import("../data/schema").TeamRecord]));
  const find=(name:string)=>[...teams.values()].find(t=>t.name===name && t.league)!;
  const tracker=new ScoreTracker();
  vi.stubGlobal("fetch",undefined);
  try {
    document.body.innerHTML=scoreStrip;
    const el=document.querySelector<HTMLElement>(".score-tracker")!;
    tracker.mount(el,teams,find("Plymouth Argyle"));
    const first=()=>el.querySelector<HTMLElement>(".score-line")!;
    expect(first().textContent).toContain("Plymouth Argyle");
    expect(first().dataset.league).toBe("League One");
    tracker.tick(performance.now(),24);
    tracker.selectTeam(find("Arsenal"));
    expect(first().textContent).toContain("Arsenal");
    expect(first().dataset.league).toBe("Premier League");
    expect(el.querySelector("time")?.textContent).toBe("0:24");
    expect(el.querySelector<HTMLElement>(".score-track")?.style.transform).toBe("");
  } finally {tracker.dispose();vi.unstubAllGlobals();}
});
