/** @vitest-environment jsdom */
/**
 * Set VITE_PROBE_FRESH=1 for the independent 24-fixture panel.
 * VITE_PROBE_MATCHES=24 npm test -- _PenaltyFrequencyProbe
 */
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { GameDatabase } from "../../core/Database";
import { EventBus } from "../../core/EventBus";
import { SaveManager } from "../../core/SaveManager";
import { InputIntent } from "../controls/InputIntent";
import { MatchCamera } from "../camera/MatchCamera";
import { breakaway } from "../ai/BoxCarry";
import { throughBallAim, throughWindow, passingLaneQuality } from "../ai/PassingAI";
import { offsideLineX } from "../rules/Offside";
import { Match } from "../Match";
import { FootballState } from "../FootballState";
import { outOfPitch } from "../ball/BallPhysics";
import { HALF_LENGTH, PENALTY_AREA_LENGTH, PENALTY_AREA_WIDTH, PENALTY_SPOT } from "../constants";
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
    const counts = {technical:0, cutbackShots:0, centralCutbackShots:0, waveShots:0, retained:0, secondWave:0, supportedShots:0, supported:0, entries:0, contested:0, boxSlides:0, boxPullsOrCharges:0,
      shots:0, boxShots:0, centralShots:0, openCentral:0, distant:0};

    // Count the first outcome of each non-penalty SHOT. A parry followed
    // by a rebound shot must not credit both attempts with the same goal.
    const outcomes = () => ({goal:0, save:0, block:0, frame:0, out:0, other:0});
    const causes={rescue:0,presser:0,interception:0,contact:0,other:0};
    const boxContacts={rescue:0,presser:0,interception:0};
    let ballOver105cm=0;
    const deliveries=()=>({attempts:0,aimedCentral:0,received:0,central:0});
    const service={through:deliveries(),cutback:deliveries()};
    // Classify by the intended meeting point. Existing service stats
    // also count level passes from the wing as cutbacks.
    const spot={options:0,tracked:0,screened:0,goalSide:0};
    const coverage={runners:0,tracked:0,close:0,goalSide:0};
    const boxPass={square:0,squareReceived:0,pullback:0,pullbackReceived:0};
    const results = {all:outcomes(), duel:outcomes(), openCentral:outcomes(), wideBox:outcomes(), supported:outcomes()};
    const audit={shortOfBox:0,wideOfCentre:0,centralTargets:0,centralTaken:0,centralLost:0,
      deepReturns:0,duelReturns:0,uncoveredReturns:0,duelSquares:0,duelShots:0,
      projections:0,offside:0,shortRun:0,behindLine:0,blocked:0,notReady:0,viable:0};
    let penalties = 0;
    let penGoals = 0;
    let taken = 0;
    let openSupport=0;
    let goals = 0;
    let fouls = 0;
    const duration = 180;
    const keeper = {catches:0, advances:0, waves:0, bounces:0, quick:0, delayed:0,
      back:0, roof:0, side:0, maxAdvance:0};

    const teams = [...db.teams.values()].filter((t) => t.teamType === "CURRENT_TEAM");
    const fresh=import.meta.env.VITE_PROBE_FRESH==="1";
    // Use 48 different clubs, excluding every club in the original 24.
    const original=new Set(Array.from({length:24},(_,i)=>[teams[i]!.id,teams[(i*3+7)%teams.length]!.id]).flat());
    const pool=teams.filter(t=>!original.has(t.id));
    if(fresh) expect(pool.length).toBeGreaterThanOrEqual(2*matchCount);
    for (let m = 0; m < matchCount; m++) {
      const events = new EventBus();
      const before = {...counts, penalties, penGoals, goals};
      const seed = (fresh ? 262137 : 137) + m * 4099;
      const home = fresh ? pool[2*m]! : teams[m % teams.length]!;
      const away = fresh ? pool[2*m+1]! : teams[(m * 3 + 7) % teams.length]!;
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
          // Track the intended receiver, including a first-time shot
          // which bypasses takePossession. Exclude crosses and one-twos.
          // Sample one scan per quarter-second of settled possession. These
          // counts are projected options, not distinct passes or chances.
          const think=match["thinkAttack"].bind(match);
          let scan="";
          match["thinkAttack"]=(p,dt)=>{
            const dir=p.attackSign, depth=p.x*dir;
            const key=p.id+":"+Math.floor(match["possessionTime"]*4);
            if (depth>=5 && depth<=35 && Math.abs(p.z)<=17 && key!==scan && !p.isGK) {
              scan=key;
              const opp=match["opponentsOf"](p);
              const line=Math.max(0,match.ball.x*dir,offsideLineX(opp,dir)*dir);
              for (const q of match[p.side].players) {
                if(q===p || q.isGK || q.sentOff || q.x*dir<23 || Math.abs(q.z)>14 || p.distTo(q.x,q.z)>25) continue;
                const aim=throughBallAim(p,q,opp);
                if(aim.x*dir<HALF_LENGTH-16.5 || Math.abs(aim.z)>7) continue;
                audit.projections++;
                const gap=line-q.x*dir;
                if(gap< -1e-6) audit.offside++;
                else if((q.x-p.x)*dir<5) audit.shortRun++;
                else if(gap>5 || aim.x*dir<line+1) audit.behindLine++;
                else if(passingLaneQuality(p,aim.x,aim.z,opp,.55)<.55) audit.blocked++;
                else if(throughWindow(p,q,opp,match.ball.x,aim)>0) audit.viable++;
                else audit.notReady++;
              }
            }
            think(p,dt);
          };
          let cutback: {id:string; until:number} | undefined;
          let flight: {box?:"square"|"pullback";central:boolean;id:string; dir:number; kind?:keyof typeof service} | undefined;
          const pass=match["executePass"].bind(match);
          match["executePass"]=(...args)=>{
            const [from,target,,type]=args;
            const dir=from.attackSign, depth=HALF_LENGTH-from.x*dir;
            const rivals=match["opponentsOf"](from);
            const duel=breakaway(from,rivals,match["possessionTime"]);
            if(target && !from.isGK && depth>0 && depth<=25 && Math.abs(from.z)<=12) {
              const retreat=(from.x-target.x)*dir;
              if(retreat>6) {
                audit.deepReturns++;
                if(duel) audit.duelReturns++;
                const open=!rivals.some(q=>!q.isGK && !q.sentOff && (q.x-from.x)*dir>0 &&
                  Math.abs(q.z-from.z*(1-(q.x-from.x)*dir/depth))<1.6);
                if(open) audit.uncoveredReturns++;
                console.log("RETURN_PASS",JSON.stringify({seed,depth,from:from.z,retreat,to:target.z,type,open,duel:!!duel}));
              }
              if (duel && Math.abs(retreat)<=3 && Math.abs(target.z)<=7) audit.duelSquares++;
            }
            cutback=undefined;
            pass(...args);
            flight=undefined;
            const landing=match["longPassLanding"];
            if (!target || !landing || match["passTargetId"]!==target.id) return;
            const kind=type==="through" ? "through" :
              landing.fromZ!==undefined && !landing.cross ? "cutback" : undefined;
            let box:"square"|"pullback"|undefined;
            if(type==="short" && depth>0 && depth<=PENALTY_AREA_LENGTH && Math.abs(from.z)<=PENALTY_AREA_WIDTH/2 &&
                Math.abs(from.z-landing.z)>=3 && Math.abs(landing.z)<=12 && landing.x*dir>=34) {
              const retreat=(from.x-landing.x)*dir;
              box=retreat>2 && retreat<=10 ? "pullback" : Math.abs(retreat)<=2 ? "square" : undefined;
              if(box) boxPass[box]++;
            }
            if(!kind && !box) return;
            const central=landing.x*dir>=HALF_LENGTH-16.5 && Math.abs(landing.z)<=7;
            flight={id:target.id,dir,kind,central,box};
            if(!kind) return;
            service[kind].attempts++;
            if(kind==="cutback" && import.meta.env.VITE_PROBE_MATCHES)
              console.log("CUTBACK_AIM",JSON.stringify({seed,from:[from.x*dir,from.z],runner:[target.x*dir,target.z],
                velocity:[target.vx*dir,target.vz],aim:[landing.x*dir,landing.z]}));
            if(central) service[kind].aimedCentral++;
            if(kind==="through") {
              if(landing.x*dir<HALF_LENGTH-16.5) audit.shortOfBox++;
              else if(!central) audit.wideOfCentre++;
              else audit.centralTargets++;
            }
          };
          const receive=(id:string)=>{
            if (flight?.id===id) {
              if(flight.box) boxPass[flight.box==="square"?"squareReceived":"pullbackReceived"]++;
              if(!flight.kind) {flight=undefined; return;}
              const counter=service[flight.kind];
              counter.received++;
              if (flight.kind==="cutback") {
                cutback={id,until:steps+2/step};
                if(import.meta.env.VITE_PROBE_MATCHES)
                  console.log("CUTBACK_CONTACT",JSON.stringify({seed,x:match.ball.x*flight.dir,z:match.ball.z}));
              }
              if(flight.kind==="through" && flight.central) audit.centralTaken++;
              if (match.ball.x*flight.dir>=HALF_LENGTH-16.5 && Math.abs(match.ball.z)<=7) counter.central++;
            }
            flight=undefined;
          };
          const take=match["takePossession"].bind(match);
          match["takePossession"]=(...args)=>{
            const intended=flight && match["passTargetId"]===args[0].id;
            take(...args);
            if (intended && match.possessing===args[0]) receive(args[0].id);
            else flight=undefined;
          };
          // Track the reason for committing, even if a pass has been
          // controlled by the time a sliding defender reaches the player.
          const starts=new Map<string,keyof typeof boxContacts>();
          const begin=match["beginSlideChallenge"].bind(match);
          match["beginSlideChallenge"]=(p,timed,rescue)=>{
            const wasSliding=p.sliding;
            const kind=rescue ? "rescue" : match.possessing ? "presser" : "interception";
            begin(p,timed,rescue);
            if (!wasSliding && p.sliding) starts.set(p.id,kind);
          };
          const slide = match["applySlideOutcome"].bind(match);
          match["applySlideOutcome"] = (p, carrier, result) => {
            if (carrier && inPenaltyArea(carrier.x,carrier.z,p.side,match.endsFlipped)) {
              counts.boxSlides++;
              const origin=starts.get(p.id);
              if (origin) boxContacts[origin]++;
            }
            slide(p, carrier, result);
          };
          // A whistle clears the carrier before the next simulation sample.
          const award = match["awardTackleFoul"].bind(match);
          match["awardTackleFoul"] = (offender, victim, card, spot) => {
            if (victim && spot && !spot.simulation && inPenaltyArea(spot.x,spot.z,offender.side,match.endsFlipped)) {
              counts.boxPullsOrCharges++;
            }
            const distance=offender.distTo(match.ball.x,match.ball.z);
            award(offender, victim, card, spot);
            if (match.state===FootballState.PENALTY) {
              const kind=spot ? "contact" : starts.get(offender.id) ?? "other";
              causes[kind]++;
              if (!spot && distance>1.05) ballOver105cm++;
            }
          };
          let entry: string | undefined;
          const sampled=new Set<string>();
          let lastCarrier:string|undefined;
          let contested = false;
          // Keep the instant-of-entry count intact. Separately track the first
          // new teammate to join the original carrier before release, within 2 s.
          // Track the first arrival until the same carrier shoots or loses control.
          let arrival: {carrier:string; runner:string} | undefined;
          let wave: { carrier:string; until:number; initial:Set<string> } | undefined;
          // Follow the actual attempt, not an arbitrary time window that can
          // credit a rebound or a goal from the next attack to the penalty.
          let pending: (keyof typeof results)[] = [];
          const resolve=(key:keyof ReturnType<typeof outcomes>)=>{
            for (const group of pending) results[group][key]++;
            pending=[];
          };
          events.on("SAVE",()=>resolve("save"));
          // NEAR_MISS also fires for a close miss during restart checks.
          let checkingExit=false;
          events.on("NEAR_MISS",()=>{ if (!checkingExit) resolve("frame"); });
          const check=match["checkRestarts"].bind(match);
          match["checkRestarts"]=()=>{
            const out=pending.length && outOfPitch(match.ball);
            checkingExit=true;
            check();
            checkingExit=false;
            if (out) resolve("out");
          };
          const intercept=match["handleInterceptions"].bind(match);
          match["handleInterceptions"]=()=>{
            const shot=match["incomingShot"], last=match.ball.lastTouchId;
            intercept();
            if (shot && last!==match.ball.lastTouchId) resolve("block");
          };
          let taker: string | undefined;
          const startShot = match["startShot"].bind(match);
          match["startShot"] = p => {
            taker = match.state === FootballState.PENALTY ? p.id : undefined;
            if (taker) taken++;
            startShot(p);
          };
          events.on("GOAL", ({scorerId}) => {
            resolve("goal");
            if (taker === scorerId && match.lastGoal?.shotType === "setpiece") penGoals++;
            taker=undefined;
          });
          // SHOT events exclude penalty kicks in the live engine.
          events.on("SHOT", ({playerId}) => {
            receive(playerId);
            const p = match.allPlayers().find(q => q.id === playerId)!;
            // Freeze the original approach angle for comparisons across AI revisions.
            const approach=(p.oppGoalX()-p.x)*p.attackSign;
            const duel=Math.abs(p.z)<=Math.min(11,2+approach*.72) &&
              breakaway(p,match["opponentsOf"](p),match["possessionTime"]);
            const depth = HALF_LENGTH - p.attackSign * match.ball.x;
            const distance = Math.hypot(depth, match.ball.z);
            resolve("other");
            pending=["all"];
            if(duel) { audit.duelShots++; pending.push("duel"); }
            const afterCutback=cutback?.id===playerId && steps<=cutback.until;
            if(afterCutback) counts.cutbackShots++;
            cutback=undefined;
            counts.shots++;
            if (distance >= 22) counts.distant++;
            if (inPenaltyArea(match.ball.x, match.ball.z, p.side==="home"?"away":"home", match.endsFlipped)) {
              counts.boxShots++;
              if (arrival?.carrier===p.id) {
                counts.waveShots++;
                const runner=match[p.side].players.find(q=>q.id===arrival?.runner);
                if(runner && !runner.sentOff && inPenaltyArea(runner.x,runner.z,p.side==="home"?"away":"home",match.endsFlipped))
                  counts.retained++;
                arrival=undefined;
              }
              if (match[p.side].players.some(q=>q!==p && !q.sentOff && !q.isGK &&
                  inPenaltyArea(q.x,q.z,p.side==="home"?"away":"home",match.endsFlipped))) {
                counts.supportedShots++;
                pending.push("supported");
              }
              if (Math.abs(match.ball.z)>7) pending.push("wideBox");
              if (distance <= 14 && Math.abs(match.ball.z)<=7) {
                if(afterCutback) counts.centralCutbackShots++;
                counts.centralShots++;
                if (!match["opponentsOf"](p).some(q=>!q.sentOff && !q.isGK && q.distTo(p.x,p.z)<2)) {
                  counts.openCentral++;
                  pending.push("openCentral");
                }
              }
            }
          });
          const hitNet=match.stadium.hitNet.bind(match.stadium);
          match.stadium.hitNet=hit=>{ keeper[hit.panel]++; hitNet(hit); };
          let observed=0, startX=0, advanced=false, waved=false, bounced=false, releasing=false;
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
            const owner=match.possessing;
            if(match["catches"]!==observed && owner?.isGK){
              observed=match["catches"];
              keeper.catches++;
              startX=owner.x;
              advanced=waved=bounced=releasing=false;
            }
            if(owner?.isGK && owner.keeperCarry){
              const travel=(owner.x-startX)*owner.attackSign;
              keeper.maxAdvance=Math.max(keeper.maxAdvance,travel);
              if(!advanced && travel>1){ keeper.advances++; advanced=true; }
              if(!waved && owner.keeperCarry.wave>.5){ keeper.waves++; waved=true; }
              if(!bounced && owner.keeperCarry.drop>.75){ keeper.bounces++; bounced=true; }
            }
            if(owner?.isGK && owner.distribution && !releasing && observed>0){
              releasing=true;
              if(match.possessionTime<2) keeper.quick++;
              else keeper.delayed++;
            }
            if (flight && match["passTargetId"]!==flight.id) flight=undefined;
            const p = match.possessing;
            if (cutback && (steps>cutback.until || (p && p.id!==cutback.id))) cutback=undefined;
            if (!p || p.id!==arrival?.carrier) arrival=undefined;
            if (!p || p.id!==wave?.carrier || steps>wave.until) wave=undefined;
            if(!p || p.id!==lastCarrier) sampled.clear();
            if (match.state !== FootballState.AUTOPLAY && match.state !== FootballState.PLAYING) entry = undefined;
            else if (p && inPenaltyArea(p.x,p.z,p.side==="home"?"away":"home",match.endsFlipped)) {
              // Count each trailing option once per wide carry near the spot.
              lastCarrier=p.id;
              if(Math.abs(p.z)>=6 && p.x*p.attackSign>=40) for(const q of match[p.side].players){
                const back=(p.x-q.x)*p.attackSign;
                if(q===p || q.sentOff || q.isGK || q.prone || sampled.has(q.id) || back<2 ||
                    Math.abs(q.z-p.z)<4 || q.distTo((HALF_LENGTH-PENALTY_SPOT)*p.attackSign,0)>5) continue;
                sampled.add(q.id);
                spot.options++;
                const defenders=match["opponentsOf"](p).filter(r=>!r.isGK && !r.sentOff && !r.prone);
                if(defenders.some(r=>r.trackedRunnerId===q.id)) spot.tracked++;
                if(defenders.some(r=>r.distTo(q.x,q.z)<3 && (r.x-q.x)*p.attackSign>=0)) spot.goalSide++;
                if(passingLaneQuality(p,q.x,q.z,defenders,.35)<=.32) spot.screened++;
              }
              if (entry !== p.side) {
                counts.entries++;
                // Count an onside square pass or cutback even when the runner
                // is just outside the area as the carrier crosses the line.
                const rivals=match["opponentsOf"](p), dir=p.attackSign;
                const limit=Math.max(offsideLineX(rivals,dir)*dir,match.ball.x*dir);
                // Sample each central option once on a wide entry. A tracking
                // assignment alone does not guarantee a defender has recovered.
                if(Math.abs(p.z)>=7) for(const q of match[p.side].players){
                  if(q===p || q.isGK || q.sentOff || q.prone || q.sliding || q.x*dir>limit ||
                      q.x*dir<30 || Math.abs(q.z)>12 || Math.abs(q.z-p.z)<3) continue;
                  coverage.runners++;
                  if(rivals.some(r=>r.trackedRunnerId===q.id)) coverage.tracked++;
                  const close=rivals.filter(r=>!r.sentOff && !r.isGK && r.distTo(q.x,q.z)<3);
                  if(close.length) coverage.close++;
                  if(close.some(r=>(r.x-q.x)*dir>=0)) coverage.goalSide++;
                }
                if(match[p.side].players.some(q=>{
                  if(q===p || q.isGK || q.sentOff || q.prone || q.sliding || q.x*dir>limit) return false;
                  const behind=(p.x-q.x)*dir, gap=p.distTo(q.x,q.z);
                  return behind>=-2 && behind<=7 && gap>=3 && gap<=15 && Math.abs(q.z)<=14 &&
                    passingLaneQuality(p,q.x,q.z,rivals,.35)>.32 &&
                    !rivals.some(r=>!r.sentOff && r.distTo(q.x,q.z)<1.6);
                })) openSupport++;
                entry=p.side;
                contested=false;
                const initial=new Set(match[p.side].players.filter(q=>q!==p && !q.sentOff && !q.isGK &&
                    inPenaltyArea(q.x,q.z,p.side==="home"?"away":"home",match.endsFlipped)).map(q=>q.id));
                if (initial.size) counts.supported++;
                wave={carrier:p.id,until:steps+2/step,initial};
              } else if (wave) {
                const runner=match[p.side].players.find(q=>q!==p && !q.sentOff && !q.isGK &&
                  !wave!.initial.has(q.id) && inPenaltyArea(q.x,q.z,p.side==="home"?"away":"home",match.endsFlipped));
                if(runner) {
                  counts.secondWave++;
                  arrival={carrier:p.id,runner:runner.id};
                  wave=undefined;
                }
              }
              if (!contested && match["opponentsOf"](p).some(q=>!q.isGK && !q.sentOff && q.distTo(p.x,p.z)<2)) {
                contested=true;
                counts.contested++;
              }
            } else if (p || Math.abs(match.ball.x)<HALF_LENGTH-16.5) entry=undefined;
            if (!entry) { wave=undefined; arrival=undefined; }
            if (match.state === FootballState.PENALTY && lastState !== FootballState.PENALTY) {
              penalties += 1;
            }
            if (!match["incomingShot"]) {
              taker=undefined;
              if (pending.length) resolve("other");
            }
            lastState = match.state;
          }
          resolve("other");
          expect(match.state).toBe(FootballState.FULL_TIME);
          goals += match.homeScore + match.awayScore;
          if (import.meta.env.VITE_PROBE_MATCHES) {
            const totals = {...counts, penalties, penGoals, goals};
            const metrics = Object.fromEntries((Object.keys(totals) as (keyof typeof totals)[])
              .map(key=>[key, totals[key]-before[key]]));
            console.log("CHANCE_FIXTURE",JSON.stringify({seed,home:home.id,away:away.id,homeName:home.name,awayName:away.name,homeGoals:match.homeScore,awayGoals:match.awayScore,...metrics}));
          }
        });
      } finally { match.dispose(); }
    }

    for (const [group,total] of [[results.all,counts.shots],[results.openCentral,counts.openCentral],
      [results.duel,audit.duelShots],[results.supported,counts.supportedShots]] as const)
      expect(Object.values(group).reduce((a,b)=>a+b,0)).toBe(total);
    for (const counts of Object.values(service)) {
      expect(counts.central).toBeLessThanOrEqual(counts.received);
      expect(counts.received).toBeLessThanOrEqual(counts.attempts);
    }
    expect(Object.values(causes).reduce((a,b)=>a+b,0)).toBe(penalties);
    console.log("PENALTY_CAUSES",JSON.stringify({causes,boxContacts,ballOver105cm}));
    audit.centralLost=audit.centralTargets-audit.centralTaken;
    expect(audit.shortOfBox+audit.wideOfCentre+audit.centralTargets).toBe(service.through.attempts);
    console.log("BREAK_PROBE",JSON.stringify(audit));
    expect(boxPass.squareReceived).toBeLessThanOrEqual(boxPass.square);
    expect(boxPass.pullbackReceived).toBeLessThanOrEqual(boxPass.pullback);
    expect(coverage.goalSide).toBeLessThanOrEqual(coverage.close);
    expect(coverage.tracked).toBeLessThanOrEqual(coverage.runners);
    console.log("SPOT_MARK",JSON.stringify(spot));
    console.log("BOX_MARK",JSON.stringify(coverage));
    console.log("BOX_PASS",JSON.stringify(boxPass));
    console.log("SERVICE_PROBE",JSON.stringify(service));
    console.log("SHOT_OUTCOMES", JSON.stringify(results));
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
      openSupport,
      goalsPerMatch: +(goals / matchCount).toFixed(2),
    };
    // eslint-disable-next-line no-console
    console.log("KEEPER_NET_PROBE",JSON.stringify(keeper));
    console.log("PENALTY_PROBE", JSON.stringify(report));
    expect(counts.shots).toBeGreaterThan(0);
    expect(counts.centralCutbackShots).toBeLessThanOrEqual(counts.cutbackShots);
    expect(counts.cutbackShots).toBeLessThanOrEqual(service.cutback.received);
    expect(counts.retained).toBeLessThanOrEqual(counts.waveShots);
    expect(counts.waveShots).toBeLessThanOrEqual(counts.secondWave);
    expect(counts.secondWave).toBeLessThanOrEqual(counts.entries);
    expect(counts.supportedShots).toBeLessThanOrEqual(counts.boxShots);
    expect(penGoals).toBeLessThanOrEqual(taken);
    expect(taken).toBeLessThanOrEqual(penalties);
    expect(counts.boxPullsOrCharges).toBeLessThanOrEqual(penalties);
  }, 60_000 * matchCount);
});
