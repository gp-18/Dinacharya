"use client";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { Goal } from "@/lib/api";
import { type IsoDate, levelLabel } from "@/lib/format";
import { goalTree, progressText } from "@/lib/goals";

import { LEVEL_STYLE } from "./level";

/** The "Month → week → today" tree. A row opens the goal. */
export function GoalTree({ goals, today, onOpen }: { goals: Goal[]; today: IsoDate; onOpen: (goal: Goal) => void }) {
  return (
    <ul>
      {goalTree(goals).map(({ goal, depth }) => {
        const style = LEVEL_STYLE[goal.period];
        const dropped = goal.status === "dropped";
        return (
          <li key={goal.id} className="border-t border-border first:border-t-0">
            <button
              type="button"
              onClick={() => onOpen(goal)}
              className="flex min-h-14 w-full items-center gap-2.5 rounded-[12px] py-2 pr-1 text-left hover:bg-surface-2"
              style={{ paddingLeft: depth * 18 + 4 }}
            >
              <span className={`chip min-w-[62px] justify-center ${style.chip}`}>
                {levelLabel(goal.period, goal.period_start, today)}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block leading-snug ${depth ? "text-[13.5px] font-medium" : "text-[14.5px] font-semibold"} ${
                    dropped ? "text-muted line-through" : ""
                  }`}
                >
                  {goal.title}
                </span>
                <span className="mt-1.5 block">
                  <ProgressBar percent={goal.progress.percent} fill={style.fill} label={`${goal.title} progress`} />
                </span>
              </span>
              <span className="text-xs whitespace-nowrap text-muted tabular-nums">{dropped ? "Dropped" : progressText(goal)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
