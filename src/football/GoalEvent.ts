export interface GoalEvent {
  scoringTeam: "home" | "away";
  scorerId: string;
  ownGoal?: boolean;
  period?: 1 | 2;
  scorerName: string;
  scorerNumber: number;
  assistId?: string;
  gameTime: number;
  homeScore: number;
  awayScore: number;
  shotType: import("./ball/AerialFinish").FinishKind | "open" | "header" | "setpiece";
  venueId: string;
}

export function createGoalEvent(partial: GoalEvent): GoalEvent {
  return { ...partial };
}

export function goalMinuteLabel(elapsed: number, duration: number, period?: 1 | 2): string {
  const mins = Math.max(1, Math.ceil(elapsed * 90 / Math.max(1, duration) - 1e-9));
  if (period && mins > period*45) return `${period*45}+${mins-period*45}'`;
  return `${mins}'`;
}
