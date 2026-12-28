#!/usr/bin/env node
/**
 * Supplement current (non-classic) club squads from Wikipedia 2026–27 season pages.
 * Review transfers and missing numbers manually. Rewrites squad strings in scripts/english-clubs.mjs, then you run:
 *   npm run data:leagues
 *
 * Skips plymouth_argyle_current (hand-authored sacred XI).
 *
 * Usage:
 *   node scripts/refresh-current-squads.mjs
 *   node scripts/refresh-current-squads.mjs --only bristol_city_current,huddersfield_town_current
 *   node scripts/refresh-current-squads.mjs --dry
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLUBS } from "./english-clubs.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clubsPath = path.join(root, "scripts", "english-clubs.mjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0
  ? new Set((args[onlyIdx + 1] || "").split(",").map((s) => s.trim()).filter(Boolean))
  : null;

const SKIP = new Set(["plymouth_argyle_current"]);

/** Club article fallback when season pages lack appearance tables. */
const WIKI_CLUB = {
  arsenal_current: "Arsenal_F.C.",
  brentford_current: "Brentford_F.C.",
  chelsea_current: "Chelsea_F.C.",
  coventry_city_current: "Coventry_City_F.C.",
  ipswich_town_current: "Ipswich_Town_F.C.",
  leeds_united_current: "Leeds_United_F.C.",
  manchester_city_current: "Manchester_City_F.C.",
  manchester_united_current: "Manchester_United_F.C.",
  nottingham_forest_current: "Nottingham_Forest_F.C.",
  tottenham_hotspur_current: "Tottenham_Hotspur_F.C.",
  birmingham_city_current: "Birmingham_City_F.C.",
  burnley_current: "Burnley_F.C.",
  charlton_athletic_current: "Charlton_Athletic_F.C.",
  norwich_city_current: "Norwich_City_F.C.",
  stoke_city_current: "Stoke_City_F.C.",
};

