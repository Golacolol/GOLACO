import { refreshedLeagueClub, refreshSavedXI } from "../data/refreshSavedXI";
import { calibrateLeagueOne, restoreUneditedSkills } from "../data/LeagueOneRatings";
import { shortEraName } from "../data/classicTeams/era";
import { weatherAllowedAt } from "../football/environment/Environment";
import type {
  AdvertisingBoardRecord,
  FixtureRecord,
  LineupRecord,
  PlayerRecord,
  StadiumRecord,
  StoryRecord,
  TeamMembership,
  TeamRecord,
} from "../data/schema";
import { resolvePlayerRatings } from "../football/players/PlayerStats";
import type { SaveManager, SetPieceChoices } from "./SaveManager";
import { DEFAULT_TEAM_ID } from "../football/constants";
import { applyMiTeamToDb } from "../football/miteam/MiTeam";
import {
  ARGYLE_101_ABBREVIATION,
  ARGYLE_101_ERA,
  ARGYLE_101_FORMATION,
  ARGYLE_101_LINEUP,
  ARGYLE_101_MEMBERSHIPS,
  ARGYLE_101_NAME,
  ARGYLE_101_PLAYERS,
  ARGYLE_101_TEAM_ID,
} from "../data/argyle101";
import {
  ARGYLE_FANS_ABBREVIATION,
  ARGYLE_FANS_ERA,
  ARGYLE_FANS_FORMATION,
  ARGYLE_FANS_LINEUP,
  ARGYLE_FANS_MEMBERSHIPS,
  ARGYLE_FANS_NAME,
  ARGYLE_FANS_PLAYERS,
  ARGYLE_FANS_TEAM_ID,
} from "../data/argyleFansXi";
import { hellasVerona } from "../data/hellasVerona";
import { CLASSIC_TEAM_DEFINITIONS, buildClassicTeamArtifacts, getClassicTeamDefinition } from "../data/classicTeams";
import { buildEnglishLeagueFixtures, nextFixtureForTeam, todayIso } from "../data/leagueSchedule";
import { applyTacticsToLineup, type TeamTacticsSave } from "../football/teams/TeamTactics";
import { loadAssetPackManifest, resolvePlayerPortraitUrl } from "../data/AssetPack";
import { restoreCompoundSurname } from "../data/surname";
import { seasonTeam, seasonPlayer, mergeSavedPlayer, mergeSavedTeam } from "../data/SeasonDetails";
import playersData from "../../public/data/players.json";
import teamsData from "../../public/data/teams.json";
import membershipsData from "../../public/data/teamMemberships.json";
import lineupsData from "../../public/data/lineups.json";
import fixturesData from "../../public/data/fixtures.json";
import stadiumsData from "../../public/data/stadiums.json";
import advertisingData from "../../public/data/advertising.json";
import storiesData from "../../public/data/stories.json";

export interface SquadPlayer {
  player: PlayerRecord;
  membership: TeamMembership;
  attrs: PlayerRecord;
  overall: number;
  shirtNumber: number;
}

export class GameDatabase {
  setPiecesByTeam: SetPieceChoices = {};
  players = new Map<string, PlayerRecord>();
  teams = new Map<string, TeamRecord>();
  memberships: TeamMembership[] = [];
  lineups: LineupRecord[] = [];
  fixtures: FixtureRecord[] = [];
  stadiums = new Map<string, StadiumRecord>();
  advertising: AdvertisingBoardRecord[] = [];
  stories: StoryRecord[] = [];
  userTeamId = DEFAULT_TEAM_ID;
  private attractIndex = 0;
  private fixtureTemplate: FixtureRecord | null = null;
  /** Stable casual opponent for Classic sides (no league calendar). */
  private classicFriendlyAwayByHome = new Map<string, string>();

