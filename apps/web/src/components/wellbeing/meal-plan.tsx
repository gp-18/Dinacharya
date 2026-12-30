"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/ui/toast";
import type { MealWeek } from "@/lib/api";
import { useMealWeek, useWriteMeal } from "@/lib/api/health";
import { addDays, formatDay, type IsoDate, parseDate, WEEKDAYS, weekStart } from "@/lib/format";

const MEALS = [
  ["breakfast", "Breakfast"],
  ["lunch", "Lunch"],
  ["dinner", "Dinner"],
] as const;
type MealKey = (typeof MEALS)[number][0];

/** "Dal rice: dal, rice" -> dish + ingredients. */
export function parseMeal(text: string): { dish: string; ingredients: string[] } {
  const [dish, rest = ""] = text.split(":");
  return { dish: dish.trim(), ingredients: rest.split(",").map((s) => s.trim()).filter(Boolean) };
}

/** Weekly meal plan with its grocery list (SPEC 3.9). */
export function MealPlan({ today }: { today: IsoDate }) {
  const [week, setWeek] = useState(weekStart(today));
  const plan = useMealWeek(week);
  const [editing, setEditing] = useState<{ day: number; meal: MealKey } | null>(null);
  const todayIndex = parseDate(today).getUTCDay();

  return (
    <section className="card" aria-labelledby="meals-h">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2 id="meals-h" className="heading mr-2 text-[25px] whitespace-nowrap">
            Meal plan
          </h2>
          <button type="button" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))} className="grid size-10 place-items-center rounded-full hover:bg-surface-2">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <span className="text-[13px] whitespace-nowrap text-ink-2">Week of {formatDay(week)}</span>
          <button type="button" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))} className="grid size-10 place-items-center rounded-full hover:bg-surface-2">
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
        <span className="text-[12px] text-muted">Tap a slot · write “Dish: ingredient, ingredient”</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] table-fixed border-separate border-spacing-1 text-[12.5px]">
          <thead>
            <tr>
              <td className="w-20" />
              {WEEKDAYS.map((d, i) => (
                <th
                  key={d.iso}
                  scope="col"
                  className={`rounded-md px-2 py-1.5 text-left font-semibold ${week === weekStart(today) && i === todayIndex ? "bg-inverse text-on-inverse" : "bg-surface-2 text-ink"}`}
                >
                  {d.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MEALS.map(([key, label]) => (
              <tr key={key}>
                <th scope="row" className="sticky left-0 z-10 bg-surface pr-2 text-left font-normal text-muted">
                  {label}
                </th>
                {WEEKDAYS.map(({ iso }) => (
                  <td key={iso} className="p-0 align-top">
                    <Slot week={week} plan={plan.data} day={iso} meal={key} editing={editing?.day === iso && editing.meal === key} onEdit={(on) => setEditing(on ? { day: iso, meal: key } : null)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Groceries plan={plan.data} />
    </section>
  );
}

function Slot({ week, plan, day, meal, editing, onEdit }: { week: IsoDate; plan: MealWeek | undefined; day: number; meal: MealKey; editing: boolean; onEdit: (on: boolean) => void }) {
  const write = useWriteMeal();
  const slot = plan?.meals.find((m) => m.day === day && m.meal === meal);
  const text = slot ? (slot.ingredients.length ? `${slot.dish}: ${slot.ingredients.join(", ")}` : slot.dish) : "";
  const [value, setValue] = useState(text);
  const label = `${WEEKDAYS[day % 7].name} ${meal}`;

  if (editing)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          write.mutate({ week_start: week, day, meal, ...parseMeal(value) }, { onSuccess: () => onEdit(false), onError: (err) => toast(err.message, "error") });
        }}
      >
        <label className="sr-only" htmlFor={`meal-${day}-${meal}`}>
          {label}
        </label>
        <input
          id={`meal-${day}-${meal}`}
          autoFocus data-autofocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={(e) => e.currentTarget.form?.requestSubmit()}
          onKeyDown={(e) => e.key === "Escape" && onEdit(false)}
          maxLength={400}
          className="field h-9 w-full px-2 text-[12.5px]"
        />
      </form>
    );
  return (
    <button
      type="button"
      onClick={() => {
        setValue(text);
        onEdit(true);
      }}
      aria-label={slot ? `${label}: ${slot.dish}. Edit` : `Add ${label}`}
      title={slot?.ingredients.join(", ")}
      className={`block min-h-9 w-full truncate rounded-md px-2 py-1.5 text-left ${slot ? "bg-tint-sage text-ink" : "bg-surface-2 text-muted hover:text-ink"}`}
    >
      {slot?.dish ?? "+"}
    </button>
  );
}

function Groceries({ plan }: { plan: MealWeek | undefined }) {
  const [copied, setCopied] = useState(false);
  if (!plan?.groceries.length) return null;
  const list = plan.groceries.map((g) => g.name).join("\n");
  return (
    <div className="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">Groceries for this week</h3>
        <button
          type="button"
          className="btn btn-ghost min-h-9"
          onClick={() =>
            void navigator.clipboard.writeText(list).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied" : "Copy list"}
        </button>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {plan.groceries.map((g) => (
          <li key={g.name} className="chip bg-surface-2 text-ink-2">
            {g.name}
            {g.meals > 1 && <span className="text-muted">×{g.meals}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