/** Wikipedia season page title fragments (after 2026–27_ …). */
const WIKI_PAGE = {
  arsenal_current: "Arsenal_F.C._season",
  aston_villa_current: "Aston_Villa_F.C._season",
  bournemouth_current: "AFC_Bournemouth_season",
  brentford_current: "Brentford_F.C._season",
  brighton_current: "Brighton_&_Hove_Albion_F.C._season",
  chelsea_current: "Chelsea_F.C._season",
  coventry_city_current: "Coventry_City_F.C._season",
  crystal_palace_current: "Crystal_Palace_F.C._season",
  everton_current: "Everton_F.C._season",
  fulham_current: "Fulham_F.C._season",
  hull_city_current: "Hull_City_A.F.C._season",
  ipswich_town_current: "Ipswich_Town_F.C._season",
  leeds_united_current: "Leeds_United_F.C._season",
  liverpool_current: "Liverpool_F.C._season",
  manchester_city_current: "Manchester_City_F.C._season",
  manchester_united_current: "Manchester_United_F.C._season",
  newcastle_united_current: "Newcastle_United_F.C._season",
  nottingham_forest_current: "Nottingham_Forest_F.C._season",
  sunderland_current: "Sunderland_A.F.C._season",
  tottenham_hotspur_current: "Tottenham_Hotspur_F.C._season",
  birmingham_city_current: "Birmingham_City_F.C._season",
  blackburn_rovers_current: "Blackburn_Rovers_F.C._season",
  bolton_wanderers_current: "Bolton_Wanderers_F.C._season",
  bristol_city_current: "Bristol_City_F.C._season",
  burnley_current: "Burnley_F.C._season",
  cardiff_city_current: "Cardiff_City_F.C._season",
  charlton_athletic_current: "Charlton_Athletic_F.C._season",
  derby_county_current: "Derby_County_F.C._season",
  lincoln_city_current: "Lincoln_City_F.C._season",
  middlesbrough_current: "Middlesbrough_F.C._season",
  millwall_current: "Millwall_F.C._season",
  norwich_city_current: "Norwich_City_F.C._season",
  portsmouth_current: "Portsmouth_F.C._season",
  preston_north_end_current: "Preston_North_End_F.C._season",
  queens_park_rangers_current: "Queens_Park_Rangers_F.C._season",
  sheffield_united_current: "Sheffield_United_F.C._season",
  stoke_city_current: "Stoke_City_F.C._season",
  swansea_city_current: "Swansea_City_A.F.C._season",
  watford_current: "Watford_F.C._season",
  west_bromwich_albion_current: "West_Bromwich_Albion_F.C._season",
  west_ham_united_current: "West_Ham_United_F.C._season",
  wolverhampton_wanderers_current: "Wolverhampton_Wanderers_F.C._season",
  wrexham_current: "Wrexham_A.F.C._season",
  southampton_current: "Southampton_F.C._season",
  barnsley_current: "Barnsley_F.C._season",
  afc_wimbledon_current: "AFC_Wimbledon_season",
  blackpool_current: "Blackpool_F.C._season",
  bradford_city_current: "Bradford_City_A.F.C._season",
  bromley_current: "Bromley_F.C._season",
  burton_albion_current: "Burton_Albion_F.C._season",
  cambridge_united_current: "Cambridge_United_F.C._season",
  doncaster_rovers_current: "Doncaster_Rovers_F.C._season",
  huddersfield_town_current: "Huddersfield_Town_A.F.C._season",
  leicester_city_current: "Leicester_City_F.C._season",
  leyton_orient_current: "Leyton_Orient_F.C._season",
  luton_town_current: "Luton_Town_F.C._season",
  mansfield_town_current: "Mansfield_Town_F.C._season",
  mk_dons_current: "Milton_Keynes_Dons_F.C._season",
  notts_county_current: "Notts_County_F.C._season",
  oxford_united_current: "Oxford_United_F.C._season",
  peterborough_united_current: "Peterborough_United_F.C._season",
  reading_current: "Reading_F.C._season",
  sheffield_wednesday_current: "Sheffield_Wednesday_F.C._season",
  stevenage_current: "Stevenage_F.C._season",
  stockport_county_current: "Stockport_County_F.C._season",
  wigan_athletic_current: "Wigan_Athletic_F.C._season",
  wycombe_wanderers_current: "Wycombe_Wanderers_F.C._season",
};

function cleanName(raw) {
  let s = raw
    .replace(/'''''|''''|'''|''/g, "")
    .replace(/\[\[[^\]|]*\|([^\]]+)\]\]/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/[\[\]]/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Drop parenthetical disambiguators left in display names
  s = s.replace(/\s*\([^)]*\)\s*$/g, "").trim();
  return s;
}

function parseApps(token) {
  // "9+0" or " 0+3" → starts
  const m = String(token || "").trim().match(/^(\d+)\+(\d+)/);
  if (!m) return 0;
  return Number(m[1]) + Number(m[2]) * 0.35;
}

function parseNamedParams(body) {
  /** @type {Record<string, string>} */
  const params = {};
  for (const part of body.split("|")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = part.slice(eq + 1).trim();
    if (key) params[key] = val;
  }
  return params;
}

function parseEfsPlayers(wikitext) {
  const out = [];
  const re = /\{\{\s*Efs player\s*\|([^}]+)\}\}/gi;
  let m;
  while ((m = re.exec(wikitext))) {
    const params = parseNamedParams(m[1]);
    const no = Number(params.no);
    const band = (params.pos || "").toUpperCase();
    const name = cleanName(params.name || "");
    // First positional stats token after named params — often starts the apps block
    const apps = parseApps(params.lg || params.apps || "") ||
      Number((m[1].match(/\|\s*(\d+(?:\+\d+)?)\s*\|/) || [])[1]?.split("+")[0] || 0);
    // Prefer league apps from trailing |10|0| pattern after name
    const trail = m[1].match(/name\s*=\s*[^|]+\|([^}]+)$/i);
    let apps2 = apps;
    if (trail) {
      const first = trail[1].split("|").map((s) => s.trim()).find((s) => /^\d/.test(s));
      if (first) apps2 = parseApps(first) || Number(first) || apps;
    }
    if (!name || !no || !band) continue;
    out.push({ no, band, name, apps: apps2 });
  }
  return out;
}

