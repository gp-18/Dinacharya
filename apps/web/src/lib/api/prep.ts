"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type MockCreate, type PrepBoard, type PrepItemCreate, type PrepItemUpdate } from ".";

const BOARD = ["prep"] as const;

export const usePrepBoard = () => useQuery({ queryKey: BOARD, queryFn: () => api.request("get", "/api/prep") });

/** Prep feeds Needs attention, the calendar (revisions) and Progress (DSA). */
function usePrepMutation<V, R>(fn: (vars: V) => Promise<R>, board?: (result: R) => PrepBoard) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      if (board) queryClient.setQueryData(BOARD, board(result));
      return Promise.all(["prep", "today", "progress", "calendar"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    },
  });
}

export const useAddPrepItem = () => usePrepMutation((body: PrepItemCreate) => api.request("post", "/api/prep/items", { body }));

export const useUpdatePrepItem = () =>
  usePrepMutation(({ id, body }: { id: string; body: PrepItemUpdate }) =>
    api.request("patch", "/api/prep/items/{item_id}", { params: { item_id: id }, body }),
  );

export const useDeletePrepItem = () =>
  usePrepMutation((id: string) => api.request("delete", "/api/prep/items/{item_id}", { params: { item_id: id } }));

export const useReview = () =>
  usePrepMutation(
    ({ id, result }: { id: string; result: "solved" | "struggled" }) =>
      api.request("post", "/api/prep/items/{item_id}/review", { params: { item_id: id }, body: { result } }),
    (board) => board,
  );

export const useStarterTopics = () =>
  usePrepMutation(
    () => api.request("post", "/api/prep/starter"),
    (board) => board,
  );

export const useAddMock = () => usePrepMutation((body: MockCreate) => api.request("post", "/api/prep/mocks", { body }));

export const useDeleteMock = () =>
  usePrepMutation((id: string) => api.request("delete", "/api/prep/mocks/{mock_id}", { params: { mock_id: id } }));

/** The topic's Notes page id (the API makes the page on first use). */
export const openPrepNote = async (id: string) =>
  (await api.request("post", "/api/prep/items/{item_id}/note", { params: { item_id: id } })).page_id;

export async function importPrep(file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await api.send("post", "/api/prep/import", form)).json() as Promise<{ added: number; skipped: number }>;
}
