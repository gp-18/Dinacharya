"use client";

import { keepPreviousData, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  type AccountCreate,
  type AccountUpdate,
  api,
  type BillCreate,
  type CategoryCreate,
  type CategoryUpdate,
  type EntryCreate,
  type EntryUpdate,
  type ImportMapping,
  type ImportPreview,
  type ImportResult,
  type SplitCreate,
} from ".";
import { isQueued, orQueue } from "@/lib/outbox";

import { buildUrl } from "./client";

/** Money changes show on Today (tiles, bills), the calendar, Progress and goals (jars). */
export function refreshMoney(queryClient: QueryClient) {
  return Promise.all(
    ["money", "today", "calendar", "progress", "goals"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  );
}

function useMoneyMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => refreshMoney(queryClient) });
}

export type EntryQuery = {
  start?: string;
  end?: string;
  kind?: "expense" | "income" | "transfer";
  account_id?: string;
  category_id?: string;
  q?: string;
  min_amount?: number;
  max_amount?: number;
};

// ---------- reads ----------

export const useMoneySummary = (month: string | null) =>
  useQuery({
    queryKey: ["money", "summary", month],
    queryFn: () => api.request("get", "/api/money/summary", { query: { month } }),
    enabled: month !== null,
    placeholderData: keepPreviousData,
  });

export const useAccounts = () =>
  useQuery({ queryKey: ["money", "accounts"], queryFn: () => api.request("get", "/api/money/accounts") });

export const useCategories = () =>
  useQuery({ queryKey: ["money", "categories"], queryFn: () => api.request("get", "/api/money/categories") });

export const useEntries = (filter: EntryQuery, limit = 50, offset = 0) =>
  useQuery({
    queryKey: ["money", "entries", filter, limit, offset],
    queryFn: () => api.request("get", "/api/money/entries", { query: { ...filter, limit, offset } }),
    placeholderData: keepPreviousData,
  });

export const useBills = () =>
  useQuery({ queryKey: ["money", "bills"], queryFn: () => api.request("get", "/api/money/bills") });

export const useJars = () => useQuery({ queryKey: ["money", "jars"], queryFn: () => api.request("get", "/api/money/jars") });

export const useSplits = () =>
  useQuery({ queryKey: ["money", "splits"], queryFn: () => api.request("get", "/api/money/splits") });

export const useRules = () =>
  useQuery({ queryKey: ["money", "rules"], queryFn: () => api.request("get", "/api/money/rules") });

export const useMoneyReport = (month: string | null) =>
  useQuery({
    queryKey: ["money", "report", month],
    queryFn: () => api.request("get", "/api/money/reports", { query: { month } }),
    enabled: month !== null,
    placeholderData: keepPreviousData,
  });

// ---------- writes ----------

/** Edits need a connection; a new entry made offline waits in the outbox (resolves to QUEUED). */
export function useSaveEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body, label }: { id?: string; body: EntryCreate | EntryUpdate; label?: string }) =>
      id
        ? api.request("patch", "/api/money/entries/{entry_id}", { params: { entry_id: id }, body: body as EntryUpdate })
        : orQueue({ method: "post", url: "/api/money/entries", body, label: label ?? "Money entry" }, () =>
            api.request("post", "/api/money/entries", { body: body as EntryCreate }),
          ),
    onSuccess: (result) => (isQueued(result) ? undefined : refreshMoney(queryClient)),
  });
}

export const useDeleteEntry = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/entries/{entry_id}", { params: { entry_id: id } }));

export const useSaveAccount = () =>
  useMoneyMutation(({ id, body }: { id?: string; body: AccountCreate | AccountUpdate }) =>
    id
      ? api.request("patch", "/api/money/accounts/{account_id}", { params: { account_id: id }, body: body as AccountUpdate })
      : api.request("post", "/api/money/accounts", { body: body as AccountCreate }),
  );

export const useDeleteAccount = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/accounts/{account_id}", { params: { account_id: id } }));

