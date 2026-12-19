"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type ImportSummary, type Page, type PageCreate, type PageNode, type PageUpdate } from ".";

const TREE = ["notes", "tree"] as const;

export const useNoteTree = () => useQuery({ queryKey: TREE, queryFn: () => api.request("get", "/api/notes/tree") });

export const usePage = (id: string | null) =>
  useQuery({
    queryKey: ["notes", "page", id],
    queryFn: () => api.request("get", "/api/notes/{page_id}", { params: { page_id: id! } }),
    enabled: id !== null,
  });

export const useNoteSearch = (q: string) =>
  useQuery({
    queryKey: ["notes", "search", q],
    queryFn: () => api.request("get", "/api/notes/search", { query: { q } }),
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
  });

export const usePageVersions = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["notes", "versions", id],
    queryFn: () => api.request("get", "/api/notes/{page_id}/versions", { params: { page_id: id } }),
    enabled,
  });

export const fetchMentions = (q: string) => api.request("get", "/api/notes/mentions", { query: { q } });

/** Keep the sidebar row in step with a page without refetching the whole tree. */
function patchTree(nodes: PageNode[] | undefined, page: Page): PageNode[] | undefined {
  return nodes?.map((n) =>
    n.id === page.id
      ? { ...n, title: page.title, icon: page.icon, favourite: page.favourite, archived: page.archived, updated_at: page.updated_at }
      : n,
  );
}

export function useCreatePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PageCreate) => api.request("post", "/api/notes", { body }),
    onSuccess: (page) => {
      queryClient.setQueryData(["notes", "page", page.id], page);
      return queryClient.invalidateQueries({ queryKey: TREE });
    },
  });
}

/** Autosave: the server's answer replaces the cached page (breadcrumbs, backlinks, tags). */
export function useSavePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PageUpdate }) =>
      api.request("patch", "/api/notes/{page_id}", { params: { page_id: id }, body }),
    onSuccess: (page) => {
      queryClient.setQueryData(["notes", "page", page.id], (old: Page | undefined) =>
        // Don't push older content back into an editor that has moved on; keep the rest fresh.
        old ? { ...page, content: old.content } : page,
      );
      queryClient.setQueryData(TREE, (nodes: PageNode[] | undefined) => patchTree(nodes, page));
      void queryClient.invalidateQueries({ queryKey: ["notes", "versions", page.id] });
      void queryClient.invalidateQueries({ queryKey: ["notes", "search"] });
    },
  });
}

export function useMovePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, parent_id, index }: { id: string; parent_id: string | null; index: number }) =>
      api.request("post", "/api/notes/{page_id}/move", { params: { page_id: id }, body: { parent_id, index } }),
    onSuccess: (tree) => {
      queryClient.setQueryData(TREE, tree);
      return queryClient.invalidateQueries({ queryKey: ["notes", "page"] });
    },
  });
}

function usePageAction(path: "/api/notes/{page_id}/trash" | "/api/notes/{page_id}/restore") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("post", path, { params: { page_id: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes"] }),
  });
}

export const useTrashPage = () => usePageAction("/api/notes/{page_id}/trash");
export const useRestorePage = () => usePageAction("/api/notes/{page_id}/restore");

export function useDeletePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request("delete", "/api/notes/{page_id}", { params: { page_id: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TREE }),
  });
}

export function useEmptyTrash() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.request("delete", "/api/notes/trash"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TREE }),
  });
}

export function useRestoreVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: string }) =>
      api.request("post", "/api/notes/{page_id}/versions/{version_id}/restore", {
        params: { page_id: id, version_id: version },
      }),
    onSuccess: (page) => {
      queryClient.setQueryData(["notes", "page", page.id], page);
      return queryClient.invalidateQueries({ queryKey: ["notes", "versions", page.id] });
    },
  });
}

export function useImportNotion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<ImportSummary> => {
      const form = new FormData();
      form.append("file", file);
      return (await api.send("post", "/api/notes/import", form)).json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes"] }),
  });
}

/** Download the page as Markdown. */
export async function exportPage(id: string, title: string) {
  const blob = await (await api.send("get", `/api/notes/${id}/markdown`)).blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title || "Untitled"}.md`;
  a.click();
  URL.revokeObjectURL(url);
}