/** {{Extended football squad player |no=1 |pos=GK |nat=... |name=... |7|0|...}} */
function parseExtendedSquadPlayers(wikitext) {
  const out = [];
  const re =
    /\{\{\s*Extended football squad player\s*\|\s*no\s*=\s*(\d+)\s*\|\s*pos\s*=\s*([A-Z]{2})\s*\|\s*nat\s*=\s*[A-Z]{3}\s*\|\s*name\s*=\s*([^|]+)\|([^|}]*)/gi;
  let m;
  while ((m = re.exec(wikitext))) {
    const no = Number(m[1]);
    const band = m[2].toUpperCase();
    const name = cleanName(m[3]);
    // apps may be plain "7" rather than "7+0"
    const appsTok = String(m[4] || "").trim();
    const apps = parseApps(appsTok) || Number(appsTok.match(/^\d+/)?.[0] || 0);
    if (!name || !no) continue;
    out.push({ no, band, name, apps });
  }
  return out;
}

/** {{Fb si player |p={{sortname|First|Last}} |n=1 |pos=GK |...}} — usually one line. */
function parseFbSiPlayers(wikitext) {
  const out = [];
  for (const line of wikitext.split("\n")) {
    if (!/\{\{\s*Fb si player/i.test(line)) continue;
    const sort = line.match(/\{\{\s*sortname\s*\|\s*([^}|]+)\s*\|\s*([^}|]+)\s*\}\}/i);
    const n = line.match(/\|\s*n\s*=\s*(\d+)/i);
    const pos = line.match(/\|\s*pos\s*=\s*([A-Z]{2})/i);
    const apps = line.match(/\|\s*a\s*=\s*(\d+)/i);
    const name = cleanName(sort ? `${sort[1]} ${sort[2]}` : "");
    if (!name || !n || !pos) continue;
    out.push({ no: Number(n[1]), band: pos[1].toUpperCase(), name, apps: Number(apps?.[1] || 0) });
  }
  return out;
}

/** {{Fs player|...}} / {{football squad player|...}} on club articles. */
function parseFsPlayers(wikitext) {
  const out = [];
  const re = /\{\{\s*(?:Fs player|football squad player)\s*\|([^}]+)\}\}/gi;
  let m;
  while ((m = re.exec(wikitext))) {
    const params = parseNamedParams(m[1]);
    const no = Number(params.no);
    const band = (params.pos || "").toUpperCase();
    const name = cleanName(params.name || "");
    if (!name || !no || !band) continue;
    // No apps on club page — prefer lower numbers slightly for XI seeding
    out.push({ no, band, name, apps: Math.max(0, 40 - no) });
  }
  return out;
}

function parseWikiPlayers(wikitext) {
  const parsers = [parseEfsPlayers, parseExtendedSquadPlayers, parseFbSiPlayers, parseFsPlayers];
  let best = [];
  for (const fn of parsers) {
    const got = fn(wikitext);
    if (got.length > best.length) best = got;
  }
  // Prefer appearance-based tables; Fs club-page list is last resort.
  if (best.length >= 11) return best;
  const fs = parseFsPlayers(wikitext);
  return fs.length >= best.length ? fs : best;
}

async function fetchWikiTitle(title) {
  const url =
    "https://en.wikipedia.org/w/api.php?action=parse&prop=wikitext&format=json&page=" +
    encodeURIComponent(title);
  let lastErr = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "FPC-squad-refresh/1.0 (local game data; contact: local)" },
      });
      if (res.status === 429) {
        lastErr = new Error("HTTP 429");
        await sleep(8000 * attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(json.error.info || json.error.code);
      return json.parse.wikitext["*"];
    } catch (err) {
      lastErr = err;
      await sleep(2500 * attempt);
    }
  }
  throw lastErr || new Error("fetch failed");
}

