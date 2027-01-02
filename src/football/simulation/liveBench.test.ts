import {localDefaults} from "../controls/LocalPlayers";
import { aerialDeliveryVector } from "../ball/PassModel";
import type { Player } from "../players/Player";
import { parryBall, longGoalKick, keeperOutletAimPoint } from "../ai/GoalkeeperAI";
import { stepDribble } from "../ball/DribbleModel";
import { motionCopy, stepBall } from "../ball/BallPhysics";
import { SHOT_LIMIT, SHOT_PEAK } from "../controls/ShotCharge";
import { GOAL_HEIGHT, GOAL_WIDTH, HALF_LENGTH, HALF_WIDTH } from "../constants";
/** @vitest-environment jsdom */
import { beforeAll, describe, expect, it } from "vitest";
import { homeStandNames } from "../stadium/HomePark";
import { profiles } from "../stadium/StandProfiles";
import { grounds } from "../stadium/PremierGrounds";
import * as THREE from "three";
import { GameDatabase } from "../../core/Database";
import { MatchHUD } from "../ui/MatchHUD";
import { startDive } from "../players/PoseMotion";
import { SaveManager, DEFAULT_SETTINGS } from "../../core/SaveManager";
import { EventBus } from "../../core/EventBus";
import { MatchPresentation } from "../camera/MatchPresentation";
import { MatchCamera } from "../camera/MatchCamera";
import { updateAttention } from "../players/OffBallMotion";
import { updatePlayerAnimation } from "../players/PlayerVisual";
import { boxCarry } from "../ai/BoxCarry";
import { Team } from "../teams/Team";
import { resolveEnvironment } from "../environment/Environment";
import { TableMatch } from "../table/TableMatch";
import { FlickMatch } from "../flick/FlickMatch";
import { SoccerMatch } from "../soccer/SoccerMatch";
import { soccerLineup } from "../soccer/SoccerLineup";
import { Match } from "../Match";
import { CharacterSelect } from "../../ui/CharacterSelect";
import { getFormation } from "../teams/Formation";
import { applyTacticsToLineup } from "../teams/TeamTactics";
import { FootballState } from "../FootballState";
import { InputManager } from "../controls/InputManager";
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

  it.each([
    ["home_park","Lyndhurst / Barn Park"],["kirklees_stadium","Ground corner: bank"],
    ["st_james_park","Milburn – Leazes roof link"],["turf_moor","Ground corner: boxes"],
    ["st_marys","Ground corner: bowl"],["anfield","THE KOP"],["brisbane_road","Ground corner: flats"],
    ["stade_de_france","Saint-Denis suspended roof"],["maracana","Maracanã radial canopy"],
    ["olympic_stadium_athens","Athens twin arch"],
    ["highbury","Highbury Clock End"],["goodison_park","Ground corner: church"],
    ["old_wembley","Wembley Twin Towers"],["wembley","Wembley lattice arch"],
    ["la_bombonera","Boca box balconies"],["bickland_park","Bickland amber canopy"],
    ["olympiastadion_munich","Athletics track"],["signal_iduna_park","Dortmund yellow pylons"],
    ["san_siro","San Siro red roof truss"],["stadio_olimpico","Olimpico tension canopy"],
    ["stadio_delle_alpi","Delle Alpi suspended roof"],
    ["la_cartuja","La Cartuja roof ring"],["camp_nou","Camp Nou balconies"],["santiago_bernabeu","Bernabéu video ring"],
  ])("shares venue geometry across Flickball, Foosball and Soccer at %s",async (id,feature)=>{
      const save=new SaveManager(),db=await GameDatabase.load(save);
      const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
      fixture.venueId=id;
      for(const style of ["Flickball","Foosball","Soccer"]){
        const scene=new THREE.Scene(),ui=document.createElement("div");
        const team=(side:"home"|"away",key:string)=>new Team(db.getTeam(key),db.getLineup(undefined,key),side,db.getSquad(key));
        const home=team("home",fixture.homeTeamId),away=team("away",fixture.awayTeamId);
        const world={teams:{home,away},stadium:db.getStadium(id),advertising:db.advertising,
          homePrimary:home.record.primaryColor,awayPrimary:away.record.primaryColor};
        const match=style==="Soccer" ? new SoccerMatch(scene,ui,db,fixture,save.data.settings,"home",false)
          : style==="Flickball" ? new FlickMatch(scene,1.8,ui,{opponent:"HUMAN"},{
            ...world,homeKit:home.kit,awayKit:away.kit,env:resolveEnvironment("DAY","MILD"),graphicsPreset:"LOW",
          }) : new TableMatch(scene,1.8,ui,{opponent:"HUMAN"},{
            ...world,kits:{home:home.kit,away:away.kit},players:{home:[],away:[]},graphics:"LOW",timeOfDay:"DAY",
            homeName:home.record.name,awayName:away.record.name,homeAbbr:"ARS",awayAbbr:"CHE",
          });
        try{
          if(match instanceof SoccerMatch) match.update(1/60,new InputIntent());
          else match.update(1/60);
          const {stadium}=match;
          expect(stadium.record.id).toBe(id);
          const bowl=profiles[id];
          if(bowl) for(const side of ["north","south","east","west"] as const){
            const roof=stadium.group.getObjectByName(id==="home_park"?homeStandNames[side]:"Terrace "+side)!.getObjectByName("standRoof")!;
            expect(roof.position.y).toBeCloseTo(bowl[side].roof);
          }
          if(id==="camp_nou" || id==="santiago_bernabeu"){
            const screens=stadium.group.getObjectsByProperty("name","Live roof display") as THREE.Mesh[];
            expect(screens).toHaveLength(id==="camp_nou"?3:4);
            const maps=screens.map(screen=>(screen.material as THREE.MeshStandardMaterial).map);
            expect(new Set(maps).size).toBe(1);
          }
          expect(stadium.group.getObjectByName(feature)).toBeTruthy();
          const roofs=stadium.group.getObjectsByProperty("name","standRoof");
          for(const open of [true,false]){
            stadium.syncRoofVisibility(new THREE.Vector3(0,100,0),true,open);
            expect(roofs.every(r=>r.visible!==open)).toBe(true);
          }
        } finally {match.dispose();}
      }
    });

  it("connects Flickball counters to the match scoreboard and player drawers",async()=>{
    const db=await GameDatabase.load(new SaveManager());
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
    const team=(side:"home"|"away",id:string)=>new Team(db.getTeam(id),db.getLineup(undefined,id),side,db.getSquad(id));
    const home=team("home",fixture.homeTeamId),away=team("away",fixture.awayTeamId);
    const m=new FlickMatch(new THREE.Scene(),1.8,document.createElement("div"),{opponent:"HUMAN"},{
      teams:{home,away},stadium:db.getStadium("home_park"),advertising:db.advertising,
      homeKit:home.kit,awayKit:away.kit,homePrimary:home.record.primaryColor,awayPrimary:away.record.primaryColor,
      env:resolveEnvironment("EVENING","MILD"),graphicsPreset:"LOW",
    });
    try {
      for(const t of [home,away]) m.setFormation(t.side,{
        teamName:t.record.name,starters:db.getStartingSquad(t.lineup),formation:t.lineup.formation,
        starterSlots:t.lineup.starters.map(s=>s.slot),
      });
      m.update(.6);
      const root=m.hud.root;
      expect(m.hud.allPlayers()).toHaveLength(22);
      root.querySelector<HTMLElement>(".hud-home-card")!.click();
      expect(root.querySelector(".hud-player-sheet:not([hidden])")).toBeTruthy();
      const scorer=m.figures[10];
      Object.assign(m.ball,{x:52,z:2,vx:100,lastFigureId:scorer.id});
      m.update(1/60);
      expect(m.homeScore).toBe(1);
      const name=m.hud.player(scorer.id)!.displayName;
      expect(root.querySelector(".match-card-scorers")?.textContent).toContain(name);
      m.update(1.25);
      expect(m.turnSide).toBe("away");
      root.querySelector<HTMLElement>(".match-card.compact")!.click();
      expect(root.querySelector(".match-card-scorers")?.textContent).toContain("1–0");
    } finally {m.dispose();}
  });

  it("co-op Soccer splits movement and keeps the two seats on a pass and a shootout",async()=>{
    const save=new SaveManager(),db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,
      "home",false,undefined,"auto",{homeChoice:"home",awayChoice:"away"},true);
    try {
      const e=match.engine, idle=new InputIntent();
      match.update(1/60,Object.assign(new InputIntent(),{skip:true}),idle);
      const passer=e.selected,runner=e.coop!.runner;
      const z=runner.z;
      match.update(1/60,Object.assign(new InputIntent(),{moveZ:-1}),Object.assign(new InputIntent(),{moveZ:1}));
      expect(runner.z).toBeGreaterThan(z);
      expect(passer.z).toBeLessThan(0);
      match.update(1/60,Object.assign(new InputIntent(),{quickPass:1}),idle);
      expect(e.coop!.p2Leads).toBe(true);
      expect(e.coop!.runner.id).toBe(passer.id);
      e["take"](runner);
      const pass=Object.assign(new InputIntent(),{pass:true,passHold:.25});
      match.update(1/60,pass,idle);
      expect(e.owner?.id).toBe(runner.id);
      match.update(1/60,idle,pass);
      expect(e.owner?.id).not.toBe(runner.id);
      e.startDuel("away");
      expect(e.selected.isGK).toBe(true);
      expect(e.selected.side).toBe("home");
      expect(e.coop!.runner.side).toBe("home");
      expect(e.versus).toBe(false);
    } finally {match.dispose();}
  });

  it("local versus gives Soccer's home kick-off to P2 and the away keeper to P1",async()=>{
    const save=new SaveManager(),db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,
      "away",false,undefined,"auto",{homeChoice:"home",awayChoice:"away"});
    try {
      const e=match.engine, idle=new InputIntent(),pass=Object.assign(new InputIntent(),{pass:true,passHold:.3});
      match.update(1/60,idle,Object.assign(new InputIntent(),{skip:true}));
      expect(e.phase).toBe("play");
      match.update(1/60,pass,idle);
      expect(e.owner?.side).toBe("home");
      expect(e.secondControlled===e.owner).toBe(true);
      match.update(1/60,idle,pass);
      expect(e.owner===null).toBe(true);
      e.startDuel("home");
      expect(e.selected.isGK).toBe(true);
      expect(e.secondControlled?.side).toBe("home");
      expect(e.secondControlled?.isGK).toBe(false);
    } finally {match.dispose();}
  });

  it("shows seven-a-side acceleration, releases turn lean and absorbs a stop",async()=>{
    const save=new SaveManager(),db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    fixture.venueId="home_park";
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,"home",false);
    try {
      const p=match.engine.players.find(q=>!q.isGK && !q.hasBall)!;
      const idle=new InputIntent();
      const paint=()=>match.renderOnline(1/60,idle);
      p.vx=p.vz=p.facing=0;
      paint();
      p.vx=6;
      p.facing=Math.PI/2;
      paint();
      expect(p.driveLean).toBeGreaterThan(.1);
      expect(p.turnLean).toBeLessThan(-.02);
      for(let i=0;i<40;i++){
        p.x+=.1;
        paint();
      }
      expect(Math.abs(p.turnLean)).toBeLessThan(.001);
      p.vx=0;
      paint();
      expect(p.brakeLoad).toBeGreaterThan(.2);
      expect(p.speed).toBe(0);
    } finally {match.dispose();}
  });

  it("plays seven-a-side, swaps from the extended bench and settles ties with seven-second duels",async()=>{
    const save=new SaveManager(), db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    fixture.venueId="home_park";
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,"home",false);
    try {
      const e=match.engine, input=new InputIntent();
      expect(e.players.length).toBe(14);
      const pool=db.getSquad(fixture.homeTeamId);
      const edit=soccerLineup(pool);
      const sub=pool.find(p=>p.player.primaryPosition!=="GK" && !edit.starters.some(s=>s.playerId===p.player.id))!;
      edit.starters[6].playerId=sub.player.id;
      match.changeLineup("home",edit);
      expect(e.owner?.id).toBe(sub.player.id);
      expect(e.selected).toBe(e.owner);
      expect(db.getLineup(fixture.homeLineupId,fixture.homeTeamId).starters.length).toBe(11);
      input.skip=true;
      match.update(1/60,input);
      e.half=2;
      e.elapsed=180;
      e.update(1/60,input);
      expect(e.shootout).toBe(true);
      e.update(1/60,input);
      expect(e.timer).toBe(7);
      expect(e.ball.x).toBe(0);
      for(let i=0;i<419;i++) e.update(1/60,input);
      expect(e.phase).toBe("duel");
      e.update(1/60,input);
      expect(e.attempts.home).toBe(1);
      expect(e.phase).toBe("result");
      for(let i=0;i<7;i++) {
        e.update(.01,input);
        e.update(.01,input);
        expect(e.phase).toBe("duel");
        e["resolveDuel"](i===5);
        if (i===5) expect(e.winner).toBeNull();
      }
      e.update(.01,input);
      expect(e.winner).toBe("home");
      expect(e.attempts).toEqual({home:4,away:4});
      match.update(1/60,input);
      const result=match.hud.querySelector('.match-card[data-phase="full"]')!;
      expect(result.querySelector(".soccer-banner")?.textContent).toContain("PEN");
      expect(result.querySelectorAll(".soccer-finish button")).toHaveLength(2);
      expect(e.score).toEqual({home:0,away:0});
    } finally {match.dispose();}
  });

  it("shares the Football panels and distinguishes short, driven and lofted SOCCER passes",async()=>{
    const save=new SaveManager(),db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
    fixture.venueId="home_park";
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,"home",false);
    try {
      const e=match.engine, input=new InputIntent();
      input.skip=true;
      match.update(1/60,input);
      expect(match.stadium.record.id).toBe(fixture.venueId);
      expect(match.hud.querySelector(".match-card.compact")).toBeTruthy();
      const click=(selector:string)=>match.hud.querySelector<HTMLElement>(selector)!.click();
      click(".match-card");
      expect(match.hud.querySelector(".match-card")!.getAttribute("aria-expanded")).toBe("true");
      click(".match-card");
      click(".hud-home-card");
      expect(match.hud.querySelector(".hud-player-sheet:not([hidden])")).toBeTruthy();
      let formation=false;
      match.onFormation=()=>{formation=true;};
      click(".radar");
      expect(formation).toBe(true);
      const [keeper,near,middle,far,,,passer]=e.teams.home;
      for(const [hold,long,expected] of [[.02,false,near],[.8,false,middle],[.8,true,far]] as const){
        for(const p of e.players) Object.assign(p,{x:-18,z:-15,vx:0,vz:0});
        Object.assign(passer,{x:-10,z:0,facing:Math.PI/2});
        Object.assign(near,{x:-3,z:1});
        Object.assign(middle,{x:10,z:-2});
        Object.assign(far,{x:25,z:1});
        e["take"](passer);
        e.update(1/60,Object.assign(new InputIntent(),{moveX:1,pass:true,passHold:hold,loftedPass:long}));
        expect(e.selected).toBe(expected);
        expect(e.ball.vy>3).toBe(long);
        expect(e.owner).toBeNull();
      }
      Object.assign(keeper,{x:-33,z:0});
      Object.assign(e.teams.away[6],{x:-32,z:0});
      e["take"](keeper,true);
      for(let i=0;i<60;i++) e.update(1/60,new InputIntent());
      expect(e.owner).toBe(keeper);
      expect(e.teams.away[6].distTo(keeper.x,keeper.z)).toBeGreaterThan(4);
      e.update(1/60,Object.assign(new InputIntent(),{pass:true}));
      expect(e.owner).toBeNull();
    } finally {match.dispose();}
  });

  it("uses both flanks and releases the ball after keeper saves in SOCCER",async()=>{
    const save=new SaveManager(), db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,"home",true);
    try {
      const e=match.engine, input=new InputIntent();
      let left=0,right=0,play=0,held=0,longest=0,quick=0,passes=0,received=0,long=0,longReceived=0,shots=0;
      let target="",loft=false;
      e.onSound=event=>{
        if(event!=="kick") return;
        target=e["receiver"]?.id??"";
        loft=e.ball.vy>2;
        if(target) {passes++; if(loft) long++;}
        else shots++;
      };
      for(let i=0;i<60*240 && e.elapsed<180;i++){
        e.update(1/60,input);
        if(e.phase!=="play") continue;
        if(target && e.owner) {
          if(target===e.owner.id){received++; if(loft) longReceived++;}
          target="";
        }
        play++;
        if(e.ball.z<-8) left++;
        if(e.ball.z>8) right++;
        held=e.owner?.isGK ? held+1 : 0;
        if(held && e["releaseAt"]===1.15) quick=Math.max(quick,held);
        longest=Math.max(held,longest);
      }
      expect(received).toBeGreaterThan(passes*.5);
      expect(long).toBeGreaterThan(4);
      expect(longReceived).toBeGreaterThan(2);
      expect(e.goals.length).toBe(e.score.home+e.score.away);
      expect(Math.min(left,right)/play).toBeGreaterThan(.07);
      expect(quick).toBeGreaterThan(0);
      expect(quick).toBeLessThan(100);
      expect(longest).toBeGreaterThan(150);
      expect(longest).toBeLessThan(270);
      expect(shots).toBeGreaterThan(2);
    } finally {match.dispose();}
  });

  it("finishes an AI SOCCER match including a forced full-time tie",async()=>{
    const save=new SaveManager(), db=await GameDatabase.load(save);
    const fixture=buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    const match=new SoccerMatch(new THREE.Scene(),document.createElement("div"),db,fixture,save.data.settings,"away",true);
    try {
      const e=match.engine,input=new InputIntent();
      for(let i=0;i<60*340 && !e.winner;i++) {
        if (e.elapsed>179.96) e.score.home=e.score.away;
        e.update(1/60,input);
      }
      expect(e.shootout).toBe(true);
      expect(e.winner).toBeTruthy();
    } finally {match.dispose();}
  });

  it("keeps AI and human throwers and corner takers outside until release", async () => {
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db, "classic_arsenal_2003_04", "classic_chelsea_2004_05", 180, "manual");
    const match = new Match(new THREE.Scene(), new MatchCamera(1), db, {
      fixture, preferredPlayerId:"", userSide:"home", teamControl:true,
      autoplay:false, gameplayMode:"REAL", graphicsPreset:"LOW",
    },new EventBus());
    try {
      match.startPlay();
      for (const side of ["home","away"] as const) for (const z of [-1,1]) {
        for (const type of ["THROW_IN","CORNER"] as const) {
          const ballX = type === "THROW_IN" ? 6 : (side==="home"?1:-1)*(HALF_LENGTH-.45);
          const ballZ = z * (HALF_WIDTH-.42);
          match.state = type;
          match["throwInOpen"] = false;
          match["pendingThrowStepIn"] = null;
          match["placeRestartReady"]({type, takingSide:side, ballX, ballZ});
          const p = match.possessing!;
          const input = new InputIntent();
          input.moveZ = -z;
          for (let i=0;i<20;i++) match.update(1/60,input);
          expect(p.z*z).toBeGreaterThan(HALF_WIDTH+.3);
          expect(Math.cos(p.facing)*z).toBeLessThan(-.8);
          if (type==="CORNER") {
            expect(Math.hypot(HALF_LENGTH-Math.abs(match.ball.x),HALF_WIDTH-Math.abs(match.ball.z))).toBeLessThan(1);
          } else {
            expect(p.x).toBeCloseTo(ballX);
            expect(match.ball.y).toBeGreaterThan(p.height);
          }
          match["executeRestart"](input);
          expect(match.ball.vz*z).toBeLessThan(0);
          if (type==="THROW_IN") {
            for (let i=0;i<8;i++) match.update(1/60,input);
            expect(p.z*z).toBeGreaterThan(HALF_WIDTH);
          }
        }
      }
    } finally { match.dispose(); }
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
        for (let i=0;i<720;i++) match.update(1/60,input);
        expect(match.state).toBe(FootballState.KICK_OFF);
        expect(match.clock.elapsed).toBe(0);
        expect(match.possessing).toBe(match.controlled);
        input.passHeld = true;
        for (let i = 0; i < 12; i++) {
          input.passHold += 1 / 60;
          match.update(1 / 60, input);
        }
        expect(match.stats.passes).toBe(0);
        expect(match.figures.home.seconds).toBe(0);
        expect(match.passMeterFor(match.controlled)).toBeGreaterThan(0);
        expect(match.passMeterFor(match.away.gk())).toBe(0);
        const kicker = match.controlled.id;
        input.passHeld = false;
        input.pass = true;
        match.update(1 / 60, input);
        input.resetEdges();
        input.passHold = 0;
        match.update(1 / 60, input);
        expect(match.stats.passes).toBe(1);
        expect(match.figures.home.passes).toBe(1);
        expect(match.state).toBe(FootballState.PLAYING);
        expect(match.controlled.id).not.toBe(kicker);
        expect(match.controlled.side).toBe("home");
      } finally {
        match.dispose();
      }
    });
  }, 30000);

  // Optional paired finishing study. Run with VITE_FINISH_STUDY=1.
  // Keep the standard 60 Hz regression fixtures and thresholds unchanged.
  const study=import.meta.env.VITE_FINISH_STUDY==="1";
  const groups=["original","reverse","additional"];
  const rounds=import.meta.env.VITE_FINISH_EXTENDED==="1" ? [0,1,2,3,4,5] : [0,1,2];
  it.each(study ? rounds.flatMap(i=>groups.map(g=>g+"-"+i)) : groups)(
    "records live play across four fixed seeds %s",
    async (batch) => {
      const [group,round="0"]=batch.split("-");
      const save = new SaveManager();
      const db = await GameDatabase.load(save);
      const scene = new THREE.Scene();
      const camera = new MatchCamera(1);
      const events = new EventBus();
      const original = [
        [42,"classic_arsenal_2003_04","classic_chelsea_2004_05"],
        [7,"plymouth_argyle_current","oxford_united_current"],
        [2026,"classic_manutd_1998_99","classic_juventus_1997_98"],
        [81,"classic_italy_1994","classic_france_1998"],
      ] as const;

      const cases=group==="original" ? original : group==="reverse"
        ? original.map(([seed,h,a])=>[seed+109,a,h] as const)
        : [
          [311,"classic_arsenal_2003_04","classic_manutd_1998_99"],
          [419,"classic_france_1998","classic_chelsea_2004_05"],
          [176,"classic_juventus_1997_98","classic_italy_1994"],
          [912,"plymouth_argyle_current","oxford_united_current"],
        ] as const;
      const possession={finalThirdSeconds:0,sustained:0};
      const chances={doubleSaves:0,placedGoals:0,curled:0,blocks:0,boxShots:0,boxGoals:0,boxRecoveries:0,entries:0,supported:0,close:0,fromCross:0,fromCutback:0};
      let parries = 0, saveCorners = 0, offsides = 0, heldShots = 0, familiarRuns = 0;
      const finishes={drive:0,place:0,snap:0,lift:0,normal:0};
      const corners={delivered:0,jumps:0,catches:0,punches:0,outfield:0,unclaimed:0};
      let headers=0, headerGoals=0;
      const flightStats={nearPost:0,angled:0,lowAngled:0,skimmers:0,distant:0,drives:0,dipping:0,driveHigh:0,driveOnFrame:0,driveGoals:0,driveKeeper:0,driveOutfield:0,driveOver:0,driveOther:0,nearSix:0};
      const styles={driven:0,whipped:0,clipped:0,floated:0};
      const wide={aerial:0,cutbacks:0,driven:0,jumps:0,catches:0,punches:0,outfield:0,unclaimed:0};
      const runs={check:0,beyond:0,overlap:0,underlap:0,channel:0};
      const startedRuns = new WeakSet();
      const trackedRuns = new Set();
      // First contact after a loose save, including clearances and first-time finishes.
      const rebounds = { keeper:0, defender:0, attacker:0, centralAttacker:0, otherExit:0 };
      let combinations = 0, returns = 0, completedReturns = 0;
      let attempts = 0, goals = 0, passes = 0, completed = 0;
      for (const [base,home,away] of cases) {
        const seed=base+Number(round)*4099;
        const fixture=buildLabFixture(db,home,away,180,"fidelity_probe");
        // Geometry caches and Three UUIDs must never advance the gameplay stream.
        const match = await withSeededMathRandom(seed+10000,()=>new Match(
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
          await withSeededMathRandom(seed,()=>{
            match.startPlay();
            const intent = new InputIntent();
            const step = study && import.meta.env.VITE_FINISH_HZ!=="60" ? 1/30 : 1/60;
            const target = 180;
            const outcomes={first:0,firstGoals:0,follow:0,followGoals:0};
            let spillKeeper:string|undefined;
            let placed=false,first=false, follow=false, boxShot=false, spillTime=-Infinity;
            let block=match["blockedShot"];
            let driveShooter:string|undefined;
            const shoot=match["executeShot"].bind(match);
            match["executeShot"]=(...args)=>{
              first=args[1].firstTimeAge!==undefined;
              placed=args[5]==="place";
              shoot(...args);
              if (!study || match["shotKind"]!=="open") return;
              // Follow a copy without defenders to measure placement even on blocked shots.
              const b=motionCopy(match.ball), dir=args[0].attackSign;
              const depth=HALF_LENGTH-dir*b.x, d=Math.hypot(depth,b.z);
              const angled=d<20 && Math.abs(b.z)>4 && Math.abs(b.z)>.35*depth;
              const drive=d>=22 && Math.hypot(b.vx,b.vz)>=23;
              if (placed && Math.abs(b.spinY)>.42) chances.curled++;
              if (d>=22) flightStats.distant++;
              if (angled) flightStats.angled++;
              if (!drive && !angled) return;
              let peak=b.y;
              for(let i=0;i<180 && dir*b.x<HALF_LENGTH;i++) {
                stepBall(b,1/60,match["tuning"].ballFrictionMultiplier,match["env"].windZ);
                peak=Math.max(peak,b.y);
              }
              // Project the unblocked trajectory into the near third of goal.
              if (angled && dir*b.x>=HALF_LENGTH && b.y<=GOAL_HEIGHT &&
                  b.z*Math.sign(match.ball.z)>GOAL_WIDTH/6 && Math.abs(b.z)<GOAL_WIDTH/2)
                flightStats.nearPost++;
              if (angled && dir*b.x>=HALF_LENGTH && peak<.7) flightStats.skimmers++;
              if (angled && dir*b.x>=HALF_LENGTH && b.y<.7) flightStats.lowAngled++;
              if (drive) {
                flightStats.drives++;
                if (match.ball.spinX<0) flightStats.dipping++;
                driveShooter=args[0].id;
                if (dir*b.x>=HALF_LENGTH && b.y>GOAL_HEIGHT) flightStats.driveHigh++;
                if (dir*b.x>=HALF_LENGTH && b.y<=GOAL_HEIGHT && Math.abs(b.z)<GOAL_WIDTH/2) flightStats.driveOnFrame++;
              }
            };
            let sim = 0;
            let guard = 0;
            const keepers = new Set([match.home.gk().id, match.away.gk().id]);
            let attackingSide:Player["side"]|undefined;
            let controlledFrames=0;
            let inBox:Player['side']|undefined;
            let service:{side:Player["side"],time:number,cross:boolean}|undefined;
            let parriedBy: string | null = null;
            let claim: {corner:boolean;passer:string|null; keeper:Player; jumped:boolean}|undefined;
            let returnTarget: string | null = null;
            while (sim < target-1e-7 && match.state !== FootballState.FULL_TIME && guard < 15000) {
              intent.resetEdges();
              if (match.state === FootballState.HALF_TIME) match.update(30, intent);
              else {
                const previousState = match.state;
                const wasShot = match["incomingShot"];
                const before = match["combination"];
                const score=match.homeScore+match.awayScore;
                const shotsBefore=match.stats.shots;
                const passesBefore = match.stats.passes;
                match.update(step, intent, true);
                if (match["blockedShot"] && block!==match["blockedShot"]) chances.blocks++;
                block=match["blockedShot"];
                const carrier=match.possessing;
                // Count controlled time only. A pass in flight pauses the
                // clock, a turnover, restart or retreat ends the attack.
                if (study) {
                  const live=match.state===FootballState.PLAYING || match.state===FootballState.AUTOPLAY;
                  if (!live || (carrier && (carrier.side!==attackingSide || carrier.x*carrier.attackSign<HALF_LENGTH/3)) ||
                      (!carrier && attackingSide && match.ball.x*match[attackingSide].gk().attackSign<HALF_LENGTH/3)) {
                    attackingSide=undefined;
                    controlledFrames=0;
                  }
                  if (live && carrier && carrier.x*carrier.attackSign>=HALF_LENGTH/3) {
                    attackingSide=carrier.side;
                    possession.finalThirdSeconds+=step;
                    if (++controlledFrames===Math.round(4/step)) possession.sustained++;
                  }
                }
                if (carrier && carrier.x*carrier.attackSign>HALF_LENGTH-16.5 && Math.abs(carrier.z)<20.16 &&
                    (match.state===FootballState.PLAYING || match.state===FootballState.AUTOPLAY)) {
                  if (inBox!==carrier.side) {
                    chances.entries++;
                    if (match[carrier.side].players.some(q=>q!==carrier && !q.sentOff && !q.isGK &&
                        q.x*carrier.attackSign>HALF_LENGTH-16.5 && Math.abs(q.z)<20.16)) chances.supported++;
                  }
                  inBox=carrier.side;
                } else if (carrier || Math.abs(match.ball.x)<HALF_LENGTH-16.5 || Math.abs(match.ball.z)>20.16 ||
                    previousState!==match.state) inBox=undefined;
                for (const p of match.allPlayers()) {
                  if (p.supportRun && !startedRuns.has(p.supportRun)) {
                    startedRuns.add(p.supportRun);
                    runs[p.supportRun.kind]++;
                  }
                  const tracked=p.trackedRunnerId && match["playerById"](p.trackedRunnerId)?.supportRun;
                  if (tracked) trackedRuns.add(tracked);
                }
                const touch = match.ball.lastTouchId;
                const landing=match.longPassLanding;
                if (match.stats.shots>shotsBefore) {
                  boxShot=Math.abs(match.ball.x)>HALF_LENGTH-16.5 && Math.abs(match.ball.z)<20.16;
                  if (boxShot) chances.boxShots++;
                  if(match["shotKind"]==="header") headers++;
                  follow=sim-spillTime<2.5;
                  if (follow) outcomes.follow++;
                  if (first) outcomes.first++;
                  spillTime=-Infinity;
                  if (Math.hypot(HALF_LENGTH-Math.abs(match.ball.x),match.ball.z)<14) chances.close++;
                  if (service && sim-service.time<3 && service.side===match.ball.lastTouchSide)
                    chances[service.cross?"fromCross":"fromCutback"]++;
                  service=undefined;
                }
                if (previousState!==match.state || (touch && match.ball.lastTouchSide!==service?.side) ||
                    match.stats.passes>passesBefore) service=undefined;
                if (claim) {
                  const k=claim.keeper;
                  const tally=claim.corner ? corners : wide;
                  if (!claim.jumped && k.claimJump) {
                    claim.jumped=true;
                    tally.jumps++;
                  }
                  if (touch!==claim.passer || !(claim.corner ? match["setPieceDelivery"]?.kind==="CORNER" : landing?.cross) || match.ball.bounceAge!==Infinity) {
                    if (touch===k.id && match.ball.ownerId===k.id) tally.catches++;
                    else if (touch===k.id && /punch/i.test(k.saveAction)) tally.punches++;
                    else if (touch && touch!==claim.passer && !keepers.has(touch)) tally.outfield++;
                    else tally.unclaimed++;
                    claim=undefined;
                  }
                }
                if (match.stats.passes>passesBefore && match["setPieceDelivery"]?.kind==="CORNER" && touch) {
                  corners.delivered++;
                  const keeper=match.ball.lastTouchSide==="home" ? match.away.gk() : match.home.gk();
                  claim={corner:true,passer:touch,keeper,jumped:false};
                }
                if (match.stats.passes>passesBefore && landing?.fromZ!=null) {
                  if (match.ball.lastTouchSide) service={side:match.ball.lastTouchSide,time:sim,cross:!!landing.cross};
                  const style=touch ? match["playerById"](touch)?.strikeSetup?.crossStyle : undefined;
                  if (landing.cross && style) styles[style]++;
                  if (!landing.cross) wide.cutbacks++;
                  else if (!match["incomingAerial"]) wide.driven++;
                  else {
                    wide.aerial++;
                    if (Math.abs(landing.x)>HALF_LENGTH-7 && Math.abs(landing.z)<6) flightStats.nearSix++;
                    const keeper=match.ball.lastTouchSide==="home" ? match.away.gk() : match.home.gk();
                    claim={corner:false,passer:touch,keeper,jumped:false};
                  }
                }
                if (match.homeScore+match.awayScore>score) {
                  if (match["shotKind"]==="header" && wasShot) headerGoals++;
                  if (boxShot && wasShot) chances.boxGoals++;
                  if (first) outcomes.firstGoals++;
                  if (follow) outcomes.followGoals++;
                  if (placed && wasShot) chances.placedGoals++;
                }
                if (driveShooter && (match.homeScore+match.awayScore>score || !match["incomingShot"] ||
                    (touch && touch!==driveShooter))) {
                  if(match.homeScore+match.awayScore>score) flightStats.driveGoals++;
                  else if(touch && keepers.has(touch)) flightStats.driveKeeper++;
                  else if(touch && touch!==driveShooter) flightStats.driveOutfield++;
                  else if(Math.abs(match.ball.x)>=HALF_LENGTH && match.ball.y>GOAL_HEIGHT) flightStats.driveOver++;
                  else flightStats.driveOther++;
                  if (study) console.log("DRIVE",match.state,match.ball.x,match.ball.y,match.ball.z,touch===driveShooter);
                  driveShooter=undefined;
                }
                if (wasShot && follow && !match["incomingShot"] && spillKeeper && touch===spillKeeper &&
                    match.homeScore+match.awayScore===score) chances.doubleSaves++;
                if (!match["incomingShot"]) placed=first=follow=boxShot=false;
                if (previousState!==match.state || match.stats.passes>passesBefore || (match.possessing && keepers.has(match.possessing.id)))
                  spillTime=-Infinity;
                if (wasShot && !match["incomingShot"] && match.possessing?.isGK) heldShots++;
                if (wasShot && !match["incomingShot"] && !match.possessing && touch && keepers.has(touch)) {
                  spillKeeper=touch;
                  spillTime=sim;
                  parries++;
                  parriedBy = touch;
                }
                if (parriedBy) {
                  const nextId = match.possessing?.id ?? (touch !== parriedBy ? touch : null);
                  const next = nextId && match.allPlayers().find(p=>p.id===nextId);
                  if (next) {
                    const defending = parriedBy === match.home.gk().id ? "home" : "away";
                    if (next.id === parriedBy) rebounds.keeper++;
                    else if (next.side === defending) rebounds.defender++;
                    else {
                      rebounds.attacker++;
                      if (Math.abs(match.ball.z)<20.16 && HALF_LENGTH-Math.abs(match.ball.x)<16.5)
                        chances.boxRecoveries++;
                      if (Math.abs(match.ball.z)<5 && HALF_LENGTH-Math.abs(match.ball.x)<12) {
                        rebounds.centralAttacker++;
                      }
                    }
                    parriedBy = null;
                  } else if (previousState !== match.state) {
                    if (match.state === FootballState.CORNER && touch === parriedBy) saveCorners++;
                    else rebounds.otherExit++;
                    parriedBy = null;
                  }
                }
                if (returnTarget && (match.possessing || match.passTargetId !== returnTarget)) {
                  if (match.possessing?.id === returnTarget) completedReturns++;
                  returnTarget = null;
                }
                if (match.stats.passes > passesBefore) {
                  if (match["combination"]) combinations++;
                  if (before && match.passTargetId === before.runner.id &&
                      match.ball.lastTouchId === before.receiver.id) {
                    returns++;
                    returnTarget = before.runner.id;
                  }
                }
                sim += step;
              }
              guard += 1;
            }
            familiarRuns+=match.stats.familiarRuns;
            for (const key of Object.keys(finishes) as (keyof typeof finishes)[])
              finishes[key]+=match.stats.openPlayFinishes[key];
            offsides += match.stats.offsides;
            attempts += match.stats.shots;
            goals += match.homeScore + match.awayScore;
            passes += match.stats.passes;
            completed += match.stats.completedPasses;
            expect(Number.isFinite(match.ball.x + match.ball.z)).toBe(true);
            expect(match.stats.passes).toBeGreaterThan(0);
            if (study) console.log("FINISH",JSON.stringify({seed,home,away,...outcomes,shots:match.stats.shots,goals:match.homeScore+match.awayScore}));
            console.log("Fixture",home,match.homeScore,match.awayScore,match.stats.shots,match.stats.passes);
          });
        } finally { match.dispose(); }
      }
      if (study) {
        console.log("BATCH",JSON.stringify({batch,passes,completed,possession,finishes,heldShots,parries,rebounds,chances,wide,styles,corners,headers,headerGoals,flightStats}));
        expect(attempts).toBeGreaterThan(0);
        return;
      }
      console.log("Live 60 Hz sample", { chances, finishes, familiarRuns, heldShots, wide, runs, trackedRuns:trackedRuns.size, attempts, goals, passes, completed, combinations, returns, completedReturns, parries, saveCorners, rebounds, offsides });
      expect(completedReturns).toBeGreaterThan(0);
      expect(returns).toBeLessThan(combinations);
      expect(attempts).toBeGreaterThan(0);
      expect(attempts).toBeLessThan(90);
      expect(completed / passes).toBeGreaterThan(0.5);
    }, 180000);
});

