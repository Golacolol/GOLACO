// Apply changes by directed fixture, never by matchday or the reverse leg.
// Retain the checked-in calendar when a feed is unavailable or incomplete.
const leagues = ["Premier League", "Championship", "League One", "La Liga", "Serie A"];
const codes = ["PREMIER_LEAGUE", "CHAMPIONSHIP", "LEAGUE_ONE", "LA_LIGA", "SERIE_A"];
function validDate(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
}
const key = m => m.homeTeamId + "/" + m.awayTeamId;

export function updateCalendar(previous, incoming, teams, today) {
  const matches = [];
  let changed = 0;
  for (const [index, competition] of leagues.entries()) {
    const clubs = new Set(teams.filter(t => t.teamType === "CURRENT_TEAM" && t.league === codes[index]).map(t => t.id));
    const baseline = previous.matches.filter(m => m.competition === competition);
    const rows = new Map(baseline.map(m => [key(m), m]));
    const changes = [];
    for (const m of incoming) {
      if (typeof m.played !== "boolean" || !validDate(m.date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time) ||
          m.competition !== competition || !clubs.has(m.homeTeamId) || !clubs.has(m.awayTeamId) ||
          m.homeTeamId === m.awayTeamId || m.date < "2026-08-01" || m.date > "2027-05-31") continue;
      const old = rows.get(key(m));
      if (m.played) {
        if (m.date > today || ![m.homeScore, m.awayScore].every(n => Number.isInteger(n) && n >= 0)) continue;
      } else if (old?.played || m.date < today) continue;
      if (old && ["date","time","played","homeScore","awayScore"].every(k => old[k] === m[k])) continue;
      rows.set(key(m), m);
      changes.push(m);
    }
    // A complete English results + listings feed can omit postponed games.
    // Do not carry their old dates into a new calendar or discard played scores.
    const feed = new Set(incoming.filter(m => m.competition === competition &&
      clubs.has(m.homeTeamId) && clubs.has(m.awayTeamId) && rows.get(key(m))?.date === m.date).map(key));
    if (index < 3 && feed.size >= clubs.size * (clubs.size - 1) * .95) {
      for (const [id, m] of rows) {
        if (!m.played && !feed.has(id) && m.date < today) {
          console.log("Unscheduled:", index, m.homeTeamId, m.awayTeamId);
          rows.delete(id);
          changes.push(m);
        }
      }
    }
    const busy = new Map();
    const stale = new Set();
    let valid = true;
    for (const m of rows.values()) {
      for (const id of [m.homeTeamId, m.awayTeamId]) {
        const slot = m.date + "/" + id;
        const other = busy.get(slot);
        if (other) {
          console.warn("Calendar clash", slot, key(other), key(m));
          if (other.played === m.played) valid = false;
          else stale.add(key(other.played ? m : other));
        }
        busy.set(slot, m);
      }
    }
    for (const id of stale) rows.delete(id);
    for (const m of changes) if (rows.has(key(m))) console.log("Fixture:", index, m.date, m.time, m.homeTeamId, m.awayTeamId,
      m.played ? m.homeScore + "-" + m.awayScore : "scheduled");
    if (!valid) {
      console.warn(competition + ": rejected conflicting match dates");
      matches.push(...baseline);
      continue;
    }
    matches.push(...rows.values());
    changed += changes.length;
    console.log(competition, rows.size, "matches,", changes.length, "changes");
  }
  if (!changed) return previous;
  matches.sort((a,b) => a.date.localeCompare(b.date) || String(a.time ?? "").localeCompare(String(b.time ?? "")));
  return { ...previous, matches, asOf: matches.filter(m => m.played).at(-1)?.date ?? previous.asOf, refreshedAt: new Date().toISOString() };
}
