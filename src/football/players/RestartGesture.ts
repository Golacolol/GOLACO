import type { RestartPlan } from "../Restarts";
import type { Player } from "./Player";

export interface RestartGesture {
  kind: "call" | "point" | "push" | "appeal" | "frustration";
  age: number;
  x: number;
  z: number;
  side: number;
}

// Pick local participants once, before they jog to their restart positions.
export function reactToExit(players: Player[], plan: RestartPlan, taker: Player,
  exitX: number, exitZ: number, lastId: string | null): void {
  const nearby = players.filter(p => p !== taker && !p.isGK && !p.sentOff && !p.prone &&
    !p.getUpTimer && !p.celebrating && !p.shotReaction && !p.foulReaction)
    .sort((a,b) => a.distTo(exitX,exitZ) - b.distTo(exitX,exitZ));
  const taking = nearby.find(p => p.side === plan.takingSide);
  const other = nearby.find(p => p.side !== plan.takingSide);
  function signal(p: Player | undefined, kind: RestartGesture["kind"], range: number,
    delay: number, x: number, z: number) {
    if (!p || p.distTo(exitX,exitZ) > range) return;
    const side = Math.sign(Math.sin(Math.atan2(x-p.x,z-p.z)-p.facing)) || 1;
    p.restartGesture = {kind,age:-delay,x,z,side};
  }
  if (plan.type === "THROW_IN") {
    signal(taking,"call",17,.22,plan.ballX,plan.ballZ);
    const challenger = nearby.find(p => p.id === lastId && p.side !== plan.takingSide);
    if (challenger && players.some(p => p.side === plan.takingSide && !p.sentOff && p.distTo(exitX,exitZ)<5))
      signal(challenger,"appeal",5,.05,exitX,exitZ);
  } else if (plan.type === "CORNER") {
    signal(taking,"call",24,.36,plan.ballX,plan.ballZ);
    if (other) signal(other,"point",24,.12,other.ownGoalX()+other.attackSign*7,-Math.sign(plan.ballZ)*4);
  } else if (plan.type === "GOAL_KICK") {
    if (taking) signal(taking,"push",24,.28,taking.x+taking.attackSign*20,0);
    if (!players.some(p => p.shotReaction)) signal(other,"frustration",17,.08,exitX,exitZ);
  }
}
