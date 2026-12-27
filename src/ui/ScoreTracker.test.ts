/** @vitest-environment jsdom */
import {expect,it,vi} from "vitest";
import {readScores, scoreStrip, ScoreTracker} from "./ScoreTracker";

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
    el.querySelectorAll("button")[1].click();
    expect(el.textContent).toContain("20 Dec · FT");
    el.querySelectorAll("button")[0].click();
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
  expect(el.textContent).toContain("· FT");
  expect(el.querySelector("strong")?.textContent).toMatch(/^\d+ – \d+$/);
  expect(el.querySelector("span")?.dataset.name).toBeTruthy();
  tracker.dispose();
});
