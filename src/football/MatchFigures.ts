import { HALF_LENGTH, HALF_WIDTH } from "./constants";

type Side = "home" | "away";

function teamFigures() {
  return {
    seconds: 0, thirds: [0, 0, 0], channels: [0, 0, 0],
    passes: 0, shots: 0, onTarget: 0, offsides: 0, interceptions: 0, tackles: 0, saves: 0,
  };
}

function zone(value: number, extent: number) {
  return value < -extent / 3 ? 0 : value > extent / 3 ? 2 : 1;
}

export class MatchFigures {
  readonly home = teamFigures();
  readonly away = teamFigures();
  private attempt?: Side;

  sample(player: {side: Side; attackSign: number}, x: number, z: number, dt: number) {
    const team = this[player.side];
    team.seconds += dt;
    team.thirds[zone(x * player.attackSign, HALF_LENGTH)] += dt;
    team.channels[zone(z * player.attackSign, HALF_WIDTH)] += dt;
  }

  shot(side: Side) {
    this[side].shots++;
    this.attempt = side;
  }

  // Resolve each attempt once, including a parry which rolls over the line.
  resolve(target?: Side, keeper?: Side) {
    if (target && this.attempt === target) {
      this[target].onTarget++;
      if (keeper) this[keeper].saves++;
    }
    this.attempt = undefined;
  }
}
