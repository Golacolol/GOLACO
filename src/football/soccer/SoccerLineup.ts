import type { PlayerRecord, LineupRecord } from "../../data/schema";

import { getFormation, isSoccerFormation, slotRole } from "../teams/Formation";

interface Candidate {
  player: Pick<PlayerRecord,"id"|"primaryPosition"|"secondaryPositions">;
  overall: number;
}

export type SoccerLineup = Pick<LineupRecord,"formation"|"starters">;

const alternatives: Record<string,string[]> = {
  CB:["LB","RB","DM"], LB:["LWB","CB"], RB:["RWB","CB"],
  LM:["LW","LWB","CM"], RM:["RW","RWB","CM"], CM:["DM","AM","LM","RM"],
  ST:["LW","RW","AM"],
};

function suitability({player,overall}: Candidate, slot:string) {
  const pos = slot.replace(/^[LR](CB|CM|ST)$/, "$1");
  const primary = player.primaryPosition;
  if ((pos==="GK") !== (primary==="GK")) return overall-10000;
  if (primary===pos) return overall;
  if (player.secondaryPositions?.some(p=>p===pos)) return overall-4;
  if (alternatives[pos]?.includes(primary)) return overall-16;
  return overall-(slotRole(primary)===slotRole(pos)?28:55);
}

export function soccerLineup(squad:Candidate[], saved?:SoccerLineup): SoccerLineup {
  const formation = saved && isSoccerFormation(saved.formation) ? saved.formation : "2-3-1";
  const slots = getFormation(formation);
  const pool = new Map(squad.map(p=>[p.player.id,p]));
  if (saved && saved.starters.length===7 && new Set(saved.starters.map(s=>s.playerId)).size===7 &&
      slots.every((slot,i)=>saved.starters[i].slot===slot.id && pool.has(saved.starters[i].playerId))) return saved;

  // Each mask represents occupied positions. Descending order uses each player once,
  // keeping versatile players available for roles that have fewer good alternatives.
  const scores = new Float64Array(128).fill(-Infinity);
  const picks: string[][] = Array.from({length:128},()=>[]);
  scores[0]=0;
  for (const [id,p] of pool) {
    const fit = slots.map(slot=>suitability(p,slot.id));
    for (let mask=126;mask>=0;mask--) {
      if (scores[mask]===-Infinity) continue;
      for (let i=0;i<7;i++) {
        const next = mask | (1<<i);
        const score = scores[mask]+fit[i];
        if (next===mask || score<=scores[next]) continue;
        scores[next]=score;
        picks[next]=picks[mask].slice();
        picks[next][i]=id;
      }
    }
  }
  if (scores[127]===-Infinity) throw new Error("SOCCER requires at least seven distinct players");
  return {formation, starters:slots.map(({id},i)=>({slot:id,playerId:picks[127][i]}))};
}
