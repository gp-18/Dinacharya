"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type PlannedTodo, type Todo, type TodoCreate, type TodoDay, type TodoUpdate } from ".";
import { refreshPlans } from "./goals";

const todosKey = (date: string) => ["todos", date] as const;

/** A day's to-dos, and the goal work it could have (`planned`). */
export function useTodos(date: string | null) {
  return useQuery({
    queryKey: ["todos", date],
    queryFn: () => api.request("get", "/api/todos", { query: { date } }),
    enabled: date !== null,
  });
}

export function useCreateTodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TodoCreate) => api.request("post", "/api/todos", { body }),
    onSuccess: () => refreshPlans(queryClient),
  });
}

/** Picks goal work: it becomes a to-do that day. A step can be done on another `date`. */
export function useMakePlanned() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ work, time, date }: { work: Pick<PlannedTodo, "kind" | "id">; time?: string; date?: string }) =>
      api.request("post", "/api/todos/planned", { body: { kind: work.kind, id: work.id, time: time ?? null, date: date ?? null } }),
    onSuccess: () => refreshPlans(queryClient),
  });
}

/** Edits a to-do. A tick or a new time shows at once and is rolled back if the save fails. */
export function useUpdateTodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ todo, body }: { todo: Todo; body: TodoUpdate }) =>
      api.request("patch", "/api/todos/{todo_id}", { params: { todo_id: todo.id }, body }),
    onMutate: async ({ todo, body }) => {
      const shown: Partial<Todo> = {};
      if (body.done != null) shown.done = body.done;
      if (body.time !== undefined) shown.time = body.time;
      if (body.est_minutes !== undefined) shown.est_minutes = body.est_minutes;
      if (!Object.keys(shown).length) return undefined;
      const key = todosKey(todo.date);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TodoDay>(key);
      queryClient.setQueryData<TodoDay>(key, (day) =>
        day && { ...day, items: day.items.map((t) => (t.id === todo.id ? { ...t, ...shown } : t)) },
      );
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: () => refreshPlans(queryClient),
  });
}

/** Deletes a to-do. An open one from a goal is offered again; a finished one keeps its progress. */
export function useDeleteTodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (todo: Todo) => api.request("delete", "/api/todos/{todo_id}", { params: { todo_id: todo.id } }),
    onSuccess: () => refreshPlans(queryClient),
  });
}
