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
  if (player.secondaryPositions?.some(p=>p===pos)) return overall-2;
  // A seven-a-side wide midfielder plays much of the winger's role.
  if ((pos==="LM" && primary==="LW") || (pos==="RM" && primary==="RW") ||
      (pos==="CM" && (primary==="DM" || primary==="AM")) ||
      (pos==="LB" && primary==="LWB") || (pos==="RB" && primary==="RWB")) return overall-3;
  if (alternatives[pos]?.includes(primary)) return overall-7;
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

/** Keep the keeper and three leading outfielders. Only rotate close
 * alternatives, always starting from the best side to avoid gradual drift. */
export function rotateSeven(squad:Candidate[], formation="2-3-1", previous:string[]=[], random=Math.random):SoccerLineup {
  const best=soccerLineup(squad,{formation,starters:[]});
  const pool=new Map(squad.map(p=>[p.player.id,p]));
  const ids=new Set(best.starters.map(s=>s.playerId));
  const rotate=best.starters.slice(1).sort((a,b)=>pool.get(a.playerId)!.overall-pool.get(b.playerId)!.overall).slice(0,3);
  const options:{slot:string;id:string;weight:number}[]=[];
  for (const {slot,playerId} of rotate) {
    const starter=pool.get(playerId)!;
    for (const [id,p] of pool) {
      if (ids.has(id) || p.player.primaryPosition==="GK" || starter.overall-p.overall>6) continue;
      const loss=suitability(starter,slot)-suitability(p,slot);
      if (loss<=6) options.push({slot,id,weight:7-loss});
    }
  }
  // Avoid repeating the previous seven when another viable swap exists.
  const fresh=options.filter(o=>!previous.includes(o.id));
  if (!fresh.length && previous.length) return best;
  const choices=fresh;
  let draw=random()*choices.reduce((total,o)=>total+o.weight,0);
  for (const option of choices) {
    draw-=option.weight;
    if (draw<0) {
      best.starters.find(s=>s.slot===option.slot)!.playerId=option.id;
      break;
    }
  }
  return best;
}