export const useSaveCategory = () =>
  useMoneyMutation(({ id, body }: { id?: string; body: CategoryCreate | CategoryUpdate }) =>
    id
      ? api.request("patch", "/api/money/categories/{category_id}", { params: { category_id: id }, body: body as CategoryUpdate })
      : api.request("post", "/api/money/categories", { body: body as CategoryCreate }),
  );

export const useDeleteCategory = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/categories/{category_id}", { params: { category_id: id } }));

export const useReorderCategories = () =>
  useMoneyMutation((ids: string[]) => api.request("put", "/api/money/categories/order", { body: { ids } }));

export const useSetBudget = () =>
  useMoneyMutation((body: { month: string; amount: number | null }) => api.request("put", "/api/money/budget", { body }));

export const useCreateRule = () =>
  useMoneyMutation((body: { match_text: string; category_id: string }) => api.request("post", "/api/money/rules", { body }));

export const useDeleteRule = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/rules/{rule_id}", { params: { rule_id: id } }));

export const useSaveBill = () =>
  useMoneyMutation(({ id, body }: { id?: string; body: BillCreate }) =>
    id
      ? api.request("patch", "/api/money/bills/{bill_id}", { params: { bill_id: id }, body })
      : api.request("post", "/api/money/bills", { body }),
  );

/** Monthly payments in the entries that aren't bills yet. */
export const useSubscriptions = () =>
  useQuery({ queryKey: ["money", "subscriptions"], queryFn: () => api.request("get", "/api/money/subscriptions"), staleTime: 60 * 60 * 1000 });

export const useDeleteBill = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/bills/{bill_id}", { params: { bill_id: id } }));

export const usePayBill = () =>
  useMoneyMutation(({ id, due_date, account_id }: { id: string; due_date: string; account_id?: string | null }) =>
    api.request("post", "/api/money/bills/{bill_id}/pay", { params: { bill_id: id }, body: { due_date, account_id } }),
  );

export const useSaveJar = () =>
  useMoneyMutation(({ id, body }: { id?: string; body: { name: string; target: number; trip_id?: string | null; goal_id?: string | null } }) =>
    id
      ? api.request("patch", "/api/money/jars/{jar_id}", { params: { jar_id: id }, body })
      : api.request("post", "/api/money/jars", { body }),
  );

export const useMoveJar = () =>
  useMoneyMutation(({ id, amount }: { id: string; amount: number }) =>
    api.request("post", "/api/money/jars/{jar_id}/moves", { params: { jar_id: id }, body: { amount } }),
  );

export const useDeleteJar = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/jars/{jar_id}", { params: { jar_id: id } }));

export const useCreateSplit = () =>
  useMoneyMutation((body: SplitCreate) => api.request("post", "/api/money/splits", { body }));

export const useSettleUp = () =>
  useMoneyMutation((personId: string) =>
    api.request("post", "/api/money/splits/settle/{person_id}", { params: { person_id: personId } }),
  );

export const useDeleteSplit = () =>
  useMoneyMutation((id: string) => api.request("delete", "/api/money/splits/{split_id}", { params: { split_id: id } }));

// ---------- files ----------

export async function previewImport(file: File): Promise<ImportPreview> {
  const form = new FormData();
  form.append("file", file);
  return (await api.send("post", "/api/money/import/preview", form)).json();
}

export const useImport = () =>
  useMoneyMutation(async ({ file, accountId, mapping }: { file: File; accountId: string; mapping: ImportMapping }): Promise<ImportResult> => {
    const form = new FormData();
    form.append("file", file);
    form.append("account_id", accountId);
    form.append("mapping", JSON.stringify(mapping));
    return (await api.send("post", "/api/money/import", form)).json();
  });

/** Downloads the matching entries as a CSV file. */
export async function exportEntries(filter: EntryQuery) {
  const response = await api.send("get", buildUrl("/api/money/entries/export", { query: filter }));
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: "dinacharya-money.csv" });
  link.click();
  URL.revokeObjectURL(url);
}
