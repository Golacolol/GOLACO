/** @vitest-environment jsdom */
/**
 * Penalty frequency / conversion probe.
 * VITE_PROBE_MATCHES=24 npm test -- _PenaltyFrequencyProbe
 */
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { GameDatabase } from "../../core/Database";
import { EventBus } from "../../core/EventBus";
import { SaveManager } from "../../core/SaveManager";
import { InputIntent } from "../controls/InputIntent";
import { MatchCamera } from "../camera/MatchCamera";
import { Match } from "../Match";
import { FootballState } from "../FootballState";
import { HALF_LENGTH } from "../constants";
import { inPenaltyArea } from "../pitch/PitchZones";
import { buildLabFixture, withSeededMathRandom } from "./MatchSimulationLab";

function installCanvasStub(): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (HTMLCanvasElement.prototype as any).getContext = function (this: HTMLCanvasElement, type: string) {
    if (type === "2d") {
      const store: Record<string, unknown> = {};
      return new Proxy(store, {
        get(t, prop) {
          if (prop in t) return t[prop as string];
          if (prop === "measureText") return () => ({ width: 10 });
          if (prop === "createLinearGradient" || prop === "createRadialGradient") {
            return () => ({ addColorStop: () => undefined });
          }
          if (prop === "getImageData") return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
          if (typeof prop === "string" && (prop === "fillStyle" || prop === "strokeStyle" || prop === "font")) {
            return "#000";
          }
          return () => undefined;
        },
        set(t, prop, value) {
          t[prop as string] = value;
          return true;
        },
      });
    }
    return null;
  };
}

