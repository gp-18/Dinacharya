"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type Todo, type TodoCreate, type TodoUpdate } from ".";
import { refreshPlans } from "./goals";

type TodoDay = { date: string; items: Todo[] };

const todosKey = (date: string) => ["todos", date] as const;

/** A day's to-dos. Asking for today also creates today's goal to-dos (once). */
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

/** Edits a to-do. A tick shows at once and is rolled back if the save fails. */
export function useUpdateTodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ todo, body }: { todo: Todo; body: TodoUpdate }) =>
      api.request("patch", "/api/todos/{todo_id}", { params: { todo_id: todo.id }, body }),
    onMutate: async ({ todo, body }) => {
      if (body.done == null) return undefined;
      const key = todosKey(todo.date);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TodoDay>(key);
      queryClient.setQueryData<TodoDay>(key, (day) =>
        day && { ...day, items: day.items.map((t) => (t.id === todo.id ? { ...t, done: !!body.done } : t)) },
      );
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: () => refreshPlans(queryClient),
  });
}

/** Deletes an own to-do; a goal to-do is dismissed for that day instead. */
export function useDeleteTodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (todo: Todo) => api.request("delete", "/api/todos/{todo_id}", { params: { todo_id: todo.id } }),
    onSuccess: () => refreshPlans(queryClient),
  });
}
