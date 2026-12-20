"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type BookCreate, type BookUpdate, type LearningCreate } from ".";

const BOARD = ["library"] as const;

export const useLibraryBoard = () =>
  useQuery({ queryKey: BOARD, queryFn: () => api.request("get", "/api/library") });

/** Every Library change refreshes the board; pages read also tick habits and feed Today and Progress. */
function useLibraryMutation<V, R>(fn: (vars: V) => Promise<R>, also: string[] = []) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([...BOARD, ...also].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export const useAddBook = () => useLibraryMutation((body: BookCreate) => api.request("post", "/api/library/books", { body }));

export const useUpdateBook = () =>
  useLibraryMutation(({ id, body }: { id: string; body: BookUpdate }) =>
    api.request("patch", "/api/library/books/{book_id}", { params: { book_id: id }, body }),
  );

export const useLogPages = () =>
  useLibraryMutation(
    ({ id, pages }: { id: string; pages: number }) =>
      api.request("post", "/api/library/books/{book_id}/log", { params: { book_id: id }, body: { pages } }),
    ["habits", "today", "progress"],
  );

export const useOrderBooks = () =>
  useLibraryMutation((ids: string[]) => api.request("put", "/api/library/books/order", { body: { ids } }));

export const useDeleteBook = () =>
  useLibraryMutation((id: string) => api.request("delete", "/api/library/books/{book_id}", { params: { book_id: id } }));

export const useAddLearning = () =>
  useLibraryMutation((body: LearningCreate) => api.request("post", "/api/library/learning", { body }));

export const useDeleteLearning = () =>
  useLibraryMutation((id: string) => api.request("delete", "/api/library/learning/{log_id}", { params: { log_id: id } }));