async function fetchWiki(pageSuffix, clubId) {
  // Do not bring back last season’s departures.
  const titles = [`2026–27_${pageSuffix}`];
  if (WIKI_CLUB[clubId]) titles.push(WIKI_CLUB[clubId]);
  let lastErr = null;
  for (const title of titles) {
    try {
      const wt = await fetchWikiTitle(title);
      const players = parseWikiPlayers(wt);
      if (players.length >= 11) return { wt, title, players };
      lastErr = new Error(`only ${players.length} wiki players on ${title}`);
    } catch (err) {
      lastErr = err;
    }
    await sleep(800);
  }
  throw lastErr || new Error("fetch failed");
}

// Appearance tables do not identify a player's side or formation slot.
// Preserve the curated XI, captain, reserve order and specialist roles.
function buildSquadString(players, club) {
  const rows = club.squad.split(";");
  const numbers = new Set(rows.map(row => parseInt(row, 10)));
  const key = name => name.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const names = new Set(rows.map(row => key(row.split(" ").slice(2).join(" "))));
  for (const { no, band, name } of players) {
    const pos = { GK: "GK", DF: "CB", MF: "CM", FW: "ST" }[band];
    if (!pos || !Number.isInteger(no) || no < 1 || no > 99 || !name || /[{};"|]/.test(name)) continue;
    if (numbers.has(no) || names.has(key(name))) continue;
    rows.push(`${no} ${pos} ${name}`);
    numbers.add(no);
    names.add(key(name));
  }
  return rows.join(";");
}

function replaceSquadInSource(source, clubId, newSquad) {
  // Match: c("id", ... "formation",\n    "OLD_SQUAD"
  const idRe = clubId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `(c\\("${idRe}"[\\s\\S]*?\\n\\s*")([^"]+)(")`,
    "m",
  );
  // More precise: the squad is the long quoted string after formation
  const re2 = new RegExp(
    `(c\\("${idRe}",\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*\\d+,\\s*"[^"]+",\\s*"[^"]+",\\s*"[^"]+",\\s*\\n\\s*")([^"]+)(")`,
  );
  if (!re2.test(source)) {
    throw new Error(`Could not locate squad string for ${clubId}`);
  }
  return source.replace(re2, `$1${newSquad}$3`);
}

async function main() {
  let source = fs.readFileSync(clubsPath, "utf8");
  const targets = CLUBS.filter((c) => {
    if (SKIP.has(c.id)) return false;
    if (only && !only.has(c.id)) return false;
    return true;
  });

  let ok = 0;
  let fail = 0;
  const report = [];

  for (const club of targets) {
    try {
      const page = WIKI_PAGE[club.id];
      if (!page) throw new Error("no wiki mapping");
      const fetched = await fetchWiki(page, club.id);
      const squad = buildSquadString(fetched.players, club);
      const sourceTag = fetched.title;
      await sleep(1800);

      // sanity: 11+ rows
      const rows = squad.split(";").filter(Boolean);
      if (rows.length < 14) throw new Error(`short squad ${rows.length}`);

      if (!dry) source = replaceSquadInSource(source, club.id, squad);
      console.log(`  ok  ${club.id.padEnd(36)} ← ${sourceTag} (${rows.length})`);
      report.push({ id: club.id, ok: true, sourceTag, n: rows.length });
      ok++;
    } catch (err) {
      console.warn(`  fail ${club.id}  ${err.message}`);
      report.push({ id: club.id, ok: false, err: err.message });
      fail++;
      await sleep(200);
    }
  }

  if (!dry) {
    fs.writeFileSync(clubsPath, source);
    fs.writeFileSync(
      path.join(root, "scripts", "squad-refresh-report.json"),
      JSON.stringify({ at: new Date().toISOString(), ok, fail, report }, null, 2),
    );
  }

  console.log(`Done. ok=${ok} fail=${fail}${dry ? " (dry)" : ""}`);
  if (fail && ok === 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
