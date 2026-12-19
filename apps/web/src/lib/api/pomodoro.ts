import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { IsoDate } from "@/lib/format";

/** Today's Pomodoro sessions, plus the completed focus count and minutes (shared by the card and the tile). */
export function useFocusToday(today: IsoDate | null) {
  const sessions = useQuery({
    queryKey: ["pomodoro", today],
    queryFn: () => api.request("get", "/api/pomodoro/sessions", { query: { start: today! } }),
    enabled: today !== null,
  });
  const done = (sessions.data ?? []).filter((s) => s.kind === "focus" && s.completed);
  const minutes = done.reduce((sum, s) => sum + Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000), 0);
  return { sessions, count: done.length, minutes };
}