  static async load(save: SaveManager): Promise<GameDatabase> {
    const db = new GameDatabase();
    const players = (playersData as PlayerRecord[]).map(seasonPlayer);
    const teams = (teamsData as TeamRecord[]).map(seasonTeam);
    const memberships = (membershipsData as TeamMembership[]).map(m => ({...m}));
    const lineups = (lineupsData as LineupRecord[]).map(l => ({...l, starters:l.starters.map(s => ({...s}))}));
    calibrateLeagueOne(players, teams, lineups, memberships);
    const fixtures = fixturesData as FixtureRecord[];
    const stadiums = stadiumsData as StadiumRecord[];
    const advertising = advertisingData as AdvertisingBoardRecord[];
    const stories = storiesData as StoryRecord[];

    for (const p of players) db.players.set(p.id, p);
    for (const t of teams) db.teams.set(t.id, t);
    db.memberships = memberships;
    db.lineups = lineups;
    db.fixtureTemplate = fixtures[0] ?? null;
    db.fixtures = buildEnglishLeagueFixtures(teams, fixtures[0], (teamId) => db.defaultLineupId(teamId));
    if (!db.fixtures.length) db.fixtures = fixtures;
    for (const s of stadiums) db.stadiums.set(s.id, s);
    db.advertising = advertising;
    db.stories = stories;
    // Authored squads first; then save overlays player/membership edits so they persist.
    db.applyArgyleFansXi();
    db.applyArgyle101();
    db.applyClassicTeams();
    // Register the friendly-only side after building league calendars, before save overrides.
    const verona = hellasVerona();
    db.teams.set(verona.team.id, verona.team);
    for (const player of verona.players) db.players.set(player.id, player);
    db.memberships.push(...verona.memberships);
    db.lineups.push(verona.lineup);
    db.applySave(save);
    // Re-assert Argyle classic/fans display names after save — old saves used
    // "101" / "FANSXI" (and variants) that forked the Classics Club dial.
    db.applyArgyleFansXi();
    db.applyArgyle101();
    // Rebuilt named squads still honour explicit Kit Select customisation.
    for (const saved of save.data.memberships as TeamMembership[]) {
      if (!saved?.shirtPrint) continue;
      const entry = db.memberships.find(m => m.teamId === saved.teamId && m.playerId === saved.playerId && !m.to);
      if (entry) Object.assign(entry, {shirtNumber:saved.shirtNumber, shirtPrint:saved.shirtPrint});
    }
    for (const player of db.players.values()) {
      player.displayName = restoreCompoundSurname(player.name, player.displayName || player.name);
    }
    await db.applyAssetPack();
    for (const team of db.teams.values()) {
      if (isClassicMenuTeam(team)) team.name=shortEraName(team.name);
    }
    return db;
  }

  /**
   * Apply asset-pack manifest mappings only (avoids mass 404s for missing files).
   * Drop-in convention paths are still tried at render time via Portrait helpers
   * when a player/team id is known and the file exists.
   */
  private async applyAssetPack(): Promise<void> {
    const pack = await loadAssetPackManifest();
    for (const [id, url] of Object.entries(pack.players ?? {})) {
      const player = this.players.get(id);
      if (!player || player.appearance?.portraitAsset) continue;
      player.appearance = { ...player.appearance, portraitAsset: url };
    }
    for (const [id, url] of Object.entries(pack.crests ?? {})) {
      const team = this.teams.get(id);
      if (!team || team.badgeAsset) continue;
      team.badgeAsset = url;
    }
    // Convention fallbacks for records that still have nothing set.
    for (const player of this.players.values()) {
      if (player.appearance?.portraitAsset) continue;
      const resolved = resolvePlayerPortraitUrl(player.id, null);
      // Only use pack fallback pool here — not every conventional path (404 spam).
      if (resolved && (pack.fallbackPortraits ?? []).includes(resolved)) {
        player.appearance = { ...player.appearance, portraitAsset: resolved };
      }
    }
  }

