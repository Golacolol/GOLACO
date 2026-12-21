import { expect,it } from "vitest";

import { soccerLineup } from "./SoccerLineup";
import { SOCCER_FORMATIONS } from "../teams/Formation";

it.each(SOCCER_FORMATIONS)("picks seven from the full squad for %s",formation=>{
  const pool=(["GK","CB","CB","CM","CM","LM","RM","ST","LB","RB","ST","ST","GK"] as const).map(
    (primaryPosition,i)=>({player:{id:String(i),primaryPosition,secondaryPositions:[]},overall:i+70})
  );
  const result=soccerLineup(pool,{formation,starters:[]});
  const ids=result.starters.map(s=>s.playerId);
  expect(new Set(ids).size).toBe(7);
  expect(ids[0]).toBe("12");
  expect(ids).toContain("11");
  expect(ids).not.toContain("7");
  expect(ids).not.toContain("0");
  result.starters[0].playerId="0";
  expect(soccerLineup(pool,result).starters[0].playerId).toBe("0");
});
