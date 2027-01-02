/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { Game } from "./Game";
import { CharacterSelect } from "../ui/CharacterSelect";

it("keeps a SOCCER preview stable through kick-off, rotates on replay and respects a hand-picked starter",()=>{
  const pool=["GK","CB","CB","LM","RM","CM","ST","CB","LM","RM","GK"]
    .map((primaryPosition,i)=>({player:{id:String(i),primaryPosition},overall:80}));
  const game:Game=Object.assign(Object.create(Game.prototype),{
    db:{getSquad:()=>pool},soccerLineups:new Map(),autoSevens:new Map(),lastSeven:new Map(),
  });
  const first=game["sevenFor"]("club");
  const ids=first.starters.map(s=>s.playerId);
  expect(game["sevenFor"]("club")).toBe(first);
  const board=new CharacterSelect(document.createElement("div"));
  const edit={...board.getEditedLineup(),...first};
  game["writeLineupEdit"]("club",undefined,edit);
  expect(game["soccerLineups"].size).toBe(0);
  game["lastSeven"].set("club",ids);
  game["autoSevens"].clear();
  const next=game["sevenFor"]("club");
  expect(new Set(next.starters.map(s=>s.playerId))).not.toEqual(new Set(ids));
  const manual={...edit,starters:next.starters.map((s,i)=>i?s:{...s,playerId:"10"})};
  game["writeLineupEdit"]("club",undefined,manual);
  game["autoSevens"].clear();
  expect(game["sevenFor"]("club").starters[0].playerId).toBe("10");
});