describe("watching a live fixture", () => {
  beforeAll(installCanvasStub);
  async function watchFixture(venueId = "home_park", matchLevel: "EASY" | "NORMAL" | "HARD" = "NORMAL") {
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    fixture.venueId = venueId;
    return new Match(new THREE.Scene(),new MatchCamera(1),db,{
      fixture,matchLevel,preferredPlayerId:"",userSide:"home",autoplay:true,gameplayMode:"REAL",graphicsPreset:"LOW",
    },new EventBus());
  }
  it("offers a short return from either attacking corner when the forward is marked",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      for (const side of ["home","away"] as const) for(const flank of [-1,1]){
        const dir=side==="home"?1:-1;
        m.state=FootballState.THROW_IN;
        m["placeRestartReady"]({type:"THROW_IN",takingSide:side,ballX:dir*47,ballZ:flank*(HALF_WIDTH-.42)});
        const taker=m.possessing!;
        const mates=m["teamOf"](taker).players.filter(p=>!p.isGK && p!==taker);
        for (const p of mates) Object.assign(p,{x:0,z:0});
        const safe=mates[0]!;
        Object.assign(safe,{x:dir*41,z:flank*26});
        Object.assign(mates[1]!,{x:dir*50,z:flank*26});
        const opponents=m["opponentsOf"](taker);
        for(const p of opponents) Object.assign(p,{x:0,z:0});
        Object.assign(opponents[1]!,{x:dir*46,z:flank*26});
        m["executeRestart"](new InputIntent());
        expect(m["passTargetId"]).toBe(safe.id);
        expect(m.ball.vx*dir).toBeLessThan(0);
        expect(m.ball.vz*flank).toBeLessThan(0);
        expect(m["longPassLanding"]).toEqual({x:safe.x,z:safe.z});
        for (let i=0;i<120 && !m.possessing;i++) m.update(1/60,new InputIntent());
        expect(m.possessing?.id).toBe(safe.id);
      }
    } finally { m.dispose(); }
  });

  it.each([[4,"drop"],[6,"wave"]] as const)("holds a catch at %is, shows a %s and releases within five seconds plus windup",async(elapsed,gesture)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      const k=m.home.gk(), idle=new InputIntent();
      for(const p of m.home.players) p.x=-39;
      for(const p of m.away.players) p.x=20;
      Object.assign(k,{x:-48,z:0});
      m.ball.reset(k.x,k.z);
      m.clock.elapsed=elapsed;
      m["takePossession"](k,false,true);
      let peak=0;
      for(let i=0;i<150;i++){
        m["tickFootball"](1/60,idle);
        peak=Math.max(peak,k.keeperCarry?.[gesture]??0);
      }
      expect(peak).toBeGreaterThan(.9);
      expect(m.possessing).toBe(k);
      expect(m.ball.y).toBeGreaterThan(.9);
      expect(k.x).toBeGreaterThan(-41);
      expect(m.home.players.some(p=>p.x>-31)).toBe(true);
      for(let i=0;i<210 && m.possessing===k;i++) m["tickFootball"](1/60,idle);
      expect(m.possessing).not.toBe(k);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("chases a live %s penalty parry before reacting to a corner",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const dir=side==="home"?1:-1;
      const k=side==="home"?m.away.gk():m.home.gk();
      m.state=FootballState.PENALTY;
      m["placeRestartReady"]({type:"PENALTY",takingSide:side,ballX:dir*(HALF_LENGTH-11),ballZ:0});
      const p=m.possessing!, idle=new InputIntent();
      m["executeRestart"](idle);
      m["releaseDelivery"]();
      m["attempt"]!.parried=true;
      Object.assign(m.ball,{x:dir*48,z:3,y:.4,vx:-dir*3,vz:2,vy:0,parriedBy:k.id,lastTouchId:k.id,lastTouchSide:k.side});
      for(let i=0;i<12;i++) m["tickFootball"](1/60,idle);
      expect(p.shotReaction).toBeUndefined();
      expect(p.vx*dir).toBeGreaterThan(0);
      expect(p.vz).toBeGreaterThan(0);
      m["beginRestart"]({type:"CORNER",takingSide:side,ballX:dir*HALF_LENGTH,ballZ:HALF_WIDTH});
      expect(p.shotReaction?.kind).toBe("penalty");
    } finally {m.dispose();}
  });

  it("follows a penalty until a hold, then faces the keeper and reacts",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const idle=new InputIntent(), k=m.away.gk();
      m.state=FootballState.PENALTY;
      m["placeRestartReady"]({type:"PENALTY",takingSide:"home",ballX:HALF_LENGTH-11,ballZ:0});
      const p=m.possessing!, x=p.x;
      m["executeRestart"](idle);
      for(let i=0;i<9;i++) m["tickFootball"](1/60,idle);
      expect(p.x).toBeGreaterThan(x);
      expect(p.shotReaction).toBeUndefined();
      m["takePossession"](k,false,true);
      expect(p.shotReaction?.kind).toBe("penalty");
      for(let i=0;i<20;i++) m["tickFootball"](1/60,idle);
      expect(Math.sin(p.facing)).toBeGreaterThan(.6);
      expect(p.vx).toBeGreaterThan(-.2);
    } finally {m.dispose();}
  });

  it("remembers a clear square option for a wide shot and resets after the restart",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const [p,q]=m.home.players.filter(o=>!o.isGK);
      Object.assign(p,{x:42,z:13});
      Object.assign(q,{x:41,z:0});
      for(const o of m.away.players) o.x=50;
      m["startShot"](p);
      m["beginRestart"]({type:"GOAL_KICK",takingSide:"away",ballX:47,ballZ:0});
      expect(p.shotReaction?.kind).toBe("wide");
      expect(q.shotReaction?.kind).toBe("ignored");
      for(let i=0;i<92;i++) m["tickFootball"](1/60,new InputIntent());
      expect(q.shotReaction).toBeUndefined();
    } finally {m.dispose();}
  });

  it("honours team specialists for penalties and direct shots only, with an active fallback", async () => {
    const m = await watchFixture();
    try {
      for (const team of [m.home, m.away]) {
        const [penalty, direct] = team.players.filter(p => !p.isGK);
        const takingSide = team.side;
        const expected = takingSide === "home" ? "_henry" : "_lampard";
        const restart = { type: "FREE_KICK" as const, takingSide, ballX: 0, ballZ: 0 };
        for (const role of ["penalty", "freeKick"] as const) {
          expect(m["nominatedTaker"](restart, role)?.id.endsWith(expected)).toBe(true);
        }
        m["db"].setPiecesByTeam[team.record.id] = { penalty: penalty.id, freeKick: direct.id };
        const ballX = direct.oppGoalX() - 22 * direct.attackSign;
        const plan = { type: "FREE_KICK" as const, takingSide, ballX, ballZ: 2 };
        expect(m["freeKickTaker"](plan)).toBe(direct);
        m["placeRestartReady"]({ ...plan, type: "PENALTY", ballX: ballX + 11 * direct.attackSign, ballZ: 0 });
        expect(m.ball.ownerId).toBe(penalty.id);
        penalty.x = penalty.z = 0;
        direct.x = ballX;
        expect(m["freeKickTaker"]({ ...plan, ballX: 0, ballZ: 0 })).toBe(penalty);
        direct.sentOff = true;
        expect(m["freeKickTaker"](plan)).not.toBe(direct);
        m["db"].setPiecesByTeam[team.record.id].penalty = "unavailable";
        m["placeRestartReady"]({ ...plan, type: "PENALTY" });
        expect(team.players.some(p => !p.sentOff && p.id === m.ball.ownerId)).toBe(true);
      }
    } finally { m.dispose(); }
  });
  it("co-op keeps the passer with P1 and gives only P2 the receiver's shot",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.enableLocal({...localDefaults,players:2,coop:true,secondManual:true},
        {manualSwap:true,userOwnRuns:false,switchMode:"nearest",autoSubs:true});
      m.startPlay();
      const idle=new InputIntent(), pass=Object.assign(new InputIntent(),{pass:true,passHold:.25});
      m.updateCoop(1/60,idle,pass);
      expect(m.state).toBe(FootballState.KICK_OFF);
      const passer=m.controlled,runner=m.coop!.runner;
      expect(passer.side).toBe("home");
      expect(runner.side).toBe("home");
      expect(runner.id).not.toBe(passer.id);
      m.state=FootballState.PLAYING;
      m.updateCoop(1/60,Object.assign(new InputIntent(),{quickPass:1}),idle);
      expect(m.ball.lastTouchId).toBe(passer.id);
      m.updateCoop(1/60,idle,idle);
      expect(m.controlled.id).toBe(runner.id);
      expect(m.coop!.runner.id).toBe(passer.id);
      expect(m.coop!.p2Leads).toBe(true);
      const hud=new MatchHUD(document.createElement("div"));
      hud["updatePlayers"](m);
      expect(hud["sheetFocus"]?.home?.id).toBe(passer.id);
      expect(hud["sheetFocus"]?.away?.id).toBe(runner.id);
      hud.root.querySelector<HTMLElement>('[data-seat="P2"]')!.click();
      expect(hud.root.querySelector('[data-sheet="away"] .player-card')).toBeTruthy();
      hud.dispose();
      m.ball.x=runner.x; m.ball.z=runner.z; m.ball.vx=m.ball.vz=0;
      m["takePossession"](runner);
      const shoot=Object.assign(new InputIntent(),{shootPressed:true,shootHeld:true,shootHold:.35});
      m.updateCoop(1/60,shoot,idle);
      expect(m.shootCharge).toBe(0);
      m.updateCoop(1/60,idle,shoot);
      expect([m.state,m.possessing?.id,m.controlled.id,m.coop!.p2Leads]).toEqual([FootballState.PLAYING,runner.id,runner.id,true]);
      expect(m.shootCharge).toBeGreaterThan(0);
      m.updateCoop(1/60,Object.assign(new InputIntent(),{switchPlayer:true}),idle);
      expect(m.coop!.runner.id).not.toBe(passer.id);
      expect(m.coop!.runner.id).not.toBe(m.controlled.id);
    } finally {m.dispose();}
  });

  it("co-op replaces a substituted runner and reassigns a dismissed one",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.enableLocal({...localDefaults,players:2,coop:true},
        {manualSwap:true,userOwnRuns:false,switchMode:"nearest",autoSubs:false});
      m.startPlay();
      const partner=m.coop!.runner;
      const reserve=m.home.bench.find(s=>s.player.primaryPosition!=="GK")!;
      expect(m.substitute(partner.id,reserve.player.id)).toBe(true);
      expect(m.coop!.runner.id).toBe(reserve.player.id);
      m.coop!.runner.sentOff=true;
      m.updateCoop(1/60,new InputIntent(),new InputIntent());
      expect(m.coop!.runner.sentOff).toBe(false);
      expect(m.coop!.runner.id).not.toBe(m.controlled.id);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("co-op plays two halves on %s against the CPU",async firstSide=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.clock.duration=10;
      m.enableLocal({...localDefaults,players:2,coop:true,firstSide},
        {manualSwap:false,userOwnRuns:false,switchMode:"nearest",autoSubs:false});
      m.startPlay();
      const command=(dir:number,i:number)=>Object.assign(new InputIntent(),{
        moveZ:dir,pass:i%19===0,passHold:.2,skipCollection:true,switchPlayer:i%73===30,
      });
      await withSeededMathRandom(137,()=>{
        for(let i=0;i<2800 && m.state!==FootballState.FULL_TIME;i++) {
          m.updateCoop(1/30,command(1,i),command(-1,i+4));
          const runner=m.coop!.runner;
          if (runner===m.controlled || runner.side!==firstSide || m.controlled.side!==firstSide)
            throw Error("Co-op control crossed teams or selected the same player");
        }
      });
      expect(m.state).toBe(FootballState.FULL_TIME);
      expect(m.userSide).toBe(firstSide);
      expect(m["allowsSubs"](firstSide)).toBe(false);
      expect(m["allowsSubs"](firstSide==="home"?"away":"home")).toBe(true);
    } finally {m.dispose();}
  },30000);

  it("local versus completes both halves with the same player seats",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.clock.duration=12;
      m.enableLocal({...localDefaults,players:2,firstSide:"away"},
        {manualSwap:false,userOwnRuns:false,switchMode:"nearest",autoSubs:true});
      m.startPlay();
      const kicks=new Set<string>();
      await withSeededMathRandom(137,()=>{
        for (let i=0;i<2400 && m.state!==FootballState.FULL_TIME;i++) {
          if (m.state===FootballState.KICK_OFF) kicks.add(m.kickoffSide);
          const command=(dir:number)=>Object.assign(new InputIntent(),{
            moveX:dir,pass:i%20===0,passHold:.2,skipCollection:true,
          });
          m.updateVersus(1/30,command(1),command(-1));
          if (m.controlled.side===m.secondControlled?.side) throw Error("Both seats control one side");
        }
      });
      expect(kicks).toEqual(new Set(["home","away"]));
      expect(m.state).toBe(FootballState.FULL_TIME);
      expect(m.autoplay).toBe(false);
      expect(m.firstSide).toBe("away");
    } finally {m.dispose();}
  },30000);

  it("local versus routes kick-off, movement, switching and subs by side",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.enableLocal({...localDefaults,players:2,firstSide:"away",secondManual:true,secondSubs:false},
        {manualSwap:true,userOwnRuns:false,switchMode:"nearest",autoSubs:true});
      m.startPlay();
      const idle=new InputIntent(),pass=Object.assign(new InputIntent(),{pass:true,passHold:.25});
      m.updateVersus(1/60,idle,pass);
      expect(m.state).toBe(FootballState.KICK_OFF);
      expect(m["allowsSubs"]("home")).toBe(false);
      expect(m["allowsSubs"]("away")).toBe(true);
      m.updateVersus(1/60,pass,idle);
      expect(m.state).toBe(FootballState.PLAYING);
      expect(m.controlled.side).toBe("home");
      const defender=m.secondControlled!;
      expect(defender.side).toBe("away");
      const z=defender.z;
      for(let i=0;i<10;i++) m.updateVersus(1/60,Object.assign(new InputIntent(),{moveZ:-1}),Object.assign(new InputIntent(),{moveZ:1}));
      expect(defender.z).toBeGreaterThan(z);
      m.updateVersus(1/60,idle,Object.assign(new InputIntent(),{switchPlayer:true}));
      expect(m.secondControlled!==defender).toBe(true);
      m.ball.lastTouchSide="away";
      m.possessing=null;
      m.updateVersus(1/60,idle,idle);
      expect(m.controlled.side).toBe("away");
      expect(m.secondControlled?.side).toBe("home");
    } finally {m.dispose();}
  });


  it("batches two live ticks without repeating a switch or dropping held controls",async()=>{
    const m=await watchFixture();
    try {
      const input=Object.assign(new InputIntent(),{switchPlayer:true,keeperCharge:true,
        throughHeld:true,moveX:.75,sprint:true,quickPass:1 as const});
      const seen:InputIntent[]=[];
      m["stepMatch"]=(dt,i)=>{
        expect(dt).toBe(1/60);
        seen.push(i);
      };
      m.update(1/30,input);
      expect(seen).toHaveLength(2);
      expect(seen[0]).toBe(input);
      expect(seen[1]).toMatchObject({switchPlayer:false,quickPass:0,keeperCharge:true,
        throughHeld:true,moveX:.75,sprint:true});
      expect(input.switchPlayer).toBe(true);
    } finally {m.dispose();}
  });

  it("matches 30 and 60 Hz ball and player trajectories through kick-off",async()=>{
    const sample=async(hz:number)=>{
      const m=await withSeededMathRandom(10042,()=>watchFixture());
      try {
        return await withSeededMathRandom(42,()=>{
          m.startPlay();
          const input=new InputIntent();
          const frames=[];
          for(let i=1;i<=hz*6;i++){
            m.update(1/hz,input);
            input.resetEdges();
            if(i%(hz/10)===0) frames.push([m.state,m.ball.x,m.ball.y,m.ball.z,
              ...m.allPlayers().flatMap(p=>[p.x,p.z,p.energy.value])]);
          }
          return frames;
        });
      } finally {m.dispose();}
    };
    expect(await sample(30)).toEqual(await sample(60));
  },30000);

  it.each([-1,1])("steps across a pass with the near foot on side %i",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m.state=FootballState.AUTOPLAY;
      const passer=m.home.players[5], receiver=m.home.players[8];
      for (const p of m.allPlayers()) Object.assign(p,{x:24,z:15});
      const bypassed=m.away.players[4], defender=m.away.players[5];
      Object.assign(passer,{x:0,z:0});
      Object.assign(bypassed,{x:3,z:0});
      Object.assign(defender,{x:8.35,z:side*.35,facing:-Math.PI/2});
      Object.assign(m.ball,{x:8,z:0,y:.12,vx:12,vy:0,vz:0,lastTouchSide:"home",lastTouchId:passer.id,ownerId:null});
      m.passTargetId=receiver.id;
      m["pendingPassFrom"]=passer.id;
      m["handleInterceptions"]();
      expect(m.figures.away.interceptions).toBe(1);
      expect(m.ball.lastTouchId).toBe(defender.id);
      expect(defender.pokeTimer).toBeGreaterThan(0);
      expect(defender.kickSwingRight).toBe(side<0);
      expect(bypassed.pokeTimer).toBe(0);
    } finally { m.dispose(); }
  });

  it.each([false,true])("reacts to a foul without moving the restart spot, heavy %s",async heavy=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      const d=m.away.players.find(p=>!p.isGK)!;
      const v=m.home.players.find(p=>!p.isGK)!;
      Object.assign(d,{x:1,z:.6,vx:0,vz:0});
      Object.assign(v,{x:1,z:0,vx:heavy?6:1,vz:0});
      m.ball.reset(1,0);
      m["awardTackleFoul"](d,v,heavy?"yellow":"none");
      expect(d.yellowCards).toBe(heavy?1:0);
      expect(d.foulReaction?.kind).toBe("appeal");
      expect(v.foulReaction?.kind).toBe(heavy?"fall":"check");
      expect(v.prone).toBe(heavy);
      const idle=new InputIntent();
      for(let i=0;i<24;i++) m.update(1/60,idle);
      expect(m["restartSpot"]).toMatchObject({x:1,z:0});
      if(heavy) {
        expect(v.x).toBeGreaterThan(1);
        expect(v.x).toBeLessThan(1.8);
        expect(v.prone).toBe(true);
      }
      for(let i=0;i<100;i++) m.update(1/60,idle);
      expect(v.prone).toBe(false);
      expect(v.foulReaction).toBeUndefined();
      expect(d.foulReaction).toBeUndefined();
      const waiting=()=>m.state===FootballState.FREE_KICK;
      for(let i=0;i<300 && waiting();i++) m.update(1/60,idle);
      expect(m.state).not.toBe(FootballState.FREE_KICK);
    } finally {m.dispose();}
  });

  it("clears the slide after a foul near the box without rearming recovery", async ()=>{
    const m=await watchFixture();
    try {
      const p=m.home.players[2], victim=m.away.players[8];
      m.state=FootballState.PLAYING;
      Object.assign(p,{x:-32,z:0,sliding:true,slideDirX:1,slideDirZ:0,slideTimer:.3,slideDuration:.45});
      Object.assign(victim,{x:-31.5,z:0,vx:0,vz:0});
      m.ball.reset(victim.x,0);
      m["takePossession"](victim);
      // Force the whistle while retaining the real slide and restart sequence.
      const outcome=m["applySlideOutcome"].bind(m);
      m["applySlideOutcome"]=(defender,holder)=>outcome(defender,holder,"YELLOW_CARD");
      m["updateSlides"](1/60);
      expect(m.state).toBe(FootballState.FREE_KICK);
      expect(p.sliding).toBe(false);
      expect(p.slideRecoverTimer).toBe(0);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("manages both benches and preserves manual changes for %s",async side=>{
    const m=await watchFixture();
    try {
      m.userSide=side;
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      m.clock.elapsed=.7*m.clock.duration;
      const user=m.userTeam(), cpu=side==="home" ? m.away : m.home;
      for (const team of [user,cpu]) for (const p of team.players) p.energy.value=.25;
      expect(m.autoSubs).toBe(true);
      m["thinkAiSubstitutions"](4);
      expect(m.pendingCount(side)).toBe(1);
      const auto=m["pendingSubs"].find(s=>s.side===side)!;
      const manual=user.players.find(p=>!p.isGK && p.id!==auto.offId)!;
      const reserve=user.bench.find(s=>s.player.primaryPosition!=="GK" && s.player.id!==auto.onId)!;
      expect(m.queueSubstitution(side,manual.id,reserve.player.id)).toBe(true);
      m.autoSubs=false;
      m["thinkAiSubstitutions"](4);
      expect(m.pendingCount(side)).toBe(1);
      expect(m.pendingCount(cpu.side)).toBe(2);
      m.tryFlushPendingSubs();
      expect(user.subsUsed).toBe(0);
      m.state=FootballState.THROW_IN;
      m.tryFlushPendingSubs();
      expect(user.subsUsed).toBe(1);
      expect(user.subbedOffIds.has(manual.id)).toBe(true);
      expect(cpu.subsUsed).toBe(2);
      expect(cpu.players.filter(p=>p.isGK)).toHaveLength(1);
      expect(new Set(cpu.players.map(p=>p.id)).size).toBe(11);
    } finally { m.dispose(); }
  });

  it("places the opening crests on the correct halves and removes them after kickoff", async () => {
    const m = await watchFixture();
    try {
      m.showOpeningCrests();
      const group = m.stadium.group.getObjectByName("Opening club crests")!;
      expect(group.children).toHaveLength(2);
      for (const team of [m.home,m.away]) {
        expect(group.getObjectByName(team.record.id)!.position.x * team.gk().ownGoalX()).toBeGreaterThan(0);
      }
      const crest = group.children[0] as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
      const initial = crest.material.opacity;
      m.startPlay();
      expect(crest.material.opacity).toBe(initial);
      for (let i=0;i<36;i++) m.update(1/60,new InputIntent());
      expect(crest.material.opacity).toBeGreaterThan(0);
      expect(crest.material.opacity).toBeLessThan(initial);
      for (let i=0;i<45;i++) m.update(1/60,new InputIntent());
      expect(group.parent).toBeNull();
    } finally { m.dispose(); }
  });

  it("opens both Formation cards, pins them through a focus change and flips back", async () => {
    const m = await watchFixture();
    try {
      const hud = new MatchHUD(document.createElement("div"), true, true);
      hud.show();
      hud.render(m, true, DEFAULT_SETTINGS);
      for (const side of ["home", "away"] as const) {
        const button = hud.root.querySelector<HTMLElement>(`[data-kind="${side}"]`)!;
        const sheet = hud.root.querySelector<HTMLElement>(`[data-sheet="${side}"]`)!;
        button.click();
        expect(sheet.hidden).toBe(false);
        const card = sheet.querySelector<HTMLElement>(".player-card")!;
        expect(card.dataset.face).toBe("front");
        expect(card.querySelector(".player-card-shirt-name")?.textContent).toBeTruthy();
        expect(card.querySelector(".player-card-shirt-num")).toBeNull();
        expect(card.querySelector(".player-card-front .player-card-surname-only")).toBeTruthy();
        expect(button.querySelector(".kit-marker-hud .roster-kit")?.getAttribute("viewBox")).toBe("0 0 100 100");
        card.click();
        expect(card.dataset.face).toBe("back");
        expect(card.querySelectorAll(".player-card-rating-row").length).toBeGreaterThan(4);
        m.possessing = m[side].gk();
        hud["updateDom"](m, true, DEFAULT_SETTINGS);
        expect(sheet.querySelector(".player-card")).toBe(card);
        card.click();
        expect(card.dataset.face).toBe("front");
        button.click();
        expect(sheet.classList.contains("fade-out")).toBe(true);
        hud["syncSheets"](performance.now()+400);
        expect(sheet.hidden).toBe(true);
      }
    } finally { m.dispose(); }
  });

  it.each([30,60])("keeps walking arms relaxed without losing sprint drive at %i Hz",async hz=>{
    const m=await watchFixture();
    try {
      const p=m.home.players[8],rig=p.mesh!.userData.rig;
      const arc=(speed:number)=>{
        Object.assign(p,{vx:speed,vz:0,facing:Math.PI/2,prevFacing:Math.PI/2,sprinting:speed>6});
        let min=Infinity,max=-Infinity,bend=0;
        for(let frame=0;frame<4*hz;frame++) {
          updatePlayerAnimation(p,1/hz,frame/hz);
          if(frame<hz) continue;
          const shoulder=rig.rightArm.rotation.x;
          min=Math.min(min,shoulder);
          max=Math.max(max,shoulder);
          bend=Math.max(bend,Math.abs(rig.rightFore.rotation.x));
        }
        return {span:max-min,bend};
      };
      const short=arc(.75),walk=arc(1.55),jog=arc(3.2),sprint=arc(7.7);
      expect(short.span).toBeLessThan(.12);
      expect(short.bend).toBeLessThan(.3);
      expect(walk.span).toBeGreaterThan(short.span);
      expect(walk.span).toBeLessThan(.45);
      expect(jog.span).toBeGreaterThan(walk.span);
      expect(sprint.span).toBeGreaterThan(1.3);
      expect(sprint.bend).toBeGreaterThan(jog.bend);
    } finally {m.dispose();}
  });

  it("varies save height, mirrors the leading glove and gathers a catch", async () => {
    const m = await watchFixture();
    try {
      const p = m.home.gk(), rig = p.mesh!.userData.rig;
      startDive(p, 1, .6);
      p.diveTimer = .3;
      const sample = (height: number, dir: number) => {
        p.saveHeight = height;
        p.diveDirZ = p.attackSign * dir;
        updatePlayerAnimation(p, 1/60, 0);
        return { y: p.y, left: rig.leftArm.rotation.x, right: rig.rightArm.rotation.x };
      };
      const low = sample(.15, 1), high = sample(2.1, 1), opposite = sample(2.1, -1);
      expect(high.y).toBeGreaterThan(low.y + .2);
      expect(low.left).toBeLessThan(low.right);
      expect(high.left).toBeGreaterThan(high.right);
      expect(opposite.left).toBeCloseTo(high.right);
      p.hasBall = true;
      const contact = sample(2.1, -1);
      expect(contact.left).toBeCloseTo(opposite.left, 1);
      for (let i=0; i<15; i++) sample(2.1, -1);
      expect(rig.leftArm.rotation.x).toBeCloseTo(rig.rightArm.rotation.x);
    } finally { m.dispose(); }
  });

  it("keeps the referee stepping while tracking a slowly drifting ball", async () => {
    const m=await watchFixture();
    try {
      const [ref]=m.officials.players();
      ref.x=0;
      ref.z=-7.5;
      const leg=ref.mesh!.userData.rig.leftLeg;
      const swings:number[]=[];
      for (let i=0;i<240;i++) {
        const {x,z}=ref;
        m.officials.update(1/60,0,i/55);
        const moved=ref.distTo(x,z);
        expect(moved).toBeCloseTo(ref.speed/60,7);
        if (moved>0) {
          expect(ref.gait).not.toBe("IDLE");
          swings.push(leg.rotation.x);
        }
      }
      expect(swings.length).toBeGreaterThan(60);
      expect(Math.max(...swings)-Math.min(...swings)).toBeGreaterThan(.1);
    } finally { m.dispose(); }
  });

  it("starts officials clear of kick-off and holds position through small central touches", async () => {
    const m = await watchFixture();
    try {
      const [ref, far, near] = m.officials.players();
      expect(ref.distTo(0,0)).toBeGreaterThan(6);
      expect(far.x).toBeGreaterThan(0);
      expect(near.x).toBeLessThan(0);
      for (let i=0; i<120; i++) m.officials.update(1/60, .1, i%2 ? -.1 : .1);
      expect(ref.z).toBeLessThan(-6);
      for (let i=0; i<180; i++) m.officials.update(1/60, 25, -14);
      expect(ref.x).toBeGreaterThan(5);
      expect(ref.z).toBeGreaterThan(-5);
    } finally { m.dispose(); }
  });

  it.each(["EASY","NORMAL","HARD"] as const)("applies %s only to the live opponent", async level=>{
    const m=await watchFixture("home_park",level);
    try {
      expect(m["tuningForSide"]("away")).toBe(m.tuning);
      m.autoplay=false;
      for (const side of ["home","away"] as const) {
        m.userSide=side;
        expect(m["tuningForSide"](side)).toBe(m.tuning);
        const cpu=m["tuningForSide"](side==="home"?"away":"home");
        expect(cpu.maxSpeedMultiplier).toBe(m.tuning.maxSpeedMultiplier);
        const direction=level==="EASY"?1:level==="HARD"?-1:0;
        expect(Math.sign(cpu.passErrorMultiplier-m.tuning.passErrorMultiplier)).toBe(direction);
        expect(Math.sign(cpu.shotErrorMultiplier-m.tuning.shotErrorMultiplier)).toBe(direction);
        expect(Math.sign(m.tuning.counterPressWindowMultiplier-cpu.counterPressWindowMultiplier)).toBe(direction);
        expect(Math.sign(m["decisionDelay"]-1)).toBe(direction);
      }
    } finally { m.dispose(); }
  });

  it.each(["home", "away"] as const)("sends two %s teammates to press and keeps manual control", async side => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = m.teamControl = false;
      m.state = FootballState.PLAYING;
      m.userSide = side;
      m["clearOwner"]();
      const other = side === "home" ? "away" : "home";
      const carrier = m[other].players.find(p => !p.isGK)!;
      const team = m[side].players.filter(p => !p.isGK);
      const user = team[0]!, left = team[1]!, right = team[2]!;
      for (const p of team) p.x = p.attackSign * -30;
      Object.assign(user, { x: -3, z: 0 });
      Object.assign(left, { x: -5, z: -3 });
      Object.assign(right, { x: 5, z: 3 });
      Object.assign(carrier, { x: 0, z: 0 });
      m.controlled = user;
      m["takePossession"](carrier);
      Object.assign(m.ball, { x: 0, z: 0, vx: 0, vz: 0 });
      m.update(1/60, Object.assign(new InputIntent(), { doublePressHeld: true }));
      expect(m.controlled.id).toBe(user.id);
      expect(left.desiredZ).toBeCloseTo(m.ball.z - .65, 0);
      expect(right.desiredZ).toBeCloseTo(m.ball.z + .65, 0);
      expect(Math.abs(left.desiredX)).toBeLessThan(2);
      expect(Math.abs(right.desiredX)).toBeLessThan(2);
      m.update(1/60, new InputIntent());
      expect(m.pressingId).toBeNull();
    } finally { m.dispose(); }
  });

  it.each([true, false])("steers a swapped keeper until the next swap, team control %s", async team => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = false;
      m.teamControl = team;
      m.state = FootballState.PLAYING;
      m["clearOwner"]();
      const keeper = m.home.gk();
      const cb = m.home.players.find(p => !p.isGK)!;
      keeper.x = -50;
      keeper.z = 0;
      cb.x = -34;
      cb.z = -6;
      m.controlled = cb;
      m.ball.reset(-44, -2);
      m.ball.lastTouchSide = "away";
      const move = Object.assign(new InputIntent(), { moveZ: 1, switchPlayer: true, quickPass: team ? -1 : 0 });
      m.update(1/60, move);
      expect(m.controlled.id).toBe(keeper.id);
      move.switchPlayer = false;
      for (let i = 0; i < 95; i++) m.update(1/60, move);
      expect(m.controlled.id).toBe(keeper.id);
      expect(keeper.z).toBeGreaterThan(2);
      move.switchPlayer = true;
      m.update(1/60, move);
      expect(m.controlled.isGK).toBe(false);
      const outfield = m.controlled;
      m.update(1/60, Object.assign(new InputIntent(), { keeperCharge: true }));
      expect(m.controlled.id).toBe(outfield.id);
    } finally { m.dispose(); }
  });

  it("hands control to the receiver of a manually selected keeper's roll",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      m["clearOwner"]();
      const k=m.home.gk(), target=m.home.players.find(p=>!p.isGK)!;
      m.controlled=k;
      m["takePossession"](k,false,true);
      m["executeKeeperHandRelease"](k,target,"roll");
      m["takePossession"](target);
      expect(m.controlled.id).toBe(target.id);
    } finally {m.dispose();}
  });

  it("hands Player Cam directly from passer to receiver and stays with a shot",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.camera.setViewMode("PLAYER");
      const [passer,receiver]=m.home.players.filter(p=>!p.isGK);
      const defender=m.away.players.find(p=>!p.isGK)!;
      passer.x=-20; receiver.x=20; defender.x=0;
      passer.z=receiver.z=defender.z=m.ball.z=0;
      m.possessing=passer;
      expect(m["cameraFocusPlayer"]()).toBe(passer);
      m.possessing=null;
      m.passTargetId=receiver.id;
      m.ball.x=0;
      expect(m["cameraFocusPlayer"]()).toBe(passer);
      m.ball.x=4;
      expect(m["cameraFocusPlayer"]()).toBe(receiver);
      m.passTargetId=null;
      m["incomingShot"]=true;
      m.ball.x=m.away.gk().x;
      expect(m["cameraFocusPlayer"]()).toBe(receiver);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("steps forward against an unmarked runner at the %s end",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m.state=FootballState.PLAYING;
      m.autoplay=false;
      const gk=m[side].gk(), dir=gk.attackSign;
      const other=side==="home"?"away":"home";
      const carrier=m[other].players.find(p=>!p.isGK)!;
      for(const p of m.allPlayers()) if(!p.isGK) p.x=0;
      Object.assign(gk,{x:gk.ownGoalX()+dir*5.5,z:0,vx:0,vz:0});
      Object.assign(carrier,{x:gk.ownGoalX()+dir*12,z:1.5,facing:-dir*Math.PI/2});
      m.userSide=other;
      m.controlled=carrier;
      m["takePossession"](carrier);
      Object.assign(m.ball,{x:carrier.x-dir*.4,z:carrier.z,vx:-dir*7,vz:0});
      const start=gk.x;
      for(let i=0;i<12;i++) m.update(1/60,new InputIntent());
      expect((gk.x-start)*dir).toBeGreaterThan(.1);
    } finally { m.dispose(); }
  });

  it("mounts two working lamps on the Central Park roof and restores daylight",async()=>{
    const m=await watchFixture("central_park_pitch");
    try {
      const stadium=m.stadium;
      const lamps=stadium.group.getObjectsByProperty("name","Central Park roof lamp");
      expect(lamps).toHaveLength(2);
      stadium.setLighting(resolveEnvironment("NIGHT","MILD"));
      const beams=stadium.group.getObjectsByProperty("name","Park stand beam") as THREE.SpotLight[];
      expect(beams).toHaveLength(2);
      for (const lamp of lamps) {
        expect(lamp.parent?.name).toBe("standRoof");
        const lens=lamp.getObjectByName("Floodlight lenses") as THREE.InstancedMesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>;
        const pos=lens.getWorldPosition(new THREE.Vector3());
        const beam=beams.find(b=>b.position.x*pos.x>0)!;
        expect(beam.position.distanceTo(pos)).toBeLessThan(.001);
        expect(beam.intensity).toBeGreaterThan(1.43);
        expect(beam.target.position.y).toBe(0);
        expect(lens.material.emissiveIntensity).toBeGreaterThan(0);
        expect(pos.y).toBeGreaterThan(10);
      }
      stadium.syncRoofVisibility(new THREE.Vector3(0,100,0),true,true);
      expect(lamps.every(l=>!l.parent!.visible)).toBe(true);
      stadium.setLighting(resolveEnvironment("DAY","MILD"));
      const day=stadium.group.getObjectsByProperty("name","Park stand beam") as THREE.SpotLight[];
      expect(day[0].intensity).toBeCloseTo(.55*1.1);
      expect(stadium.group.getObjectsByProperty("name","Central Park roof lamp")).toHaveLength(2);
    } finally {m.dispose();}
  });

  it.each(["bickland_park","home_park","san_siro"])("dims lights by day and clears them from open views at %s", async id=>{
    const m=await watchFixture(id);
    try {
      const stadium=m.stadium;
      const lens=stadium.group.getObjectByName("Floodlight lenses") as THREE.InstancedMesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>;
      expect(lens.material.clippingPlanes?.length).toBeGreaterThan(0);
      stadium.applyEnvironment(resolveEnvironment("DAY","MILD"));
      expect(lens.material.emissiveIntensity).toBe(0);
      stadium.applyEnvironment(resolveEnvironment("EVENING","MILD"));
      const evening=lens.material.emissiveIntensity;
      expect(evening).toBeGreaterThan(0);
      stadium.applyEnvironment(resolveEnvironment("NIGHT","MILD"));
      expect(lens.material.emissiveIntensity).toBeGreaterThan(evening);
      const cam=new THREE.Vector3(0,100,0);
      stadium.syncRoofVisibility(cam,true,true);
      expect(lens.parent!.visible).toBe(false);
      stadium.syncRoofVisibility(cam,true,false);
      expect(lens.parent!.visible).toBe(true);
    } finally {m.dispose();}
  });

  it.each([["wembley","Wembley lattice arch"],["san_siro","San Siro spiral tower"],
    ["stadio_olimpico","Olimpico tension canopy"],["home_park",""],
    ["anfield","Anfield Main Stand"],["old_trafford","Old Trafford lattice roof"],
    ["stadio_delle_alpi","Delle Alpi suspended roof"],["old_wembley","Wembley Twin Towers"],
    ...Object.entries(grounds).map(([id,ground])=>[id,ground.landmark])])(
    "keeps home flags and venue structures clear of the camera in %s",async(id,landmark)=>{
      const m=await watchFixture(id);
      try {
        const stadium=m.stadium;
        const flags=stadium.crowd.sections.flatMap(section=>{
          const poles=section.mesh.children.filter(p=>p.name==="Home supporter flag");
          if(section.support!=="HOME") expect(poles).toHaveLength(0);
          return poles;
        });
        const stands = stadium.crowd.sections.filter(s =>
          s.support === "HOME" && s.mesh.userData.sides.length === 1 && s.fans.length >= 32);
        expect(flags.length).toBe(stands.length * 2 + 2);
        expect(new Set(flags.map(flag => flag.position.toArray().join(","))).size).toBe(flags.length);
        stadium.crowd.update(.2);
        expect(flags[0].rotation.z).not.toBe(0);
        const bowl=profiles[id];
        if(bowl){
          for(const side of ["north","west","east","south"] as const){
            if(id==="kassam_stadium" && side==="west"){
              expect(stadium.group.getObjectByName("Terrace west")).toBeUndefined();
              continue;
            }
            const terrace=stadium.group.getObjectByName(id==="home_park"?homeStandNames[side]:"Terrace "+side)!;
            const roof=terrace.children.find(o=>o.name==="standRoof" && !(o instanceof THREE.InstancedMesh))!;
            expect(roof.position.y).toBeCloseTo(bowl[side].roof);
            const fans=stadium.crowd.sections.filter(s=>s.mesh.userData.sides.length===1 &&
              s.mesh.userData.sides[0]===side).flatMap(s=>s.fans);
            const top=bowl[side].rows-1;
            expect(Math.max(...fans.map(f=>f.y))).toBeCloseTo(2.05+top*.62+bowl[side].lift(top));
          }
          if(id==="san_siro"){
            expect(stadium.group.getObjectsByProperty("name","San Siro spiral tower")).toHaveLength(11);
            expect(bowl.south.breaks).toHaveLength(1);
            for(const stand of [bowl.north,bowl.east,bowl.west]){
              expect(stand.breaks).toHaveLength(2);
              expect(stand.roof).toBeGreaterThan(bowl.south.roof);
            }
          }
          if(id==="stadio_delle_alpi"){
            expect(bowl.north.roof).toBeGreaterThan(bowl.west.roof);
            expect(bowl.south.roof).toBeGreaterThan(bowl.east.roof);
          }
          if(id==="st_james_park"){
            expect(bowl.north.roof).toBe(bowl.west.roof);
            expect(bowl.south.roof).toBeLessThan(bowl.north.roof);
            expect(stadium.group.getObjectByName("Milburn – Leazes roof link")).toBeTruthy();
            const away=stadium.crowd.sections.filter(s=>s.support==="AWAY");
            expect(away).toHaveLength(1);
            expect(away[0].mesh.userData.sides).toEqual(["west"]);
            expect(Math.min(...away[0].fans.map(f=>f.y))).toBeGreaterThan(18);
          }
          if(id==="anfield"){
            expect(bowl.north.roof).toBeGreaterThan(bowl.east.roof);
            expect(bowl.east.roof).toBeGreaterThan(bowl.west.roof);
            expect(bowl.west.breaks).toHaveLength(0);
            expect(bowl.north.breaks).toHaveLength(2);
            expect(stadium.group.getObjectByName("SIR KENNY DALGLISH STAND")).toBeTruthy();
            const away=stadium.crowd.sections.find(s=>s.support==="AWAY")!;
            expect(away.mesh.userData.sides).toEqual(["east"]);
            expect(away.fans.every(f=>f.y<2.05+bowl.east.breaks[0]*.62)).toBe(true);
          }
        }
        if(landmark) {
          const group=stadium.group.getObjectByName(landmark)!;
          expect(group.children.length).toBeGreaterThan(0);
          for(const child of group.children) {
            const pos=(child as THREE.Mesh).geometry.attributes.position;
            expect(pos.array.every(Number.isFinite)).toBe(true);
          }
          const roof=group.children[0];
          stadium.syncRoofVisibility(new THREE.Vector3(0,16,0));
          expect(roof.visible).toBe(true);
          stadium.syncRoofVisibility(new THREE.Vector3(id==="san_siro"?-100:100,20,-85));
          expect(roof.visible).toBe(true);
          const mat = (roof as THREE.Mesh).material as THREE.Material;
          expect(mat.clippingPlanes?.some(p => p.normal.y < 0)).toBe(true);
          stadium.syncRoofVisibility(new THREE.Vector3(100,60,-85), true);
          expect(mat.clippingPlanes?.every(p => p.normal.y > 0)).toBe(true);
          if(grounds[id]){
            expect(stadium.record.id).toBe(id);
            for(const label of grounds[id].ends) if(label) expect(stadium.group.getObjectByName(label)).toBeTruthy();
            if(id==="bickland_park"){
              expect(stadium.crowd.sections).toHaveLength(4);
              expect(stadium.group.getObjectsByProperty("name","foldingSeats")).toHaveLength(1);
              expect(stadium.group.getObjectByName("parkPath")!.position.x).toBeGreaterThan(74);
            }
            if(id==="kassam_stadium"){
              expect(stadium.group.getObjectByName("Kassam west boundary")).toBeTruthy();
              expect(stadium.crowd.sections.some(s=>s.mesh.userData.sides.includes("west"))).toBe(false);
            }
            stadium.syncRoofVisibility(new THREE.Vector3(0,100,0),true,true);
            expect(roof.visible).toBe(false);
            stadium.syncRoofVisibility(new THREE.Vector3(0,100,0),true,false);
            expect(roof.visible).toBe(true);
          }
          if(id==="anfield") expect(stadium.group.getObjectByName("THE KOP")).toBeTruthy();
          if(id==="old_trafford") expect(stadium.group.getObjectByName("STRETFORD END")).toBeTruthy();
          if(id==="old_wembley") expect(stadium.group.getObjectByName("Wembley lattice arch")).toBeUndefined();
          if(id==="stadio_delle_alpi") expect(stadium.group.getObjectByName("Delle Alpi running track")).toBeTruthy();
          if(id==="stadio_olimpico") expect(stadium.group.getObjectByName("Olimpico blue running track")).toBeTruthy();
        }
      } finally {m.dispose();}
    });

  it.each([true,false])("distinguishes low shots, 50% drives and overhits, autoplay %s",async auto=>{
    await withSeededMathRandom(712,async()=>{
      const match=await watchFixture();
      try {
        match.startPlay();
        match.autoplay=auto;
        match.state=auto ? FootballState.AUTOPLAY : FootballState.PLAYING;
        const p=match.home.players.find(p=>p.slot.includes("ST"))!;
        const fire=(charge:number, creativeShot=false)=>{
          match["clearOwner"]();
          Object.assign(p,{x:HALF_LENGTH-14,z:0,facing:Math.PI/2,kickTimer:0});
          Object.assign(match.ball,{x:p.x+.6,y:.11,z:0,vx:0,vy:0,vz:0});
          match.controlled=p;
          match["takePossession"](p);
          p.firstTouchTimer=0;
          for(const held of [true,false]) {
            const intent=Object.assign(new InputIntent(),{shootHeld:held,shoot:!held,shootHold:charge*SHOT_PEAK,shootPressed:held,creativeShot});
            match["handleActions"](match["readShotButton"](intent),1/60);
          }
          const speed=Math.hypot(match.ball.vx,match.ball.vz);
          let peak=0;
          for(let i=0;i<180 && match.ball.x<HALF_LENGTH;i++) {
            match["applyAftertouchWindow"](new InputIntent(),1/60);
            stepBall(match.ball,1/60);
            peak=Math.max(peak,match.ball.y);
          }
          return {speed,peak,y:match.ball.y,z:match.ball.z};
        };
        const low=fire(.14), drive=fire(.5);
        expect(low.peak).toBeLessThan(.5);
        expect(drive.speed).toBeGreaterThan(low.speed+6);
        expect(drive.peak).toBeGreaterThan(low.peak+.45);
        expect(drive.y).toBeLessThan(GOAL_HEIGHT);
        let misses=0, reachable=0;
        for(let i=0;i<40;i++){
          const shot=fire(1);
          if(shot.y>GOAL_HEIGHT || Math.abs(shot.z)>GOAL_WIDTH/2) misses++;
          else if(Math.abs(shot.z-match.away.gk().z)<1.1) reachable++;
        }
        expect(misses).toBeGreaterThan(20);
        expect(reachable).toBeGreaterThan(0);
        expect(match.stats.shots).toBe(42);
        if (!auto) {
          const chip = fire(.2,true), corner = fire(.49,true);
          expect(chip.peak).toBeGreaterThan(1.8);
          expect(corner.speed).toBeGreaterThan(chip.speed);
          expect(Math.abs(corner.z)).toBeGreaterThan(1.6);
        }
      } finally {match.dispose();}
    });
  });

  it.each([1,2] as const)("lets a wide attack, shot and rebound finish in period %i",async period=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      if (period===2) m["beginSecondHalf"]();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      m["releaseDelivery"]();
      const winger=m.home.players[7]!, sign=winger.attackSign;
      Object.assign(winger,{x:29*sign,z:25,vx:3*sign,vz:0});
      m.ball.reset(winger.x,winger.z);
      m["takePossession"](winger);
      m.clock.elapsed=m.clock.periodDeadline;
      m.update(1/60,new InputIntent());
      expect(m.state).toBe(FootballState.AUTOPLAY);
      m["clearOwner"]();
      m["incomingShot"]=true;
      Object.assign(m.ball,{x:31*sign,z:0,vx:24*sign,lastTouchSide:"home"});
      expect(m["canBlowPeriodWhistle"](.1)).toBe(false);
      m["incomingShot"]=false;
      Object.assign(m.ball,{x:46*sign,vx:-6*sign,lastTouchSide:"away",parriedBy:m.away.gk().id});
      expect(m["canBlowPeriodWhistle"](.1)).toBe(false);
      m.ball.x=32*sign;
      m.update(1/60,new InputIntent());
      expect(m.state).toBe(period===1?FootballState.HALF_TIME:FootballState.FULL_TIME);
    } finally {m.dispose();}
  });

  it.each([false,true])("honours a mid-frame half-time whistle with lab skipping %s",async skip=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      m.clock.elapsed=m.clock.periodDeadline;
      m.ball.reset(0,0);
      m.update(1/30,new InputIntent(),skip);
      expect(m.clock.period).toBe(skip?2:1);
      if (skip) expect(m.state).not.toBe(FootballState.HALF_TIME);
      else expect(m.state).toBe(FootballState.HALF_TIME);
    } finally {m.dispose();}
  });

  it("finishes an added-time shot before the whistle and skips dead-ball retrieval",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      m.clock.elapsed=m.clock.periodDeadline;
      Object.assign(m.ball,{x:30,z:10,vx:20,lastTouchSide:"home"});
      m["incomingShot"]=true;
      expect(m["canBlowPeriodWhistle"](28)).toBe(false);
      m.ball.x=HALF_LENGTH+1;
      m["checkRestarts"]();
      expect(m["restartPrep"]).toBeNull();
      m.update(1/60,new InputIntent());
      expect(m.state).toBe(FootballState.HALF_TIME);
    } finally {m.dispose();}
  });

  it("protects a forward ball into the final third but ends on controlled possession changing sides",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const attacker=m.home.players[8]!, sign=attacker.attackSign;
      attacker.x=25*sign;
      m.passTargetId=attacker.id;
      Object.assign(m.ball,{x:4*sign,z:0,vx:6*sign,lastTouchSide:"home"});
      expect(m["canBlowPeriodWhistle"](.1)).toBe(false);
      m.possessing=m.away.players[3]!;
      expect(m["canBlowPeriodWhistle"](.1)).toBe(true);
      m.possessing=null;
      m["releaseDelivery"]();
      m.ball.vx=0;
      expect(m["canBlowPeriodWhistle"](.1)).toBe(true);
    } finally {m.dispose();}
  });

  it.each([["home",60],["home",30],["away",60],["away",30]] as const)("moves both %s full-backs after a centre-back regains possession at %i Hz",async (side,hz)=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m.autoplay=true;
      const input=new InputIntent();
      const team=m[side].players;
      const cb=team.find(p=>p.slot.includes("CB"))!;
      const backs=team.filter(p=>/^[LR]W?B$/.test(p.slot));
      expect(backs).toHaveLength(2);
      const dir=cb.attackSign;
      const opponent=m[side==="home" ? "away":"home"].players[8];
      const claim=(p:Player)=>{
        m["clearOwner"]();
        m["releaseDelivery"]();
        m.ball.reset(p.x,p.z);
        m["takePossession"](p);
        m.update(1/hz,input);
      };
      claim(opponent);
      for(const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,vx:0,vz:0});
      Object.assign(cb,{x:-36*dir,z:6,facing:dir*Math.PI/2});
      for(const p of backs) Object.assign(p,{x:-27*dir,z:Math.sign(p.anchorZ)*25});
      // The first physics tick registers possession. A 30 Hz frame
      // includes one further tick of play after the turnover.
      const ageAfterClaim=1/hz-1/60;
      claim(cb);
      expect(m["turnoverAge"]).toBe(ageAfterClaim);
      for(let i=1;i<hz*.65;i++) m.update(1/hz,input);
      for(const p of backs) {
        expect(p.distTo(-27*dir,Math.sign(p.anchorZ)*25)).toBeGreaterThan(.4);
        expect(p.speed).toBeGreaterThan(.5);
      }
      Object.assign(opponent,{x:-30*dir,z:13,vx:-4*dir});
      claim(opponent);
      expect(m["turnoverAge"]).toBe(ageAfterClaim);
      const far=backs.find(p=>p.anchorZ<0)!;
      expect((far.desiredX-far.x)*dir).toBeLessThan(0);
    } finally {m.dispose();}
  }));

  it("starts the turnover clock only on an opposing touch and keeps it running across teammates",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      const input=new InputIntent();
      const claim=(p:Player)=>{
        m["clearOwner"]();
        m["releaseDelivery"]();
        m.ball.reset(p.x,p.z);
        m["takePossession"](p);
        m.update(1/60,input);
      };
      claim(m.home.players[4]!);
      expect(m["turnoverAge"]).toBe(Infinity);
      claim(m.away.players[5]!);
      expect(m["turnoverAge"]).toBe(0);
      claim(m.away.players[6]!);
      expect(m["turnoverAge"]).toBeCloseTo(1/60);
      claim(m.home.players[7]!);
      expect(m["turnoverAge"]).toBe(0);
    } finally {m.dispose();}
  });

  it("plays away from a counter-press after regaining the ball",async()=>{
    await withSeededMathRandom(123,async()=>{
      const match=await watchFixture();
      try {
        match.startPlay();
        match.state=FootballState.AUTOPLAY;
        match["clearOwner"]();
        const [winner,free]=match.home.players.filter(p=>!p.isGK);
        const rival=match.away.players.find(p=>!p.isGK)!;
        for(const p of match.allPlayers()) if(!p.isGK) Object.assign(p,{x:25,z:22,kickTimer:0});
        Object.assign(winner,{x:0,z:0,facing:Math.PI});
        Object.assign(free,{x:-3,z:-9});
        Object.assign(rival,{x:.9,z:.4});
        Object.assign(match.ball,{x:0,y:.11,z:0,vx:0,vy:0,vz:0});
        match["takePossession"](rival);
        match["makeLoose"](rival);
        match["takePossession"](winner);
        const idle=new InputIntent();
        for(let i=0;i<42 && !match.stats.passes;i++) match.update(1/60,idle);
        expect(match["passTargetId"]).toBe(free.id);
        expect(match.ball.vz).toBeLessThan(-5);
        for(let i=0;i<100 && !match.possessing;i++) match.update(1/60,idle);
        expect(match.possessing?.id).toBe(free.id);
      } finally {match.dispose();}
    });
  });

  it.each([["home",60],["away",60],["home",30],["away",30]] as const)(
    "controls unopposed keeper kicks on both %s flanks at %i Hz",async (side,hz)=>{
    await withSeededMathRandom(872,async()=>{
      const m=await watchFixture();
      try {
        const k=m[side].gk();
        const input=new InputIntent();
        m.startPlay();
        m.autoplay=true;
        for (const mode of ["long","short","goal","throw"] as const) for (const flank of [-1,1]) for (const wide of [21,29,32]) {
          m.state=FootballState.AUTOPLAY;
          m["clearOwner"]();
          m["releaseDelivery"]();
          m["ballActor"].beginFrame();
          const fb=m[side].players.find(p=>p.slot===(flank===1 ? "RB":"LB"))!;
          for(const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,z:0,vx:0,vz:0});
          Object.assign(k,{x:k.ownGoalX()+k.attackSign*5,z:-8*flank,kickTimer:0});
          Object.assign(fb,{x:k.x+k.attackSign*14,z:wide*flank,vz:flank*3,kickTimer:0,ballControlLockout:0});
          m.ball.reset(k.x,k.z);
          m["takePossession"](k);
          if (mode==="goal") {
            m["clearOwner"]();
            const aim=keeperOutletAimPoint(fb);
            Object.assign(m.ball,longGoalKick(k.x,k.z,aim.x,aim.z),{lastTouchId:k.id,lastTouchSide:side});
            m.passTargetId=fb.id;
            m["longPassLanding"]=aim;
            m["incomingAerial"]=true;
            k.kickTimer=.4;
          } else if(mode==="throw") m["executeKeeperHandRelease"](k,fb,"throw");
          else m["executePass"](k,fb,Object.assign(new InputIntent(),{pass:true,passHold:.7}),mode,{x:k.attackSign*.5,z:flank*.86});
          const scenario = [mode,flank,wide].join("/");
          for(let i=0;i<hz*4 && !m.ball.ownerId && m.state===FootballState.AUTOPLAY;i++) {
            m.update(1/hz,input);
          }
          expect(m.ball.ownerId,scenario).toBe(fb.id);
          expect(Math.abs(m.ball.z),scenario).toBeLessThan(HALF_WIDTH-1);
        }
      } finally {m.dispose();}
    });
  },30000);

  it("sends long goal kicks over the press to a contestable outlet",async()=>{
    let retained=0;
    for(let n=0;n<12;n++) await withSeededMathRandom(400+n,async()=>{
      const match=await watchFixture();
      try {
        const sign=n%2?1:-1;
        const side=sign===1?"home":"away";
        match.startPlay();
        match["clearOwner"]();
        Object.assign(match.ball,{x:-sign*(HALF_LENGTH+.2),z:n%4<2?10:-10,y:.11,vx:-sign*9,vy:0,vz:0,
          lastTouchSide:side==="home"?"away":"home"});
        match["checkRestarts"]();
        const idle=new InputIntent();
        for(let i=0;i<1800 && match["restartPrep"];i++) match.update(1/60,idle);
        expect(match.state).toBe(FootballState.GOAL_KICK);
        const b=match.ball, x=b.x;
        match["executeRestart"](Object.assign(new InputIntent(),{shoot:true}));
        const id=b.lastTouchId;
        let peak=0;
        for(let i=0;i<240 && b.lastTouchId===id && !match.possessing;i++) {
          match.update(1/60,idle);
          peak=Math.max(peak,b.y);
        }
        expect(peak).toBeGreaterThan(4);
        expect((b.x-x)*sign).toBeGreaterThan(23);
        if(b.lastTouchSide===side && b.lastTouchId!==id) retained++;
      } finally {match.dispose();}
    });
    console.log("First contact by kicking side",retained);
    expect(retained).toBeGreaterThanOrEqual(5);
  },30000);

  function userDelivery(m: Match, ownRuns = false, through = false) {
    m.startPlay();
    m.autoplay = false;
    m.teamControl = true;
    m.userOwnRuns = ownRuns;
    m.state = FootballState.PLAYING;
    m["clearOwner"]();
    const team = m.home.players.filter(p => !p.isGK);
    const passer = team[0]!, receiver = team[1]!, backup = team[2]!;
    for (const p of m.allPlayers()) if (!p.isGK) Object.assign(p, {
      x: 22, z: 23, vx: 0, vz: 0, kickTimer: 0, ballControlLockout: 0,
    });
    Object.assign(passer, {x:-17, z:0, facing:Math.PI/2});
    Object.assign(receiver, {x:-5, z:0, desiredX:-5, desiredZ:0, facing:-Math.PI/2});
    Object.assign(backup, {x:1, z:-6});
    m.controlled = passer;
    m.ball.reset(-16.5,0);
    m["takePossession"](passer);
    passer.firstTouchTimer = 0;
    if (through) {
      Object.assign(receiver, {vx:6, facing:Math.PI/2});
      m["executePass"](passer,receiver,Object.assign(new InputIntent(),{through:true,passHold:.35}),"through",{x:1,z:0});
      return {passer,receiver,backup};
    }
    m["executePass"](passer,receiver,new InputIntent(),"short",{x:1,z:0});
    Object.assign(m.ball, { x:-16.5, z:0, vx:10, vz:0, vy:0, y:.11 });
    return {passer, receiver, backup};
  }

  it.each([false,true])("runs onto a through ball and shoots in stride, own runs %s", async manual => {
    await withSeededMathRandom(82, async () => {
      const m = await watchFixture();
      try {
        const {receiver} = userDelivery(m,manual,true);
        for (let i=0;i<150 && !m.stats.shots;i++) {
          const previous = receiver.x;
          const input = Object.assign(new InputIntent(), {shootHeld:true,shootHold:(i+1)/60});
          m.update(1/60,input);
          expect(receiver.x).toBeGreaterThanOrEqual(previous);
          expect(receiver.vx).toBeGreaterThan(5);
        }
        expect(m.stats.shots).toBe(1);
        expect(m.ball.lastTouchId).toBe(receiver.id);
        expect(receiver.x).toBeGreaterThan(-2);
        expect(receiver.hasBall).toBe(false);
        // Contact can be alongside the running foot on the strike frame.
        // Check separation after the ball has had one physics step to travel.
        expect(m.ball.vx).toBeGreaterThan(receiver.vx);
        m.update(1/60,new InputIntent());
        expect(m.ball.x).toBeGreaterThan(receiver.x);
      } finally { m.dispose(); }
    });
  });

  it.each([["home",60],["away",60],["home",30],["away",30]] as const)("opens up for a diagonal switch in %s midfield at %i Hz",async (side,hz)=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const mid=m[side].players.find(q=>q.slot.includes("CM") || q.slot.includes("DM"))!;
      const wide=m[side].players.find(q=>q.slot==="LB")!;
      const dir=mid.attackSign;
      for(const p of m.allPlayers()) if(!p.isGK) Object.assign(p,{x:(p.side===side?-16:15)*dir,z:19,vx:0,vz:0});
      Object.assign(mid,{x:0,z:9,facing:dir*Math.PI/2,attrs:{...mid.attrs,vision:97,longPassing:96,reactions:92,composure:94}});
      Object.assign(wide,{x:8*dir,z:-22,anchorZ:-22});
      m.ball.reset(.42*dir,9);
      m["takePossession"](mid);
      mid.firstTouchTimer=0;
      m.possessionTime=1.1;
      m["thinkAttack"](mid,.4);
      expect(mid.switchTarget).toBeDefined();
      expect(mid.hasBall).toBe(true);
      for(let i=0;i<hz*.75 && mid.hasBall;i++) m.update(1/hz,new InputIntent());
      expect(m.passTargetId).toBe(wide.id);
      expect(m.ball.vz).toBeLessThan(-10);
      expect(m.ball.vy).toBeGreaterThan(3);
      expect(mid.switchTarget).toBeUndefined();
      for(let i=0;i<hz*4 && !m.ball.ownerId;i++) m.update(1/hz,new InputIntent());
      expect(m.ball.ownerId).toBe(wide.id);
    } finally {m.dispose();}
  }));

  it.each(["home","away"] as const)("prepares the %s midfielder for a half-turn in simulation",async side=>withSeededMathRandom(82,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const mid=m[side].players.find(q=>q.slot.includes("CM") || q.slot.includes("DM"))!;
      const cb=m[side].players.find(q=>q.slot.includes("CB"))!;
      const marker=m.allPlayers().find(q=>q.side!==side && !q.isGK)!;
      const dir=mid.attackSign;
      for(const p of m.allPlayers()) Object.assign(p,{x:-21*dir,z:18,vx:0,vz:0});
      Object.assign(mid,{x:0,z:0,facing:-dir*Math.PI/2,kickTimer:0});
      Object.assign(marker,{x:1.5*dir,z:1.6});
      m.ball.reset(-3*dir,0);
      Object.assign(m.ball,{vx:10*dir,lastTouchSide:side,lastTouchId:cb.id});
      m.passTargetId=mid.id;
      m["pendingPassFrom"]=cb.id;
      m["steerPassReceiver"](1/60,new Set(),new Set());
      expect(mid.reception?.z).toBeLessThan(0);
      m.ball.x=mid.x-.35*dir;
      m["takePossession"](mid);
      expect(mid.reception?.z).toBeLessThan(0);
      expect(mid.receiveStep).toBeDefined();
      expect(mid.hasBall).toBe(true);
    } finally {m.dispose();}
  }));

  it.each(["home","away"] as const)("uses the receiving boot for an unscanned %s pass in simulation",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const receiver=m[side].players[6],passer=m[side].players[4];
      const dir=receiver.attackSign;
      for(const p of m.allPlayers()) Object.assign(p,{x:-dir*20,z:15,vx:0,vz:0});
      Object.assign(receiver,{x:0,z:0,facing:dir*Math.PI/2,reception:null});
      m.ball.reset(dir*.35,-dir*.25);
      Object.assign(m.ball,{vx:-dir*11,lastTouchSide:side,lastTouchId:passer.id});
      m.passTargetId=receiver.id;
      m["pendingPassFrom"]=passer.id;
      m["takePossession"](receiver);
      expect(receiver.receiveStep?.foot).toBe(1);
      expect(receiver.firstTouchTimer).toBeGreaterThan(0);
      expect(receiver.hasBall).toBe(true);
      expect(m.ball.z).toBeCloseTo(-dir*.25);
    } finally {m.dispose();}
  });

  it("cushions a ground pass on a light stick and pushes it on with sprint",async()=>{
    const travel=(strength:number,sprint=false)=>withSeededMathRandom(82,async()=>{
      const m=await watchFixture();
      try {
        const {receiver}=userDelivery(m,true);
        receiver.reception=null;
        Object.assign(m.ball,{x:receiver.x-.36,z:receiver.z,vx:7,vz:0});
        const input=Object.assign(new InputIntent(),{moveX:-strength,sprint});
        m["takePossession"](receiver,false,false,undefined,false,input);
        for(let i=0;i<4;i++) m.update(1/60,input);
        expect(receiver.hasBall).toBe(true);
        return receiver.x-m.ball.x;
      } finally { m.dispose(); }
    });
    const light=await travel(.35), full=await travel(1), sprint=await travel(1,true);
    expect(full).toBeGreaterThan(light+.025);
    expect(sprint).toBeGreaterThan(full+.025);
  });

  it.each([-1,1])("steers an unscanned ground pass on first touch to side %i", async side => {
    await withSeededMathRandom(82, async () => {
      const m = await watchFixture();
      try {
        const {receiver} = userDelivery(m,true);
        receiver.reception = null;
        Object.assign(m.ball,{x:receiver.x-.36,z:receiver.z,vx:7,vz:0});
        m["takePossession"](receiver);
        expect(receiver.receiveStep).toBeDefined();
        expect(receiver.reception).toBeNull();
        const start=m.ball.z;
        const steer=Object.assign(new InputIntent(),{moveZ:side});
        for(let i=0;i<3;i++) m.update(1/60,steer);
        expect((m.ball.z-start)*side).toBeGreaterThan(.04);
        expect(receiver.hasBall).toBe(true);
      } finally { m.dispose(); }
    });
  });

  it.each([-1,1])("uses neutral Close to shield against side %i without starting a feint",async side=>{
    const m=await watchFixture();
    try {
      const {receiver:p}=userDelivery(m);
      const d=m.away.players.find(q=>!q.isGK)!;
      Object.assign(p,{facing:0,vx:0,vz:0});
      Object.assign(d,{x:p.x+.91*side,z:p.z-.22,facing:-side*Math.PI/2});
      m.ball.reset(p.x,p.z+.4);
      m["takePossession"](p);
      p.firstTouchTimer=0;
      m.controlled=p;
      const close=Object.assign(new InputIntent(),{jockey:true});
      for(let i=0;i<8;i++) m.update(1/60,close);
      expect(p.skillMove).toBeUndefined();
      expect(p.shieldSide*side).toBeGreaterThan(.45);
      expect((m.ball.x-p.x)*side).toBeLessThan(-.04);
    } finally {m.dispose();}
  });

  it("starts a central stepover in simulation and carries it through the AI decision",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const passer=m.home.players.find(p=>!p.isGK)!;
      for(const p of m.allPlayers()) Object.assign(p,{x:22,z:23,vx:0,vz:0});
      Object.assign(passer,{x:-17,z:0,facing:Math.PI/2});
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      Object.assign(passer,{vx:2,attrs:{...passer.attrs,dribbling:92,control:90}});
      Object.assign(m.away.players.find(p=>!p.isGK)!,{x:passer.x+2.4,z:.15,vx:-1,vz:0});
      m.ball.reset(passer.x+.42,0);
      m["takePossession"](passer);
      passer.firstTouchTimer=0;
      m.update(1/60,new InputIntent());
      expect(passer.skillMove?.kind).toBe("stepover");
      expect(passer.skillMove?.automatic).toBe(true);
      m["thinkAttack"](passer,.25);
      expect(passer.runTargetZ).toBeLessThan(passer.z);
      expect(passer.hasBall).toBe(true);
    } finally {m.dispose();}
  });

  it.each(["stepover","fakeShot"] as const)("can pass out of a live %s without firing a shot",async kind=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      m.ball.reset(receiver.x-.42,receiver.z);
      m["takePossession"](receiver);
      receiver.firstTouchTimer=0;
      m.controlled=receiver;
      const input=Object.assign(new InputIntent(),kind==="stepover"
        ? {jockey:true,moveX:-1} : {shootHeld:true,shootHold:2});
      m.update(1/60,input);
      expect(receiver.skillMove?.kind).toBe(kind);
      expect(receiver.hasBall).toBe(true);
      for(let f=0;f<7;f++) m.update(1/60,input);
      expect(m.stats.shots).toBe(0);
      expect(receiver.skillMove?.age).toBeGreaterThan(.08);
      m.update(1/60,Object.assign(new InputIntent(),{pass:true,moveX:1}));
      expect(receiver.skillMove).toBeUndefined();
      expect(receiver.hasBall).toBe(false);
      expect(m["passTargetId"]).toBeTruthy();
      expect(m.stats.shots).toBe(0);
    } finally {m.dispose();}
  });

  it.each([false,true])("tracks a long loft to its real bounce and cushions it in space, simulation %s", async autoplay=>{
    await withSeededMathRandom(85,async()=>{
      const m=await watchFixture();
      try {
        const {receiver}=userDelivery(m);
        m.autoplay=autoplay;
        if (autoplay) m.state=FootballState.AUTOPLAY;
        Object.assign(m.ball,{x:-15,y:2,z:-12,vx:21,vy:10,vz:10,spinX:0,spinY:0});
        const flight=motionCopy(m.ball);
        for(let f=0;f<240 && flight.y>.11;f++) stepBall(flight,1/60,m["tuning"].ballFrictionMultiplier,m["env"].windZ);
        Object.assign(receiver,{x:flight.x+3,z:flight.z+2,facing:-Math.PI/2});
        m["incomingAerial"]=true;
        m.longPassLanding={x:flight.x+8,z:flight.z+4};
        m["guideReceivers"](1/60,new Set(),new Set());
        expect(Math.hypot(receiver.desiredX-flight.x,receiver.desiredZ-flight.z)).toBeLessThan(1);
        for(let f=0;f<175 && !receiver.hasBall;f++) m.update(1/60,new InputIntent());
        expect(receiver.hasBall).toBe(true);
        expect(receiver.jumpTimer).toBe(0);
        expect(m.ball.ownerId).toBe(receiver.id);
      } finally {m.dispose();}
    });
  });

  it.each([true,false])("requires a set stance to trap a fast bouncing diagonal, facing pass %s",async facing=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      Object.assign(receiver.attrs,{control:90,balance:90});
      receiver.facing=facing?-Math.PI/2:Math.PI/2;
      Object.assign(m.ball,{x:receiver.x-.56,y:.31,z:0,vx:17,vy:-2,vz:0});
      m["incomingAerial"]=true;
      m["ballActor"].beginFrame();
      m["updatePossession"]();
      expect(receiver.hasBall).toBe(facing);
      if(facing) expect(receiver.receiveStep).toBeDefined();
    } finally {m.dispose();}
  });

  it.each([-1,1])("takes a chest touch into the chosen lane and settles at the boot, side %i",async side=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      const b=m.ball;
      Object.assign(b,{x:receiver.x-.35,z:0,y:1.34*receiver.appearance.heightScale,vy:-2,vx:7,vz:0});
      m["incomingAerial"]=true;
      const steer=Object.assign(new InputIntent(),{moveZ:side});
      m.update(1/60,steer);
      expect(receiver.bodyTouch!.turn*side).toBeGreaterThan(.1);
      const lateral=b.vz;
      expect(lateral*side).toBeGreaterThan(0);
      for(let i=0;i<32 && receiver.bodyTouch;i++){
        m.update(1/60,steer);
        expect(b.vz).toBeCloseTo(lateral);
      }
      expect(receiver.receiveStep).toBeDefined();
      expect(b.z*side).toBeGreaterThan(.12);
      expect(m.possessing).toBe(receiver);
    } finally {m.dispose();}
  });

  it("abandons a prepared chest touch when a defender closes down",async()=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      const b=m.ball;
      Object.assign(b,{x:receiver.x-1.55,z:0,y:1.81,vy:-2,vx:9,vz:0});
      m["incomingAerial"]=true;
      m.update(1/60,new InputIntent());
      expect(receiver.bodyRead?.kind).toBe("chest");
      expect(receiver.hasBall).toBe(false);
      Object.assign(m.away.players.find(q=>!q.isGK)!,{x:receiver.x,z:1.2});
      Object.assign(b,{x:receiver.x-.3,y:1.39});
      m.update(1/60,new InputIntent());
      expect(receiver.bodyRead).toBeUndefined();
      expect(receiver.bodyTouch).toBeUndefined();
    } finally {m.dispose();}
  });

  it.each(["chest","thigh"].flatMap(kind=>[30,60,120].map(hz=>[kind,hz] as const)))(
    "cushions a live %s pass before playing a buffered pass at %i Hz",async (kind,hz)=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      const b=m.ball;
      const height=(kind==="chest"?1.34:.94)*receiver.appearance.heightScale;
      Object.assign(b,{x:receiver.x-.35,z:0,y:height,vy:-2,vx:7,vz:0});
      m["incomingAerial"]=true;
      m.update(1/hz,new InputIntent());
      expect(receiver.bodyTouch?.kind).toBe(kind);
      expect(b.y).toBeLessThan(height);
      expect(b.y).toBeGreaterThan(.7);
      m.update(1/hz,Object.assign(new InputIntent(),{pass:true,moveX:1}));
      expect(receiver.hasBall).toBe(true);
      for(let f=0;f<hz*.8 && receiver.hasBall;f++) m.update(1/hz,new InputIntent());
      expect(receiver.bodyTouch).toBeUndefined();
      expect(receiver.hasBall).toBe(false);
      expect(b.lastTouchId).toBe(receiver.id);
      expect(m["passTargetId"]).toBeTruthy();
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("releases the %s full-back before the press arrives",async side=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const team=m[side].players;
      const p=team.find(q=>q.slot.includes("CB"))!;
      const free=team.find(q=>q.slot==="RB" || q.slot==="RWB")!;
      const op=m.allPlayers().find(q=>q.side!==side && !q.isGK)!;
      const dir=p.attackSign;
      for (const q of m.allPlayers()) Object.assign(q,{x:-10*dir,z:-22,vx:0,vz:0});
      Object.assign(p,{x:-35*dir,z:6,facing:Math.atan2(dir*9,11)});
      Object.assign(free,{x:-26*dir,z:17});
      Object.assign(op,{x:-32*dir,z:4,vx:-3*dir});
      m.ball.reset(p.x+.35*dir,p.z+.3);
      m["takePossession"](p);
      p.firstTouchTimer=0;
      m.possessionTime=.58;
      m["thinkAttack"](p,.55);
      expect(m["passTargetId"]).toBe(free.id);
      expect(m.ball.lastTouchId).toBe(p.id);
      expect(p.hasBall).toBe(false);
    } finally {m.dispose();}
  }));

  it.each([-1,1])("carries around the keeper in simulation and releases a finish after the cut (%i)",async side=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p=m.home.players.find(p=>p.position==="ST" || p.slot.includes("ST"))!;
      const k=m.away.gk(), goal=p.oppGoalX(),dir=p.attackSign;
      for(const q of m.allPlayers()) Object.assign(q,{x:goal-32*dir,z:22,vx:0,vz:0});
      Object.assign(k,{x:goal-5*dir,z:.4*side,vx:-2*dir,vz:1.2*side});
      Object.assign(p,{x:goal-9*dir,z:0,facing:dir*Math.PI/2,
        attrs:{...p.attrs,control:94,dribbling:94,agility:94,acceleration:94,finishing:94,composure:94,vision:94}});
      m.ball.reset(p.x+.43*dir,p.z);
      m["takePossession"](p);
      Object.assign(p,{vx:3.4*dir,firstTouchTimer:0,touchTimer:.02});
      m.possessionTime=2;
      m["thinkAttack"](p,.35);
      expect(p.skillMove?.roundSide).toBe(-side);
      expect(m.stats.shots).toBe(0);
      let widest=0;
      for(let i=0;i<100 && !m.stats.shots && p.hasBall;i++){
        m.update(1/60,new InputIntent());
        widest=Math.max(widest,-side*p.z);
      }
      expect(widest).toBeGreaterThan(2.4);
      expect((p.x-(goal-5*dir))*dir).toBeGreaterThan(0);
      expect(m.stats.shots).toBe(1);
    } finally {m.dispose();}
  }));

  it("uses Special in simulation to curl past a set keeper",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p=m.home.players.find(p=>p.position==="ST" || p.slot.includes("ST"))!;
      const goal=p.oppGoalX(),dir=p.attackSign;
      for(const q of m.allPlayers()) Object.assign(q,{x:goal-30*dir,z:21,vx:0,vz:0});
      Object.assign(m.away.gk(),{x:goal-dir,z:1});
      Object.assign(p,{x:goal-7*dir,z:4,facing:Math.atan2(7*dir,-4),firstTouchTimer:0,
        attrs:{...p.attrs,control:94,finishing:94,composure:94,vision:94}});
      m.ball.reset(p.x+.38*dir,p.z);
      m.possessing=p;
      m.possessionTime=2;
      m["thinkAttack"](p,.35);
      expect(m.stats.shots).toBe(1);
      expect(p.strikeSetup?.finesse).toBe(true);
      expect(Math.abs(m.ball.spinY)).toBeGreaterThan(.2);
      expect(m.ball.vz).toBeLessThan(0);
    } finally {m.dispose();}
  });

  it("commits to a Special overhead from a simulated cross without user input",async()=>{
    const m=await watchFixture();
    try {
      const {receiver}=userDelivery(m);
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const x=receiver.oppGoalX()-10;
      Object.assign(receiver,{x,z:0,facing:-Math.PI/2,attrs:{...receiver.attrs,
        finishing:95,shooting:95,control:95,agility:95,balance:95,jumping:95,composure:95}});
      Object.assign(m.ball,{x:x-.18,z:2.65,y:2.44,vy:-1,vx:0,vz:-9,spinX:0,spinY:0});
      m["incomingAerial"]=true;
      m.update(1/60,new InputIntent());
      expect(receiver.aerialFinish?.command?.creativeShot).toBe(true);
      for(let i=0;i<25 && !m.stats.shots;i++) m.update(1/60,new InputIntent());
      expect(m.stats.shots).toBe(1);
      expect(m["shotKind"]).toBe("overhead");
    } finally {m.dispose();}
  });

  const deliveries=["volley","half-volley","overhead","deflected","crowded"] as const;
  it.each(deliveries.flatMap(kind=>[30,60,120].map(hz=>[kind,hz] as const)))(
    "meets a live %s delivery once at %i Hz",async (kind,hz)=>{
    const m=await watchFixture();
    try {
      const {receiver,passer}=userDelivery(m);
      const overhead=kind==="overhead" || kind==="deflected" || kind==="crowded";
      const x=receiver.oppGoalX()-9;
      Object.assign(m.away.gk(),{x:receiver.oppGoalX()-.8,z:0,vx:0,vz:0});
      Object.assign(receiver,{x,z:0,facing:overhead?-Math.PI/2:Math.PI/2});
      const b=m.ball;
      Object.assign(b,{x:x+(overhead?-.18:.54),z:overhead?2.65:1.42,
        y:overhead?2.44:kind==="volley"?1.12:.36,vy:overhead?-1:kind==="volley"?-2:-5,
        vx:0,vz:overhead?-9:-11,spinX:0,spinY:0});
      m["incomingAerial"]=true;
      const input=Object.assign(new InputIntent(),{shootHeld:true,shootHold:.5,creativeShot:kind==="deflected"});
      m["userReceive"]!.sample(input,m.time);
      for(let frame=0;frame<hz*.48;frame++){
        if(frame===Math.round(hz*4/60) && kind==="deflected") b.vz=8;
        if(frame===Math.round(hz*14/60) && kind==="crowded") Object.assign(m.away.players.find(q=>!q.isGK)!,{x:x+1.4,z:0});
        m.update(1/hz,input);
        if(m.stats.shots>0) break;
      }
      if(kind==="deflected" || kind==="crowded"){
        expect(m.stats.shots).toBe(0);
        expect(b.lastTouchId).not.toBe(receiver.id);
        return;
      }
      expect(m.stats.shots).toBe(1);
      expect(m["shotKind"]).toBe(kind);
      expect(b.lastTouchId).toBe(receiver.id);
      expect(m["assistCandidate"]).toBe(passer.id);
      expect(receiver.hasBall).toBe(false);
      expect(b.vx).toBeGreaterThan(5);
      for(let f=0;f<4;f++) m.update(1/hz,input);
      expect(m.stats.shots).toBe(1);
    } finally {m.dispose();}
  });

  it.each(["pass","shoot"] as const)("respects a first-time headed %s inside the box",async action=>{
    const m=await watchFixture();
    try {
      const {receiver,backup}=userDelivery(m);
      const x=receiver.oppGoalX()-receiver.attackSign*8;
      Object.assign(receiver,{x,z:0,facing:receiver.attackSign*Math.PI/2,jumpTimer:.28,jumpDuration:.5});
      Object.assign(backup,{x,z:6});
      Object.assign(m.ball,{x,z:.23,y:2.08,vx:0,vz:-11,vy:-3});
      m["incomingAerial"]=true;
      const input=Object.assign(new InputIntent(),{[action+"Held"]:true,shootHold:.56,moveZ:1});
      m["userReceive"]!.sample(input,m.time);
      m["ballActor"].beginFrame();
      m["updatePossession"]();
      expect(m.ball.lastTouchId).toBe(receiver.id);
      expect(receiver.jumpTimer).toBe(.28);
      expect(receiver.headerFollow).toBeGreaterThan(0);
      expect(receiver.headerKind).toBe(action==="shoot"?"goal":"nod");
      expect(m["consumedHold"]).toBe(action);
      expect(m.stats.shots).toBe(action==="shoot"?1:0);
      if(action==="pass") expect(m.ball.vz).toBeGreaterThan(0);
      else expect(m.ball.vx*receiver.attackSign).toBeGreaterThan(5);
    } finally {m.dispose();}
  });

  it.each(["pass","shoot"] as const)("plays a first-time %s without trapping or repeating it", async action => {
    await withSeededMathRandom(82, async () => {
      const m = await watchFixture();
      try {
        const {receiver} = userDelivery(m);
        expect(m.controlled.id).toBe(receiver.id);
        const press = Object.assign(new InputIntent(), { [action]: true, shootHold:.42, passHold:.3 });
        m.update(1/60, press);
        expect(m.ball.lastTouchId).not.toBe(receiver.id);
        for (let f=0; f<120 && m.ball.lastTouchId!==receiver.id; f++) m.update(1/60,new InputIntent());
        expect(m.ball.lastTouchId).toBe(receiver.id);
        expect(receiver.hasBall).toBe(false);
        expect(receiver.kickTimer).toBeGreaterThan(0);
        expect(receiver.receiveStep).toBeUndefined();
        expect(m.stats.shots).toBe(action === "shoot" ? 1 : 0);
        expect(m.stats.passes).toBe(action === "pass" ? 2 : 1);
        expect(m.stats.completedPasses).toBe(1);
      } finally { m.dispose(); }
    });
  });

  it.each([true,false])("respects the receiver run setting, manual %s", async manual => {
    const m = await watchFixture();
    try {
      const {receiver} = userDelivery(m,manual);
      for (let i=0;i<24;i++) m.update(1/60,new InputIntent());
      if (manual) expect(receiver.x).toBeCloseTo(-5);
      else expect(receiver.x).toBeLessThan(-5.1);
    } finally { m.dispose(); }
  });

  it("lets the user break a receiver run and sends a teammate without switching", async () => {
    const m = await watchFixture();
    try {
      const {receiver,backup} = userDelivery(m,true);
      const away = Object.assign(new InputIntent(), {moveX:1});
      for (let i=0;i<15;i++) m.update(1/60,away);
      expect(m.controlled.id).toBe(receiver.id);
      expect(receiver.x).toBeGreaterThan(-4.95);
      expect(m.passTargetId).toBe(backup.id);
      expect(backup.desiredX).toBeLessThan(backup.x);
      m.update(1/60, Object.assign(new InputIntent(), {quickPass:-1}));
      expect(m.passTargetId).toBe(receiver.id);
      expect(m["userReceive"]?.kick?.quickPass).toBe(-1);
    } finally { m.dispose(); }
  });

  it.each([true,false])("meets the ball while aiming a held shot, own runs %s", async manual => {
    const m = await watchFixture();
    try {
      const {receiver} = userDelivery(m,manual);
      for (let i=1;i<=23;i++) m.update(.025,Object.assign(new InputIntent(), {
        moveX:1,shootHeld:true,shootHold:i*.025,
      }));
      expect(m.receiveShotPower).toBeCloseTo(.5);
      expect(receiver.x).toBeLessThan(-5.1);
      m.update(1/60,Object.assign(new InputIntent(),{shoot:true,shootHold:.575}));
      for (let i=0;i<90 && !m.stats.shots;i++) m.update(1/60,new InputIntent());
      expect(m.stats.shots).toBe(1);
    } finally { m.dispose(); }
  });

  it.each(["shoot","through"] as const)("commits a held %s at contact during a manual run", async action => {
    const m = await watchFixture();
    try {
      const {receiver} = userDelivery(m,true);
      const held = (power:number) => Object.assign(new InputIntent(), action === "shoot"
        ? {shootHeld:true,shootHold:power*SHOT_PEAK}
        : {passHeld:true,throughHeld:true,passHold:power*1.1});
      for (let i=1;i<=20;i++) m.update(1/60,held(.45*i/20));
      expect(receiver.x).toBeLessThan(-5.1);
      Object.assign(m.ball, {x:receiver.x-.55,z:receiver.z,vx:8,vz:0,vy:0,y:.11});
      m.update(1/60,held(.5));
      expect(m.ball.lastTouchId).toBe(receiver.id);
      expect(m.stats.shots).toBe(action === "shoot" ? 1 : 0);
      expect(m.stats.throughBalls).toBe(action === "through" ? 1 : 0);
      expect(m["consumedHold"]).toBe(action === "shoot" ? "shoot" : "pass");
      m.update(1/60,Object.assign(new InputIntent(),{[action]:true}));
      expect(m["userReceive"]?.kick).toBeUndefined();
    } finally { m.dispose(); }
  });

  it("consumes a held first-time pass once, even when held across the next delivery", async () => {
    const m = await watchFixture();
    try {
      const {receiver} = userDelivery(m);
      const held = Object.assign(new InputIntent(), {passHeld:true, passHold:.27});
      m.update(1/60,held);
      expect(m.passMeterFor(receiver)).toBeGreaterThan(0);
      for (let f=0; f<120 && m.ball.lastTouchId!==receiver.id; f++) m.update(1/60,held);
      expect(m.stats.passes).toBe(2);
      expect(m["userReceive"]).toBeDefined();
      m.update(1/60,held);
      m.update(1/60,Object.assign(new InputIntent(), {pass:true,passHold:.29}));
      expect(m["userReceive"]?.kick).toBeUndefined();
      expect(m.stats.passes).toBe(2);
    } finally { m.dispose(); }
  });

  it.each(["switch","interception"])("cancels a first-time shot on %s", async cancel => {
    const m = await watchFixture();
    try {
      const {receiver} = userDelivery(m);
      m.update(1/60,Object.assign(new InputIntent(), {shootHeld:true, shootHold:.3}));
      expect(m.receiveShotPower).toBeGreaterThan(0);
      if (cancel === "switch") m.update(1/60,Object.assign(new InputIntent(),{switchPlayer:true}));
      else {
        const rival = m.away.players.find(p=>!p.isGK)!;
        Object.assign(rival, { x:m.ball.x, z:m.ball.z });
        m["takePossession"](rival);
      }
      expect(m["userReceive"]).toBeUndefined();
      expect(m.receiveShotPower).toBe(0);
      expect(receiver.kickTimer).toBe(0);
      expect(m.stats.shots).toBe(0);
    } finally { m.dispose(); }
  });

  it("scans during a ground pass and keeps the planned touch on receipt",async()=>{
    await withSeededMathRandom(82,async()=>{
      const match=await watchFixture();
      try {
        match.startPlay();
        match.state=FootballState.AUTOPLAY;
        match["clearOwner"]();
        const [passer,receiver]=match.home.players.filter(p=>!p.isGK);
        for(const p of match.allPlayers()) if(!p.isGK) Object.assign(p,{x:20,z:23});
        Object.assign(passer,{x:-17,z:0,facing:Math.PI/2,kickTimer:0});
        Object.assign(receiver,{x:-7,z:0,facing:-Math.PI/2,kickTimer:0});
        Object.assign(match.ball,{x:-16.5,z:0,y:.12,vx:0,vy:0,vz:0});
        match["takePossession"](passer);
        passer.firstTouchTimer=0;
        const idle=new InputIntent();
        match["executePass"](passer,receiver,idle,"short",{x:1,z:0});
        for(let i=0;i<100 && !match.possessing;i++) match.update(1/60,idle);
        expect(match.possessing?.id).toBe(receiver.id);
        expect(receiver.reception?.x).toBeGreaterThan(0);
      } finally {match.dispose();}
    });
  });

  it.each(["THROW_IN","CORNER","GOAL_KICK"] as const)("signals locally during %s and clears on a quick restart",async type=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const touch=type==="THROW_IN", goal=type==="GOAL_KICK";
      const x=touch ? 8 : HALF_LENGTH, z=touch ? HALF_WIDTH : 8;
      const [runner,taker]=m.home.players.filter(p=>!p.isGK);
      const defender=m.away.players.find(p=>!p.isGK)!;
      for (const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,z:0});
      Object.assign(runner,{x:x-5,z:z-4});
      Object.assign(defender,{x:x-2,z:z-1});
      Object.assign(taker,{x,z:HALF_WIDTH});
      Object.assign(m.ball,{x,z,lastTouchId:defender.id,lastTouchSide:"away",restartContact:null});
      m["beginRestart"]({type,takingSide:goal?"away":"home",ballX:x,ballZ:goal?6:HALF_WIDTH});
      expect(runner.restartGesture?.kind).toBe(goal?"frustration":"call");
      expect(defender.restartGesture?.kind).toBe(touch?"appeal":goal?"push":"point");
      expect(m.allPlayers().filter(p=>p.restartGesture)).toHaveLength(2);
      const idle=new InputIntent();
      for(let i=0;i<30;i++) m.update(1/60,idle);
      expect(runner.restartGesture?.age).toBeGreaterThan(0);
      m["resumePlay"]();
      expect(m.allPlayers().some(p=>p.restartGesture)).toBe(false);
    } finally {m.dispose();}
  });

  it.each([1,-1])("rallies the defence after turning a shot behind at end %i",async end=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const gk=end>0?m.away.gk():m.home.gk();
      Object.assign(m.ball,{x:end*(HALF_LENGTH-1),z:2,y:1,vx:end*23,vz:0});
      parryBall(gk,m.ball);
      Object.assign(m.ball,{x:end*(HALF_LENGTH+.25),z:9});
      m["checkRestarts"]();
      expect(m.state).toBe(FootballState.CORNER);
      gk.diveTimer=0;
      gk.x=end*(HALF_LENGTH-3);
      gk.z=-3;
      gk.vx=gk.vz=0;
      const mark=m["restartMarks"]!.get(gk.id)!;
      const initial=gk.distTo(mark.x,mark.z);
      gk.getUpTimer=gk.getUpDuration=.3;
      const idle=new InputIntent();
      m.update(1/60,idle);
      expect(gk.cornerRally?.elapsed).toBe(0);
      for(let i=0;i<65;i++) m.update(1/60,idle);
      expect(gk.cornerRally?.elapsed).toBeGreaterThan(.7);
      expect(gk.distTo(mark.x,mark.z)).toBeLessThan(initial-.5);
      expect(gk.distTo(mark.x,mark.z)).toBeGreaterThan(.1);
      expect(gk.cornerRally?.target?.side).toBe(gk.side);
      for(let i=0;i<1500 && m.state===FootballState.CORNER;i++) m.update(1/60,idle);
      expect(gk.cornerRally).toBeUndefined();
    } finally {m.dispose();}
  });

  // Compare identical crowded boxes with the organising pose enabled
  // and disabled. Include both flanks, both goals and all aerial routines.
  it.runIf(import.meta.env.VITE_CORNER_STUDY==="1")("compares live corners with and without keeper instructions",async()=>{
    const counts={corners:0,six:0,keeper:0,catches:0,punches:0,parries:0,other:0,headerShots:0,defence:0,attack:0,untouched:0};
    for(const routine of ["near_post","centre","far_post"] as const)
      for(const dir of [1,-1]) for(const flank of [1,-1]) for(const seed of [42,137]){
        const sample=async(rally:boolean)=>{
          const m=await withSeededMathRandom(seed+10000,()=>watchFixture());
          try {
            return await withSeededMathRandom(seed,()=>{
              m.startPlay();
              const side=dir===1?"home":"away";
              const k=dir===1?m.away.gk():m.home.gk();
              const ballX=dir*(HALF_LENGTH-.45),ballZ=flank*(HALF_WIDTH-.42);
              m.state=FootballState.CORNER;
              m["placeRestartReady"]({type:"CORNER",takingSide:side,ballX,ballZ});
              const taker=m.possessing!;
              m.arrangeSetPiece("CORNER",side,ballX,ballZ,taker.id,false,routine);
              if(rally) k.cornerRally={target:undefined,elapsed:1,flank};
              const input=new InputIntent();
              m["executeRestart"](input);
              const six=Math.abs(m.longPassLanding!.x-k.ownGoalX())<=5.5;
              let frames=0;
              while(frames<150 && m.ball.lastTouchId===taker.id && m.ball.bounceAge===Infinity){
                m.update(1/60,input);
                frames++;
              }
              return {six,frames,x:k.x,z:k.z,caught:m.ball.ownerId===k.id,
                punched:/punch/i.test(k.saveAction),parried:m.ball.parriedBy===k.id,
                header:m.stats.shots>0 && m["shotKind"]==="header",
                contact:m.ball.lastTouchId===k.id?"keeper" as const:
                  !m.ball.lastTouchId || m.ball.lastTouchId===taker.id?"untouched" as const:
                  m.ball.lastTouchSide===side?"attack" as const:"defence" as const};
            });
          } finally {m.dispose();}
        };
        const plain=await sample(false);
        expect(await sample(true)).toEqual(plain);
        counts.corners++;
        if(plain.six) counts.six++;
        if(plain.header) counts.headerShots++;
        if (plain.contact==="keeper") {
          if (plain.caught) counts.catches++;
          else if (plain.punched) counts.punches++;
          else if (plain.parried) counts.parries++;
          else counts.other++;
        }
        counts[plain.contact]++;
      }
    console.log("CORNERS",JSON.stringify(counts));
  },180000);

  it.each([30,60])("releases the keeper from corner instructions and contests reachable crosses at %i Hz",async hz=>{
    const m=await watchFixture();
    try {
      const input=new InputIntent();
      for(const dir of [1,-1]) {
        const side=dir===1?"home":"away";
        const keeper=dir===1?m.away.gk():m.home.gk();
        const ballX=dir*(HALF_LENGTH-.45),ballZ=-dir*(HALF_WIDTH-.42);
        await withSeededMathRandom(72,()=>{
          m.startPlay();
          m.state=FootballState.CORNER;
          m["placeRestartReady"]({type:"CORNER",takingSide:side,ballX,ballZ});
          const taker=m.possessing!;
          m.arrangeSetPiece("CORNER",side,ballX,ballZ,taker.id,false,"centre");
          keeper.cornerRally={target:undefined,elapsed:1,flank:-dir};
          m["executeRestart"](input);
          expect(keeper.cornerRally).toBeUndefined();
          expect(m["setPieceDelivery"]?.kind).toBe("CORNER");
          // Leave the keeper a clear route for a cross three metres out.
          for(const p of m.allPlayers()) if (!p.isGK && p!==taker) p.x=0;
          Object.assign(keeper,{x:keeper.ownGoalX()-dir,z:0,vx:0,vz:0});
          const aim=keeper.ownGoalX()-3*dir;
          m.longPassLanding={x:aim,z:0};
          const kick=aerialDeliveryVector(m.ball.x,m.ball.z,m.ball.y,aim,0,1.75,2);
          Object.assign(m.ball,{vx:kick.vx,vz:kick.vz,vy:kick.vy,spinY:0,spinX:.85});
          let depth=0;
          for(let i=0;i<hz*2 && m.ball.lastTouchId===taker.id;i++){
            m.update(1/hz,input);
            depth=Math.max(depth,Math.abs(keeper.x-keeper.ownGoalX()));
          }
          expect(depth).toBeGreaterThan(1.5);
          expect(depth).toBeLessThan(5.5);
          expect(m.ball.lastTouchId).toBe(keeper.id);
        });
      }
    } finally {m.dispose();}
  },30000);

  it.each(["short","edge","near_post","centre","far_post"] as const)("plays the planned AI corner from either end: %s",async routine=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      for(const dir of [1,-1]) {
        const side=dir===1?"home":"away";
        const ballX=dir*(HALF_LENGTH-.45),ballZ=-dir*(HALF_WIDTH-.42);
        m.state=FootballState.CORNER;
        m["placeRestartReady"]({type:"CORNER",takingSide:side,ballX,ballZ});
        const taker=m.possessing!;
        m.arrangeSetPiece("CORNER",side,ballX,ballZ,taker.id,false,routine);
        const crosses=m.stats.crosses;
        m["executeRestart"](new InputIntent());
        expect(m["lastCorner"][side]).toBe(routine);
        expect(m.passTargetId).toBeTruthy();
        expect(m.ball.vz*dir).toBeGreaterThan(0);
        if (routine==="short" || routine==="edge") {
          expect(m.stats.crosses).toBe(crosses);
          const mate=m["playerById"](m.passTargetId!)!;
          const distance=mate.distTo(ballX,ballZ);
          expect(distance<11).toBe(routine==="short");
          expect(m.ball.vy).toBeLessThan(4.1);
          if (routine==="short") {
            const idle=new InputIntent();
            for(let i=0;i<100 && !m.possessing;i++) m.update(1/60,idle);
            expect(m.possessing?.id).toBe(mate.id);
          }
        } else {
          expect(m.stats.crosses).toBe(crosses+1);
          const landing=m["setPieceDelivery"]!.landing!;
          if(routine==="near_post") expect(landing.z*dir).toBeLessThan(-2);
          if(routine==="centre") expect(Math.abs(landing.z)).toBeLessThan(1.1);
          if(routine==="far_post") expect(landing.z*dir).toBeGreaterThan(2);
        }
      }
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("jostles before a %s corner without moving the taker or keeper",async side=>withSeededMathRandom(48,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      const sign=side==="home"?1:-1;
      const x=sign*(HALF_LENGTH-.45),z=-sign*(HALF_WIDTH-.42);
      m.state=FootballState.CORNER;
      m["placeRestartReady"]({type:"CORNER",takingSide:side,ballX:x,ballZ:z});
      const taker=m.possessing!;
      m.arrangeSetPiece("CORNER",side,x,z,taker.id,false,"centre");
      let braced=0;
      for(let i=0;i<95;i++){
        m.update(1/60,new InputIntent());
        for (const p of m.allPlayers()){
          if (!p.boxContact) continue;
          expect(p.isGK).toBe(false);
          expect(p).not.toBe(taker);
          const rival=m["playerById"](p.boxContact.rivalId)!;
          expect(rival.side).not.toBe(p.side);
          expect(rival.boxContact?.rivalId).toBe(p.id);
          expect(p.distTo(rival.x,rival.z)).toBeGreaterThan(.75);
          if (p.boxContact.load>.35) braced++;
        }
      }
      expect(braced).toBeGreaterThan(10);
      expect(m.possessing).toBe(taker);
    } finally {m.dispose();}
  }));

  it.each(["home","away"] as const)("assigns both sides to contest a live %s corner until contact",async side=>withSeededMathRandom(48,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      const sign=side==="home"?1:-1;
      const x=sign*(HALF_LENGTH-.45),z=-sign*(HALF_WIDTH-.42);
      m.state=FootballState.CORNER;
      m["placeRestartReady"]({type:"CORNER",takingSide:side,ballX:x,ballZ:z});
      const taker=m.possessing!;
      m.arrangeSetPiece("CORNER",side,x,z,taker.id,false,"centre");
      m["executeRestart"](new InputIntent());
      let frames=0;
      for(let i=0;i<180 && !m.possessing && m.ball.lastTouchId===taker.id;i++){
        m.update(1/60,new InputIntent());
        if(m.possessing || m.ball.lastTouchId!==taker.id || !m["setPieceDelivery"]) break;
        expect(m.homePressingId).toBeTruthy();
        expect(m.awayPressingId).toBeTruthy();
        expect([m.homePressingId,m.awayPressingId]).not.toContain(taker.id);
        frames++;
      }
      expect(frames).toBeGreaterThan(20);
      expect(m.ball.lastTouchId).not.toBe(taker.id);
    } finally {m.dispose();}
  }));

  it("releases a missed rolling pass to both sides but preserves a deliberate through run",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const runner=m.home.players[8];
      Object.assign(runner,{x:5,z:0});
      Object.assign(m.ball,{x:8,z:0,y:.12,vx:4,vy:0,vz:0,lastTouchSide:"home",lastTouchId:m.home.players[5].id});
      m.passTargetId=runner.id;
      m.longPassLanding={x:5,z:0};
      m["throughRunner"]=runner;
      expect(m["hasLiveDelivery"]()).toBe(true);
      m["throughRunner"]=null;
      expect(m["hasLiveDelivery"]()).toBe(false);
      expect(m.passTargetId).toBeNull();
      expect(m.longPassLanding).toBeNull();
      runner.x=18;
      m.passTargetId=runner.id;
      m.longPassLanding={x:18,z:0};
      Object.assign(m.home.players[6],{x:9,z:1,kickTimer:0});
      expect(m["hasLiveDelivery"]()).toBe(false);
    } finally {m.dispose();}
  });

  it("varies AI corners while keeping most deliveries in the box",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const sample={short:0,edge:0,near_post:0,centre:0,far_post:0};
      await withSeededMathRandom(721,async()=>{
        for(let i=0;i<100;i++) {
          m.state=FootballState.CORNER;
          m["setPieceDelivery"]=null;
          m["placeRestartReady"]({type:"CORNER",takingSide:"home",
            ballX:HALF_LENGTH-.45,ballZ:(i%2?1:-1)*(HALF_WIDTH-.42)});
          m["executeRestart"](new InputIntent());
          sample[m["lastCorner"].home!]++;
        }
      });
      console.log("AI corner deliveries",sample);
      for(const count of Object.values(sample)) expect(count).toBeGreaterThan(0);
      expect(m.stats.crosses).toBeGreaterThan(55);
      expect(m.stats.crosses).toBeLessThan(90);
    } finally {m.dispose();}
  });

  it("abandons a marked short corner but honours a human pass",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      for(const manual of [false,true]) {
        m.autoplay=!manual;
        const ballX=HALF_LENGTH-.45,ballZ=HALF_WIDTH-.42;
        m.state=FootballState.CORNER;
        m["placeRestartReady"]({type:"CORNER",takingSide:"home",ballX,ballZ});
        m.arrangeSetPiece("CORNER","home",ballX,ballZ,m.possessing!.id,false,"short");
        const outlet=m.home.players.find(p=>p!==m.possessing && p.distTo(ballX,ballZ)<11)!;
        Object.assign(m.away.players[1],{x:outlet.x-1,z:outlet.z});
        const before=m.stats.crosses;
        m["executeRestart"](Object.assign(new InputIntent(),{pass:manual}));
        expect(m.stats.crosses-before).toBe(manual?0:1);
        if (manual) expect(m.passTargetId).toBe(outlet.id);
      }
    } finally {m.dispose();}
  });

  it("contests box deliveries from both flanks",async()=>{
    let shots=0, clearances=0;
    for(let n=0;n<12;n++) await withSeededMathRandom(100+n, async()=>{
      const match=await watchFixture();
      try {
        const end=n%2?1:-1, flank=n%4<2?1:-1;
        match.startPlay();
        match["clearOwner"]();
        Object.assign(match.ball,{x:end*(HALF_LENGTH+.25),z:flank*10,y:.8,vx:end*18,vz:0,lastTouchSide:end>0?"away":"home"});
        match["checkRestarts"]();
        const idle=new InputIntent();
        for(let i=0;i<1500 && match["restartPrep"];i++) match.update(1/60,idle);
        match["executeRestart"](idle);
        const b=match.ball, id=b.lastTouchId;
        let peak=0;
        for(let i=0;i<240;i++) {
          match.update(1/60,idle);
          peak=Math.max(peak,b.y);
          if(b.lastTouchId!==id || b.ownerId || match["restartPrep"] || i===239) {
            expect(peak).toBeLessThan(7);
            if (match["shotKind"]==="header" && match.stats.shots) shots++;
            else if (b.lastTouchSide===(end>0?"away":"home") && match.allPlayers().some(p=>p.headerCooldown>0)) clearances++;
            break;
          }
        }
      } finally { match.dispose(); }
    });
    console.log("Corner sample",{shots,clearances});
    expect(shots).toBeGreaterThan(0);
    expect(clearances).toBeGreaterThan(0);
  },30000);
  it.each([[4.2,true,1],[9,true,0],[4.2,false,0]] as const)(
    "reacts to close shots only, z=%s shot=%s",async(z,shot,count)=>{
      const m=await watchFixture();
      try {
        m.startPlay();
        m["clearOwner"]();
        let reactions=0;
        m["events"].on("NEAR_MISS",()=>reactions++);
        m["incomingShot"]=shot;
        Object.assign(m.ball,{x:HALF_LENGTH+.3,y:1,z,vx:23,lastTouchSide:"home"});
        m["checkRestarts"]();
        expect(reactions).toBe(count);
      } finally { m.dispose(); }
    });

  it.each([-1,1])("carries a goal into the net at end %i without scoring twice", async end => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match["clearOwner"]();
      match.state = FootballState.AUTOPLAY;
      Object.assign(match.ball,{x:end*(HALF_LENGTH+.2),y:1.4,z:1,vx:end*30,vy:2,vz:3});
      match["checkRestarts"]();
      expect(match.state).toBe(FootballState.GOAL_CELEBRATION);
      const input = new InputIntent();
      for (let i=0;i<12;i++) match.update(1/60,input);
      expect(match.ball.x*end).toBeGreaterThan(HALF_LENGTH+1.45);
      expect(match.ball.vx*end).toBeLessThan(0);
      for (let i=0;i<65;i++) match.update(1/60,input);
      expect(match.ball.x*end).toBeGreaterThan(HALF_LENGTH+.25);
      expect(match.homeScore+match.awayScore).toBe(1);
      input.skip = true;
      match.update(1/60,input);
      expect(match.state).toBe(FootballState.KICK_OFF);
    } finally { match.dispose(); }
  });

  it.each([["home",.48,16],["away",.48,16],["home",1.05,16],["away",1.05,16],
    ["home",.48,17.5],["away",.48,17.5]] as const)(
    "gathers a central drive at the %s end at height %s and speed %s",async (side,height,speed)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m.state=FootballState.AUTOPLAY;
      const keeper=m[side].gk();
      const other=side==="home" ? "away" : "home";
      const striker=m[other].players.find(p=>!p.isGK)!;
      const sign=keeper.attackSign;
      Object.assign(keeper,{x:keeper.ownGoalX()+sign*1.4,z:0,vx:0,vz:0,kickTimer:0});
      for (const p of m.allPlayers()) if (!p.isGK) p.x=0;
      Object.assign(m.ball,{x:keeper.x+.6*sign,z:.1,y:height,vx:-speed*sign,vz:0,vy:0,
        lastTouchId:striker.id,lastTouchSide:other,ownerId:null});
      m["incomingShot"]=true;
      const saves:string[]=[];
      m["events"].on("SAVE",e=>saves.push(e.keeperId));
      const input=new InputIntent();
      m.update(1/60,input);
      expect(m.ball.lastTouchId).toBe(keeper.id);
      expect(saves).toEqual([keeper.id]);
      // A controlled low drive is gathered on the dive. A firmer one needs a second touch.
      expect(m.possessing?.id ?? null).toBe(speed>16 ? null : keeper.id);
      if (speed>16) expect(m.ball.parriedBy).toBe(keeper.id);
      else expect(keeper.smothering).toBe(height<.6);
      for(let i=0;i<60 && !m.possessing;i++) m.update(1/60,input);
      expect(m.ball.ownerId).toBe(keeper.id);
      expect(keeper.keeperAtFeet).toBe(false);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("resolves %s blocks at the boot or chest without trapping a drive",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const p=m[side].players[3], shooter=m[side==="home"?"away":"home"].players[8];
      const sign=p.attackSign;
      for(const q of m[side].players) q.x=0;
      Object.assign(p,{x:-40*sign,z:.58,facing:sign*Math.PI/2,vx:0,vz:0});
      const fire=(height:number,age:number)=>{
        Object.assign(m.ball,{prevX:p.x+.3*sign,x:p.x-.1*sign,prevZ:0,z:0,y:height,prevY:height,
          vx:-24*sign,vz:0,ownerId:null,lastTouchId:shooter.id,lastTouchSide:shooter.side});
        m["startShot"](shooter);
        m["shotStartedAt"]=m.time-age;
        m["handleInterceptions"]();
        return m.ball.lastTouchId;
      };
      expect(fire(.3,.02)).toBe(shooter.id);
      expect(fire(.3,.32)).toBe(p.id);
      expect(p.pokeTimer).toBeGreaterThan(0);
      expect(m.ball.z).toBe(0);
      expect(m.ball.ownerId).toBeNull();
      p.z=0;
      p.pokeTimer=0;
      expect(fire(1.2,.3)).toBe(p.id);
      expect(p.blockRecoil).toBe(true);
      expect(m.ball.vx*sign).toBeGreaterThan(0);
      p.fallTime=.5;
      expect(fire(1.2,.3)).toBe(shooter.id);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("clears an unpressured %s parry only while it threatens goal and is within reach",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const k=m[side].gk(), p=m[side].players[3], s=k.attackSign, goal=k.ownGoalX();
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(k,{keeperReset:1,x:goal+s*2,z:-3});
      Object.assign(p,{x:goal+s*.65,z:1,facing:s*Math.PI/2,vx:0,vz:0});
      Object.assign(m.ball,{x:p.x+.58*s,z:1,y:.22,vx:5*s,vy:0,vz:0,
        ownerId:null,lastTouchId:k.id,lastTouchSide:side,parriedBy:k.id});
      m.autoplay=true;
      expect(m["tryReboundClearance"]()).toBe(false);
      m.ball.vx=-5*s;
      m.ball.vz=14;
      expect(m["tryReboundClearance"]()).toBe(false);
      m.ball.vz=0;
      m["looseAge"]=0;
      expect(m["tryReboundClearance"]()).toBe(false);
      m["looseAge"]=.06;
      expect(m["tryReboundClearance"]()).toBe(false);
      m["looseAge"]=1;
      m.controlled=p;
      m.autoplay=false;
      expect(m["tryReboundClearance"]()).toBe(false);
      m.autoplay=true;
      m["updatePossession"]();
      expect(m.ball.lastTouchId).toBe(p.id);
      expect(m.ball.parriedBy).toBeNull();
      expect(m.ball.vx*s).toBeGreaterThan(0);
      expect(m.ball.vz).toBeGreaterThan(0);
      expect(p.strikeSetup).toBeDefined();
    } finally {m.dispose();}
  });

  it("requires a balanced stance and time to extend for a distant rebound",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m.autoplay=true;
      for(const q of m.allPlayers()) q.x=0;
      const p=m.home.players[3],k=m.home.gk(),s=k.attackSign;
      k.keeperReset=1;
      Object.assign(p,{x:k.ownGoalX()+s*.65,z:1,vx:0,vz:0,lookYaw:0});
      Object.assign(m.ball,{x:p.x+.8*s,z:1,y:.2,vx:-5*s,vy:0,vz:0,
        ownerId:null,lastTouchId:k.id,lastTouchSide:k.side,parriedBy:k.id});
      const attempt=(rating:number,facing:number,age:number)=>{
        Object.assign(p,{facing:s*facing*Math.PI/2,attrs:{...p.attrs,defending:rating,
          defensiveAwareness:rating,concentration:rating,reactions:rating,agility:rating,
          balance:rating,tackling:rating,control:rating}});
        m["looseAge"]=age;
        return m["tryReboundClearance"]();
      };
      expect(attempt(95,1,.06)).toBe(false);
      expect(attempt(45,1,.15)).toBe(false);
      expect(attempt(95,-1,.15)).toBe(false);
      expect(attempt(95,1,.15)).toBe(true);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("steers a read %s goal-line shot wide but only blocks an unexpected drive",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m["clearOwner"]();
      const p=m[side].players[3], shooter=m[side==="home"?"away":"home"].players[8];
      const s=p.attackSign;
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(p,{x:p.ownGoalX()+s*.68,z:1,facing:s*Math.PI/2,vx:0,vz:0});
      const fire=(age:number)=>{
        Object.assign(m.ball,{prevX:p.x+.3*s,x:p.x-.15*s,prevZ:1,z:1,y:.28,prevY:.28,
          vx:-12*s,vz:0,ownerId:null,lastTouchId:shooter.id,lastTouchSide:shooter.side});
        m["startShot"](shooter);
        m["shotStartedAt"]=m.time-age;
        m["handleInterceptions"]();
        expect(m.ball.lastTouchId).toBe(p.id);
      };
      fire(.01);
      expect(p.kickTimer).toBe(0);
      expect(Math.abs(m.ball.vz)).toBeLessThan(10);
      p.ballControlLockout=0;
      fire(.36);
      expect(p.kickTimer).toBeGreaterThan(0);
      expect(m.ball.vx*s).toBeGreaterThan(0);
      expect(m.ball.vz).toBeGreaterThan(10);
      expect(m.ball.ownerId).toBeNull();
    } finally {m.dispose();}
  });

  it("clears an opposition spill near goal only after the delivery is loose",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m["clearOwner"]();
      const p=m.home.players[3], attacker=m.away.players[8];
      const x=p.ownGoalX()+4*p.attackSign;
      for(const q of m.allPlayers()) if (!q.isGK) q.x=0;
      Object.assign(p,{x,z:2});
      Object.assign(attacker,{x,z:4});
      Object.assign(m.ball,{x,z:2.3,y:.3,vx:2,vz:1,lastTouchId:attacker.id,lastTouchSide:attacker.side});
      m["passTargetId"]=attacker.id;
      expect(m["tryReboundClearance"]()).toBe(false);
      m["releaseDelivery"]();
      expect(m["tryReboundClearance"]()).toBe(true);
      expect(m.ball.vx*p.attackSign).toBeGreaterThan(0);
      expect(p.strikeSetup?.right).toBe(p.kickSwingRight);
    } finally {m.dispose();}
  });

  it("reads a curling cross over the near defender and respects manual switching",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      m["clearOwner"]();
      const near=m.home.players[2], far=m.home.players[3];
      for (const p of m.home.players) Object.assign(p,{x:30,z:30,vx:0,vz:0});
      Object.assign(near,{x:-41,z:12});
      Object.assign(far,{x:-39,z:-1});
      Object.assign(m.ball,{x:-41,z:12,y:4,vx:0,vz:-16,vy:4,spinY:.65,lastTouchSide:"away"});
      m.controlled=near;
      m.manualSwap=true;
      m["followTeamControl"]();
      expect(m.controlled).toBe(near);
      m.manualSwap=false;
      m["followTeamControl"]();
      expect(m.controlled).toBe(far);
      expect(m.ball.z).toBe(12);
      m.poseFrame(.5);
      expect(far.mesh?.userData.bootPivots.every((b:THREE.Object3D)=>b.name==="ankle")).toBe(true);
      expect(m["shadows"].mesh.count).toBeGreaterThan(m.allPlayers().length+1);
    } finally {m.dispose();}
  });

  it("stays upright with shot cover and only slides for an exposed ball in the box",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p=m.home.players[3], cover=m.home.players[4], runner=m.away.players[8], sign=runner.attackSign;
      for(const q of m.home.players) q.x=0;
      m.possessing=runner;
      Object.assign(runner,{x:40*sign,z:0,vx:5*sign,vz:0});
      Object.assign(m.ball,{x:40.6*sign,z:0,y:.12,vx:0,vz:0});
      Object.assign(p,{x:41*sign,z:1.15,facing:Math.PI,vx:0,vz:0});
      Object.assign(cover,{x:44*sign,z:0});
      m["beginSlideChallenge"](p,false,true);
      expect(p.sliding).toBe(false);
      cover.z=5;
      m.ball.x=39.4*sign;
      m["beginSlideChallenge"](p,false);
      expect(p.sliding).toBe(false);
      m.ball.x=40.6*sign;
      m["beginSlideChallenge"](p,false,true);
      expect(p.sliding).toBe(true);
    } finally {m.dispose();}
  });

  it("leaves a manual defender alone and lets AI cover cut across a breakaway",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p=m.home.players[3], runner=m.away.players[8], sign=runner.attackSign;
      for(const q of m.home.players) q.x=0;
      m.possessing=runner;
      Object.assign(runner,{x:40*sign,z:0,vx:5*sign,vz:0});
      Object.assign(m.ball,{x:40.6*sign,z:0,y:.12,vx:0,vz:0});
      Object.assign(p,{x:41*sign,z:1.15,facing:Math.PI,vx:0,vz:0});
      m["pressingId"]=m.home.players[5].id;
      m.autoplay=false;
      m.controlled=p;
      m["maybeAiTackle"]();
      expect(p.sliding).toBe(false);
      m.autoplay=true;
      m["maybeAiTackle"]();
      expect(p.sliding).toBe(true);
      expect(p.slideDirZ).toBeLessThan(-.8);
    } finally {m.dispose();}
  });

  it.each([["home",true],["home",false],["away",true],["away",false]] as const)(
    "allows a pressured %s defender to clear a parry first time, flank blocked %s", async (side,blocked) => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.autoplay = true;
      match["clearOwner"]();
      const defender = match[side].players.find(p => p.slot.includes("CB"))!;
      const keeper = match[side].gk();
      const forward = match[side === "home" ? "away" : "home"].players.find(p => !p.isGK)!;
      const sign = defender.attackSign;
      const x = keeper.ownGoalX() + 6*sign;
      for (const p of match.allPlayers()) if (!p.isGK) p.x = 0;
      keeper.keeperReset = 1;
      Object.assign(defender,{x,z:4.4,kickTimer:0,ballControlLockout:0});
      Object.assign(match.ball,{x,y:.5,z:4,vx:6*sign,vy:1,vz:12,lastTouchSide:side,lastTouchId:keeper.id});
      expect(match["tryReboundClearance"]()).toBe(false);
      Object.assign(forward,{x,z:4.05});
      expect(match["tryReboundClearance"]()).toBe(false);
      forward.z = blocked ? 6 : 2;
      match["updatePossession"]();
      expect(match.ball.lastTouchId).toBe(defender.id);
      expect(match.ball.vx*sign).toBeGreaterThan(0);
      if (blocked) {
        expect(match.ball.vx*sign).toBeGreaterThan(16);
        expect(match.ball.vz).toBeGreaterThan(0);
        expect(match.ball.vz).toBeLessThan(10);
      } else expect(match.ball.vz).toBeGreaterThan(16);
      expect(match.ball.ownerId).toBeNull();
    } finally { match.dispose(); }
  });

  it.each([["home","strike"],["away","strike"],["home","clear"],["away","clear"]] as const)(
    "reacts to a blocked %s shot while the keeper is still set (%s)",async (side,action)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m["releaseDelivery"]();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const defence=m[side==="home"?"away":"home"];
      const p=m[side].players[9],shooter=m[side].players[8],blocker=defence.players[3];
      const dir=p.attackSign,goal=p.oppGoalX();
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(defence.gk(),{x:goal-dir,z:1,keeperReset:0});
      Object.assign(blocker,{x:goal-5*dir,z:.58,facing:-dir*Math.PI/2,vx:0,vz:0});
      Object.assign(m.ball,{prevX:blocker.x-.3*dir,x:blocker.x+.1*dir,prevZ:0,z:0,y:.3,prevY:.3,
        vx:24*dir,vz:0,ownerId:null,lastTouchId:shooter.id,lastTouchSide:side});
      m["startShot"](shooter);
      m["shotStartedAt"]=m.time-.32;
      m["handleInterceptions"]();
      expect(m.ball.lastTouchId).toBe(blocker.id);
      expect(m.ball.parriedBy).toBeNull();
      Object.assign(p,{x:goal-8*dir,z:0,vx:0,vz:0,facing:dir*Math.PI/2,
        attrs:{...p.attrs,finishing:94,control:95,reactions:95,attackingAwareness:92,composure:92}});
      Object.assign(m.ball,{x:p.x+.45*dir,z:0,y:.18,vx:-11*dir,vz:0,vy:0});
      m["looseAge"]=.24;
      m.time+=.24;
      if (action==="clear") {
        const cover=defence.players[4];
        Object.assign(cover,{x:m.ball.x,z:.3,facing:-dir*Math.PI/2});
        p.z=2;
        m["updatePossession"]();
        expect(m.ball.lastTouchId).toBe(cover.id);
        expect(m.ball.vx*dir).toBeLessThan(0);
        expect(m.ball.ownerId).toBeNull();
      } else {
        m["updatePossession"]();
        expect(m.ball.lastTouchId).toBe(p.id);
        expect(p.strikeSetup?.firstTime).toBe(true);
        expect(m.ball.vx*dir).toBeGreaterThan(0);
      }
      expect(m["liveRebound"]()).toBe(false);
    } finally { m.dispose(); }
  });

  it.each([["home",9],["away",9],["home",19],["away",19]] as const)(
    "redirects a square %s pass only at boot contact at %i m/s",async (side,speed)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m["releaseDelivery"]();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const p=m[side].players[9], passer=m[side].players[8], dir=p.attackSign;
      for (const q of m.allPlayers()) if (!q.isGK) q.x=0;
      Object.assign(p,{x:p.oppGoalX()-8*dir,z:0,vx:0,vz:0,facing:dir*Math.PI/2});
      if(speed>18) Object.assign(p,{attrs:{...p.attrs,control:80,finishing:96,composure:95}});
      Object.assign(m.ball,{x:p.x+.25*dir,z:1.35,y:.15,vx:0,vz:-speed,vy:0,
        ownerId:null,lastTouchId:passer.id,lastTouchSide:side});
      m.passTargetId=p.id;
      m["updatePossession"]();
      expect(m.possessing).toBeNull();
      expect(m.stats.shots).toBe(0);
      m.ball.z=.4;
      m["updatePossession"]();
      expect(m.stats.shots).toBe(1);
      expect(p.strikeSetup?.firstTime).toBe(true);
      expect(m.ball.vx*dir).toBeGreaterThan(0);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("hits a fast %s parry first time only after reading the rebound",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m["releaseDelivery"]();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const p=m[side].players[9],k=m[side==="home"?"away":"home"].gk();
      const s=p.attackSign;
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(p,{x:p.oppGoalX()-6*s,z:0,vx:0,vz:0,facing:s*Math.PI/2,
        attrs:{...p.attrs,finishing:94,control:95,reactions:95,attackingAwareness:92,composure:92}});
      Object.assign(k,{x:p.oppGoalX()-s,z:2,keeperReset:1,getUpTimer:.3,getUpDuration:.4});
      Object.assign(m.ball,{x:p.x+.45*s,z:0,y:.18,vx:-11*s,vz:0,vy:0,ownerId:null,
        lastTouchId:k.id,lastTouchSide:k.side,parriedBy:k.id});
      m["looseAge"]=.02;
      m["updatePossession"]();
      expect(m.stats.shots).toBe(0);
      m["looseAge"]=.22;
      m["updatePossession"]();
      expect(m.stats.shots).toBe(1);
      expect(m.ball.lastTouchId).toBe(p.id);
      expect(m.ball.parriedBy).toBeNull();
      expect(m.ball.vx*s).toBeGreaterThan(0);
      expect(m.ball.vz).toBeLessThan(0);
      expect(p.strikeSetup?.firstTime).toBe(true);
      expect(m.possessing).toBeNull();
    }finally{m.dispose();}
  });

  it("leaves manual rebounds to the user and respects the selected shooting side",async()=>{
    const m=await watchFixture();
    try{
      m.startPlay();
      m["clearOwner"]();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      const p=m.userTeam().players[9], s=p.attackSign;
      m.controlled=p;
      const k=(p.side==="home"?m.away:m.home).gk();
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(p,{x:p.oppGoalX()-7*s,z:0,facing:s*Math.PI/2,vx:0,vz:0});
      Object.assign(k,{x:p.oppGoalX()-s,z:2,keeperReset:1});
      Object.assign(m.ball,{x:p.x+.4*s,z:0,y:.13,vx:-11*s,vz:0,vy:0,ownerId:null,
        lastTouchId:k.id,lastTouchSide:k.side,parriedBy:k.id});
      m["looseAge"]=.25;
      const intent=new InputIntent();
      m["updatePossession"](intent);
      expect(m.stats.shots).toBe(0);
      Object.assign(intent,{shoot:true,shootHold:.4,independentAim:true,aimX:1,aimY:0});
      m["updatePossession"](intent);
      expect(m.stats.shots).toBe(1);
      expect(m.ball.vz).toBeGreaterThan(0);
    }finally{m.dispose();}
  });

  it("sells the shot to a square keeper in simulation and keeps the ball live",async()=>{
    const m=await watchFixture();
    try{
      m.startPlay();
      m["clearOwner"]();
      m.state=FootballState.AUTOPLAY;
      m.autoplay=true;
      const p=m.home.players.find(q=>q.position==="ST")!,k=m.away.gk(),s=p.attackSign;
      for(const q of m.allPlayers()) q.x=0;
      Object.assign(p,{x:p.oppGoalX()-9*s,z:0,vx:0,vz:0,facing:s*Math.PI/2,
        attrs:{...p.attrs,finishing:92,dribbling:90,composure:94,control:90}});
      Object.assign(k,{x:p.x+4*s,z:0,vx:0,vz:0});
      Object.assign(m.ball,{x:p.x+.45*s,z:0,y:.12,vx:0,vz:0,vy:0});
      m["takePossession"](p);
      p.firstTouchTimer=0;
      m.possessionTime=.45;
      m["thinkAttack"](p,.2);
      expect(p.skillMove?.kind).toBe("fakeShot");
      expect(m.stats.shots).toBe(0);
      expect(m.ball.ownerId).toBe(p.id);
    }finally{m.dispose();}
  });

  it.each(["home","away"] as const)("recovers a rolling rebound after the %s keeper touched it", async side => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      match["clearOwner"]();
      const defender = match[side].players.find(p => p.slot.includes("CB"))!;
      const sign = defender.attackSign;
      for (const p of match.allPlayers()) {
        if (!p.isGK) p.x = sign*15;
      }
      Object.assign(defender,{x:-31*sign,z:5,vx:0,vz:0,kickTimer:0});
      Object.assign(match.ball,{x:-33*sign,y:.12,z:0,vx:3*sign,vy:0,vz:0,
        lastTouchSide:side,lastTouchId:match[side].gk().id});
      const input = new InputIntent();
      for (let i=0; i<100 && !match.possessing; i++) match.update(1/60,input);
      expect(match.possessing?.id).toBe(defender.id);
    } finally { match.dispose(); }
  });

  it.each([-1,1])("needs a turn to reach a moving spill and cushions it on foot %i",async foot=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      m["releaseDelivery"]();
      for (const q of m.allPlayers()) q.x=20;
      const p=m.home.players[6];
      Object.assign(p,{x:0,z:0,facing:Math.PI,vx:0,vz:0});
      Object.assign(m.ball,{x:.25*foot,z:.9,y:.12,vx:0,vz:-3,vy:0,
        lastTouchId:m.away.players[4].id,lastTouchSide:"away"});
      m["looseAge"]=0;
      expect(m["contestForBall"]()?.id).toBeUndefined();
      p.facing=0;
      m["looseAge"]=.4;
      expect(m["contestForBall"]()?.id).toBe(p.id);
      m["updatePossession"]();
      expect(m.possessing?.id).toBe(p.id);
      expect(p.receiveStep?.foot).toBe(foot);
      expect(p.firstTouchTimer).toBeGreaterThan(0);
    } finally {m.dispose();}
  });

  it("keeps teammates eligible when a challenger loses a ground duel", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match["clearOwner"]();
      Object.assign(match.ball,{x:0,z:0,y:.12,vx:0,vy:0,vz:0});
      for (const p of match.allPlayers()) p.x = 20;
      const challengers = [match.home,match.away].map(team => team.players.find(p=>!p.isGK)!);
      for (const p of challengers) Object.assign(p,{x:.6*p.attackSign,z:0,kickTimer:0});
      const winner = match["contestForBall"]()!;
      const loser = challengers.find(p=>p!==winner)!;
      expect(loser.ballControlLockout).toBeGreaterThan(0);
      winner.x = 10;
      const cover = match[loser.side].players.find(p=>!p.isGK && p!==loser)!;
      Object.assign(cover,{x:1,z:0,kickTimer:0});
      expect(match["contestForBall"]()?.id).toBe(cover.id);
    } finally { match.dispose(); }
  });

  it("lets the away user open the second half before returning to the selected player",async()=>{
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"manual");
    const preferredPlayerId = db.getLineup(fixture.awayLineupId,fixture.awayTeamId).starters[1].playerId;
    const match = new Match(new THREE.Scene(),new MatchCamera(1),db,{
      fixture,preferredPlayerId,userSide:"away",teamControl:false,autoplay:false,gameplayMode:"REAL",graphicsPreset:"LOW",
    },new EventBus());
    try {
      match.startPlay();
      const input=new InputIntent();
      for(let i=0;i<180 && !match.stats.passes;i++) match.update(1/60,input);
      expect(match.stats.passes).toBe(1);
      match["beginSecondHalf"]();
      for(let i=0;i<120;i++) match.update(1/60,input);
      expect(match.state).toBe(FootballState.KICK_OFF);
      expect(match.controlled).toBe(match.possessing);
      expect(match.controlled.id).not.toBe(preferredPlayerId);
      input.pass=true;
      match.update(1/60,input);
      expect(match.stats.passes).toBe(2);
      expect(match.controlled.id).toBe(preferredPlayerId);
    } finally { match.dispose(); }
  });

  it("resumes an unattended simulator kickoff and accepts immediate takeover again",async()=>{
    const match=await watchFixture();
    try {
      match.startPlay();
      const move=Object.assign(new InputIntent(),{moveX:1,anyGameplay:true});
      const idle=new InputIntent();
      match.updateWatchControl(1/60,move);
      expect(match.controlled).toBe(match.possessing);
      for(let i=0;i<599;i++) {
        match.updateWatchControl(1/60,idle);
        match.update(1/60,idle);
      }
      expect(match.stats.passes).toBe(0);
      match.updateWatchControl(1/60,idle);
      match.update(1/60,idle);
      expect(match.autoplay).toBe(true);
      expect(match.stats.passes).toBe(1);
      match.updateWatchControl(1/60,move);
      expect(match.autoplay).toBe(false);
      expect(match.controlled.id).toBe(match.passTargetId);
    } finally { match.dispose(); }
  });

  it("keeps manual defensive selection until Swap, then restores assisted defending",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      m["clearOwner"]();
      const [far,near]=m.home.players.filter(p=>!p.isGK);
      Object.assign(far,{x:-35,z:20});
      m.ball.reset(-12,28);
      Object.assign(near,{x:-15,z:28});
      m.controlled=far;
      m.manualSwap=true;
      m["followTeamControl"]();
      expect(m.controlled).toBe(far);
      const input=Object.assign(new InputIntent(),{switchPlayer:true});
      m.update(1/60,input);
      expect(m.controlled.id).toBe(near.id);
      m.controlled=far;
      m.manualSwap=false;
      m["followTeamControl"]();
      expect(m.controlled.id).toBe(near.id);
    } finally {m.dispose();}
  });

  it("reaches with alternating boots on dribble impulses and leans into cuts",async()=>{
    const m = await watchFixture();
    try {
      const p = m.home.players[5], rig = p.mesh!.userData.rig;
      Object.assign(p,{x:0,z:0,vx:0,vz:7,facing:0,prevFacing:0,sprinting:true,hasBall:true});
      for (const boot of ["right","left"]) {
        p.touchTimer = 0;
        m.ball.reset(0,.7);
        m.ball.vz = 7;
        expect(stepDribble(m.ball,p,{pressure:0,dt:1/60,rng:()=>.5})).toBe("keep");
        expect(p.touchAge).toBe(0);
        const ball = [m.ball.x,m.ball.z,m.ball.vz];
        updatePlayerAnimation(p,1/60,0);
        const hip=rig[boot+"Leg"].rotation.x;
        const knee=rig[boot+"Calf"].rotation.x;
        expect(-.43*Math.sin(hip)-.38*Math.sin(hip+knee)).toBeGreaterThan(.36);
        expect([m.ball.x,m.ball.z,m.ball.vz]).toEqual(ball);
      }
      p.prevFacing = -.1;
      updatePlayerAnimation(p,1/60,1/60);
      expect(p.turnLean).toBeLessThan(0);
    } finally { m.dispose(); }
  });

  it("shows for a pass without breaking stride and lowers the arm when marked",async()=>{
    const m=await watchFixture();
    try {
      const carrier=m.home.players[3], runner=m.home.players[6], marker=m.away.players[4];
      Object.assign(carrier,{x:6,z:0,hasBall:true});
      m.ball.reset(6,0);
      Object.assign(runner,{x:15,z:5,vx:5,vz:0,hasBall:false});
      runner.supportRun={carrierId:carrier.id,kind:"beyond",x:23,z:7,remaining:1.45};
      const rig=runner.mesh!.userData.rig;
      const tick=(i:number)=>{
        updateAttention(runner,m.ball,carrier,[marker],false,i/60,1/60);
        updatePlayerAnimation(runner,1/60,i/60);
      };
      marker.x=30;
      const phase=runner.stridePhase;
      for(let i=0;i<18;i++) tick(i);
      expect(runner.stridePhase).not.toBe(phase);
      expect(rig.rightArm.rotation.z).toBeGreaterThan(1);
      marker.x=runner.x+1;
      marker.z=runner.z;
      for(let i=18;i<50;i++) tick(i);
      expect(Math.abs(runner.signal)).toBeLessThan(.04);
      expect(Math.abs(rig.rightArm.rotation.z)).toBeLessThan(.8);
    } finally {m.dispose();}
  });

  it("hands back watched play after ten idle seconds and allows another intervention", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      const move = Object.assign(new InputIntent(), {moveX:1, anyGameplay:true});
      const idle = Object.assign(new InputIntent(), {zoomIn:true});
      for (const fps of [30,60,120]) {
        match.updateWatchControl(1/fps,move);
        expect(match.state).toBe(FootballState.PLAYING);
        for (let i=0;i<10*fps-1;i++) match.updateWatchControl(1/fps,idle);
        match.updateWatchControl(1/fps,move);
        for (let i=0;i<10*fps-1;i++) match.updateWatchControl(1/fps,idle);
        expect(match.autoplay).toBe(false);
        match.updateWatchControl(1/fps,idle);
        expect(match.autoplay).toBe(true);
        expect(match.state).toBe(FootballState.AUTOPLAY);
      }
      match.state = FootballState.KICK_OFF;
      match.updateWatchControl(.01, move);
      match.updateWatchControl(10, idle);
      expect(match.state).toBe(FootballState.KICK_OFF);
      expect(match.autoplay).toBe(true);
    } finally { match.dispose(); }
  });

  it.each(["home","away"] as const)("returns J to the %s keeper's feet then kicks to halfway", async side => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      const keeper = match[side].gk();
      const cb = match[side].players.find(p=>p.slot.includes("CB"))!;
      const dir = keeper.attackSign;
      for (const p of match.allPlayers()) if (!p.isGK) p.x = 10*dir;
      Object.assign(keeper,{x:-49*dir,z:0});
      Object.assign(cb,{x:-34*dir,z:3,kickTimer:0});
      match.ball.reset(cb.x,cb.z);
      match["takePossession"](cb);
      cb.firstTouchTimer = 0;
      const j = Object.assign(new InputIntent(), {quickPass:-1 as const});
      match.update(1/60,j);
      expect(match.passTargetId).toBe(keeper.id);
      expect(match.passMeterFor(cb)).toBeGreaterThan(0);
      expect(match.passMeterFor(keeper)).toBe(0);
      const idle = new InputIntent();
      for (let i=0;i<180 && !match.possessing;i++) match.update(1/60,idle);
      expect(match.possessing?.id).toBe(keeper.id);
      expect(match.ball.y).toBeLessThan(.2);
      match.update(1/60,j);
      expect(match.ball.lastTouchId).toBe(keeper.id);
      expect(match.ball.vx*dir).toBeGreaterThan(10);
      expect(match.longPassLanding?.x).toBe(0);
      const path = motionCopy(match.ball);
      for (let i=0;i<240 && (path.vy>0 || path.y>.13);i++) {
        const falling = path.vy<0;
        stepBall(path,1/60);
        if (falling && path.vy>=0) break;
      }
      expect(Math.abs(path.x)).toBeLessThan(8);
    } finally { match.dispose(); }
  });

  it.each(["GOAL_KICK","CORNER"] as const)("skips only collection for %s", async type => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.ball.reset(HALF_LENGTH+1,12);
      const ballX = type === "CORNER" ? HALF_LENGTH-.4 : HALF_LENGTH-5.5;
      const ballZ = type === "CORNER" ? HALF_WIDTH-.4 : 6;
      m["beginRestart"]({type, takingSide:type === "CORNER" ? "home" : "away",ballX,ballZ});
      if (type === "GOAL_KICK") m.away.gk().getUpTimer = .8;
      expect(m.cameraToast).toContain("SPACE");
      const id = m["restartPrep"]!.takerId;
      m.update(1/60,Object.assign(new InputIntent(),{skipCollection:true}));
      expect(m.collectingEndBall).toBe(false);
      expect(m.possessing?.keeperGrounded).toBe(false);
      expect(m.ball).toMatchObject({ownerId:id,x:ballX,z:ballZ,vx:0,vz:0});
      expect(m.state).toBe(type);
      expect(m.autoplay).toBe(true);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("keeps the shape for a routine %s midfield free kick",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      const team=m[side].players.filter(p=>!p.isGK);
      for (const p of team) { p.x=10; p.z=4; }
      const nearest=team[0];
      nearest.x=-.91*nearest.attackSign;
      nearest.z=0;
      const distant=team[1];
      distant.x=25;
      distant.z=18;
      const opponent=m[side==="home"?"away":"home"].players.find(p=>!p.isGK)!;
      opponent.x=2;
      opponent.z=1;
      m.ball.reset(0,0);
      m["beginRestart"]({type:"FREE_KICK",takingSide:side,ballX:0,ballZ:0});
      expect(m["restartPrep"]?.takerId).toBe(nearest.id);
      const marks=m["restartMarks"]!;
      expect([...marks.values()].some(mark=>mark.wall)).toBe(false);
      expect(marks.get(distant.id)).toMatchObject({x:25,z:18});
      const retreat=marks.get(opponent.id)!;
      expect(Math.hypot(retreat.x,retreat.z)).toBeGreaterThanOrEqual(9.15);
      for(let i=0;i<60 && m.state===FootballState.FREE_KICK;i++) m.update(1/60,new InputIntent());
      expect(m.state).not.toBe(FootballState.FREE_KICK);
      expect(m.stats.shots).toBe(0);
    } finally { m.dispose(); }
  });

  it("lets a saved practice penalty breathe and resets even while the keeper holds it",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.setupSpotKick(HALF_LENGTH-11,0);
      const idle=new InputIntent(), p=m.possessing!, k=m.away.gk();
      m["executeRestart"](Object.assign(new InputIntent(),{shoot:true,shootHold:.5}));
      m.ball.reset(k.x,k.z);
      m["takePossession"](k,false,true);
      for(let i=0;i<60;i++) m.update(1/60,idle);
      expect(m.possessing===k).toBe(true);
      expect(p.shotReaction?.kind).toBe("penalty");
      for(let i=0;i<63;i++) m.update(1/60,idle);
      expect(m.state).toBe(FootballState.PENALTY);
      expect(m.possessing?.side).toBe("home");
      expect(p.shotReaction).toBeUndefined();
    } finally {m.dispose();}
  });

  it("retries the same free kick cleanly during a dive, then records first net contact",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      m.setupSpotKick(HALF_LENGTH-23,4);
      const taker=m.possessing!, k=m.away.gk();
      m["executeRestart"](Object.assign(new InputIntent(),{shoot:true,shootHold:.48}));
      startDive(k,1,.5);
      m.shootCharge=.4;
      m.repeatSpotKick();
      expect(m.ball.x).toBeCloseTo(HALF_LENGTH-23);
      expect(m.ball.z).toBeCloseTo(4);
      expect(m.possessing===taker).toBe(true);
      expect(m.shootCharge).toBe(0);
      expect(m["incomingShot"]).toBe(false);
      expect(taker.kickTimer).toBe(0);
      expect(k.keeperGrounded).toBe(false);
      m["clearOwner"]();
      Object.assign(m.ball,{x:HALF_LENGTH+.25,y:1,z:0,vx:28,vy:0,vz:0});
      m["checkRestarts"]();
      for(let i=0;i<12;i++) m["advanceGoalBall"](1/60);
      expect(m.practiceResult).toBe("Goal · Back net");
      m.repeatSpotKick();
      const hud=new MatchHUD(document.createElement("div"));
      hud["updateDom"](m,false,DEFAULT_SETTINGS);
      expect(hud.root.querySelector("[data-spot-kind]")?.textContent).toContain("23.3 m");
      expect(hud.root.querySelector("[data-spot-result]")?.textContent).toBe("Last · Goal · Back net");
      expect(hud.root.querySelectorAll(".spot-hud button")).toHaveLength(5);
      m.resetSpotKick();
      expect(m.ball.x).toBe(22);
      expect(m.ball.z).toBe(0);
    } finally {m.dispose();}
  });

  it("keeps the chosen practice taker after kick-off selection and a reset",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      const [chosen,other]=m.userTeam().players.filter(p=>!p.isGK);
      m.preferredPlayerId=chosen.id;
      m.controlled=other;
      m.setupSpotKick(HALF_LENGTH-24,3);
      expect(m.possessing===chosen).toBe(true);
      m.controlled=other;
      m.resetSpotKick();
      expect(m.controlled===chosen && m.possessing===chosen).toBe(true);
    } finally {m.dispose();}
  });

  it("holds a practice free kick in place until release and uses the live dead-ball strike",async()=>{
    const m=await watchFixture();
    try {
      m.autoplay=false;
      const x=HALF_LENGTH-22;
      m.setupSpotKick(x,0);
      m["restartElapsed"]=12;
      m.update(1/60,Object.assign(new InputIntent(),{moveZ:1}));
      expect(m.state).toBe(FootballState.FREE_KICK);
      expect(m.ball.x).toBeCloseTo(x);
      const aim={aimX:.8,aimY:.8,shootHold:.56};
      m.update(1/60,Object.assign(new InputIntent(),aim,{shootHeld:true}));
      expect(m["shotMarker"].visible).toBe(true);
      expect(m.stats.shots).toBe(0);
      m.update(1/60,Object.assign(new InputIntent(),aim,{shoot:true}));
      expect(m.state).toBe(FootballState.PLAYING);
      expect(m.stats.shots).toBe(1);
      expect(m["shotKind"]).toBe("setpiece");
      expect(m.ball.spinX).toBeLessThan(0);
      expect(m.ball.vx).toBeGreaterThan(15);
      const velocity=[m.ball.vx,m.ball.vy,m.ball.vz];
      for(let i=0;i<10;i++) m["applyAftertouchWindow"](Object.assign(new InputIntent(),aim),1/60);
      expect([m.ball.vx,m.ball.vy,m.ball.vz]).toEqual(velocity);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("waits for a close direct restart and shoots for %s",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      const dir=m[side].gk().attackSign;
      const x=dir*(HALF_LENGTH-21);
      m.ball.reset(x,2);
      m["beginRestart"]({type:"FREE_KICK",takingSide:side,ballX:x,ballZ:2});
      const idle=new InputIntent();
      for(let i=0;i<900 && m["restartPrep"];i++) m.update(1/60,idle);
      expect(m["restartPrep"]).toBeNull();
      for(let i=0;i<180;i++) m.update(1/60,idle);
      expect(m.state).toBe(FootballState.FREE_KICK);
      expect(m.stats.shots).toBe(0);
      for(let i=0;i<105 && m.state===FootballState.FREE_KICK;i++) m.update(1/60,idle);
      expect(m.stats.shots).toBe(1);
      expect(m.ball.vx*dir).toBeGreaterThan(10);
    } finally {m.dispose();}
  });

  it.each([true,false])("takes a quick free kick without snapping defenders into position, watch %s", async auto => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = auto;
      m.ball.reset(29,2);
      for (const p of m.home.players) if (!p.isGK) { p.x=28; p.z=2; }
      m["beginRestart"]({type:"FREE_KICK",takingSide:"home",ballX:29,ballZ:2});
      const wall = m.away.players.filter(p=>m["restartMarks"]?.get(p.id)?.wall);
      expect(wall.length).toBeGreaterThan(0);
      const defender = wall[0]!;
      const start = {x:defender.x,z:defender.z};
      const idle = new InputIntent();
      for(let i=0;i<100 && m["restartPrep"]?.phase!=="place";i++) m.update(1/60,idle);
      expect(m["restartPrep"]?.phase).toBe("place");
      expect(m.cameraToast).toContain("X TO SHOOT");
      m.update(1/60,Object.assign(new InputIntent(),{shoot:true,shootHold:.65}));
      expect(m.stats.shots).toBe(0);
      for(let i=0;i<40 && m["restartPrep"];i++) m.update(1/60,idle);
      expect(m.stats.shots).toBe(1);
      expect(m.autoplay).toBe(auto);
      expect(defender.distTo(start.x,start.z)).toBeGreaterThan(.2);
      expect(defender.distTo(start.x,start.z)).toBeLessThan(10);
    } finally { m.dispose(); }
  });

  it("collects a displaced ball and sets an indirect kick at the touchline",async()=>{
    const m = await watchFixture();
    try {
      m.startPlay();
      m.ball.reset(15,HALF_WIDTH-4);
      m["beginRestart"]({type:"FREE_KICK",takingSide:"away",ballX:15,ballZ:HALF_WIDTH,indirect:true});
      const idle = new InputIntent();
      for(let i=0;i<600 && m["restartPrep"];i++) m.update(1/30,idle);
      expect(m["restartPrep"]).toBeNull();
      expect(m.ball.z).toBeCloseTo(HALF_WIDTH);
      m.update(1/30,Object.assign(new InputIntent(),{shoot:true}));
      expect(m.stats.shots).toBe(0);
    } finally { m.dispose(); }
  });

  it.each([FootballState.HALF_TIME,FootballState.FULL_TIME])("walks towards the tunnel at %s", async state => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = state;
      match["halfTimeT"] = 5;
      const tunnel = match.stadium.group.getObjectByName("Players' tunnel")!.getWorldPosition(new THREE.Vector3());
      const distance = () => match.allPlayers().reduce((d,p)=>d+p.distTo(tunnel.x,tunnel.z),0);
      const before = distance();
      for(let i=0;i<120;i++) match.update(1/60,new InputIntent());
      expect(distance()).toBeLessThan(before-20);
      const speeds = match.allPlayers().map(p=>p.speed);
      expect(Math.max(...speeds)-Math.min(...speeds)).toBeGreaterThan(.6);
      const bends = match.allPlayers().map(p=>
        ((tunnel.x-p.x)*p.vz-(tunnel.z-p.z)*p.vx)/Math.max(1,p.distTo(tunnel.x,tunnel.z)));
      expect(Math.min(...bends)).toBeLessThan(-.2);
      expect(Math.max(...bends)).toBeGreaterThan(.2);
      expect(match.possessing).toBeNull();
      expect(match.state).toBe(state);
    } finally { match.dispose(); }
  });

  it("starts with the previewed strips and custom away shape after switching sides", async () => {
    const db = await GameDatabase.load(new SaveManager());
    const fixture = buildLabFixture(db,"classic_arsenal_2003_04","classic_chelsea_2004_05",180,"watch");
    const view = new CharacterSelect(document.createElement("div"));
    const home = db.getLineup(fixture.homeLineupId,fixture.homeTeamId);
    const away = db.getLineup(fixture.awayLineupId,fixture.awayTeamId);
    const config = (line: typeof home) => ({
      teamName:db.getTeam(line.teamId).name, team:db.getTeam(line.teamId),
      starters:db.getStartingSquad(line),formation:line.formation,starterSlots:line.starters.map(s=>s.slot),
    });
    view.setDualFormationSides({home:config(home),away:config(away)},"away",{userIsAwaySide:true});
    view.setFormation("4-4-2");
    view.nudgeSlot("LB",.04,.055);
    view.setKitChoice("away");
    view.toggleFormationSide();
    const models = view.kitModels();
    const edit = view.getEditedLineups().away!;
    applyTacticsToLineup(away,{formation:"4-4-2",selection:"USER",starters:edit.starters});
    const match = new Match(new THREE.Scene(),new MatchCamera(1),db,{
      fixture,preferredPlayerId:"",userSide:"away",autoplay:true,gameplayMode:"REAL",
      graphicsPreset:"LOW",awayKitChoice:view.kitChoice,
    },new EventBus());
    try {
      match.startPlay();
      expect(models[0].kit).toEqual(match.away.kit);
      expect(models[1].kit).toEqual(match.home.kit);
      const lb = match.away.players.find(p=>p.slot==="LB")!;
      const mark = getFormation("4-4-2").find(f=>f.id==="LB")!;
      expect(lb.id).toBe(edit.starters.find(row=>row.slot==="LB")!.playerId);
      expect(lb.anchorX).toBeCloseTo(-(mark.x+.04-.5)*HALF_LENGTH*2);
      expect(lb.anchorZ).toBeCloseTo(-(mark.z+.055)*HALF_WIDTH*2);
    } finally { match.dispose(); view.dispose(); }
  });

  it.each(["home","away"] as const)("carries %s board edits through pause, substitution and ends changing", async side => {
    const match = await watchFixture();
    const view = new CharacterSelect(document.createElement("div"));
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      const team = match[side];
      const original = match["db"].getLineup(team.lineup.id,team.record.id);
      const saved = JSON.stringify(original);
      const config = (t: typeof team) => ({
        teamName:t.record.name, team:t.record, formation:t.lineup.formation,
        starters:t.players.map(p=>t.roster.find(sp=>sp.player.id===p.id)!),
        starterSlots:t.players.map(p=>p.slot), roster:t.availableRoster(),pauseSubsRemaining:5,
      });
      match.enterPause();
      view.setContext("pause");
      view.setDualFormationSides({home:config(match.home),away:config(match.away)},side);
      expect(view.getEditedLineups(true)).toEqual({});
      view.setFormation("4-3-3");
      const reserve = team.bench.find(sp=>sp.player.primaryPosition!=="GK")!;
      view.placePlayerOnSlot(reserve.player.id,"RB");
      view.nudgeSlot("RB",.055,-.04);
      view.setPlayStyle("counter");
      view.toggleFormationSide();
      const edits = view.getEditedLineups(true);
      expect(Object.keys(edits)).toEqual([side]);
      const edit = edits[side]!;
      const positions = () => team.players.map(p=>[p.x,p.z,p.vx,p.vz,p.facing]);
      const before = positions();
      const result = match.applyTacticalEdit(edit,side);
      expect(result.rejection).toBeUndefined();
      expect(result.subsQueued).toBe(1);
      expect(team.lineup.playStyle).toBe("counter");
      expect(positions()).toEqual(before);
      expect(match.plannedStarters(side).find(s=>s.slot==="RB")?.playerId).toBe(reserve.player.id);
      expect(match.applyTacticalEdit(edit,side).subsQueued).toBe(1);
      match.leavePause();
      expect(team.players.some(p=>p.id===reserve.player.id)).toBe(false);
      match.state = FootballState.THROW_IN;
      match.tryFlushPendingSubs();
      const rb = team.players.find(p=>p.id===reserve.player.id)!;
      expect(rb.slot).toBe("RB");
      const base = getFormation("4-3-3").find(f=>f.id==="RB")!;
      const sign = side==="home" ? 1 : -1;
      expect(rb.anchorX).toBeCloseTo(sign*(base.x+.055-.5)*HALF_LENGTH*2);
      expect(rb.anchorZ).toBeCloseTo(sign*(base.z-.04)*HALF_WIDTH*2);
      const startX = rb.anchorX, startZ = rb.anchorZ;
      team.flipEnds();
      team.resetKickoff(false);
      expect(rb.anchorX).toBeCloseTo(-startX);
      expect(rb.anchorZ).toBeCloseTo(-startZ);
      expect(JSON.stringify(original)).toBe(saved);
    } finally { view.dispose(); match.dispose(); }
  });

  it("keeps unpositioned models out of the opening shot", async () => {
    const match = await watchFixture();
    try {
      expect(match["sceneRoot"].visible).toBe(false);
      match.startPlay();
      match.poseFrame(.5);
      expect(match["sceneRoot"].visible).toBe(true);
      const positions = match.allPlayers().map(p=>[p.mesh!.position.x,p.mesh!.position.z].join(","));
      expect(new Set(positions).size).toBe(22);
      expect(match["shadows"].mesh.count).toBeGreaterThan(22);
    } finally { match.dispose(); }
  });

  it.each([[1,1,60,0],[1,-1,30,0],[-1,1,30,0],[-1,-1,60,0],[-1,1,30,5]])(
    "approaches corner %i/%i continuously at %i Hz (exit frame %i)", async (end,flank,hz,exitFrame) => {
      const match = await watchFixture();
      try {
        match.startPlay();
        match["clearOwner"]();
        Object.assign(match.ball,{x:end*(HALF_LENGTH+.25),z:flank*10,y:.8,vx:end*18,vz:0,
          lastTouchSide:end>0?"away":"home"});
        match["checkRestarts"]();
        const prep = match["restartPrep"]!;
        expect(prep.kind).toBe("corner");
        const taker = match.allPlayers().find(p=>p.id===prep.takerId)!;
        const input = new InputIntent();
        const tick = () => match.update(1/hz,input);
        let steps = 0;
        for (let i=0;i<25*hz && match["restartPrep"];i++) {
          const {x,z} = taker;
          const carrying = prep.phase==="carry";
          tick();
          if (!carrying) continue;
          steps++;
          expect(taker.distTo(x,z)).toBeLessThanOrEqual(4.81/hz);
          expect((taker.z-z)*flank).toBeGreaterThanOrEqual(-1e-6);
        }
        expect(steps).toBeGreaterThan(2);
        expect(match["restartPrep"]).toBeNull();
        expect(taker.z*flank).toBeGreaterThan(HALF_WIDTH);
        match["executeRestart"](input);
        for(let i=0;i<Math.ceil(hz*.42);i++) {
          if (exitFrame && i===exitFrame) {
            Object.assign(match.ball,{x:end*(HALF_LENGTH-3),z:flank*(HALF_WIDTH+1),lastTouchSide:taker.side});
            match["checkRestarts"]();
            expect(match.state).toBe(FootballState.THROW_IN);
          }
          const {x,z} = taker;
          tick();
          expect(taker.distTo(x,z)).toBeLessThan(5/hz);
        }
        expect(taker.z*flank).toBeLessThan(HALF_WIDTH);
      } finally { match.dispose(); }
    });

  it.each([.65,16])("collects a low %i m/s exit without a crowd throw",async speed => {
    const match=await watchFixture();
    try {
      match.startPlay();
      match["clearOwner"]();
      Object.assign(match.ball,{x:HALF_LENGTH+.16,y:.11,z:11,vx:speed,vy:0,vz:0,lastTouchSide:"away"});
      match["checkRestarts"]();
      const prep=match["restartPrep"]!;
      expect(prep.kind).toBe("corner");
      let rebound=false;
      const idle=new InputIntent();
      for(let i=0;i<1500 && match["restartPrep"];i++) {
        match.update(1/60,idle);
        expect(prep.retrieval).toBeUndefined();
        if(prep.phase==="return") {
          expect(match.ball.y).toBeLessThan(.15);
          if(match.ball.vx<0) rebound=true;
        }
      }
      expect(rebound).toBe(speed>1);
      expect(match["restartPrep"]).toBeNull();
      expect(match.state).toBe(FootballState.CORNER);
    } finally {match.dispose();}
  });

  it.each(["home","away"] as const)("keeps Space and the camera on a watched %s goal kick through release",async side=>{
    const m=await watchFixture(), keys=new InputManager();
    try {
      m.startPlay();
      m["clearOwner"]();
      const k=m[side].gk(), sign=k.attackSign;
      const ballX=k.ownGoalX()+5.5*sign, ballZ=6;
      m.ball.reset(k.ownGoalX()-sign,12);
      m["beginRestart"]({type:"GOAL_KICK",takingSide:side,ballX,ballZ});
      m.camera.trackMode="PLAYER";
      m.camera.viewMode="CLOSE";
      m.controlled=m.home.players[8];
      m.controlled.x=0;
      const tick=()=>{
        const input=keys.update(1/60,undefined,m.canSkipCollection);
        m.updateWatchControl(1/60,input);
        m.update(1/60,input);
        expect(m.autoplay).toBe(true);
        m.camera.camera.updateMatrixWorld(true);
        const screen=new THREE.Vector3(m.ball.x,m.ball.y,m.ball.z).project(m.camera.camera);
        expect(Math.abs(screen.x)).toBeLessThan(.85);
        expect(Math.abs(screen.y)).toBeLessThan(.85);
      };
      const space=(down:boolean)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code:"Space"}));
      space(true);
      tick();
      expect(m.collectingEndBall).toBe(false);
      expect(m.possessing).toBe(k);
      space(false);
      for(let i=0;i<12;i++) tick();
      expect(m.state).toBe(FootballState.GOAL_KICK);
      space(true);
      tick();
      expect(m.state).toBe(FootballState.AUTOPLAY);
      for(let i=0;i<9;i++) tick();
      space(false);
      tick();
      space(true);
      m.updateWatchControl(1/60,keys.update(1/60,undefined,m.canSkipCollection));
      expect(m.autoplay).toBe(false);
    } finally { keys.dispose(); m.dispose(); }
  });

  it.each([["home",60],["away",30]] as const)("moves both legs while the %s keeper carries a goal kick at %i Hz",async(side,hz)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const k=m[side].gk(), dir=k.attackSign, rig=k.mesh!.userData.rig;
      Object.assign(m.ball,{x:k.ownGoalX()-.3*dir,z:14,y:.12,vx:-dir*3,vz:0,
        lastTouchSide:side==="home"?"away":"home"});
      m["checkRestarts"]();
      expect(m["restartPrep"]?.kind).toBe("goal_kick");
      const input=new InputIntent(), swings:number[]=[];
      for(let i=0;i<25*hz && m["restartPrep"];i++){
        const carrying=m["restartPrep"]?.phase==="carry";
        const {x,z}=k;
        m.update(1/hz,input);
        if(!carrying) continue;
        expect(k.distTo(x,z)).toBeLessThanOrEqual(3.61/hz);
        if(k.speed>1 && m["restartPrep"]?.phase==="carry"){
          swings.push(rig.leftLeg.rotation.x-rig.rightLeg.rotation.x);
          expect(m.ball.ownerId).toBe(k.id);
          expect(m.ball.y).toBeGreaterThan(.8);
        }
      }
      expect(Math.max(...swings)).toBeGreaterThan(.15);
      expect(Math.min(...swings)).toBeLessThan(-.15);
      expect(m["restartPrep"]).toBeNull();
    } finally {m.dispose();}
  });

  it.each([-1,1])("waits for the crowd to catch and return the ball at end %i", async sign => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match["clearOwner"]();
      const ball = match.ball;
      Object.assign(ball,{x:sign*(HALF_LENGTH+.25),z:sign*10,y:2.15,vy:2,vx:sign*18,vz:0,lastTouchSide:"away"});
      match["checkRestarts"]();
      const prep = match["restartPrep"]!;
      expect(prep.kind).toBe(sign>0?"corner":"goal_kick");
      const input = new InputIntent();
      const tick = () => match.update(1/60,input);
      tick();
      expect(sign*ball.x).toBeGreaterThan(HALF_LENGTH+.25);
      for(let i=0;i<180 && !prep.retrieval;i++) tick();
      const plan = prep.retrieval!;
      expect(plan).toBeDefined();
      for(let i=0;i<180 && prep.t<plan.arrival+.35;i++) tick();
      expect(ball.x).toBeCloseTo(plan.source.x);
      expect(ball.z).toBeCloseTo(plan.source.z);
      for(let i=0;i<90 && prep.t<plan.release+.25;i++) tick();
      expect(sign*ball.x).toBeLessThan(sign*plan.source.x);
      for(let i=0;i<1200 && match["restartPrep"];i++) tick();
      expect(!!match["restartPrep"]).toBe(false);
    } finally { match.dispose(); }
  });

  it.each(["elland_road", "wembley", "san_siro", "plough_lane", "bickland_park", "home_park"])(
    "mounts stand names clear of the roof and hides them with it at %s", async venue => {
      const match = await watchFixture(venue);
      try {
        const stadium = match.stadium;
        const signs = stadium["signs"];
        expect(signs.length).toBeGreaterThanOrEqual(3);
        if (venue === "elland_road") {
          expect(signs.map(s => s.name)).toEqual(expect.arrayContaining(["ELLAND ROAD", "DON REVIE STAND", "SOUTH STAND"]));
        }
        for (const open of [false, true, false]) {
          stadium.syncRoofVisibility(new THREE.Vector3(0, 50, 0), true, open);
          for (const sign of signs) {
            const roof = sign.parent as THREE.Mesh<THREE.BoxGeometry>;
            expect(roof.name).toBe("standRoof");
            expect(roof.visible).toBe(!open);
            expect(sign.position.z).toBeLessThan(-roof.geometry.parameters.depth / 2);
          }
        }
      } finally { match.dispose(); }
    });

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
      expect(south.every(s => s.mesh.visible)).toBe(true);
      const nearPlane = stadium["sightlines"].get("south")!;
      expect(nearPlane.distanceToPoint(new THREE.Vector3(0,2,44))).toBeGreaterThan(0);
      expect(nearPlane.distanceToPoint(new THREE.Vector3(0,14,44))).toBeLessThan(0);
      expect(sign.parent!.visible).toBe(true);
      stadium.syncRoofVisibility(new THREE.Vector3(0, 13, -60));
      expect(south.every(s => s.mesh.visible)).toBe(true);
      expect(sign.parent!.getObjectByName("standRoof")!.visible).toBe(true);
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

  it.each([["home",60,true],["away",30,true],["home",30,false],["away",60,false]] as const)(
    "reads the full-back in %s wing play at %i Hz (outside %s)",async(side,hz,outside)=>withSeededMathRandom(42,async()=>{
    // Mesh UUIDs consume random values. Keep fixture setup independent of the wing duel.
    const m=await withSeededMathRandom(10042,()=>watchFixture());
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m.autoplay=true;
      m["clearOwner"]();
      const wing=m[side].players.find(p=>["LW","RW","RM","LM","RAM","LAM"].includes(p.slot))!;
      const st=m[side].players.find(p=>p.slot.includes("ST"))!;
      const dir=wing.attackSign;
      const [back,cover]=m.allPlayers().filter(p=>p.side!==side && !p.isGK);
      for(const p of m.allPlayers()) if(!p.isGK) Object.assign(p,{x:-15*dir,z:-20,vx:0,vz:0});
      Object.assign(wing,{x:31*dir,z:21*dir,facing:dir*Math.PI/2,preferredFoot:outside?"R":"L",
        attrs:{...wing.attrs,dribbling:93,agility:95,control:96,acceleration:94,crossing:92}});
      Object.assign(st,{x:41*dir,z:0});
      Object.assign(cover,{x:46*dir,z:-12*dir});
      Object.assign(back,{x:34*dir,z:(outside?19.5:22.5)*dir,vz:(outside?-3:3)*dir,facing:-dir*Math.PI/2});
      m.ball.reset(wing.x+.4*dir,wing.z);
      m["takePossession"](wing);
      wing.firstTouchTimer=0;
      m.possessionTime=.9;
      m["thinkAttack"](wing,.35);
      expect(wing.wingMove?.outside).toBe(outside);
      if (!outside) {
        expect(wing.skillMove?.kind).toBe("cut");
        for(let i=0;i<hz*.65;i++) m.update(1/hz,new InputIntent());
        expect(wing.z*dir).toBeLessThan(20.5);
        expect(wing.hasBall).toBe(true);
        expect(m.ball.z*dir).toBeLessThan(21);
        return;
      }
      expect(wing.skillMove?.kind).toBe("stepover");

      for(let i=0;i<hz*1.5 && wing.hasBall;i++) m.update(1/hz,new InputIntent());
      expect(wing.z*dir).toBeGreaterThan(21.25);
      expect(m.longPassLanding?.cross).toBe(true);
      expect(m.passTargetId).toBe(st.id);
      expect(wing.wingMove).toBeUndefined();
    } finally {m.dispose();}
  }));

  it.each(["home","away"] as const)("shoots through the exposed side of goal for %s before carrying again",async side=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m.autoplay=true;
      m["clearOwner"]();
      const p=m[side].players.find(q=>q.slot.includes("ST"))!;
      const dir=p.attackSign, goal=p.oppGoalX();
      const opp=m[side==="home"?"away":"home"];
      for(const q of m.allPlayers()) Object.assign(q,{x:0,z:22,vx:0,vz:0});
      Object.assign(p,{x:goal-15*dir,z:0,facing:dir*Math.PI/2});
      Object.assign(opp.gk(),{x:goal-dir,z:1.9});
      Object.assign(opp.players.find(q=>!q.isGK)!,{x:goal-6*dir,z:.1});
      m.ball.reset(p.x+.4*dir,p.z);
      m["takePossession"](p);
      p.firstTouchTimer=0;
      m.possessionTime=.65;
      m["thinkAttack"](p,.4);
      expect(m.stats.shots).toBe(1);
      expect(m.ball.vz).toBeLessThan(0);
      expect(m.ball.vx*dir).toBeGreaterThan(0);
    } finally {m.dispose();}
  }));

  it.each([["home",30],["away",60]] as const)("releases an onside %s run before the high line steps up at %i Hz",async(side,hz)=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const runner=m[side].players.find(q=>q.slot.includes("ST"))!;
      const mid=m[side].players.find(q=>!q.isGK && q!==runner)!;
      const rivals=m[side==="home"?"away":"home"];
      const back=rivals.players.find(q=>q.slot.includes("CB"))!;
      const dir=mid.attackSign;
      for(const q of m.allPlayers()) Object.assign(q,{x:0,z:25,vx:0,vz:0});
      Object.assign(rivals.gk(),{x:50*dir,z:0});
      Object.assign(back,{x:21*dir,z:6,vx:-3*dir});
      Object.assign(mid,{x:8*dir,z:0,facing:dir*Math.PI/2});
      Object.assign(mid.attrs,{vision:91,passing:90});
      Object.assign(runner,{x:20*dir,z:0,vx:5*dir,facing:dir*Math.PI/2});
      m.ball.reset(mid.x+.4*dir,0);
      m["takePossession"](mid);
      mid.firstTouchTimer=0;
      m.possessionTime=.26;
      runner.supportRun={kind:"channel",carrierId:mid.id,x:25*dir,z:-4,remaining:1.4,delay:0};
      m["thinkAttack"](mid,1/hz);
      expect(m["throughRunner"]).toBe(runner);
      expect(m["offsidePassIds"].has(runner.id)).toBe(false);
      expect(m.ball.vx*dir).toBeGreaterThan(5);
      expect(m.ball.vz).toBeLessThan(0);
      for(let i=0;i<hz*2 && !m.possessing;i++) m.update(1/hz,new InputIntent());
      expect(m.possessing?.id).toBe(runner.id);
      expect(runner.x*dir).toBeGreaterThan(21);
    } finally {m.dispose();}
  }));

  it.each(["home","away"] as const)("keeps a %s breakaway despite a central passing option, then finishes", async side => withSeededMathRandom(42, async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = true;
      m.state = FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p = m[side].players.find(q => q.slot.includes("ST"))!;
      const runner = m[side].players.find(q => q !== p && !q.isGK)!;
      const k = m[side === "home" ? "away" : "home"].gk();
      const dir = p.attackSign, goal = p.oppGoalX();
      for (const q of m.allPlayers()) Object.assign(q, {x:0,z:23,vx:0,vz:0});
      Object.assign(p, {x:goal-16*dir,z:8,facing:Math.atan2(16*dir,-8)});
      Object.assign(runner, {x:p.x,z:0});
      Object.assign(k, {x:goal-dir,z:.5});
      m.ball.reset(p.x+.4*dir,p.z);
      m["takePossession"](p);
      p.firstTouchTimer = 0;
      m.possessionTime = 1;
      m["thinkAttack"](p,.4);
      expect(m.lastDecision?.action).toBe("RUN");
      expect((p.runTargetX-p.x)*dir).toBeGreaterThan(3);
      expect(p.runTargetZ).toBeLessThan(p.z);
      const start = p.x;
      for (let i=0; i<180 && p.hasBall && !m.stats.shots; i++) m.update(1/60,new InputIntent());
      expect((p.x-start)*dir).toBeGreaterThan(1);
      expect(m.stats.shortPasses).toBe(0);
      expect(m.stats.shots).toBe(1);
    } finally { m.dispose(); }
  }));

  it.each(["home","away"] as const)("chooses a %s tap-in across a near-post keeper, never the deep return",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p=m[side].players.find(q=>q.slot.includes("ST"))!;
      const [runner,deep]=m[side].players.filter(q=>q!==p && !q.isGK);
      const k=m[side==="home"?"away":"home"].gk();
      const dir=p.attackSign, goal=p.oppGoalX();
      for(const q of m.allPlayers()) Object.assign(q,{x:0,z:22,vx:0,vz:0});
      Object.assign(p,{x:goal-9*dir,z:6,facing:Math.PI,firstTouchTimer:0});
      Object.assign(runner,{x:p.x,z:-4});
      Object.assign(deep,{x:p.x-13*dir,z:0});
      Object.assign(k,{x:goal-2.4*dir,z:2.5});
      m.ball.reset(p.x+.4*dir,p.z);
      m.possessing=p;
      m.possessionTime=1;
      m["thinkAttack"](p,.4);
      expect(m.passTargetId).toBe(runner.id);
      expect(m.stats.shortPasses).toBe(1);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("compares the %s carrier's open shot with a moving square receiver",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const p=m[side].players.find(q=>q.slot.includes("ST"))!;
      const runner=m[side].players.find(q=>q!==p && !q.isGK)!;
      const defence=m[side==="home"?"away":"home"];
      const dir=p.attackSign;
      const goal=p.oppGoalX();
      for(const q of m.allPlayers()) Object.assign(q,{x:0,z:22,vx:0,vz:0});
      const back=defence.players.find(q=>!q.isGK)!;
      back.x=goal-2*dir;
      Object.assign(runner,{x:goal-11*dir,z:-4,vx:4*dir,desiredX:goal-7*dir,desiredZ:-4});
      const attack=(z:number,keeperZ:number)=>{
        m["clearOwner"]();
        Object.assign(p,{x:goal-10*dir,z,facing:dir*Math.PI/2,firstTouchTimer:0,kickTimer:0});
        Object.assign(defence.gk(),{x:p.x+3*dir,z:keeperZ});
        m.ball.reset(p.x+.3*dir,p.z);
        m.possessing=p;
        m.possessionTime=1;
        m["thinkAttack"](p,.4);
      };
      attack(0,5);
      expect(m.stats.shots).toBe(1);
      expect(m.stats.shortPasses).toBe(0);
      m["incomingShot"]=false;
      attack(3,2);
      expect(m.passTargetId).toBe(runner.id);
      expect(m.stats.shortPasses).toBe(1);
    } finally {m.dispose();}
  });

  it.each([["home",1,60],["away",-1,30]] as const)(
    "releases early for the moving %s trailer on flank %i at %i Hz",async(side,flank,hz)=>withSeededMathRandom(37,async()=>{
      const m=await watchFixture();
      try {
        m.startPlay();
        m.autoplay=true;
        m.state=FootballState.AUTOPLAY;
        m["clearOwner"]();
        m["releaseDelivery"]();
        const wing=m[side].players[7], mid=m[side].players[6], dir=wing.attackSign;
        Object.assign(m[side==="home"?"away":"home"].gk(),{x:49*dir,z:8*flank});
        for(const p of m.allPlayers()) if(!p.isGK) Object.assign(p,{x:0,z:0,vx:0,vz:0});
        Object.assign(wing,{x:45*dir,z:12*flank,facing:Math.atan2(-4*dir,-12*flank),
          attrs:{...wing.attrs,vision:94,passing:94,composure:90}});
        Object.assign(mid,{x:38*dir,z:0,vx:6*dir,facing:Math.atan2(7*dir,12*flank),desiredX:42*dir,desiredZ:0});
        m.ball.reset(wing.x,wing.z);
        m["takePossession"](wing);
        wing.firstTouchTimer=0;
        m.possessionTime=.14;
        m["thinkAttack"](wing,1/hz);
        expect(m.passTargetId).toBe(mid.id);
        expect(m.longPassLanding!.x*dir).toBeGreaterThan(38);
        expect(m.longPassLanding!.x*dir).toBeLessThan(43);
        for(let i=0;i<hz*1.5 && !m.stats.shots && !m.possessing;i++) m.update(1/hz,new InputIntent());
        expect(m.stats.completedPasses).toBe(1);
        expect(m.ball.lastTouchId).toBe(mid.id);
        expect(mid.x*dir).toBeGreaterThan(38);
      } finally { m.dispose(); }
    }));

  it("squares a breakaway for a tap-in once the keeper commits", async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.AUTOPLAY;
      m["clearOwner"]();
      const p = m.home.players.find(q => q.slot.includes("ST"))!;
      const runner = m.home.players.find(q => q !== p && !q.isGK)!;
      const dir = p.attackSign, goal = p.oppGoalX();
      for (const q of m.allPlayers()) Object.assign(q,{x:0,z:23,vx:0,vz:0});
      Object.assign(p,{x:goal-9*dir,z:4,facing:Math.PI,firstTouchTimer:0});
      Object.assign(runner,{x:p.x,z:-4});
      Object.assign(m.away.gk(),{x:p.x+3*dir,z:2.7});
      m.ball.reset(p.x+.4*dir,p.z);
      m.possessing = p;
      m.possessionTime = 1;
      m["thinkAttack"](p,.4);
      expect(m.stats.shortPasses).toBe(1);
      expect(m.passTargetId).toBe(runner.id);
    } finally { m.dispose(); }
  });

  it.each([["home",1,60],["away",-1,30]] as const)(
    "redirects a low cutback from the %s byline at %i flank and %i Hz",async(side,flank,hz)=>withSeededMathRandom(37,async()=>{
      const m=await watchFixture();
      try {
        m.startPlay();
        m.autoplay=true;
        m.state=FootballState.AUTOPLAY;
        m["clearOwner"]();
        m["releaseDelivery"]();
        const wing=m[side].players[7], nine=m[side].players[9], dir=nine.attackSign;
        for(const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,z:0,vx:0,vz:0});
        Object.assign(wing,{x:47*dir,z:11*flank,facing:Math.atan2(-4*dir,-11*flank),
          attrs:{...wing.attrs,vision:94,crossing:92,passing:94,composure:90}});
        Object.assign(nine,{x:43*dir,z:0,facing:dir*Math.PI/2,desiredX:43*dir,desiredZ:0});
        m.ball.reset(wing.x,wing.z);
        m["takePossession"](wing);
        wing.firstTouchTimer=0;
        m.possessionTime=.85;
        m["thinkAttack"](wing,.4);
        expect(m.passTargetId).toBe(nine.id);
        expect(m.longPassLanding?.fromZ).toBe(wing.z);
        expect(m.longPassLanding?.cross).toBeFalsy();
        const strike=m["executeShot"].bind(m);
        let power=Infinity;
        m["executeShot"]=(...args)=>{
          power=args[1].shootHold/SHOT_PEAK;
          return strike(...args);
        };
        for(let i=0;i<hz*1.5 && !m.stats.shots && !m.possessing;i++) m.update(1/hz,new InputIntent());
        expect(m.stats.shots).toBe(1);
        expect(m.ball.lastTouchId).toBe(nine.id);
        expect(m.ball.vx*dir).toBeGreaterThan(0);
        expect(m.stats.completedPasses).toBe(1);
        expect(m.passTargetId).toBeNull();
        expect(m["assistCandidate"]).toBe(wing.id);
        expect(power).toBeGreaterThan(0);
        expect(power).toBeLessThanOrEqual(SHOT_LIMIT);
      } finally { m.dispose(); }
    }));

  it("varies the actual flight and boot action over 100 repeated open-play crosses",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const [wing,runner]=m.home.players.filter(q=>!q.isGK);
      const dir=wing.attackSign;
      for(const q of m.allPlayers()) Object.assign(q,{x:0,z:22,vx:0,vz:0});
      Object.assign(wing,{x:40*dir,z:18*dir,facing:dir>0 ? Math.PI : 0,preferredFoot:"R",
        attrs:{...wing.attrs,crossing:88,composure:84,control:85}});
      Object.assign(runner,{x:42*dir,z:3*dir,desiredX:47*dir,desiredZ:3*dir,vx:4*dir});
      const heights={driven:[] as number[],whipped:[] as number[],clipped:[] as number[],floated:[] as number[]};
      await withSeededMathRandom(37,()=>{
        for(let i=0;i<100;i++) {
          m["clearOwner"]();
          m["releaseDelivery"]();
          m["ballActor"].beginFrame();
          m.ball.reset(wing.x,wing.z-.38*dir);
          Object.assign(wing,{firstTouchTimer:0,kickTimer:0,ballControlLockout:0});
          m["executePass"](wing,runner,new InputIntent(),"cross",{x:0,z:-dir});
          const style=wing.strikeSetup!.crossStyle!;
          expect(m["incomingAerial"]).toBe(style!=="driven");
          expect(m.passTargetId).toBe(runner.id);
          const flight=motionCopy(m.ball);
          let peak=0;
          for(let j=0;j<140 && flight.y>.11;j++) {
            stepBall(flight,1/60);
            peak=Math.max(peak,flight.y);
          }
          heights[style].push(peak);
        }
      });
      const mean=(samples:number[])=>samples.reduce((a,b)=>a+b,0)/samples.length;
      console.log("Repeated cross sample",Object.entries(heights).map(([style,h])=>[style,h.length,mean(h).toFixed(2)]));
      expect(m.stats.crosses).toBe(100);
      expect(mean(heights.driven)).toBeLessThan(.55);
      expect(mean(heights.whipped)).toBeGreaterThan(1);
      expect(mean(heights.whipped)).toBeLessThan(mean(heights.clipped));
      expect(mean(heights.clipped)).toBeLessThan(mean(heights.floated));
    } finally {m.dispose();}
  });

  it.each(["square","cross"])("finds the spare attacker with a %s ball",async kind=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const st=m.home.players.find(p=>p.position==="ST" || p.slot.includes("ST"))!;
      const runner=m.home.players.find(p=>p!==st && !p.isGK)!;
      const dir=st.attackSign, goal=st.oppGoalX();
      for(const p of m.allPlayers()) Object.assign(p,{x:goal-28*dir,z:24,vx:0,vz:0});
      Object.assign(m.away.gk(),{x:goal-dir,z:1});
      Object.assign(m.away.players.find(p=>!p.isGK)!,{x:goal-6*dir,z:1.8});
      Object.assign(st,{x:goal-10*dir,z:kind==="square"?3:16,facing:Math.PI,firstTouchTimer:0});
      Object.assign(runner,{x:goal-10*dir,z:-4});
      m.ball.reset(st.x,st.z);
      m.possessing=st;
      m.possessionTime=2;
      if(kind==="square") {
        m["thinkAttack"](st,.35);
        expect(m.stats.shortPasses).toBe(1);
      } else {
        m["quickPass"](st,Object.assign(new InputIntent(),{pass:true,quickPass:1,loftedPass:true,moveZ:-1,passHold:.65}));
        expect(m.longPassLanding?.cross).toBe(true);
        expect(st.strikeSetup?.service).toBe("cross");
      }
      expect(m.passTargetId).toBe(runner.id);
      expect(m.ball.vz).toBeLessThan(0);
    } finally { m.dispose(); }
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

  it.each([["home",1,60],["away",-1,30]] as const)(
    "meets a descending open-play cross with the %s defence on flank %i at %i Hz",async(side,flank,hz)=>withSeededMathRandom(38,async()=>{
      const m=await watchFixture();
      try {
        m.startPlay();
        m.autoplay=true;
        m.state=FootballState.AUTOPLAY;
        m["clearOwner"]();
        m["releaseDelivery"]();
        const defenders=m[side], attackers=m[side==="home" ? "away":"home"];
        const back=defenders.players.find(p=>p.slot.includes("CB"))!;
        const wing=attackers.players[7], runner=attackers.players[9];
        const dir=runner.attackSign;
        for (const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,vx:0,vz:0});
        Object.assign(wing,{x:40*dir,z:19*flank});
        Object.assign(runner,{x:42*dir,z:-5*flank});
        Object.assign(back,{x:42*dir,z:3*flank,facing:flank===1 ? 0 : Math.PI,
          attrs:{...back.attrs,heading:95,jumping:92,reactions:95,defensiveAwareness:95}});
        Object.assign(m.ball,{x:42*dir,z:7*flank,y:3.4,vy:-2,vz:-13*flank,vx:0,
          ownerId:null,lastTouchId:wing.id,lastTouchSide:wing.side,bounceAge:Infinity});
        m["incomingAerial"]=true;
        m.passTargetId=runner.id;
        m.longPassLanding={x:runner.x,z:runner.z,cross:true,fromZ:wing.z};
        for(let i=0;i<hz && m.ball.lastTouchId===wing.id;i++) m.update(1/hz,new InputIntent());
        expect(m.ball.lastTouchId).toBe(back.id);
        expect(m.ball.y).toBeGreaterThan(1.35);
        expect(m.ball.vx*back.attackSign).toBeGreaterThan(0);
        expect(m.passTargetId).toBeNull();
      } finally {m.dispose();}
    }));

  it.each([["home",1,60],["away",-1,30]] as const)(
    "cuts out a driven cutback with the %s defence on flank %i at %i Hz",async(side,flank,hz)=>withSeededMathRandom(38,async()=>{
      const m=await watchFixture();
      try {
        m.startPlay();
        m.autoplay=true;
        m.state=FootballState.AUTOPLAY;
        m["clearOwner"]();
        m["releaseDelivery"]();
        const defenders=m[side], attackers=m[side==="home" ? "away":"home"];
        const back=defenders.players.find(p=>p.slot.includes("CB"))!;
        const wing=attackers.players[7], runner=attackers.players[9];
        const dir=runner.attackSign;
        for (const p of m.allPlayers()) if (!p.isGK) Object.assign(p,{x:0,vx:0,vz:0});
        Object.assign(wing,{x:48*dir,z:14*flank,facing:Math.atan2(-9*dir,-14*flank)});
        Object.assign(runner,{x:39*dir,z:0,desiredX:39*dir,desiredZ:0});
        Object.assign(back,{x:44*dir,z:5*flank,facing:Math.atan2(9*dir,14*flank),
          attrs:{...back.attrs,defensiveAwareness:95,reactions:95,agility:90,defending:95}});
        m.ball.reset(wing.x,wing.z);
        m["takePossession"](wing);
        wing.firstTouchTimer=0;
        m["executePass"](wing,runner,Object.assign(new InputIntent(),{quickPass:-1,passHold:.55}),"short",{x:-.54*dir,z:-.84*flank});
        expect(m.longPassLanding?.fromZ).toBe(wing.z);
        for(let i=0;i<hz*2 && m.ball.lastTouchId===wing.id;i++) m.update(1/hz,new InputIntent());
        expect(m.ball.lastTouchId).toBe(back.id);
        expect(m.passTargetId).toBeNull();
      } finally {m.dispose();}
    }));

  it("opens the second ball to both sides after a defender heads away a targeted cross",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      const back=m.home.players.find(p=>p.slot.includes("CB"))!;
      back.x=back.ownGoalX()+10*back.attackSign;
      Object.assign(m.ball,{x:back.x,y:1.8,z:back.z,lastTouchId:m.away.players[7].id,lastTouchSide:"away"});
      m.passTargetId=m.away.players[9].id;
      m["longPassLanding"]={x:back.x,z:back.z};
      m["incomingAerial"]=true;
      expect(m["tryAerialRedirect"](back,true)).toBe(true);
      expect(m.passTargetId).toBeNull();
      expect(m["hasLiveDelivery"]()).toBe(false);
      expect(m.ball.lastTouchId).toBe(back.id);
      expect(m.ball.vx*back.attackSign).toBeGreaterThan(0);
    } finally {m.dispose();}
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

  it("shows independent skippable broadcasts and goal replays without changing the live match", async () => {
    const m = await watchFixture();
    const film = new MatchPresentation(document.createElement("div"));
    try {
      m.startPlay();
      film.kickoff(m);
      expect(film.active).toBe(false);
      m.broadcastEnabled = true;
      film.kickoff(m);
      expect(film.active).toBe(true);
      film.tick(1,false);
      let displayed = m.camera.camera.position.clone();
      film.draw(m,cam => {
        expect(cam).not.toBe(m.camera.camera);
        displayed = cam.position.clone();
      });
      film.overlay.click();
      film.tick(.01,false);
      expect(m.camera.camera.position.distanceTo(displayed)).toBeLessThan(.001);
      expect(film.active).toBe(false);
      m.broadcastEnabled = false;
      m.replaysEnabled = true;
      m.state = FootballState.PLAYING;
      const scorer = m.home.players.find(p=>!p.isGK)!;
      for (let i=0;i<20;i++) {
        m.ball.mesh.position.x = 30+i;
        scorer.mesh!.position.x = 29+i;
        film.afterUpdate(m,FootballState.PLAYING,.05);
      }
      m.ball.lastTouchId = scorer.id;
      m["registerGoal"]("home");
      film.afterUpdate(m,FootballState.PLAYING,.02);
      expect(film.active).toBe(true);
      const score = m.homeScore, elapsed = m.clock.elapsed;
      film.draw(m,() => {
        expect(m.ball.mesh.position.x).toBeCloseTo(30);
        expect(scorer.mesh!.position.x).toBeCloseTo(29);
      });
      expect(m.ball.mesh.position.x).toBe(49);
      expect(scorer.mesh!.position.x).toBe(48);
      film.tick(.1,true);
      expect(film.active).toBe(false);
      expect(m.homeScore).toBe(score);
      expect(m.clock.elapsed).toBe(elapsed);
      expect(m.state).toBe(FootballState.GOAL_CELEBRATION);
    } finally { m.dispose(); }
  });

  it("restarts with the conceding team, then the original visitors after half time", async () => {
    const match = await watchFixture();
    try {
      const scorer = match.home.players.find(p=>!p.isGK)!;
      match.ball.lastTouchId = scorer.id;
      match["registerGoal"]("home");
      match["endCelebration"]();
      expect(match.possessing?.side).toBe("away");
      for (const p of match.away.players) if (p.slot.includes("ST")) p.sentOff = true;
      match["beginSecondHalf"]();
      const kicker = match.possessing!;
      expect(kicker.side).toBe("away");
      expect(kicker.sentOff).toBe(false);
      expect(kicker.distTo(0,0)).toBe(0);
      expect(match.ball.ownerId).toBe(kicker.id);
      for (const p of match.allPlayers()) {
        if (p !== kicker) expect(p.x*p.attackSign).toBeLessThan(0);
        if (p.side === "home") expect(p.distTo(0,0)).toBeGreaterThanOrEqual(9.15);
      }
      for (let i=0;i<40;i++) match.update(1/60,new InputIntent());
      expect(match.stats.passes).toBe(1);
      expect(match.ball.x*kicker.attackSign).toBeLessThan(0);
    } finally { match.dispose(); }
  });

  it("carries a high cross down from the gloves to the chest in autoplay",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const k=m.away.gk();
      for(const p of m.allPlayers()) if(!p.isGK) Object.assign(p,{x:0,z:p.anchorZ});
      Object.assign(k,{x:HALF_LENGTH-.8,z:0,facing:-Math.PI/2,
        attrs:{...k.attrs,gkHandling:95,gkPositioning:95,gkReflexes:95,jumping:94,pace:90}});
      m.ball.reset(HALF_LENGTH-4,10);
      Object.assign(m.ball,{y:2.4,vy:8,vz:-10,bounceAge:Infinity,lastTouchId:m.home.players[8]!.id,lastTouchSide:"home"});
      m["longPassLanding"]={x:m.ball.x,z:0,cross:true};
      m["incomingAerial"]=true;
      for(let i=0;i<90 && !m.possessing;i++) m.update(1/60,new InputIntent());
      expect(m.possessing?.id).toBe(k.id);
      expect(m.ball.y).toBeGreaterThan(2);
      expect(k.claimJump?.caught).toBeDefined();
      expect(Math.abs(Math.cos(k.facing))).toBeGreaterThan(.1);
      for(let i=0;i<32;i++){
        const height=m.ball.y;
        m.update(1/60,new InputIntent());
        expect(m.ball.ownerId).toBe(k.id);
        expect(Math.abs(m.ball.y-height)).toBeLessThan(.25);
      }
      expect(k.claimJump).toBeUndefined();
      expect(Math.sin(k.facing)).toBeCloseTo(k.attackSign);
      expect(m.ball.y).toBeCloseTo(1.08);
    } finally {m.dispose();}
  });

  it("sweeps an overhit through pass in autoplay and ends the delivery at the keeper's boot",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m["clearOwner"]();
      const keeper=m.away.gk(),runner=m.home.players[9]!;
      for (const p of m.allPlayers()) Object.assign(p,{x:0,z:p.anchorZ,kickTimer:0});
      Object.assign(keeper,{x:HALF_LENGTH-13,z:0,facing:-Math.PI/2});
      Object.assign(keeper,{attrs:{...keeper.attrs,gkPositioning:95,gkReflexes:95,reactions:95,pace:86}});
      Object.assign(runner,{x:14,z:3,vx:5});
      m.ball.reset(HALF_LENGTH-30,1);
      Object.assign(m.ball,{vx:11,lastTouchId:m.home.players[5]!.id,lastTouchSide:"home"});
      m.passTargetId=runner.id;
      m["throughRunner"]=runner;
      let sprinted=false;
      for(let frame=0;frame<100 && m.passTargetId;frame++) {
        m.update(1/60,new InputIntent());
        sprinted ||= keeper.sprinting;
      }
      expect(sprinted).toBe(true);
      expect(m.ball.lastTouchId).toBe(keeper.id);
      expect(m.ball.vx).toBeLessThan(0);
      expect(m.ball.ownerId).toBeNull();
      expect(m.passTargetId).toBeNull();
      expect(m["throughRunner"]).toBeNull();
    } finally {m.dispose();}
  });

  it.each([0,.18])("judges a through ball at release with the forward %s metres beyond the line",async beyond=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      m.autoplay=false;
      m["clearOwner"]();
      const [passer,runner]=m.home.players.filter(p=>!p.isGK);
      for (const p of m.home.players) Object.assign(p,{x:3,z:20,kickTimer:0});
      for (const p of m.away.players) Object.assign(p,{x:p.isGK ? 47 : 19,z:13});
      Object.assign(passer,{x:6,z:0,facing:Math.PI/2});
      Object.assign(runner,{x:19+beyond,z:0,vx:5,vz:0,facing:Math.PI/2});
      m.controlled=passer!;
      m.ball.reset(6,0);
      m["takePossession"](passer!);
      m["executePass"](passer!,runner!,Object.assign(new InputIntent(),{through:true}),"through",{x:1,z:0});
      expect(m["longPassLanding"]!.x).toBeGreaterThan(19);
      // The same meeting point is legal only when the run began on time.
      runner!.x=m.ball.x=24;
      runner!.z=m.ball.z=0;
      m["takePossession"](runner!);
      expect(m.stats.offsides).toBe(beyond ? 1 : 0);
      if (beyond) expect(m.state).toBe(FootballState.FREE_KICK);
      else expect(m.possessing).toBe(runner);
    } finally {m.dispose();}
  });

  it("keeps the offside snapshot after a save and flags involvement at the new spot", async () => {
    const match = await watchFixture();
    try {
      const [passer, runner] = match.home.players.filter(p=>!p.isGK);
      for (const p of match.away.players) { p.x=22; p.z=14; }
      for (const p of match.home.players) p.x=10;
      runner!.x = 30;
      runner!.z = 0;
      match.ball.x = 12;
      match["recordOffsidePhase"](passer!);
      match["clearOwner"]();
      match.ball.lastTouchId = match.away.gk().id;
      match.ball.lastTouchSide = "away";
      match.ball.x = 16;
      match.ball.z = 0;
      runner!.x = 17.3;
      expect(match["offsidePlayerInReceiveRange"](1.42,4)).toBeNull();
      runner!.x = 16.15;
      match["updatePossession"]();
      expect(match.stats.offsides).toBe(1);
      expect(match.state).toBe(FootballState.FREE_KICK);
      expect(match["indirectRestart"]).toBe(true);
      expect(match["restartSpot"]?.x).toBeCloseTo(16.15);
    } finally { match.dispose(); }
  });

  it("keeps the broadcast dugouts on the far side, with clear fronts", async () => {
    const match = await watchFixture();
    try {
      const stadium = match.stadium;
      stadium.syncRoofVisibility(new THREE.Vector3(0,24,40));
      stadium.group.updateMatrixWorld(true);
      for (const side of ["home","away"]) {
        const fascia = stadium.group.getObjectByName(side+" bench fascia")!;
        const stand = fascia.getWorldPosition(new THREE.Vector3());
        expect(stand.z).toBeLessThan(-34);
        expect(fascia.getWorldDirection(new THREE.Vector3()).z).toBeGreaterThan(.99);
        fascia.traverseAncestors(parent=>expect(parent.visible).toBe(true));
        expect(stadium.group.getObjectByName(side+" manager")!.visible).toBe(true);
      }
    } finally { match.dispose(); }
  });

  it("keeps the chosen side across simulation takeovers and switches only on request", async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.AUTOPLAY;
      m["takePossession"](m.away.players[6]);
      m.controlled = m.away.players[6]; // stale selection from a previous fixture
      const move = Object.assign(new InputIntent(), { moveX: 1, anyGameplay: true });
      m.updateWatchControl(1/60,move);
      expect(m.controlled.side).toBe("home");
      m.enterPause();
      m.selectUserSide("away");
      expect(m.controlled).toBe(m.possessing);
      m.leavePause();
      m.updateWatchControl(10,new InputIntent());
      expect(m.autoplay).toBe(true);
      m["takePossession"](m.home.players[5]);
      m.updateWatchControl(1/60,move);
      expect(m.controlled.side).toBe("away");
      expect(m.userSide).toBe("away");
      m.selectUserSide("home");
      expect(m.controlled).toBe(m.possessing);
    } finally { m.dispose(); }
  });

  it.each(["home","away"] as const)("starts a %s counter before the defence resets",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      const k=m[side].gk(),dir=k.attackSign;
      const team=m[side].players,other=m[side==="home"?"away":"home"].players;
      const runner=team.find(p=>p.slot==="RB")!;
      for(const p of team) Object.assign(p,{x:-38*dir,z:-12,kickTimer:0,vx:0,vz:0});
      for(const [i,p] of other.entries()) {
        Object.assign(p,{x:(i<6 ? -32 : 12)*dir,z:-16+i*.35,vx:0,vz:0});
      }
      Object.assign(k,{x:-47*dir,z:0,attrs:{...k.attrs,vision:95,reactions:95,composure:95,gkHandling:95}});
      Object.assign(runner,{x:-34*dir,z:12,vx:4*dir,facing:dir*Math.PI/2});
      m.ball.reset(k.x,k.z);
      m["takePossession"](k,false,true);
      let prepared=false;
      for(let i=0;i<55 && m.possessing===k;i++){
        m.update(1/60,new InputIntent());
        if(k.distribution?.counter){
          expect(k.distribution.targetId).toBe(runner.id);
          expect(m.ball.ownerId).toBe(k.id);
          expect((runner.desiredX-runner.x)*dir).toBeGreaterThan(1);
          prepared=true;
        }
      }
      expect(prepared).toBe(true);
      expect(k.handThrow).toBe(true);
      expect(m.passTargetId).toBe(runner.id);
      expect(m["throughRunner"]).toBe(runner);
      expect((m.longPassLanding!.x-runner.x)*dir).toBeGreaterThan(1);
      expect(m.ball.vx*dir).toBeGreaterThan(5);
      for(let i=0;i<160 && !m.possessing;i++) m.update(1/60,new InputIntent());
      expect(m.possessing?.id).toBe(runner.id);
    } finally {m.dispose();}
  });

  it("can cancel an early throw but cannot recall it during the final swing",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      const k=m.home.gk(),runner=m.home.players[4]!;
      Object.assign(k,{x:-47,z:0});
      Object.assign(runner,{x:-30,z:10,vx:5});
      m.ball.reset(k.x,k.z);
      m["takePossession"](k,false,true);
      const prepare=()=>m["prepareKeeperRelease"](k,"throw",runner,runner,true);
      prepare();
      Object.assign(m.away.players[9]!,{x:-30,z:11});
      m["handleActions"](new InputIntent(),1/60);
      expect(k.distribution).toBeUndefined();
      expect(m.possessing).toBe(k);
      prepare();
      k.distribution!.age=k.distribution!.duration-.01;
      m["handleActions"](new InputIntent(),1/60);
      expect(m.possessing).toBeNull();
      expect(m.passTargetId).toBe(runner.id);
    } finally {m.dispose();}
  });

  it("drops a punt onto the preferred boot before releasing once",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      m.autoplay=false;
      const k=m.home.gk();
      Object.assign(k,{x:-47,z:0,preferredFoot:"L"});
      m.ball.reset(k.x,k.z);
      m["takePossession"](k,false,true);
      const passes=m.stats.passes;
      let low=2;
      for(let i=0;i<50 && m.possessing===k;i++){
        m.update(1/60,Object.assign(new InputIntent(),{shoot:i===0}));
        if(m.possessing===k) low=Math.min(low,m.ball.y);
      }
      expect(low).toBeLessThan(.5);
      expect(k.kickSwingRight).toBe(false);
      expect(k.kickDuration).toBeGreaterThan(0);
      expect(m.stats.passes).toBe(passes+1);
      const path=motionCopy(m.ball);
      for(let i=0;i<200 && path.y>.11;i++) stepBall(path,1/60,m["tuning"].ballFrictionMultiplier,m["env"].windZ);
      expect(Math.abs(path.x-m.longPassLanding!.x)).toBeLessThan(1);
    } finally {m.dispose();}
  });

  it("limits punt range according to keeper kicking", async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.PLAYING;
      const k = m.home.gk();
      const ranges = [50,70,90].map(gkKicking => {
        k.attrs.gkKicking = gkKicking;
        k.x = -48;
        k.z = 0;
        m.ball.reset(k.x,k.z);
        m["takePossession"](k,false,true);
        m["puntKeeper"](k,{x:12,z:0});
        return m["longPassLanding"]!.x - k.x;
      });
      expect(ranges).toEqual([43,47,51]);
    } finally { m.dispose(); }
  });

  it.each([.08, .42, 1.2])("lets the user release a catch after holding pass for %s seconds", async hold => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.PLAYING;
      m.autoplay = false;
      const k = m.home.gk();
      const outlet = m.home.players.find(p => !p.isGK)!;
      for (const p of m.home.players) p.x = 5;
      Object.assign(k, { x:-48, z:0 });
      Object.assign(outlet, { x:-38, z:1 });
      m.ball.reset(k.x, k.z);
      m["takePossession"](k, false, true);
      m.controlled = outlet;
      m["possessionTime"] = 2;
      m["handleActions"](Object.assign(new InputIntent(),{passHeld:true, passHold:hold}),1/60);
      expect(m.possessing).toBe(k);
      m["handleActions"](Object.assign(new InputIntent(),{pass:true, passHold:hold}),1/60);
      expect(m.possessing).toBe(k);
      expect(k.distribution?.kind).toBe(hold>=.22 ? "throw" : "roll");
      for(let i=0;i<36 && m.possessing;i++) m["handleActions"](new InputIntent(),1/60);
      expect(k.handRelease).toBe(true);
      expect(k.handThrow).toBe(hold >= .22);
      expect(m.ball.y).toBeCloseTo(hold >= .22 ? 1.68 : .25);
      expect(m.ball.vx).toBeGreaterThan(0);
      expect(m.possessing).toBeNull();
    } finally { m.dispose(); }
  });

  it("keeps opponent keeper distribution independent of user pass input", async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.PLAYING;
      m.autoplay = false;
      const keeper = m.away.gk();
      m["takePossession"](keeper);
      keeper.keeperAtFeet = true;
      m["handleActions"](Object.assign(new InputIntent(),{pass:true}),1/60);
      expect(m.possessing).toBe(keeper);
      expect(m.stats.passes).toBe(0);
    } finally { m.dispose(); }
  });

  it.each([
    ["home",1,"KNOCKED_LOOSE",true],["away",-1,"KNOCKED_LOOSE",false],
    ["home",-1,"DEFLECTION",false],["away",1,"DEFLECTION",true],
    ["home",1,"MISS",true],["away",-1,"RETAIN",true],
  ] as const)("awards the throw after a %s stretch at touchline %s (%s, held %s)",async(side,sign,outcome,held)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      const other=side==="home"?"away":"home";
      const defender=m[side].players[3],carrier=m[other].players[7];
      Object.assign(defender,{x:0,z:sign*(HALF_WIDTH-1),slideDirX:0,slideDirZ:sign,slideStyle:"stretch"});
      Object.assign(carrier,{x:1,z:sign*(HALF_WIDTH-.2)});
      m["takePossession"](carrier);
      if(!held) m["makeLoose"](carrier);
      Object.assign(m.ball,{x:0,z:sign*(HALF_WIDTH-.05),y:.11,vz:sign*6});
      m["applySlideOutcome"](defender,held?carrier:null,outcome);
      const touched=outcome==="KNOCKED_LOOSE" || outcome==="DEFLECTION";
      const awarded=touched?other:side;
      expect(m.ball.restartTouchId).toBe(touched?defender.id:carrier.id);
      expect(m.ball.restartSide).toBe(touched?side:other);
      m["indirectTaker"]=carrier.id;
      m["checkRestarts"]();
      expect(m["indirectTaker"]).toBe(touched?null:carrier.id);
      expect(m.ball.lastTouchSide).toBe(other);
      m.ball.z=sign*(HALF_WIDTH+.3);
      m["checkRestarts"]();
      expect(m.state).toBe(FootballState.THROW_IN);
      expect(m.restartSide).toBe(awarded);
      expect(m[awarded].players.map(p=>p.id)).toContain(m["restartPrep"]?.takerId);
      expect(m.ball.lastTouchId).toBe(carrier.id);
    } finally { m.dispose(); }
  });

  it.each([2,11])("lets a balanced runner ride only a glancing slide at %i m/s",async speed=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      const d=m.home.players[4],runner=m.away.players[5];
      Object.assign(d,{x:0,z:0,slideDirX:1,slideDirZ:0,vx:speed,vz:0});
      Object.assign(runner,{x:.85,z:.63,vx:0,vz:0,facing:Math.PI/2,attrs:{...runner.attrs,balance:95}});
      m["takePossession"](runner);
      m["applySlideOutcome"](d,runner,"KNOCKED_LOOSE");
      expect(runner.slideRecoverTimer>0).toBe(speed===11);
      expect(runner.stumble>0).toBe(speed===2);
      if(speed===11) expect(runner.tripSide).toBe(1);
    } finally {m.dispose();}
  });

  it.each([.1,.73,1])("distinguishes a trip, a brush and ball-only contact at offset %s",async z=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      const p=m.home.players[4], runner=m.away.players[5];
      Object.assign(p,{x:0,z:0,slideDirX:1,slideDirZ:0});
      Object.assign(runner,{x:.85,z});
      m["takePossession"](runner);
      m["applySlideOutcome"](p,runner,"KNOCKED_LOOSE");
      expect(runner.slideRecoverTimer>0).toBe(z===.1);
      expect(runner.stumble>0).toBe(z===.73);
    } finally { m.dispose(); }
  });

  it("keeps a runner upright on a ball-only slide and refuses an out-of-reach clearance", async () => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.PLAYING;
      const p = m.home.players[4], victim = m.away.players[5];
      Object.assign(p,{x:0,z:0,slideDuration:.5,slideDirX:1,slideDirZ:0});
      Object.assign(victim,{x:1.6,z:1});
      m["takePossession"](victim);
      m["applySlideOutcome"](p,victim,"CLEAN_WIN");
      m["endSlide"](p,false);
      expect(victim.tripSide).toBe(0);
      expect(victim.slideRecoverTimer).toBe(0);
      m["clearOwner"]();
      Object.assign(m.ball,{x:3,y:.11,z:0});
      expect(m["tryGroundClearance"](p,Object.assign(new InputIntent(),{pass:true}))).toBe(false);
    } finally { m.dispose(); }
  });

  it.each(["pass","shoot"] as const)("trips the carrier on contact and clears with %s before getting up", async action => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.state = FootballState.PLAYING;
      m.autoplay = false;
      const p = m.home.players[5], victim = m.away.players[5];
      Object.assign(p,{x:0,z:0,slideDuration:.5,slideDirX:1,slideDirZ:0});
      Object.assign(victim,{x:.85,z:.1});
      m["takePossession"](victim);
      m["applySlideOutcome"](p,victim,"CLEAN_WIN");
      m["endSlide"](p,false);
      expect(victim.tripSide).not.toBe(0);
      for (let i=0;i<13;i++) {
        m["updateSlides"](1/60);
        updatePlayerAnimation(victim,1/60,i/60);
      }
      expect(victim.mesh!.userData.rig.bodyRoot.position.y).toBeLessThan(-.3);
      Object.assign(m.ball,{x:.6,y:.11,z:0});
      m.update(1/60,Object.assign(new InputIntent(),{[action]:true}));
      expect(p.slideRecoverTimer).toBeGreaterThan(0);
      expect(m.possessing).toBeNull();
      expect(m.ball.lastTouchId).toBe(p.id);
      expect(m.ball.vx*p.attackSign).toBeGreaterThan(5);
      expect(m.passTargetId).toBeNull();
      expect(m.stats.shots+m.stats.passes).toBe(0);
    } finally { m.dispose(); }
  });

  it("closes on a stationary carrier without taking possession from three metres away",async ()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      m.autoplay=false;
      const holder=m.home.players.find(p=>!p.isGK)!;
      const defender=m.away.players.find(p=>!p.isGK)!;
      m.controlled=holder;
      m["clearOwner"]();
      Object.assign(holder,{x:0,z:0,vx:0,vz:0,facing:Math.PI/2});
      m.ball.reset(.4,0);
      m["takePossession"](holder);
      Object.assign(defender,{x:3,z:0,vx:0,vz:0,facing:-Math.PI/2});
      m["idleHoldT"]=4;
      m.update(1/60,new InputIntent());
      expect(m.possessing).toBe(holder);
      expect(m.pressingId).toBe(defender.id);
      expect(defender.vx).toBeLessThan(0);
    } finally {m.dispose();}
  });

  it("keeps a user jockey facing play and commits a slide without snapping or homing",async ()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      m["clearOwner"]();
      const p=m.home.players.find(p=>!p.isGK)!;
      Object.assign(p,{x:0,z:0,facing:Math.PI/2,vx:0,vz:0});
      m.ball.reset(3,0);
      const input=Object.assign(new InputIntent(),{jockey:true,moveZ:1});
      for(let i=0;i<10;i++) m["controlUserPlayer"](p,input,1/60,m["moveExtras"]());
      expect(p.vz).toBeGreaterThan(0);
      expect(p.facing).toBeCloseTo(Math.PI/2,1);
      m.ball.reset(p.x+.4,p.z+2);
      const original=p.facing;
      m["beginSlideChallenge"](p,true);
      expect(p.sliding).toBe(true);
      expect(p.facing).toBe(original);
      const line=p.slideDirZ;
      expect(line).toBeGreaterThan(0);
      m.ball.reset(p.x,p.z-3);
      m["updateSlides"](1/60);
      expect(p.slideDirZ).toBe(line);
      expect(p.facing).toBeLessThan(original);
      expect(p.facing).toBeGreaterThan(original-.4);
    } finally {m.dispose();}
  });

  it("leads with the boot, cannot slide through a high ball and recovers", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.AUTOPLAY;
      match["clearOwner"]();
      const p = match.home.players.find(p=>!p.isGK)!;
      p.x = -2; p.z = 0;
      match.ball.y = 1.5;
      match["beginSlideChallenge"](p,true);
      expect(p.sliding).toBe(false);
      match.ball.y = .11;
      match["beginSlideChallenge"](p,true);
      expect(p.sliding).toBe(true);
      match.ball.y = 2;
      const rig = p.mesh!.userData.rig;
      for(let i=0;i<12;i++) {
        match["updateSlides"](1/60);
        updatePlayerAnimation(p,1/60,i/60);
      }
      expect(rig.bodyRoot.position.y).toBeLessThan(-.32);
      expect(Math.min(rig.leftLeg.rotation.x,rig.rightLeg.rotation.x)).toBeLessThan(-1);
      for(let i=0;i<70;i++) {
        match["updateSlides"](1/60);
        updatePlayerAnimation(p,1/60,i/60);
      }
      expect(p.sliding).toBe(false);
      expect(p.slideRecoverTimer).toBe(0);
      expect(match.possessing).toBeNull();
      expect(rig.bodyRoot.position.y).toBeCloseTo(0);
    } finally { match.dispose(); }
  });

  it("keeps both hips aligned when the scoring team jogs back after changing pace",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const group=m.home.players.filter(p=>!p.isGK).slice(-4);
      const yaw=(p:typeof group[number])=>{
        const r=p.mesh!.userData.rig;
        return [r.leftLeg.rotation.y,r.rightLeg.rotation.y];
      };
      const rest=group.map(yaw);
      // Include the walk/jog blend before the goal, not just a fresh rig.
      group.forEach((p,i)=>{
        p.facing=0;
        p.vx=0;
        for(let frame=0;frame<900;frame++){
          p.vz=2.5+1.4*Math.sin(frame/65+i);
          p.z+=p.vz/60;
          updatePlayerAnimation(p,1/60,frame/60);
        }
        Object.assign(p,{x:40-i,z:i*3,vz:0});
      });
      m.ball.lastTouchId=group[0].id;
      m["registerGoal"]("home");
      m.celebrationTime=2.5;
      const idle=new InputIntent();
      const running=new Set<string>();
      const peak=[0,0];
      for(let i=0;i<135;i++){
        m.update(1/60,idle);
        group.forEach((p,index)=>{
          if(p.celebrating || p.speed<2) return;
          running.add(p.id);
          yaw(p).forEach((angle,side)=>{peak[side]=Math.max(peak[side],Math.abs(angle-rest[index][side]));});
        });
      }
      expect(running.size).toBe(group.length);
      for(const drift of peak) expect(drift).toBeLessThan(.001);
    } finally {m.dispose();}
  });

  it("moves the scorer, brings defenders back and hands restart to the conceding side", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      const scorer = match.home.players.find(p => !p.isGK)!;
      const defender = match.away.players.find(p => !p.isGK)!;
      scorer.x = 40;
      scorer.z = 4;
      defender.x = 43;
      defender.z = -6;
      match.ball.lastTouchId = scorer.id;
      match["registerGoal"]("home");
      const input = new InputIntent();
      for (let i=0;i<150;i++) match["updateCelebration"](1/60,input);
      expect(scorer.distTo(40,4)).toBeGreaterThan(1);
      expect(defender.distTo(43,-6)).toBeGreaterThan(1);
      expect(defender.celebrating).toBe(false);
      for (let i=0;i<1200 && match.celebrationTime>0;i++) match["updateCelebration"](1/60,input);
      expect(match.state).toBe(FootballState.KICK_OFF);
      expect(match.possessing?.side).toBe("away");
      expect(match.allPlayers().every(p => !p.celebrating && !p.disappointment)).toBe(true);
    } finally { match.dispose(); }
  });

  it.each(["home","away"] as const)("retrieves a late consolation goal for %s and heads to the centre", async side => {
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = false;
      m.userSide = side;
      m.clock.elapsed = .8*m.clock.duration;
      if (side === "home") m.awayScore = 2;
      else m.homeScore = 2;
      const scorer = m[side].players.find(p=>!p.isGK)!;
      const sign = scorer.attackSign;
      Object.assign(scorer, {x:sign*40,z:8});
      Object.assign(m.ball, {x:sign*(HALF_LENGTH+.2), y:.8, z:-2, vx:sign*16, lastTouchId:scorer.id});
      m["registerGoal"](side);
      expect(scorer.celebrationKind).toBe("retrieve");
      const idle = new InputIntent();
      for (let i=0;i<240;i++) m.update(1/60,idle);
      expect(scorer.celebrationPoseTime).toBeGreaterThan(.8);
      expect(m.ball.y).toBeCloseTo(1.08);
      expect(scorer.distTo(m.ball.x,m.ball.z)).toBeLessThan(.55);
      expect(scorer.x*sign).toBeLessThan(HALF_LENGTH);
      if (side === "home") {
        for (let i=0;i<360;i++) m.update(1/60,idle);
        expect(scorer.distTo(0,0)).toBeLessThan(5);
      } else {
        m.update(1/60,Object.assign(new InputIntent(),{moveZ:1}));
        expect(scorer.celebrationKind).toBe("arms");
        expect(m.ball.y).toBeLessThan(.2);
      }
      m.update(1/60,Object.assign(new InputIntent(),{skip:true}));
      expect(m.state).toBe(FootballState.KICK_OFF);
      expect(m.kickoffSide).not.toBe(side);
    } finally { m.dispose(); }
  });

  it.each(["slide","chest"] as const)("slides the scorer and teammates in sequence for %s",async kind=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      const [scorer,first,second]=m.home.players.filter(p=>!p.isGK);
      m.ball.lastTouchId=scorer.id;
      m["registerGoal"]("home");
      Object.assign(scorer,{x:33,z:21,facing:Math.PI/2,vx:0,vz:0,
        celebrationKind:kind==="chest"?"chest":"arms",runTargetX:34,runTargetZ:21});
      Object.assign(first,{x:31,z:22,vx:0,vz:0});
      Object.assign(second,{x:30,z:19,vx:0,vz:0});
      const input=new InputIntent();
      input.celebrateB=kind==="slide";
      for(let i=0;i<6;i++) m["updateCelebration"](1/60,input);
      expect(first.celebrationKind).not.toBe(kind);
      for(let i=0;i<40;i++) m["updateCelebration"](1/60,input);
      if (kind==="chest") {
        m.groundCounters=true;
        m.homeShowPortraits=true;
        m["syncVisuals"](1/60);
        m.poseFrame(.5);
        expect(scorer.mesh!.getObjectByName("portraitDecal")!.visible).toBe(false);
        expect(scorer.mesh!.getObjectByName("controlMarker")!.visible).toBe(false);
      }
      expect(first.celebrationKind).toBe(kind);
      expect(second.celebrationKind).toBe(kind);
      expect(first.celebrationPoseTime).toBeGreaterThan(second.celebrationPoseTime);
      expect(first.speed).toBeGreaterThan(1);
      expect(second.speed).toBeGreaterThan(1);
      for(let i=0;i<58;i++) m["updateCelebration"](1/60,input);
      expect(scorer.x).toBeGreaterThan(37);
      expect(scorer.speed).toBeCloseTo(0);
      expect(first.x).toBeGreaterThan(34);
      expect(m.home.gk().celebrating).toBe(false);
      expect(m.away.players.every(p=>!p.celebrating)).toBe(true);
      m["updateCelebration"](1/60,Object.assign(new InputIntent(),{moveX:-1}));
      expect(first.celebrationKind).not.toBe(kind);
    } finally {m.dispose();}
  });

  it("breaks an automatic slide, keeps the pack following and walks defenders back",async()=>{
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = false;
      const [scorer,mate] = m.home.players.filter(p=>!p.isGK);
      const defender = m.away.players.find(p=>!p.isGK)!;
      Object.assign(scorer,{x:38,z:6});
      Object.assign(mate,{x:36,z:7});
      Object.assign(defender,{x:42,z:18});
      m.ball.lastTouchId = scorer.id;
      m["registerGoal"]("home");
      expect(m.userCelebration).toBe(true);
      Object.assign(scorer,{celebrationKind:"slide",celebrationPoseTime:.4});
      mate.celebrating = false;
      const steer = Object.assign(new InputIntent(),{moveX:-1,anyGameplay:true});
      for (let i=0;i<180;i++) m.update(1/60,steer);
      expect(m.controlled).toBe(scorer);
      expect(scorer.x).toBeLessThan(30);
      expect(scorer.celebrationKind).toBe("arms");
      expect(mate.x).toBeLessThan(32);
      expect(mate.celebrating).toBe(true);
      expect(defender.distTo(42,18)).toBeGreaterThan(2);
      expect(defender.sprinting).toBe(false);
      for (let i=0;i<200;i++) m.update(1/60,new InputIntent());
      expect(mate.celebrating).toBe(true);
      m.update(1/60,Object.assign(new InputIntent(),{skip:true}));
      expect(m.state).toBe(FootballState.KICK_OFF);
    } finally {m.dispose();}
  });

  it("moves the selected colour to the next player without recolouring team rims",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const [a,b]=m.home.players.slice(2,4);
      Object.assign(m,{autoplay:false,controlled:a,selectionColor:"#b011fc",homeRingColor:"#228833",homeAllRings:true});
      const mesh=(p:typeof a,name:string)=>p.mesh!.getObjectByName(name) as THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
      m["syncVisuals"](1/60);
      expect(mesh(a,"controlMarker").material.color.getHex()).toBe(0xb011fc);
      expect(mesh(a,"hudMarker").material.color.getHex()).toBe(0x228833);
      m.controlled=b;
      m["syncVisuals"](1/60);
      expect(mesh(a,"controlMarker").visible).toBe(false);
      expect(mesh(b,"controlMarker").material.color.getHex()).toBe(0xb011fc);
      m.selectionColor="";
      m["syncVisuals"](1/60);
      expect(mesh(b,"controlMarker").material.color.getHex()).toBe(0x228833);
    } finally {m.dispose();}
  });

  it("shows both team rims and energy rings in simulation with different counter sizes",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      Object.assign(m,{autoplay:true,homeHudRing:false,awayHudRing:true,ringEnergy:true,
        homeRingColor:"#a11428",awayRingColor:"#1199cc",homePortraitScale:1.35,awayPortraitScale:.85,
        homeShowPortraits:true,awayShowPortraits:true,groundCounters:true});
      m["syncVisuals"](1/60);
      m.poseFrame(.5);
      for(const team of [m.home,m.away]) {
        const marked=team.players.filter(p=>p.mesh?.getObjectByName("hudMarker")?.visible);
        expect(marked).toHaveLength(1);
        const mesh=marked[0]!.mesh!;
        const rim=mesh.getObjectByName("hudMarker") as THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
        expect(rim.material.color.getHex()).toBe(team===m.home ? 0xa11428 : 0x1199cc);
        expect(mesh.getObjectByName("markerMeter")?.visible).toBe(true);
        expect(rim.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(team===m.home ? 1.35 : .85);
      }
      m.homeAllRings=true;
      m["syncVisuals"](1/60);
      expect(m.home.players.filter(p=>p.mesh?.getObjectByName("hudMarker")?.visible)).toHaveLength(11);
      expect(m.home.players.filter(p=>p.mesh?.getObjectByName("markerMeter")?.visible)).toHaveLength(11);
      expect(m.away.players.filter(p=>p.mesh?.getObjectByName("hudMarker")?.visible)).toHaveLength(1);
      m.homeAllRings=false;
      m.awayAllRings=true;
      m.ringEnergy=false;
      m["syncVisuals"](1/60);
      expect(m.away.players.filter(p=>p.mesh?.getObjectByName("hudMarker")?.visible)).toHaveLength(11);
      expect(m.away.players.some(p=>p.mesh?.getObjectByName("markerMeter")?.visible)).toBe(false);
      expect(m.home.players.some(p=>p.mesh?.getObjectByName("hudMarker")?.visible)).toBe(false);
    } finally {m.dispose();}
  });

  it.each([-1,1])("scoops a rolling throw-in without waiting for it to settle on flank %i",async flank=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m["clearOwner"]();
      m.ball.reset(8,flank*(HALF_WIDTH+.13));
      m.ball.vx=4.6;
      m.ball.vz=.5*flank;
      const taker=m.home.players.find(p=>!p.isGK)!;
      taker.x=8.35;
      taker.z=flank*(HALF_WIDTH-.4);
      m["beginRestart"]({type:"THROW_IN",takingSide:"home",ballX:8,ballZ:flank*HALF_WIDTH});
      m.update(1/60,new InputIntent());
      expect(m["restartPrep"]?.phase).toBe("collect");
      expect(m.ball.vx).toBe(0);
      expect(taker.throwCollection?.bend).toBeGreaterThan(0);
    } finally {m.dispose();}
  });

  it.each([-1,1])("collects a slow roll locally and requests a crowd return only above the boards on flank %i",async flank=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      for(const high of [false,true]) {
        m["clearOwner"]();
        m.ball.reset(8,flank*(HALF_WIDTH+.13));
        Object.assign(m.ball,{vx:high?2:.35,vz:flank*(high?14:.55),y:high?2:.11,vy:high?2:0,lastTouchSide:"away"});
        m["checkRestarts"]();
        expect(m.state).toBe(FootballState.THROW_IN);
        const input=new InputIntent();
        let fan=false, picked=false;
        for(let i=0;i<1000 && m.collectingEndBall;i++){
          m.update(1/60,input);
          const prep=m["restartPrep"];
          if (prep?.retrieval) fan=true;
          if (prep?.phase==="collect") picked=true;
          if (!high && prep?.phase==="return") {
            expect(m.ball.y).toBeLessThan(.15);
            expect(Math.abs(m.ball.z)).toBeLessThan(HALF_WIDTH+.6);
          }
        }
        expect(fan).toBe(high);
        expect(picked).toBe(!high);
        expect(m.collectingEndBall).toBe(false);
        expect(m.possessing?.side).toBe("home");
        expect(m.possessing?.x).toBeCloseTo(8);
        expect(m.possessing?.throwCollection).toBeUndefined();
      }
    } finally { m.dispose(); }
  });

  it.each([-1,1])("returns a routine throw-in to the taker on flank %i",async flank=>{
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay = false;
      const start = () => {
        m.ball.reset(10,flank*(HALF_WIDTH+.15));
        m.ball.vz = flank*8;
        m["beginRestart"]({type:"THROW_IN",takingSide:"home",ballX:10,ballZ:flank*HALF_WIDTH});
      };
      start();
      expect(m.collectingEndBall).toBe(true);
      const taker = m.controlled;
      let caught = false, peak = 0, bent = false;
      for (let i=0;i<900 && m.collectingEndBall;i++) {
        const {x,z} = taker;
        m.update(1/60,new InputIntent());
        expect(taker.distTo(x,z)).toBeLessThan(.2);
        peak = Math.max(peak,m.ball.y);
        expect(m["restartPrep"]?.retrieval).toBeUndefined();
        if ((taker.throwCollection?.bend??0)>.9) {
          expect(taker.distTo(m.ball.x,m.ball.z)).toBeLessThan(.6);
          expect(taker.mesh!.userData.rig.torso.rotation.x).toBeGreaterThan(.8);
          bent=true;
        }
        if (m["restartPrep"]?.phase==="place" && m.ball.y>taker.height) caught=true;
      }
      expect(bent).toBe(true);
      expect(caught).toBe(true);
      expect(peak).toBeCloseTo(taker.height+.13);
      expect(m.possessing).toBe(taker);
      expect(taker.z*flank).toBeGreaterThan(HALF_WIDTH);
      expect(Math.cos(taker.facing)*flank).toBeLessThan(-.95);
      start();
      m.update(1/60,Object.assign(new InputIntent(),{skipCollection:true}));
      expect(m.collectingEndBall).toBe(false);
      expect(m.state).toBe(FootballState.THROW_IN);
      expect(m.possessing?.throwPreparing).toBe(true);
      const thrower=m.possessing!;
      const rig=thrower.mesh!.userData.rig;
      m.update(1/60,Object.assign(new InputIntent(),{pass:true,passHold:.52}));
      for(let i=0;i<6;i++) m.update(1/60,new InputIntent());
      expect(m.ball.ownerId).toBe(thrower.id);
      expect(m.ball.z*flank).toBeGreaterThan(thrower.z*flank);
      const back=rig.leftArm.rotation.x;
      expect(back).toBeLessThan(-2.6);
      for(let i=0;i<7;i++) m.update(1/60,new InputIntent());
      expect(m.ball.vz*flank).toBeLessThan(0);
      expect(thrower.throwPreparing).toBe(false);
      expect(rig.rightArm.rotation.x).toBeGreaterThan(back+.2);
      for(let i=0;i<12;i++) m.update(1/60,new InputIntent());
      expect(rig.leftArm.rotation.x).toBeGreaterThan(-1.6);
      expect(rig.rightArm.rotation.x).toBeCloseTo(rig.leftArm.rotation.x);
    } finally {m.dispose();}
  });

  it("celebrates an own goal with the scoring team and lands a single jump", async () => {
    const match = await watchFixture();
    try {
      const defender = match.away.players.find(p=>!p.isGK)!;
      match.ball.lastTouchId = defender.id;
      match["registerGoal"]("home");
      const leader = match["celebrationLeader"]!;
      expect(leader.side).toBe("home");
      expect(defender.celebrating).toBe(false);
      leader.celebrationKind = "jump";
      leader.celebrationPoseTime = .46;
      updatePlayerAnimation(leader,1/60,0);
      expect(leader.y).toBeGreaterThan(.35);
      leader.celebrationPoseTime = 2.5;
      updatePlayerAnimation(leader,1/60,2);
      expect(leader.y).toBe(0);
      match["endCelebration"]();
      expect(match.allPlayers().some(p=>p.celebrating)).toBe(false);
    } finally { match.dispose(); }
  });

  it.each([true,false])("releases the runner on clean contact (simulation %s)",async auto=>withSeededMathRandom(42,async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=auto ? FootballState.AUTOPLAY : FootballState.PLAYING;
      m.autoplay=auto;
      m["clearOwner"]();
      const runner=m.home.players.find(p=>p.position==="ST")!;
      const receiver=m.home.players.find(p=>!p.isGK && p!==runner)!;
      for (const p of m.allPlayers()) Object.assign(p,{x:28,z:23,vx:0,vz:0,kickTimer:0});
      Object.assign(runner,{x:0,z:0,facing:0});
      Object.assign(receiver,{x:0,z:10,facing:2.5});
      Object.assign(receiver.attrs,{control:94,vision:94,passing:94,composure:94});
      m.controlled=runner;
      m.ball.reset(0,0);
      m["takePossession"](runner);
      m["executePass"](runner,receiver,new InputIntent(),"short",{x:0,z:1});
      Object.assign(runner,{x:6,vx:5,kickTimer:0});
      Object.assign(m.ball,{x:0,z:9.6,vx:0,vz:8,y:.12});
      m["takePossession"](receiver);
      const input=new InputIntent();
      if (!auto) {
        input.pass=true;
        input.firstTimeAge=.15;
        receiver.firstTouchTimer=0;
      }
      m["handleActions"](input,1/60);
      expect(m.passTargetId).toBe(runner.id);
      expect(m["throughRunner"]).toBeNull();
      expect(m.ball.vx).toBeGreaterThan(0);
      expect(m.ball.vz).toBeLessThan(0);
      expect(m["combination"]).toBeNull();
    } finally {m.dispose();}
  }));

  it("allows the previous passer back into play only after a clear forward run", async () => {
    const match = await watchFixture();
    try {
      match.startPlay();
      match.state = FootballState.PLAYING;
      const runner = match.home.players.find(p => p.position === "ST")!;
      const receiver = match.home.players.find(p => !p.isGK && p !== runner)!;
      for (const p of match.away.players) { p.x = 28; p.z = 20; }
      runner.x = runner.z = receiver.x = 0;
      receiver.z = 10;
      match.ball.x = match.ball.z = 0;
      match["takePossession"](runner);
      match["executePass"](runner, receiver, new InputIntent(), "short", { x: 0, z: 1 });
      expect(match["combination"]?.runner.id).toBe(runner.id);
      match.ball.z = 10;
      match.ball.vx = match.ball.vz = 0;
      match["takePossession"](receiver);
      expect(match["passForbidIds"](receiver)).toContain(runner.id);
      runner.x = 7;
      runner.vx = 5;
      expect(match["passForbidIds"](receiver)).not.toContain(runner.id);
      const defender = match.away.players.find(p => !p.isGK)!;
      defender.x = 4;
      defender.z = 5;
      expect(match["passForbidIds"](receiver)).toContain(runner.id);
      match["takePossession"](defender);
      expect(match["combination"]).toBeNull();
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
      expect(match.figures.home.shots).toBe(1);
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
      for (const open of [false, true, false]) {
        stadium.syncRoofVisibility(new THREE.Vector3(0, 50, 0), true, open);
        for (const name of names) {
          const stand = stadium.group.getObjectByName(name)!;
          const roof = stand.getObjectByName("standRoof")!;
          const sign = roof.getObjectByName(name)!;
          expect(sign.parent).toBe(roof);
          expect(roof.visible).toBe(!open);
        }
      }
      for (const [x,z,hidden] of [[0,60,[3]],[0,-55,[0]],[-72,0,[1]],[75,0,[2]],[70,-52,[0,2]],[0,0,[]]] as const) {
        stadium.syncRoofVisibility(new THREE.Vector3(x,9,z));
        const camera = new THREE.Vector3(x,9,z);
        stadium.group.updateMatrixWorld(true);
        names.forEach((name,i)=>{
          const stand = stadium.group.getObjectByName(name)!;
          expect(stand.visible).toBe(true);
          const roof = stand.getObjectByName("standRoof") as THREE.Mesh;
          expect(roof.visible).toBe(true);
          const material = Array.isArray(roof.material) ? roof.material[0] : roof.material;
          expect(material.clippingPlanes?.some((plane: THREE.Plane) => plane.normal.y < 0)).toBe(hidden.some(n=>n===i));
        });
        expect(stadium.ads.group.children.every(ad => ad.visible)).toBe(true);
        expect(stadium.group.getObjectByName("Players' tunnel")!.children.length).toBeGreaterThan(12);
        for (const section of stadium.crowd.sections) {
          expect(section.mesh.visible).toBe(true);
          const mat = section.mesh.material as THREE.Material;
          for (const side of section.mesh.userData.sides) {
            const plane = stadium["sightlines"].get(side)!;
            expect(mat.clippingPlanes).toContain(plane);
            if (plane.normal.y >= 0) continue;
            // Every point on a camera-to-pitch ray must be outside the retained half-space.
            expect(plane.distanceToPoint(camera)).toBeLessThan(0);
            for (const tx of [-52,0,52]) for (const tz of [-34,0,34]) {
              expect(plane.distanceToPoint(new THREE.Vector3(tx,.11,tz))).toBeLessThan(0);
            }
          }
        }
      }
    } finally { match.dispose(); }
  });

  it("restores all terraces and boards for an overhead lens outside the pitch", async () => {
    const match = await watchFixture();
    try {
      const stadium = match.stadium;
      const camera = new THREE.Vector3(67,14,54);
      stadium.syncRoofVisibility(camera);
      const boards = stadium.ads.group.children as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>[];
      expect(boards.some(b => b.material.opacity < 1 && b.material.opacity > 0)).toBe(true);
      const roof = stadium.group.getObjectByName("standRoof")!;
      stadium.syncRoofVisibility(camera,true,true);
      expect(roof.visible).toBe(false);
      expect(stadium.crowd.sections.every(section => section.mesh.visible)).toBe(true);
      stadium.syncRoofVisibility(camera,true);
      expect(roof.visible).toBe(true);
      expect(boards.every(b => b.material.opacity === 1)).toBe(true);
      expect([...stadium["sightlines"].values()].every(p => p.normal.y > 0)).toBe(true);
      expect(stadium.ads.group.children.every(ad => ad.visible)).toBe(true);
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

  it("tracks the striker who collects a save until the next release",async ()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      const keeper=m.away.players.find(p=>p.isGK)!;
      const striker=m.home.players.find(p=>!p.isGK)!;
      m["clearOwner"]();
      Object.assign(striker,{x:42,z:5});
      m.ball.reset(42,5);
      m.ball.parriedBy=keeper.id;
      m["takePossession"](striker);
      expect(m.ball.reboundOwnerId).toBe(striker.id);
      m["clearOwner"]();
      expect(m.ball.reboundOwnerId).toBeNull();
    } finally {m.dispose();}
  });

  it.each(["pass","shoot"] as const)("sets the ball and uses the prepared foot on a held %s",async action=>{
    const m=await watchFixture();
    try {
      const {receiver:p}=userDelivery(m);
      m["takePossession"](p);
      Object.assign(p,{x:21,z:0,facing:Math.PI/2,firstTouchTimer:0,kickTimer:0,touchTimer:0});
      m.ball.reset(21.5,0);
      m.ball.ownerId=p.id;
      for(let i=1;i<=24;i++){
        const held=action==="shoot" ? {shootHeld:true,shootHold:i/60} : {passHeld:true,passHold:i/60};
        m.update(1/60,Object.assign(new InputIntent(),held));
      }
      const prep=p.kickPreparation!;
      expect(prep.shot).toBe(action==="shoot");
      expect(prep.load).toBe(1);
      const across=(m.ball.x-p.x)*Math.cos(p.facing)-(m.ball.z-p.z)*Math.sin(p.facing);
      expect(across*(prep.right?1:-1)).toBeGreaterThan(.04);
      m.update(1/60,Object.assign(new InputIntent(),{[action]:true,shootHold:.4,passHold:.4}));
      expect(p.strikeSetup?.right).toBe(prep.right);
      expect(p.kickSwingRight).toBe(prep.right);
      expect(p.kickPreparation).toBeUndefined();
      expect(p.hasBall).toBe(false);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("drives a 25m %s strike hard and low with a bounce before goal",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      const p=m[side].players.find(q=>!q.isGK)!;
      const dir=p.attackSign;
      Object.assign(p.attrs,{longShots:90,shotPower:94,composure:90});
      const fire=async(manual:boolean,aimY:number)=>{
        m.autoplay=!manual;
        m.state=manual ? FootballState.PLAYING : FootballState.AUTOPLAY;
        m.controlled=p;
        m["ballActor"].beginFrame();
        m["takePossession"](p);
        Object.assign(p,{x:p.oppGoalX()-25*dir,z:0,facing:dir*Math.PI/2,firstTouchTimer:0,kickTimer:0});
        m.ball.reset(p.x+.4*dir,0);
        const input=Object.assign(new InputIntent(),{shootHold:manual ? SHOT_PEAK*.5 : 1.05,aimX:.48,aimY});
        await withSeededMathRandom(42,()=>m["executeShot"](p,input,!manual,manual));
        const b=motionCopy(m.ball);
        const speed=Math.hypot(b.vx,b.vz);
        let peak=0;
        for(let i=0;i<120 && b.x*dir<HALF_LENGTH;i++){
          stepBall(b,1/60);
          peak=Math.max(peak,b.y);
        }
        expect(b.x*dir).toBeGreaterThanOrEqual(HALF_LENGTH);
        return {peak,speed,bounced:Number.isFinite(b.bounceAge),spin:Math.abs(m.ball.spinY)};
      };
      const dip=await fire(false,-.1);
      const low=await fire(false,-.8);
      expect(low.speed).toBeGreaterThan(dip.speed+1);
      expect(low.spin).toBeLessThan(dip.spin);
      expect(dip.peak).toBeGreaterThan(low.peak+.5);
      for(const drive of [low,await fire(true,0)]){
        expect(drive.speed).toBeGreaterThan(28);
        expect(drive.peak).toBeLessThan(1.15);
        expect(drive.bounced).toBe(true);
      }
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("reproduces a rising miss and a goal-bound 25m %s drive",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const p=m[side].players.find(q=>!q.isGK)!;
      const dir=p.attackSign;
      Object.assign(p.attrs,{longShots:90,shotPower:94,composure:90});
      const fire=async(aimY:number)=>{
        m["ballActor"].beginFrame();
        m["takePossession"](p);
        Object.assign(p,{x:p.oppGoalX()-25*dir,z:0,facing:dir*Math.PI/2,firstTouchTimer:0,kickTimer:0});
        m.ball.reset(p.x+.4*dir,0);
        const input=Object.assign(new InputIntent(),{shootHold:1.05,aimX:.48,aimY});
        await withSeededMathRandom(42,()=>m["executeShot"](p,input,true));
        expect(m["aftertouch"]).toBeFalsy();
        if (aimY<0) expect(m.ball.spinX).toBeLessThan(0);
        else expect(m.ball.spinX).toBeGreaterThan(0);
        const b=motionCopy(m.ball);
        expect(Math.hypot(b.vx,b.vz)).toBeGreaterThan(23);
        for(let i=0;i<120 && b.x*dir<HALF_LENGTH;i++) stepBall(b,1/60);
        expect(b.x*dir).toBeGreaterThanOrEqual(HALF_LENGTH);
        return b;
      };
      const driven=await fire(-.2);
      expect(driven.y).toBeLessThan(GOAL_HEIGHT);
      expect(Math.abs(driven.z)).toBeLessThan(GOAL_WIDTH/2);
      const rising=await fire(1);
      expect(rising.y).toBeGreaterThan(GOAL_HEIGHT);
    } finally {m.dispose();}
  });

  it.each(["home","away"] as const)("keeps a clean low %s angled drive below knee height",async side=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.AUTOPLAY;
      const p=m[side].players.find(q=>!q.isGK)!;
      m["takePossession"](p);
      const dir=p.attackSign;
      Object.assign(p,{x:p.oppGoalX()-13*dir,z:7,facing:Math.atan2(13*dir,-10),firstTouchTimer:0,kickTimer:0});
      m.ball.reset(p.x+.4*dir,6.8);
      const input=Object.assign(new InputIntent(),{shootHold:.38,aimX:-.9,aimY:-.85});
      await withSeededMathRandom(43,()=>m["executeShot"](p,input,false,false,1,"drive"));
      const b=motionCopy(m.ball);
      let peak=b.y;
      for(let i=0;i<100 && b.x*dir<HALF_LENGTH;i++) {
        stepBall(b,1/60);
        peak=Math.max(peak,b.y);
      }
      expect(b.x*dir).toBeGreaterThanOrEqual(HALF_LENGTH);
      expect(peak).toBeLessThan(.55);
      expect(b.z).toBeLessThan(0);
    } finally {m.dispose();}
  });

  it("keeps the same horizontal pace on low and rising AI drives",async()=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=true;
      m.state=FootballState.PLAYING;
      const p=m.home.players.find(q=>!q.isGK)!;
      const drive=(aimY:number)=>{
        m["ballActor"].beginFrame();
        m["takePossession"](p);
        Object.assign(p,{x:40,z:0,facing:Math.PI/2,firstTouchTimer:0,kickTimer:0});
        m.ball.reset(40.4,-.3);
        const input=Object.assign(new InputIntent(),{shootHold:.38,aimY});
        m["executeShot"](p,input,false,false,1,"drive");
        return Math.hypot(m.ball.vx,m.ball.vz);
      };
      const low=drive(-.65);
      expect(low).toBeGreaterThan(10);
      expect(drive(.55)).toBeCloseTo(low,4);
    } finally {m.dispose();}
  });

  it.each(["shot","cross"])("matches %s spin to the striking boot on either side",async kind=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.PLAYING;
      const p=m.home.players.find(p=>!p.isGK)!;
      for (const sign of [-1,1]) {
        m["ballActor"].beginFrame();
        m["takePossession"](p);
        Object.assign(p,{x:20,z:0,facing:Math.PI/2,firstTouchTimer:0,kickTimer:0});
        m.ball.reset(20.4,-sign*.55);
        const input=Object.assign(new InputIntent(),{shootHold:.38,passHold:.6});
        if (kind==="shot") m["executeShot"](p,input,false,true);
        else m["executePass"](p,null,input,"cross",{x:1,z:0});
        expect(p.strikeSetup?.right).toBe(sign>0);
        expect(p.kickSwingRight).toBe(sign>0);
        expect(m.ball.spinY*sign).toBeGreaterThan(0);
      }
    } finally {m.dispose();}
  });

  it.each([
    ["pull",false,36,true], ["charge",true,36,true],
    ["shoulder",false,38,false], ["pull",true,35.99,false],
  ] as const)("judges %s at contact with ends flipped %s at %s without a dive",async(kind,flipped,x,penalty)=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.state=FootballState.AUTOPLAY;
      m.endsFlipped=flipped;
      const dir=flipped?-1:1;
      for (const q of m.allPlayers()) q.attackSign=q.side==="home"?dir:-dir;
      const p=m.home.players.find(q=>!q.isGK)!;
      const defender=m.away.players.find(q=>!q.isGK)!;
      m["takePossession"](p);
      p.x=dir*36.3;
      p.z=4;
      m.ball.reset(p.x+.25*dir,p.z);
      p.challenge={kind,defender,x:x*dir,z:p.z,remaining:.25};
      m.update(1/60,new InputIntent());
      expect(m.state).toBe(penalty?FootballState.PENALTY:FootballState.AUTOPLAY);
      if (penalty) {
        expect(m.restartSide).toBe("home");
        expect(m.ball.x).toBeCloseTo(dir*(HALF_LENGTH-11));
        expect(m["advantage"]).toBeNull();
      }
    } finally { m.dispose(); }
  });

  it.each(["pull","charge","shoulder","none","second"] as const)("judges a dive after %s",async kind=>{
    const m = await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      const p=m.home.players.find(p=>!p.isGK)!;
      const defender=m.away.players.find(p=>!p.isGK)!;
      m.controlled=p;
      m["takePossession"](p);
      p.x=kind==="charge"?24:44;
      p.z=0;
      p.yellowCards=kind==="second"?1:0;
      m.ball.reset(p.x+.4,0);
      if (kind!=="none" && kind!=="second") p.challenge={kind,defender,x:p.x,z:p.z,remaining:.25};
      m.update(1/60,Object.assign(new InputIntent(),{attemptDive:true}));
      expect(p.prone).toBe(true);
      for(let i=0;i<39;i++) m.update(1/60,new InputIntent());
      expect(p.prone).toBe(false);
      const simulation=kind!=="pull" && kind!=="charge";
      expect(m.state).toBe(kind==="pull"?FootballState.PENALTY:FootballState.FREE_KICK);
      expect(m.restartSide).toBe(simulation?"away":"home");
      expect(m["indirectRestart"]).toBe(simulation);
      expect(p.yellowCards).toBe(simulation?1:0);
      expect(p.sentOff).toBe(kind==="second");
    } finally {m.dispose();}
  });

  it.each([.85,1.6])("requires arm's reach on a manual pull at %s metres",async distance=>{
    const m=await watchFixture();
    try {
      m.startPlay();
      m.autoplay=false;
      m.state=FootballState.PLAYING;
      const d=m.home.players.find(p=>!p.isGK)!;
      const runner=m.away.players.find(p=>!p.isGK)!;
      m.controlled=d;
      m["takePossession"](runner);
      Object.assign(d,{x:-42+distance,z:0,facing:-Math.PI/2});
      Object.assign(runner,{x:-42,z:0,vx:-7,facing:-Math.PI/2});
      m.ball.reset(-42.5,0);
      m.update(1/60,Object.assign(new InputIntent(),{pull:true,anyGameplay:true}));
      expect(d.reachTime).toBeGreaterThan(0);
      expect(runner.prone).toBe(distance<1);
      if (distance<1) {
        for (let i=0;i<39;i++) m.update(1/60,new InputIntent());
        expect(m.state).toBe(FootballState.PENALTY);
        expect(m.restartSide).toBe("away");
      } else expect(m.state).toBe(FootballState.PLAYING);
    } finally { m.dispose(); }
  });

  it("discards a held shot when the ball changes hands",async()=>{
    const match=await watchFixture();
    try {
      match.startPlay();
      match.state=FootballState.AUTOPLAY;
      const carrier=match.home.players.find(p=>!p.isGK)!;
      match["takePossession"](carrier);
      match["readShotButton"](Object.assign(new InputIntent(),{shootHeld:true,shootPressed:true,shootHold:.8}));
      expect(carrier.windUp).toBeGreaterThan(0);
      match["takePossession"](match.away.players.find(p=>!p.isGK)!);
      const release=match["readShotButton"](Object.assign(new InputIntent(),{shoot:true,shootHold:.8}));
      expect(release.shoot).toBe(false);
      expect(carrier.windUp).toBe(0);
    } finally {match.dispose();}
  });

  it.each([true,false])("charges on hold, releases once and cancels an overhold, autoplay %s",async auto=>{
    const match=await watchFixture();
    try {
      match.startPlay();
      match.autoplay=auto;
      match.state=auto ? FootballState.AUTOPLAY : FootballState.PLAYING;
      const p=match.home.players.find(p=>!p.isGK)!;
      match.controlled=p;
      match["takePossession"](p);
      p.firstTouchTimer=p.kickTimer=0;
      const press=(t:number,held=true)=>{
        const input=Object.assign(new InputIntent(),{shootHeld:held,shoot:!held,shootPressed:t===.05,shootHold:t});
        match["handleActions"](match["readShotButton"](input),1/60);
      };
      press(.05);
      press(1.15);
      expect(match.shootCharge).toBeCloseTo(1);
      press(1.55);
      expect(match.shootCharge).toBeCloseTo(.5);
      expect(p.windUp).toBeCloseTo(.5);
      expect(match.stats.shots).toBe(0);
      press(2);
      press(2,false);
      expect(match.stats.shots).toBe(0);
      expect(match.shootCharge).toBe(0);
      press(.05);
      press(.7);
      press(.7,false);
      expect(match.stats.shots).toBe(1);
      expect(p.windUp).toBe(0);
    } finally {match.dispose();}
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
      input.shoot = true;
      input.shootHold = .65;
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
      expect(carrier.foulReaction?.kind).toBe("check");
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
          input.shoot = !action;
          input.shootHold = action ? 0 : .65;
          input.anyGameplay = true;
          match.updateWatchControl(1/60,input);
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
