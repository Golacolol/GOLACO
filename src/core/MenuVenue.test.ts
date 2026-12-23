/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import type { FixtureRecord } from "../data/schema";
import { Game } from "./Game";

it.each([["plymouth_argyle_current","home_park"],["argyle_fans_xi","central_park_pitch"]])(
  "defaults to the club ground for %s without editing the league calendar",(id,ground)=>{
    const fixture=Object.freeze({venueId:"away_ground",homeTeamId:"rival",awayTeamId:id});
    const settings={defaultTeamId:id,leagueProgression:false};
    const game:Game=Object.assign(Object.create(Game.prototype),{
      db:{teams:new Map([[id,{}]]),getTeam:()=>({defaultStadiumId:ground}),nextFixture:()=>fixture},
      save:{data:{settings}},
    });
    expect(game["listedFixture"]().venueId).toBe(ground);
    game["menuVenue"]="wembley";
    expect(game["listedFixture"]().venueId).toBe("wembley");
    game["menuVenue"]=null;
    settings.leagueProgression=true;
    expect(game["listedFixture"]().venueId).toBe("away_ground");
  });

it.each(["home","away"] as const)("gives both tabletop games the menu club at %s",side=>{
  const fixture={homeTeamId:"one",awayTeamId:"two",venueId:"original"};
  const settings={defaultTeamId:side==="home"?"one":"two"};
  const game:Game=Object.assign(Object.create(Game.prototype),{
    db:{teams:new Map([["one",{}],["two",{}]])},save:{data:{settings}},chars:{},pendingFixture:fixture,
  });
  expect(game["tableConfigFromSave"]().humanSide).toBe(side);
  expect(game["flickConfigFromSave"]().humanSide).toBe(side);
});

it("uses change strips for tabletop clashes and honours the selected club's kit",()=>{
  const fixture={homeTeamId:"one",awayTeamId:"two"} as FixtureRecord;
  const teams=new Map(["one","two"].map(id=>[id,{id,defaultKit:{shirt:"#0000ff"},awayKit:{shirt:"#ffff00"}}]));
  const settings={defaultTeamId:"two",menuKitChoice:"home"};
  const game:Game=Object.assign(Object.create(Game.prototype),{
    db:{teams,getTeam:(id:string)=>teams.get(id)},save:{data:{settings}},
  });
  expect(game["tabletopKits"](fixture,true).away.shirt).toBe("#ffff00");
  expect(game["tabletopKits"](fixture,false).away.shirt).toBe("#ffff00");
  teams.get("one")!.defaultKit.shirt="#ff0000";
  expect(game["tabletopKits"](fixture,false).away.shirt).toBe("#0000ff");
  settings.menuKitChoice="away";
  expect(game["tabletopKits"](fixture,false).away.shirt).toBe("#ffff00");
  expect(game["tabletopKits"](fixture,false,"auto").away.shirt).toBe("#0000ff");
  settings.defaultTeamId="one";
  expect(game["tabletopKits"](fixture,false,"away").home.shirt).toBe("#ffff00");
});
