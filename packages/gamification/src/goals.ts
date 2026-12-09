export interface DailyGoalState {
  target: number;
  done: number;
  completed: boolean;
  progress: number;
}

export function dailyGoalState(answeredToday: number, target: number): DailyGoalState {
  const t = Math.max(1, target);
  return {
    target: t,
    done: answeredToday,
    completed: answeredToday >= t,
    progress: Math.min(1, answeredToday / t),
  };
}

export const WEEKLY_GOAL_ACTIVE_DAYS = 5;

export interface WeeklyGoalState {
  target: number;
  activeDays: number;
  completed: boolean;
  progress: number;
}

export function weeklyGoalState(activeDaysThisWeek: number, target = WEEKLY_GOAL_ACTIVE_DAYS): WeeklyGoalState {
  return {
    target,
    activeDays: activeDaysThisWeek,
    completed: activeDaysThisWeek >= target,
    progress: Math.min(1, activeDaysThisWeek / target),
  };
}