  private applyNamedSquad(options: {
    teamId: string;
    playerPrefix: string;
    players: PlayerRecord[];
    memberships: TeamMembership[];
    lineup: LineupRecord;
    formation: string;
    rename?: { name: string; abbreviation: string; historicSeason?: string };
  }): void {
    for (const player of options.players) {
      const existing = this.players.get(player.id);
      if (!existing) {
        this.players.set(player.id, player);
        continue;
      }
      // Named-squad TS is source of truth for ratings/position; keep enriched bios + portraits from JSON.
      this.players.set(player.id, {
        ...existing,
        ...player,
        id: player.id,
        heightCm: existing.heightCm ?? player.heightCm,
        weightKg: existing.weightKg ?? player.weightKg,
        age: existing.age ?? player.age,
        appearance: {
          ...player.appearance,
          ...existing.appearance,
          // Refresh the Fans kit models in old saves, preserving player editor overrides.
          ...(options.teamId === ARGYLE_FANS_TEAM_ID && !existing.appearance?.customLook
            ? { skinTone: player.appearance?.skinTone } : {}),
          portraitAsset: existing.appearance?.portraitAsset ?? player.appearance?.portraitAsset ?? null,
          birthplace: existing.appearance?.birthplace ?? player.appearance?.birthplace,
          heightScale: existing.appearance?.heightScale ?? player.appearance?.heightScale,
        },
      });
    }
    // Always refresh named-squad memberships + default XI from TS (shirt numbers / slots).
    // Saved formation edits overlay later via applyTeamTactics.
    this.memberships = this.memberships.filter((m) => m.teamId !== options.teamId).concat(options.memberships.map(m => ({...m})));
    this.lineups = this.lineups.filter((l) => l.teamId !== options.teamId).concat({
      ...options.lineup,
      starters: options.lineup.starters.map((s) => ({ ...s })),
    });
    const team = this.teams.get(options.teamId);
    if (team) {
      team.defaultFormation = options.formation;
      if (options.rename) {
        team.name = options.rename.name;
        team.abbreviation = options.rename.abbreviation;
        if (options.rename.historicSeason !== undefined) team.historicSeason = options.rename.historicSeason;
      }
    }
  }

  private applyArgyleFansXi(): void {
    this.applyNamedSquad({
      teamId: ARGYLE_FANS_TEAM_ID,
      playerPrefix: "player_fan_",
      players: ARGYLE_FANS_PLAYERS,
      memberships: ARGYLE_FANS_MEMBERSHIPS,
      lineup: ARGYLE_FANS_LINEUP,
      formation: ARGYLE_FANS_FORMATION,
      rename: { name: ARGYLE_FANS_NAME, abbreviation: ARGYLE_FANS_ABBREVIATION, historicSeason: ARGYLE_FANS_ERA },
    });
  }

  private applyArgyle101(): void {
    this.applyNamedSquad({
      teamId: ARGYLE_101_TEAM_ID,
      playerPrefix: "player_101_",
      players: ARGYLE_101_PLAYERS,
      memberships: ARGYLE_101_MEMBERSHIPS,
      lineup: ARGYLE_101_LINEUP,
      formation: ARGYLE_101_FORMATION,
      rename: { name: ARGYLE_101_NAME, abbreviation: ARGYLE_101_ABBREVIATION, historicSeason: ARGYLE_101_ERA },
    });
  }

  private applyClassicTeams(): void {
    for (const def of CLASSIC_TEAM_DEFINITIONS) {
      const built = buildClassicTeamArtifacts(def);
      // Ensure team shell exists (historics are not in English league JSON).
      if (!this.teams.has(def.teamId)) {
        this.teams.set(def.teamId, built.team);
      } else {
        const existing = this.teams.get(def.teamId)!;
        this.teams.set(def.teamId, {
          ...existing,
          ...built.team,
          id: def.teamId,
        });
      }
      // Always replace classic squads so authored V1 data wins over any stubs.
      for (const player of built.players) {
        this.players.set(player.id, player);
      }
      this.memberships = this.memberships.filter((m) => m.teamId !== def.teamId).concat(built.memberships);
      this.lineups = this.lineups.filter((l) => l.teamId !== def.teamId).concat(built.lineup);
      const team = this.teams.get(def.teamId);
      if (team) {
        team.defaultFormation = def.formation;
        team.name = def.displayName;
        team.abbreviation = def.abbreviation;
        team.historicSeason = def.season;
        team.teamType = built.team.teamType;
        delete (team as { league?: string }).league;
      }
    }
    this.applyClassicDeluxeStadiums();
  }

  /** Keep the local grounds at their authored scale. */
  private applyClassicDeluxeStadiums(): void {
    for (const def of CLASSIC_TEAM_DEFINITIONS) {
      if (def.teamId.includes("plymouth_argyle") || def.stadiumId === "home_park") continue;
      const stadium = this.stadiums.get(def.stadiumId);
      if (!stadium || stadium.venueType === "SMALL_STADIUM" || stadium.standConfiguration === "deluxe") continue;
      this.stadiums.set(def.stadiumId, { ...stadium, standConfiguration: "deluxe" });
    }
  }

