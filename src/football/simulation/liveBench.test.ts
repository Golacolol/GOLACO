/** @vitest-environment jsdom */
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { GameDatabase } from "../../core/Database";
import { SaveManager } from "../../core/SaveManager";
import { EventBus } from "../../core/EventBus";
import { MatchCamera } from "../camera/MatchCamera";
import { boxCarry } from "../ai/BoxCarry";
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

describe("watching a live fixture", () => {
  beforeAll(installCanvasStub);
  async function watchFixture(venueId = "home_park") {
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    fixture.venueId = venueId;
    return new Match(new THREE.Scene(),new MatchCamera(1),db,{
      fixture,preferredPlayerId:"",userSide:"home",autoplay:true,gameplayMode:"REAL",graphicsPreset:"LOW",
    },new EventBus());
  }

  it.each(["emirates_stadium", "st_andrews"])("restores stands and supporters at %s", async venue => {
    const match = await watchFixture(venue);
    try {
      const stadium = match.stadium;
      expect(stadium.record.id).toBe(venue);
      const sign = stadium.group.getObjectByName(stadium.record.name.toUpperCase())!;
      expect(sign).toBeDefined();
      const south = stadium.crowd.sections.filter(s => s.mesh.userData.sides.includes("south"));
      expect(south.length).toBeGreaterThan(0);
      stadium.syncRoofVisibility(new THREE.Vector3(0, 13, 60));
      expect(south.every(s => !s.mesh.visible)).toBe(true);
      expect(sign.parent!.visible).toBe(true);
      stadium.syncRoofVisibility(new THREE.Vector3(0, 13, -60));
      expect(south.every(s => s.mesh.visible)).toBe(true);
      expect(sign.parent!.visible).toBe(false);
      stadium.syncRoofVisibility(new THREE.Vector3(0, 20, 0));
      expect(stadium.crowd.sections.every(s => s.mesh.visible)).toBe(true);
      expect(sign.parent!.visible).toBe(true);
    } finally { match.dispose(); }
  });

  it("checks both shoulders and avoids a defender stepping into the lane", async () => {
    const match = await watchFixture();
    try {
      for (const [attack, defend] of [[match.home, match.away], [match.away, match.home]] as const) {
        const p = attack.players.find(player => !player.isGK)!;
        const marker = defend.players.find(player => !player.isGK)!;
        const dir = p.attackSign;
        p.x = p.oppGoalX() - 15 * dir;
        p.z = p.vz = marker.vx = marker.vz = 0;
        marker.x = p.x + 4.7 * dir;
        marker.z = .4;
        const lane = boxCarry(p, [marker], 1)!;
        expect(lane.z).toBeLessThan(0);
        expect((lane.x - p.x) * dir).toBeGreaterThan(3);
        marker.x = p.x + dir;
        expect(boxCarry(p, [marker], 1)).toBeNull();
        marker.x = p.x - 2 * dir;
        expect(boxCarry(p, [marker], 1)?.z).toBeCloseTo(0);
        expect(boxCarry(p, [marker], 5)).toBeNull();
      }
    } finally { match.dispose(); }
  });

  it("plays a short cutback to the free runner and ignores the offside striker", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      const [wing, runner, offside] = match.home.players.filter(p => !p.isGK);
      const dir = wing!.attackSign;
      const goal = wing!.oppGoalX();
      for (const player of match.allPlayers()) {
        player.z = 23;
        player.x = goal - 25 * dir;
        player.vx = player.vz = 0;
      }
      const keeper = match.away.gk();
      keeper.x = goal - dir;
      keeper.z = 0;
      wing!.x = goal - 8 * dir;
      wing!.z = 12;
      wing!.facing = Math.PI;
      wing!.firstTouchTimer = 0;
      runner!.x = goal - 9 * dir;
      runner!.z = 1;
      offside!.x = goal - 5 * dir;
      offside!.z = 1;
      match.ball.x = wing!.x;
      match.ball.z = wing!.z;
      match.possessing = wing!;
      match.possessionTime = 2;
      match["thinkAttack"](wing!, .25);
      expect(match.passTargetId).toBe(runner!.id);
      expect(match.ball.vz).toBeLessThan(0);
      expect(match.stats.shortPasses).toBe(1);
    } finally { match.dispose(); }
  });

  it("credits the cross when a header scores and closes the pass", async () => {
    const match = await watchFixture();
    try {
      const [p, provider] = match.home.players.filter(player => !player.isGK);
      p!.x = p!.oppGoalX() - p!.attackSign * 7;
      p!.z = 2;
      match.ball.y = 1.8;
      match["pendingPassFrom"] = provider!.id;
      match.passTargetId = p!.id;
      const before = match.stats.completedPasses;
      expect(match["tryAerialRedirect"](p!, true)).toBe(true);
      expect(match.stats.completedPasses).toBe(before + 1);
      expect(match["pendingPassFrom"]).toBeNull();
      expect(match.passTargetId).toBeNull();
      match["registerGoal"]("home");
      expect(match.lastGoal).toMatchObject({ scorerId:p!.id, assistId:provider!.id, shotType:"header" });
    } finally { match.dispose(); }
  });

  it("takes space in behind and finishes when the keeper closes", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      const p = match.home.players.find(player => !player.isGK)!;
      const gk = match.away.gk();
      const goal = p.oppGoalX();
      for (const opponent of match.away.players) opponent.z = 25;
      p.x = goal - 15 * p.attackSign;
      p.z = 0;
      p.facing = Math.atan2(0, p.attackSign);
      p.firstTouchTimer = 0;
      match.ball.x = p.x;
      match.ball.z = 0;
      match.possessing = p;
      match.possessionTime = 2;
      gk.z = 0;
      gk.x = goal - p.attackSign;
      match["thinkAttack"](p, .25);
      expect(match.stats.shots).toBe(0);
      expect((p.runTargetX - p.x) * p.attackSign).toBeGreaterThan(5);
      gk.x = p.x + 3 * p.attackSign;
      match["thinkAttack"](p, .25);
      expect(match.stats.shots).toBe(1);
      match.ball.y = 1.05;
      match["takePossession"](gk, false, true);
      expect(match.ball.ownerId).toBe(gk.id);
      expect(match.possessing).toBe(gk);
    } finally { match.dispose(); }
  });

  it("cuts foreground architecture and restores it when the camera moves", async () => {
    const match = await watchFixture();
    try {
      const stadium = match.stadium;
      const names = ["LYNDHURST ROAD STAND","DEVONPORT END","BARN PARK END","MAYFLOWER GRANDSTAND"];
      for (const [x,z,hidden] of [[0,60,[3]],[0,-55,[0]],[-72,0,[1]],[75,0,[2]],[70,-52,[0,2]],[0,0,[]]] as const) {
        stadium.syncRoofVisibility(new THREE.Vector3(x,9,z));
        const camera = new THREE.Vector3(x,9,z);
        stadium.group.updateMatrixWorld(true);
        names.forEach((name,i)=>{
          const stand = stadium.group.getObjectByName(name)!;
          expect(stand.visible).toBe(!hidden.some(n=>n===i));
          if (!stand.visible) return;
          const bounds = new THREE.Box3().setFromObject(stand);
          for (const tx of [-52,0,52]) for (const tz of [-34,0,34]) {
            const target = new THREE.Vector3(tx, .11, tz);
            const ray = new THREE.Ray(camera,target.clone().sub(camera).normalize());
            const hit = ray.intersectBox(bounds,new THREE.Vector3());
            expect(!hit || hit.distanceTo(camera) > target.distanceTo(camera)).toBe(true);
          }
        });
        for (const section of stadium.crowd.sections) {
          if (!section.mesh.visible) continue;
          const fan = section.fans[0];
          if (z>40) expect(fan.z).toBeLessThan(40);
          if (x>60) expect(fan.x).toBeLessThan(60);
        }
      }
    } finally { match.dispose(); }
  });

  it("keeps the technical area clear and removes a substitute from the sideline", async () => {
    const match = await watchFixture();
    try {
      const {dugouts,ads} = match.stadium;
      expect(dugouts).toBeTruthy();
      const coach = dugouts!.group.getObjectByName("home manager")!;
      const reserve = match.home.bench.find(sp =>
        dugouts!.group.getObjectByName("home reserve "+sp.player.id));
      expect(reserve).toBeDefined();
      for (const ad of ads.group.children) {
        if (ad.position.z > 34 && Math.abs(ad.position.x)<40) expect(ad.position.z).toBeGreaterThan(40.5);
      }
      dugouts!.followPlay(45,4,null);
      for (let i=0;i<120;i++) dugouts!.update(1/60);
      expect(coach.position.x).toBeGreaterThan(-11);
      expect(coach.position.x).toBeLessThan(-4.6);
      dugouts!.setCamera(new THREE.Vector3(-10,1.8,44));
      expect(coach.visible).toBe(false);
      dugouts!.setCamera(new THREE.Vector3(-10,8,24));
      expect(coach.visible).toBe(true);
      const out = match.home.players.find(p=>p.isGK===(reserve!.player.primaryPosition==="GK"))!;
      expect(match.substitute(out.id,reserve!.player.id)).toBe(true);
      expect(dugouts!.group.getObjectByName("home reserve "+reserve!.player.id)).toBeUndefined();
    } finally { match.dispose(); }
  });

  it("cancels a queued shot on a turnover and recalls a failed advantage", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      const carrier = match.home.players.find(p=>!p.isGK)!;
      const defender = match.away.players.find(p=>!p.isGK)!;
      carrier.x = 9;
      carrier.z = 2;
      carrier.vx = 4;
      carrier.firstTouchTimer = .3;
      match.possessing = carrier;
      const input = new InputIntent();
      input.shootPressed = true;
      expect(match["playSuggestion"](carrier,input)).toBe(true);
      input.resetEdges();
      expect(match["playSuggestion"](defender,input)).toBe(false);
      expect(match.stats.shots).toBe(0);
      match["applySlideOutcome"](defender,carrier,"FOUL");
      expect(match.state).toBe(FootballState.AUTOPLAY);
      match.possessing = defender;
      expect(match["resolveAdvantage"]()).toBe(true);
      expect(match.state).toBe(FootballState.FREE_KICK);
      expect(match["restartSpot"]).toMatchObject({x:9,z:2});
    } finally { match.dispose(); }
  });

  it.each([-1,1,0] as const)("executes a single suggestion (%i) without manual takeover", async action => {
    return withSeededMathRandom(407, async () => {
      const match = await watchFixture();
      try {
        match.startPlay();
        const input = new InputIntent();
        for (let tick=0; tick<1200; tick++) {
          match.update(1/60,input);
          const carrier = match.possessing;
          if (match.state !== FootballState.AUTOPLAY || !carrier || carrier.isGK ||
              carrier.kickTimer > 0 || carrier.firstTouchTimer > 0 || Math.abs(carrier.x)>22) continue;
          const team = match[carrier.side].players;
          if (action && !team.some(p => !p.isGK && (p.x-carrier.x)*carrier.attackSign*action > 2 &&
               carrier.distTo(p.x,p.z)<25 && p.x*carrier.attackSign<20)) continue;
          input.quickPass = action;
          input.shootPressed = !action;
          const before = action ? match.stats.passes : match.stats.shots;
          match.update(1/60,input);
          expect(match.autoplay).toBe(true);
          expect(action ? match.stats.passes : match.stats.shots).toBe(before+1);
          expect(match.ball.lastTouchId).toBe(carrier.id);
          if (action) expect(match.ball.vx*carrier.attackSign*action).toBeGreaterThan(0);
          return;
        }
        throw new Error("No settled carrier for suggestion");
      } finally { match.dispose(); }
    });
  });
});
