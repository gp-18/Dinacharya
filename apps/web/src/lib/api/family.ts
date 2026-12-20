"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type ChoreCreate, type PersonCreate, type PersonUpdate, type PlantCreate } from ".";

const FAMILY = ["family"] as const;

export const useFamilyBoard = () => useQuery({ queryKey: FAMILY, queryFn: () => api.request("get", "/api/family") });

/** Birthdays and anniversaries over the next year, from the events API. */
export const useFamilyDates = (start: string | null, end: string | null) =>
  useQuery({
    queryKey: ["events", "family", start, end],
    queryFn: () => api.request("get", "/api/events", { query: { start: start!, end: end! } }),
    enabled: start !== null && end !== null,
    select: (rows) => rows.filter((r) => r.kind === "birthday" || r.kind === "anniversary").sort((a, b) => a.date.localeCompare(b.date)),
  });

/** Every family write refreshes the board; some also touch Today and the calendar. */
function useFamilyMutation<V, R>(fn: (vars: V) => Promise<R>, extra: string[] = []) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([FAMILY, ...extra.map((k) => [k])].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}

const ELSEWHERE = ["today", "calendar"];

// ---------- people ----------

export const useAddPerson = () => useFamilyMutation((body: PersonCreate) => api.request("post", "/api/family/people", { body }), ELSEWHERE);

export const useUpdatePerson = () =>
  useFamilyMutation(
    ({ id, body }: { id: string; body: PersonUpdate }) =>
      api.request("patch", "/api/family/people/{person_id}", { params: { person_id: id }, body }),
    ELSEWHERE,
  );

export const useContacted = () =>
  useFamilyMutation(
    (id: string) => api.request("post", "/api/family/people/{person_id}/contacted", { params: { person_id: id } }),
    ELSEWHERE,
  );

export const useDeletePerson = () =>
  useFamilyMutation(
    (id: string) => api.request("delete", "/api/family/people/{person_id}", { params: { person_id: id } }),
    ELSEWHERE,
  );

// ---------- chores ----------

export const useAddChore = () => useFamilyMutation((body: ChoreCreate) => api.request("post", "/api/family/chores", { body }));

export const useUpdateChore = () =>
  useFamilyMutation(({ id, body }: { id: string; body: Partial<ChoreCreate> }) =>
    api.request("patch", "/api/family/chores/{chore_id}", { params: { chore_id: id }, body }),
  );

export const useMarkChore = () =>
  useFamilyMutation(({ id, done }: { id: string; done: boolean }) =>
    api.request("put", "/api/family/chores/{chore_id}/done", { params: { chore_id: id }, body: { done } }),
  );

export const useDeleteChore = () =>
  useFamilyMutation((id: string) => api.request("delete", "/api/family/chores/{chore_id}", { params: { chore_id: id } }));

// ---------- lists ----------

export const useAddList = () => useFamilyMutation((name: string) => api.request("post", "/api/family/lists", { body: { name } }));

export const useRenameList = () =>
  useFamilyMutation(({ id, name }: { id: string; name: string }) =>
    api.request("patch", "/api/family/lists/{list_id}", { params: { list_id: id }, body: { name } }),
  );

export const useDeleteList = () =>
  useFamilyMutation((id: string) => api.request("delete", "/api/family/lists/{list_id}", { params: { list_id: id } }));

export const useAddListItem = () =>
  useFamilyMutation(({ listId, text }: { listId: string; text: string }) =>
    api.request("post", "/api/family/lists/{list_id}/items", { params: { list_id: listId }, body: { text } }),
  );

export const useUpdateListItem = () =>
  useFamilyMutation(({ id, body }: { id: string; body: { text?: string; done?: boolean } }) =>
    api.request("patch", "/api/family/items/{item_id}", { params: { item_id: id }, body }),
  );

export const useDeleteListItem = () =>
  useFamilyMutation((id: string) => api.request("delete", "/api/family/items/{item_id}", { params: { item_id: id } }));

export const useClearDone = () =>
  useFamilyMutation((listId: string) => api.request("post", "/api/family/lists/{list_id}/clear-done", { params: { list_id: listId } }));

export const useFromMeals = () =>
  useFamilyMutation(({ listId, weekStart }: { listId: string; weekStart: string }) =>
    api.request("post", "/api/family/lists/{list_id}/from-meals", { params: { list_id: listId }, body: { week_start: weekStart } }),
  );

// ---------- plants ----------

export const useAddPlant = () => useFamilyMutation((body: PlantCreate) => api.request("post", "/api/family/plants", { body }), ELSEWHERE);

export const useUpdatePlant = () =>
  useFamilyMutation(
    ({ id, body }: { id: string; body: Partial<PlantCreate> }) =>
      api.request("patch", "/api/family/plants/{plant_id}", { params: { plant_id: id }, body }),
    ELSEWHERE,
  );

export const useWaterPlant = () =>
  useFamilyMutation(
    (id: string) => api.request("post", "/api/family/plants/{plant_id}/water", { params: { plant_id: id } }),
    ELSEWHERE,
  );

export const useDeletePlant = () =>
  useFamilyMutation(
    (id: string) => api.request("delete", "/api/family/plants/{plant_id}", { params: { plant_id: id } }),
    ELSEWHERE,
  );
