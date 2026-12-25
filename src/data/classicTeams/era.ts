import type { TeamRecord } from "../schema";

/** Canonical display for authored and previously saved Classic team labels. */
export function shortEraName(name:string):string {
  const season=/(?:\s*[—–-]\s*|\s+)['’]?(?:19|20)?(\d{2})\s*[\/–-]\s*(?:19|20)?(\d{2})\b.*$/.exec(name);
  if (season) return name.slice(0,season.index)+" "+season[1]+"/"+season[2];
  const single=/(?:\s*[—–-]\s*|\s+)(?:19|20|['’])(\d{2})\b(?:\s+.*)?$/.exec(name);
  return single ? name.slice(0,single.index)+" '"+single[1] : name;
}

export function scoreEra(team:Pick<TeamRecord,"name"|"historicSeason">):string {
  const suffix=shortEraName(team.name ?? "").match(/ (?:'(\d{2})|(\d{2}\/\d{2}))$/);
  if (suffix) return suffix[1] ?? suffix[2]!;
  const date=/^(?:19|20)(\d{2})(?:[\/–-](?:19|20)?(\d{2}))?$/.exec(team.historicSeason ?? "");
  return date ? date[1]+(date[2] ? "/"+date[2] : "") : "";
}
