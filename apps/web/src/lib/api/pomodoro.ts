import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { IsoDate } from "@/lib/format";

/**
 * Today's Pomodoro sessions (shared by the card, the tile and Focus mode).
 * `count` is the finished focus sessions; `minutes` is every focus minute, stopped-early
 * sessions included and pauses excluded, the same figure Progress uses.
 */
export function useFocusToday(today: IsoDate | null) {
  const sessions = useQuery({
    queryKey: ["pomodoro", today],
    queryFn: () => api.request("get", "/api/pomodoro/sessions", { query: { start: today! } }),
    enabled: today !== null,
  });
  const focus = (sessions.data ?? []).filter((s) => s.kind === "focus");
  const count = focus.filter((s) => s.completed).length;
  const minutes = focus.reduce((sum, s) => sum + s.minutes, 0);
  return { sessions, count, minutes };
}
