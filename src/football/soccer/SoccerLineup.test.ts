import { expect,it } from "vitest";

import { rotateSeven, soccerLineup } from "./SoccerLineup";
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

it("prefers a strong winger over a weaker specialist and rotates only comparable players",()=>{
  const pool=(["GK","CB","CB","LM","RM","CM","ST","LW","CB","CM","ST","GK"] as const).map(
    (primaryPosition,i)=>({player:{id:String(i),primaryPosition,secondaryPositions:[]},overall:[90,87,78,76,81,78,92,89,76,75,61,70][i]!}));
  const ids=(line:ReturnType<typeof soccerLineup>)=>line.starters.map(p=>p.playerId);
  const best=ids(soccerLineup(pool));
  expect(best).toContain("7");
  expect(best).not.toContain("3");
  const one=ids(rotateSeven(pool,"2-3-1",best,()=>0));
  const two=ids(rotateSeven(pool,"2-3-1",one,()=>0));
  expect(new Set(one)).not.toEqual(new Set(two));
  for(const team of [one,two]) {
    expect(new Set(team).size).toBe(7);
    expect(team).toEqual(expect.arrayContaining(["0","1","6","7"]));
    expect(team.filter(id=>best.includes(id))).toHaveLength(6);
    expect(team).not.toContain("10");
  }
  const thin=pool.filter(p=>best.includes(p.player.id) || p.player.id==="10");
  expect(ids(rotateSeven(thin))).toEqual(best);
});