  private applySave(save: SaveManager): void {
    this.setPiecesByTeam = structuredClone(save.data.setPiecesByTeam ?? {});
    const originals = new Map((playersData as PlayerRecord[]).map(p => [p.id, p]));
    const clubs = new Map((teamsData as TeamRecord[]).map(t => [t.id, t]));
    for (const p of save.data.players as PlayerRecord[]) {
      if (!p?.id) continue;
      const old = originals.get(p.id);
      const current = this.players.get(p.id);
      const merged = old && current ? mergeSavedPlayer(old, current, p) : { ...current, ...p };
      if (!old && current && p.id.startsWith("classic_")) {
        // Former placeholder positions can even turn an outfielder into a keeper.
        if (p.primaryPosition !== current.primaryPosition) Object.assign(merged, current);
        merged.appearance = { ...current.appearance, ...p.appearance };
        if (!p.appearance?.customLook && p.appearance?.skinTone === .5)
          merged.appearance.skinTone = current.appearance?.skinTone;
      }
      if (old && current) restoreUneditedSkills(old, current, p, merged);
      this.players.set(p.id, merged);
    }
    for (const t of save.data.teams as TeamRecord[]) {
      if (!t?.id) continue;
      const old = clubs.get(t.id);
      const current = this.teams.get(t.id);
      const merged = old && current ? mergeSavedTeam(old, current, t) : { ...current, ...t };
      if (current && (refreshedLeagueClub(t.id) || getClassicTeamDefinition(t.id))) merged.defaultFormation = current.defaultFormation;
      // Stadium choice is a menu override. Saved kits may carry obsolete home grounds.
      if (current) merged.defaultStadiumId = current.defaultStadiumId;
      // Older classic saves stored plain shirts. Preserve edited kits.
      const kit = t.defaultKit, original = current?.defaultKit;
      if (!old && t.id.startsWith("classic_") && original?.pattern && kit &&
          !kit.pattern && !kit.shirtAsset && !kit.trim && kit.shirt===original.shirt) {
        merged.defaultKit = {...kit,pattern:original.pattern,trim:original.trim};
      }
      this.teams.set(t.id, merged);
    }
    if (save.data.memberships.length) {
      // Overlay saved memberships onto authored squads so shirt/role edits persist.
      for (const raw of save.data.memberships as TeamMembership[]) {
        if (!raw?.playerId || !raw?.teamId) continue;
        const i = this.memberships.findIndex((m) => m.teamId === raw.teamId && m.playerId === raw.playerId);
        if (getClassicTeamDefinition(raw.teamId)) {
          // Saved copies of the old squads include departed players, positional
          // shirt numbers and an automatic captain. Keep explicit kit edits.
          if (i >= 0) {
            const current = this.memberships[i];
            const taken = this.memberships.some(m => m.teamId === raw.teamId &&
              m.playerId !== raw.playerId && m.shirtNumber === raw.shirtNumber);
            this.memberships[i] = { ...current, ...raw, captain: current.captain, squadRole: current.squadRole,
              shirtNumber: taken ? current.shirtNumber : raw.shirtNumber };
          }
          continue;
        }
        if (refreshedLeagueClub(raw.teamId)) {
          // Shirt edits survive a refresh. Do not reintroduce departed players or stale roles.
          if (i >= 0) {
            const current = this.memberships[i];
            const oldNumber = raw.playerId.endsWith("_" + raw.shirtNumber) && !raw.shirtPrint;
            this.memberships[i] = { ...current, ...raw, squadRole: current.squadRole, captain: current.captain,
              shirtNumber: oldNumber ? current.shirtNumber : raw.shirtNumber };
          }
          continue;
        }
        if (raw.teamId === DEFAULT_TEAM_ID && raw.playerId.startsWith("player_arg_")) {
          // Old saves copied the entire squad, including departures and former shirt numbers.
          if (i < 0) continue;
          const current = this.memberships[i];
          const oldNumber = raw.playerId === "player_arg_boateng" && raw.shirtNumber === 19;
          this.memberships[i] = { ...current, ...raw, squadRole:current.squadRole,
            captain:current.captain, shirtNumber:oldNumber && !raw.shirtPrint ? current.shirtNumber : raw.shirtNumber };
          continue;
        }
        if (i >= 0) this.memberships[i] = { ...this.memberships[i], ...raw };
        else this.memberships.push(raw);
      }
      this.migrateArgyleFansShirtNumbers();
    }
    const savedTeam = (save.data.settings as { defaultTeamId?: string }).defaultTeamId;
    if (savedTeam && this.teams.has(savedTeam)) this.userTeamId = savedTeam;
    if (save.data.settings.leagueProgression && save.data.playedListedFixture && save.data.fixtures.length) {
      this.applyCareerFixtures(save.data.fixtures as FixtureRecord[]);
    } else {
      this.overlayUserFixtureResults(save.data.fixtures as FixtureRecord[]);
    }
    if (save.data.advertising.length) this.advertising = save.data.advertising as AdvertisingBoardRecord[];
    const argyle = save.data.teamTactics?.[DEFAULT_TEAM_ID];
    if (argyle?.starters?.length) {
      const available = new Set(this.membershipsForTeam(DEFAULT_TEAM_ID).map(m => m.playerId));
      const oldXI = ["cooper","sorinola","pleguezuelo","mitchell","edwards","watts","white","ibrahim","curtis","people","evans"];
      const oldDefault = argyle.selection === "4-4-2-W" && argyle.starters.length === 11 &&
        argyle.starters.every((s,i) => s.playerId === "player_arg_" + oldXI[i] && !s.offsetX && !s.offsetZ);
      if (oldDefault || argyle.starters.some(s => !available.has(s.playerId))) {
        const latest = this.getLineup(undefined, DEFAULT_TEAM_ID);
        argyle.selection = argyle.formation = "3-4-1-2";
        argyle.starters = latest.starters.map(s => ({...s}));
      }
    }
    for (const [id, tactics] of Object.entries(save.data.teamTactics ?? {})) {
      if (!tactics?.starters?.length || !(refreshedLeagueClub(id) || getClassicTeamDefinition(id))) continue;
      refreshSavedXI(tactics, this.getLineup(undefined, id), new Set(this.membershipsForTeam(id).map(m => m.playerId)));
    }
    this.scrubStaleArgyleFansTactics(save);
    this.applyTeamTactics(save.data.teamTactics ?? {});
    this.migrateArgyleFansStartingXi();
    applyMiTeamToDb(this, save);
  }

