import type { TeamRecord } from "../schema";

/** Preserve suffixes such as Istanbul, without abbreviating dates in club names. */
export function shortEraName(name:string):string {
  return name.replace(/\s+[—–-]\s+(?:19|20)(\d{2})(?:[\/–-](?:19|20)?(\d{2}))?\b/,
    (_,year:string,end?:string)=>" '"+year+(end ? "/"+end : ""));
}

export function scoreEra(team:Pick<TeamRecord,"name"|"historicSeason">):string {
  const suffix=shortEraName(team.name ?? "").match(/ '(\d{2}(?:\/\d{2})?)\b/);
  if (suffix) return suffix[1]!;
  const date=/^(?:19|20)(\d{2})(?:[\/–-](?:19|20)?(\d{2}))?$/.exec(team.historicSeason ?? "");
  return date ? date[1]+(date[2] ? "/"+date[2] : "") : "";
}
