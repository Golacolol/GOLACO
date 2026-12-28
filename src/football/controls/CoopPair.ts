import type { Player } from "../players/Player";
import { cyclePlayer } from "../players/PlayerSelection";
import type { InputIntent } from "./InputIntent";
import type { LocalOptions } from "./LocalPlayers";

// The match engine follows a receiver. The two controllers stay with their
// footballers when the receiver is already being driven by the other seat.
export class CoopPair {
  p2Leads=false;
  runner!: Player;
  private previous?:Player;

  sync(lead:Player,team:Player[]) {
    if (lead===this.runner) {
      this.p2Leads=!this.p2Leads;
      this.runner=this.previous!;
    }
    this.previous=lead;
    if (!this.runner || this.runner===lead || this.runner.sentOff || this.runner.isGK || !team.includes(this.runner)) {
      this.runner=team.filter(p=>p!==lead && !p.sentOff && !p.isGK)
        .sort((a,b)=>a.distTo(lead.x,lead.z)-b.distTo(lead.x,lead.z))[0];
    }
  }

  switchRunner(team:Player[],lead:Player,ball:{x:number;z:number},input:InputIntent,mode:LocalOptions["secondSwitch"]) {
    if (input.switchPlayer && this.runner)
      this.runner=cyclePlayer(team.filter(p=>p!==lead && !p.isGK),lead.side,this.runner,ball.x,ball.z,input.switchDirection,mode);
  }

  seat(p:Player) { return (p===this.runner)!==this.p2Leads ? "P2" : "P1"; }
}