  /** Overlay persisted formation / play-style / USER tactics onto authored lineups. */
  applyTeamTactics(tacticsByTeam: Record<string, TeamTacticsSave>): void {
    for (const [teamId, tactics] of Object.entries(tacticsByTeam)) {
      if (!tactics?.starters?.length || !this.teams.has(teamId)) continue;
      const lineup = this.lineups.find((l) => l.teamId === teamId);
      if (!lineup) continue;
      applyTacticsToLineup(lineup, tactics);
    }
  }

  /** Drop pre-Sparks Fans XI tactics so authored Doo/Life/Sparks XI can load. */
  private scrubStaleArgyleFansTactics(save: SaveManager): void {
    const tactics = save.data.teamTactics?.[ARGYLE_FANS_TEAM_ID];
    if (!tactics?.starters?.length) return;
    if (!this.isStaleArgyleFansXi(tactics.starters)) return;
    delete save.data.teamTactics[ARGYLE_FANS_TEAM_ID];
    save.save();
  }

  /** True when saved XI still has Life starting / Doo at centre-back / Sparks benched. */
  private isStaleArgyleFansXi(starters: { playerId: string; slot: string }[]): boolean {
    const byId = new Map(starters.map((s) => [s.playerId, s.slot]));
    const dooSlot = byId.get("player_fan_v_doo");
    return (
      byId.has("player_fan_a_life") ||
      dooSlot === "LCB" ||
      dooSlot === "RCB" ||
      !byId.has("player_fan_g_sparks")
    );
  }

  /** Force authored Fans XI when an old Life/Doo CB arrangement is still loaded. */
  private migrateArgyleFansStartingXi(): void {
    const lineup = this.lineups.find((l) => l.teamId === ARGYLE_FANS_TEAM_ID);
    if (!lineup || !this.isStaleArgyleFansXi(lineup.starters)) return;
    lineup.formation = ARGYLE_FANS_FORMATION;
    lineup.starters = ARGYLE_FANS_LINEUP.starters.map((s) => ({ ...s }));
    const doo = this.players.get("player_fan_v_doo");
    if (doo) {
      doo.primaryPosition = "CM";
      doo.secondaryPositions = ["DM", "CB"];
    }
  }

