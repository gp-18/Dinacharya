"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type RoutineSave } from ".";

const KEY = ["habits", "routines"];

export const useRoutines = () => useQuery({ queryKey: KEY, queryFn: () => api.request("get", "/api/routines") });

function useRoutineMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["habits"] }),
  });
}

export const useSaveRoutine = () =>
  useRoutineMutation(({ id, body }: { id: string | null; body: RoutineSave }) =>
    id
      ? api.request("put", "/api/routines/{routine_id}", { params: { routine_id: id }, body })
      : api.request("post", "/api/routines", { body }),
  );

export const useDeleteRoutine = () =>
  useRoutineMutation((id: string) => api.request("delete", "/api/routines/{routine_id}", { params: { routine_id: id } }));
