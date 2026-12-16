/** @vitest-environment jsdom */
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { GameDatabase } from "../../core/Database";
import { SaveManager } from "../../core/SaveManager";
import { EventBus } from "../../core/EventBus";
import { MatchCamera } from "../camera/MatchCamera";
import { Match } from "../Match";
import { FootballState } from "../FootballState";
import { InputIntent } from "../controls/InputIntent";
import { buildLabFixture, withSeededMathRandom } from "./MatchSimulationLab";

function installCanvasStub(): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (HTMLCanvasElement.prototype as any).getContext = function getContext(this: HTMLCanvasElement, type: string) {
    if (type === "2d") {
      const ctx: Record<string, unknown> = {};
      return new Proxy(ctx, {
        get(target, prop) {
          if (prop in target) return target[prop as string];
          if (prop === "measureText") return () => ({ width: 10 });
          if (prop === "getImageData") {
            return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
          }
          if (prop === "createLinearGradient" || prop === "createRadialGradient") {
            return () => ({ addColorStop: () => undefined });
          }
          if (typeof prop === "string") {
            if (prop === "fillStyle" || prop === "strokeStyle" || prop === "font" || prop === "textAlign") return "#000";
            if (prop === "lineWidth") return 1;
            if (prop === "canvas") return this;
            return () => undefined;
          }
          return undefined;
        },
        set(target, prop, value) {
          target[prop as string] = value;
          return true;
        },
      });
    }
    return {
      canvas: this,
      drawingBufferWidth: 64,
      drawingBufferHeight: 64,
      getExtension: () => null,
      getParameter: () => 0,
      createTexture: () => ({}),
      bindTexture: () => undefined,
      texImage2D: () => undefined,
      texParameteri: () => undefined,
      createBuffer: () => ({}),
      bindBuffer: () => undefined,
      bufferData: () => undefined,
      createShader: () => ({}),
      shaderSource: () => undefined,
      compileShader: () => undefined,
      createProgram: () => ({}),
      attachShader: () => undefined,
      linkProgram: () => undefined,
      useProgram: () => undefined,
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      viewport: () => undefined,
      clear: () => undefined,
      clearColor: () => undefined,
      enable: () => undefined,
      disable: () => undefined,
      depthFunc: () => undefined,
      blendFunc: () => undefined,
      drawArrays: () => undefined,
      drawElements: () => undefined,
    };
  };
}

describe("60 Hz match regression", () => {
  beforeAll(() => {
    installCanvasStub();
  });

  it("plays a human kickoff once on release and transfers team control to the outlet", async () => {
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db, "classic_arsenal_2003_04", "classic_chelsea_2004_05", 180, "manual");
    await withSeededMathRandom(42, () => {
      const match = new Match(new THREE.Scene(), new MatchCamera(1), db, {
        fixture, preferredPlayerId: "", userSide: "home", teamControl: true,
        autoplay: false, gameplayMode: "REAL", graphicsPreset: "LOW",
      }, new EventBus());
      try {
        match.startPlay();
        const input = new InputIntent();
        input.passHeld = true;
        for (let i = 0; i < 12; i++) {
          input.passHold += 1 / 60;
          match.update(1 / 60, input);
        }
        expect(match.stats.passes).toBe(0);
        const kicker = match.controlled.id;
        input.passHeld = false;
        input.pass = true;
        match.update(1 / 60, input);
        input.resetEdges();
        input.passHold = 0;
        match.update(1 / 60, input);
        expect(match.stats.passes).toBe(1);
        expect(match.state).toBe(FootballState.PLAYING);
        expect(match.controlled.id).not.toBe(kicker);
        expect(match.controlled.side).toBe("home");
      } finally {
        match.dispose();
      }
    });
  }, 30000);

  it(
    "records live play across four fixed seeds",
    async () => {
      const save = new SaveManager();
      const db = await GameDatabase.load(save);
      const scene = new THREE.Scene();
      const camera = new MatchCamera(1);
      const events = new EventBus();
      const fixture = buildLabFixture(
        db,
        "classic_arsenal_2003_04",
        "classic_chelsea_2004_05",
        180,
        "fidelity_probe",
      );

      let attempts = 0, goals = 0, passes = 0, completed = 0;
      for (const seed of [42, 7, 2026, 81]) await withSeededMathRandom(seed, async () => {
        const match = new Match(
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
        );
        match.startPlay();
        const intent = new InputIntent();
        const step = 1 / 60;
        const target = 180;
        let sim = 0;
        let guard = 0;
        while (sim < target && match.state !== FootballState.FULL_TIME && guard < 15000) {
          intent.resetEdges();
          if (match.state === FootballState.HALF_TIME) match.update(30, intent);
          else {
            match.update(step, intent);
            sim += step;
          }
          guard += 1;
        }
        attempts += match.stats.shots;
        goals += match.homeScore + match.awayScore;
        passes += match.stats.passes;
        completed += match.stats.completedPasses;
        expect(Number.isFinite(match.ball.x + match.ball.z)).toBe(true);
        expect(match.stats.passes).toBeGreaterThan(0);
        match.dispose();
      });
      console.log("Live 60 Hz sample", { attempts, goals, passes, completed });
      expect(attempts).toBeGreaterThan(0);
      expect(attempts).toBeLessThan(90);
      expect(completed / passes).toBeGreaterThan(0.5);
    }, 180000);
});