  /** One-shot remap for older saves that still have Doo #21 / Days #11 / ArgoTweets #7. */
  private migrateArgyleFansShirtNumbers(): void {
    const doo = this.memberships.find((m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_v_doo");
    const days = this.memberships.find((m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_l_days");
    const argo = this.memberships.find(
      (m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_s_argotweets",
    );
    if (doo?.shirtNumber === 21) doo.shirtNumber = 5;
    if (days?.shirtNumber === 11 && argo?.shirtNumber === 7) {
      days.shirtNumber = 7;
      argo.shirtNumber = 11;
    }
    // Petey/Bradderz shirt swap from older JSON/saves.
    const petey = this.memberships.find((m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_p_petey");
    const bradderz = this.memberships.find(
      (m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_a_bradderz",
    );
    if (petey?.shirtNumber === 13 && bradderz?.shirtNumber === 12) {
      petey.shirtNumber = 12;
      bradderz.shirtNumber = 13;
    }
    // Down #9 / Pilgrim #8 → Down #8 / Pilgrim #9 (then Down ↔ Face below).
    const down = this.memberships.find((m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_s_down");
    const pilgrim = this.memberships.find(
      (m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_c_pilgrim",
    );
    if (down?.shirtNumber === 9 && pilgrim?.shirtNumber === 8) {
      down.shirtNumber = 8;
      pilgrim.shirtNumber = 9;
    }
    // Down #8 / Face #10 → Down #10 / Face #8.
    const face = this.memberships.find((m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_p_face");
    if (down?.shirtNumber === 8 && face?.shirtNumber === 10) {
      down.shirtNumber = 10;
      face.shirtNumber = 8;
    }
    // CapMan #15 → #22.
    const capman = this.memberships.find(
      (m) => m.teamId === ARGYLE_FANS_TEAM_ID && m.playerId === "player_fan_a_capman",
    );
    if (capman?.shirtNumber === 15) capman.shirtNumber = 22;
  }

  /** Rebuild the English league calendar from scratch (casual / REAL baseline). */
  resetFixturesBaseline(): void {
    this.fixtures = buildEnglishLeagueFixtures(
      [...this.teams.values()],
      this.fixtureTemplate ?? undefined,
      (teamId) => this.defaultLineupId(teamId),
    );
  }

  /** Restore played / simulated flags from a saved career season. */
  applyCareerFixtures(saved: FixtureRecord[]): void {
    if (!saved?.length) return;
    // The fixture id contains the date, which can change after a postponement.
    const leg = (f: FixtureRecord) => [f.competition, f.homeTeamId, f.awayTeamId].join("|");
    const played = new Map(saved.filter(f => f?.played).map(f => [leg(f), f]));
    this.fixtures = this.fixtures.map((fixture) => {
      const hit = played.get(leg(fixture));
      if (!hit) return fixture;
      // Official calendar scores always win over career catch-up / stale saves.
      if (fixture.official && fixture.played) {
        return fixture;
      }
      return {
        ...fixture,
        played: !!hit.played,
        homeScore: hit.homeScore,
        awayScore: hit.awayScore,
        simulated: hit.simulated,
      };
    });
  }

  private overlayUserFixtureResults(saved: FixtureRecord[]): void {
    if (!saved?.length) return;
    const userPlayed = new Map<string, FixtureRecord>();
    for (const fixture of saved) {
      if (!fixture?.played || fixture.simulated !== false) continue;
      userPlayed.set(`${fixture.competition}|${fixture.homeTeamId}|${fixture.awayTeamId}`, fixture);
    }
    if (!userPlayed.size) return;
    this.fixtures = this.fixtures.map((fixture) => {
      const played = userPlayed.get(`${fixture.competition}|${fixture.homeTeamId}|${fixture.awayTeamId}`);
      if (!played || fixture.played) return fixture;
      return {
        ...fixture,
        played: true,
        homeScore: played.homeScore,
        awayScore: played.awayScore,
        simulated: false,
      };
    });
  }

  getPlayer(id: string): PlayerRecord {
    const p = this.players.get(id);
    if (!p) throw new Error(`Unknown player ${id}`);
    return p;
  }

  getTeam(id: string): TeamRecord {
    const t = this.teams.get(id);
    if (!t) throw new Error(`Unknown team ${id}`);
    return t;
  }

  getStadium(id: string): StadiumRecord {
    const s = this.stadiums.get(id);
    if (!s) throw new Error(`Unknown stadium ${id}`);
    return s;
  }

  membershipsForTeam(teamId: string): TeamMembership[] {
    return this.memberships.filter((m) => m.teamId === teamId && (m.to === null || m.to === undefined));
  }

  membershipsForPlayer(playerId: string): TeamMembership[] {
    return this.memberships.filter((m) => m.playerId === playerId);
  }

  resolveSquadPlayer(membership: TeamMembership): SquadPlayer {
    const player = this.getPlayer(membership.playerId);
    const attrs = resolvePlayerRatings(player, membership.ratingOverride);
    return {
      player,
      membership,
      attrs,
      overall: attrs.overall,
      shirtNumber: membership.shirtNumber,
    };
  }

  getSquad(teamId: string): SquadPlayer[] {
    return this.membershipsForTeam(teamId).map((m) => this.resolveSquadPlayer(m));
  }

  getLineup(id: string | undefined, teamId: string): LineupRecord {
    const found = this.lineups.find((l) => l.id === id && l.teamId === teamId) ?? this.lineups.find((l) => l.teamId === teamId);
    if (!found) throw new Error(`No lineup for team ${teamId}`);
    return found;
  }

  defaultLineupId(teamId: string): string | undefined {
    return this.lineups.find((l) => l.teamId === teamId)?.id;
  }

  getStartingSquad(lineup: LineupRecord): SquadPlayer[] {
    return lineup.starters.map((slot) => {
      const membership =
        this.memberships.find((m) => m.teamId === lineup.teamId && m.playerId === slot.playerId) ??
        ({
          playerId: slot.playerId,
          teamId: lineup.teamId,
          shirtNumber: 0,
          squadRole: "FIRST_TEAM",
        } satisfies TeamMembership);
      const resolved = this.resolveSquadPlayer(membership);
      return resolved;
    });
  }

  nextFixture(teamId = this.userTeamId, skipPlayed = false): FixtureRecord {
    const listed = nextFixtureForTeam(this.fixtures, teamId, todayIso(), { skipPlayed });
    if (listed) return listed;
    return this.friendlyFor(teamId);
  }

  teamStrength(teamId: string): number {
    try {
      const lineup = this.getLineup(this.defaultLineupId(teamId), teamId);
      const xi = this.getStartingSquad(lineup);
      if (!xi.length) return 70;
      return xi.reduce((sum, p) => sum + p.overall, 0) / xi.length;
    } catch {
      return 70;
    }
  }

  private classicOpponentIds(homeId: string): string[] {
    return [...this.teams.values()]
      .filter((t) => t.id !== homeId && isClassicMenuTeam(t))
      .map((t) => t.id);
  }

  /** Pick (and cache) another Classic side for menu friendlies — never the league template default. */
  private resolveClassicFriendlyAway(homeId: string): string {
    const pool = this.classicOpponentIds(homeId);
    const cached = this.classicFriendlyAwayByHome.get(homeId);
    if (cached && pool.includes(cached)) return cached;
    if (!pool.length) {
      const base = this.fixtureTemplate ?? this.fixtures[0];
      return cycleAttractOpponent(
        [...this.teams.values()].map((t) => t.id),
        homeId,
        0,
        base?.awayTeamId,
      );
    }
    const awayId = pool[Math.floor(Math.random() * pool.length)]!;
    this.classicFriendlyAwayByHome.set(homeId, awayId);
    return awayId;
  }

  private friendlyAwayFallback(homeId: string, preferredAwayId?: string): string {
    const home = this.teams.get(homeId);
    if (home && isClassicMenuTeam(home)) return this.resolveClassicFriendlyAway(homeId);
    return cycleAttractOpponent(
      [...this.teams.values()].map((t) => t.id),
      homeId,
      0,
      preferredAwayId,
    );
  }

  private friendlyFor(teamId: string): FixtureRecord {
    const base = this.fixtureTemplate ?? this.fixtures[0];
    const homeId = this.teams.has(teamId) ? teamId : DEFAULT_TEAM_ID;
    const awayId = this.friendlyAwayFallback(homeId, base?.awayTeamId);
    return this.friendlyVs(homeId, awayId);
  }

  /** One-off home friendly against a chosen opposition (menu opposition dial). */
  friendlyVs(homeTeamId: string, awayTeamId: string): FixtureRecord {
    const base = this.fixtureTemplate ?? this.fixtures[0];
    const homeId = this.teams.has(homeTeamId) ? homeTeamId : DEFAULT_TEAM_ID;
    const awayId =
      this.teams.has(awayTeamId) && awayTeamId !== homeId
        ? awayTeamId
        : this.friendlyAwayFallback(homeId, base?.awayTeamId);
    const home = this.getTeam(homeId);
    return {
      ...(base ?? {
        id: "friendly",
        homeTeamId: homeId,
        awayTeamId: awayId,
        venueId: home.defaultStadiumId,
        competition: "Friendly",
        date: todayIso(),
        time: "15:00",
        durationSeconds: 600,
      }),
      id: `friendly_${homeId}_${awayId}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeLineupId: this.defaultLineupId(homeId) ?? base?.homeLineupId,
      awayLineupId: this.defaultLineupId(awayId) ?? base?.awayLineupId,
      venueId: home.defaultStadiumId,
      competition: "Friendly",
      date: todayIso(),
    };
  }

  currentAttractFixture(durationSeconds: number): FixtureRecord {
    const base = this.fixtures[0];
    const homeId = this.teams.has(this.userTeamId) ? this.userTeamId : this.teams.has(DEFAULT_TEAM_ID) ? DEFAULT_TEAM_ID : base.homeTeamId;
    const awayId = cycleAttractOpponent(
      [...this.teams.values()].map((t) => t.id),
      homeId,
      this.attractIndex,
      base.awayTeamId,
    );
    const home = this.getTeam(homeId);
    return {
      ...base,
      id: `sim_${awayId}_${this.attractIndex}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeLineupId: this.defaultLineupId(homeId) ?? base.homeLineupId,
      awayLineupId: this.defaultLineupId(awayId) ?? base.awayLineupId,
      venueId: home.defaultStadiumId,
      durationSeconds,
    };
  }

  randomSimulatorFixture(durationSeconds: number): FixtureRecord {
    const base = this.fixtures[0];
    const homeId = this.teams.has(this.userTeamId) ? this.userTeamId : this.teams.has(DEFAULT_TEAM_ID) ? DEFAULT_TEAM_ID : base.homeTeamId;
    const rest = [...this.teams.values()].map((t) => t.id).filter((id) => id !== homeId);
    const awayId = rest[Math.floor(Math.random() * rest.length)] ?? base.awayTeamId;
    const home = this.getTeam(homeId);
    const timeOfDay = (["DAY", "EVENING", "NIGHT"] as const)[Math.floor(Math.random() * 3)];
    const weatherPool = weatherAllowedAt(timeOfDay);
    return {
      ...base,
      id: `sim_${awayId}_${Date.now()}`,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeLineupId: this.defaultLineupId(homeId) ?? base.homeLineupId,
      awayLineupId: this.defaultLineupId(awayId) ?? base.awayLineupId,
      venueId: home.defaultStadiumId,
      durationSeconds,
      timeOfDay,
      weather: weatherPool[Math.floor(Math.random() * weatherPool.length)],
    };
  }

  advanceAttractOpponent(): void {
    this.attractIndex += 1 + Math.floor(Math.random() * 3);
  }
}

export function cycleAttractOpponent(teamIds: string[], homeId: string, index: number, preferredAwayId?: string): string {
  const rest = teamIds.filter((id) => id !== homeId);
  if (!rest.length) return homeId;
  const ordered = preferredAwayId && rest.includes(preferredAwayId) ? [preferredAwayId, ...rest.filter((id) => id !== preferredAwayId)] : rest;
  return ordered[((index % ordered.length) + ordered.length) % ordered.length];
}

/** Menu Classic / historic / fans / international sides (no English league calendar). */
export function isClassicMenuTeam(team: TeamRecord): boolean {
  return (
    team.id.startsWith("classic_") ||
    team.teamType === "HISTORIC_TEAM" ||
    team.teamType === "HISTORIC_OPPONENT" ||
    team.teamType === "INTERNATIONAL" ||
    team.teamType === "LEGENDS_TEAM" ||
    team.teamType === "FANS_TEAM" ||
    !!team.fanTeam
  );
}