describe("penalty frequency probe", () => {
  const matchCount = Number(import.meta.env.VITE_PROBE_MATCHES ?? 8);
  beforeAll(() => installCanvasStub());

  it("counts penalties / conversion across short matches", async () => {
    const save = new SaveManager();
    const db = await GameDatabase.load(save);
    const scene = new THREE.Scene();
    const camera = new MatchCamera(1);
    const counts = {technical:0, supported:0, entries:0, contested:0, boxSlides:0, boxPullsOrCharges:0,
      shots:0, boxShots:0, centralShots:0, openCentral:0, distant:0};

    let penalties = 0;
    let penGoals = 0;
    let taken = 0;
    let goals = 0;
    let fouls = 0;
    const duration = 180;

    const teams = [...db.teams.values()].filter((t) => t.teamType === "CURRENT_TEAM");
    for (let m = 0; m < matchCount; m++) {
      const events = new EventBus();
      const before = {...counts, penalties, goals};
      const seed = 137 + m * 4099;
      const home = teams[m % teams.length]!;
      const away = teams[(m * 3 + 7) % teams.length]!;
      const fixture = buildLabFixture(db, home.id, away.id, duration, `pen_${m}`);
      const match = await withSeededMathRandom(seed+10000, () => new Match(
        scene,
        camera,
        db,
        {
          fixture,
          preferredPlayerId: "",
          userSide: "home",
          autoplay: true,
          gameplayMode: "REAL",
          graphicsPreset: "LOW",
        },
        events,
      ));
      try {
        await withSeededMathRandom(seed, () => {
          events.on("FOUL", ({card}) => {
            if (card === undefined) counts.technical++;
            else fouls++;
          });
          const slide = match["applySlideOutcome"].bind(match);
          match["applySlideOutcome"] = (p, carrier, result) => {
            if (carrier && inPenaltyArea(carrier.x, carrier.z, p.side, match.endsFlipped)) counts.boxSlides++;
            slide(p, carrier, result);
          };
          // A whistle clears the carrier before the next simulation sample.
          const award = match["awardTackleFoul"].bind(match);
          match["awardTackleFoul"] = (offender, victim, card, spot) => {
            if (victim && spot && !spot.simulation && inPenaltyArea(spot.x,spot.z,offender.side,match.endsFlipped)) {
              counts.boxPullsOrCharges++;
            }
            award(offender, victim, card, spot);
          };
          let entry: string | undefined;
          let contested = false;
          // Follow the actual attempt, not an arbitrary time window that can
          // credit a rebound or a goal from the next attack to the penalty.
          let taker: string | undefined;
          const startShot = match["startShot"].bind(match);
          match["startShot"] = p => {
            taker = match.state === FootballState.PENALTY ? p.id : undefined;
            if (taker) taken++;
            startShot(p);
          };
          events.on("GOAL", ({scorerId}) => {
            if (taker === scorerId && match.lastGoal?.shotType === "setpiece") penGoals++;
            taker=undefined;
          });
          // SHOT events exclude penalty kicks in the live engine.
          events.on("SHOT", ({playerId}) => {
            const p = match.allPlayers().find(q => q.id === playerId)!;
            const depth = HALF_LENGTH - p.attackSign * match.ball.x;
            const distance = Math.hypot(depth, match.ball.z);
            counts.shots++;
            if (distance >= 22) counts.distant++;
            if (inPenaltyArea(match.ball.x, match.ball.z, p.side==="home"?"away":"home", match.endsFlipped)) {
              counts.boxShots++;
              if (distance <= 14 && Math.abs(match.ball.z)<=7) {
                counts.centralShots++;
                if (!match["opponentsOf"](p).some(q=>!q.sentOff && !q.isGK && q.distTo(p.x,p.z)<2)) counts.openCentral++;
              }
            }
          });
          match.startPlay();
          const step = 1 / 20;
          const intent = new InputIntent();
          let steps = 0;
          const maxSteps = Math.ceil((duration + 90) / step) * 3;
          let lastState = match.state;
          while (match.state !== FootballState.FULL_TIME && steps < maxSteps) {
            intent.resetEdges();
            if (match.state === FootballState.HALF_TIME) match.update(30, intent);
            else match.update(step, intent);
            steps += 1;
            const p = match.possessing;
            if (match.state !== FootballState.AUTOPLAY && match.state !== FootballState.PLAYING) entry = undefined;
            else if (p && inPenaltyArea(p.x,p.z,p.side==="home"?"away":"home",match.endsFlipped)) {
              if (entry !== p.side) {
                counts.entries++;
                entry=p.side;
                contested=false;
                if (match[p.side].players.some(q=>q!==p && !q.sentOff && !q.isGK &&
                    inPenaltyArea(q.x,q.z,p.side==="home"?"away":"home",match.endsFlipped))) counts.supported++;
              }
              if (!contested && match["opponentsOf"](p).some(q=>!q.isGK && !q.sentOff && q.distTo(p.x,p.z)<2)) {
                contested=true;
                counts.contested++;
              }
            } else if (p || Math.abs(match.ball.x)<HALF_LENGTH-16.5) entry=undefined;
            if (match.state === FootballState.PENALTY && lastState !== FootballState.PENALTY) {
              penalties += 1;
            }
            if (!match["incomingShot"]) taker=undefined;
            lastState = match.state;
          }
          expect(match.state).toBe(FootballState.FULL_TIME);
          goals += match.homeScore + match.awayScore;
          if (import.meta.env.VITE_PROBE_MATCHES) {
            const totals = {...counts, penalties, goals};
            const metrics = Object.fromEntries((Object.keys(totals) as (keyof typeof totals)[])
              .map(key=>[key, totals[key]-before[key]]));
            console.log("CHANCE_FIXTURE",JSON.stringify({seed,home:home.id,away:away.id,...metrics}));
          }
        });
      } finally { match.dispose(); }
    }

    const report = {
      ...counts,
      matches: matchCount,
      durationSec: duration,
      fouls,
      penalties,
      pensPerMatch: +(penalties / matchCount).toFixed(2),
      taken, penGoals,
      penConversionPct: taken ? +((100 * penGoals) / taken).toFixed(1) : null,
      goals,
      goalsPerMatch: +(goals / matchCount).toFixed(2),
    };
    // eslint-disable-next-line no-console
    console.log("PENALTY_PROBE", JSON.stringify(report));
    expect(counts.shots).toBeGreaterThan(0);
    expect(penGoals).toBeLessThanOrEqual(taken);
    expect(taken).toBeLessThanOrEqual(penalties);
    expect(counts.boxPullsOrCharges).toBeLessThanOrEqual(penalties);
  }, 60_000 * matchCount);
});
