"use client";

import { Upload } from "lucide-react";
import { useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Account, ImportMapping, ImportPreview, ImportResult } from "@/lib/api";
import { previewImport, useImport } from "@/lib/api/money";

import { AccountSelect } from "./entry-form";

type Column = Exclude<keyof ImportMapping, "date_format">;

const COLUMNS: { key: Column; label: string; hint?: string }[] = [
  { key: "date", label: "Date" },
  { key: "description", label: "Description / merchant" },
  { key: "amount", label: "Amount (one column)", hint: "Negative = spent" },
  { key: "debit", label: "Money out (debit)" },
  { key: "credit", label: "Money in (credit)" },
  { key: "category", label: "Category (old app export)" },
  { key: "kind", label: "Type (old app export)" },
];

/** Import a bank statement or an old app's export (SPEC 3.10): CSV or XLSX, map columns, import. */
export function ImportDialog({ open, onClose, accounts }: { open: boolean; onClose: () => void; accounts: Account[] }) {
  return (
    <Dialog open={open} onClose={onClose} title="Import a statement">
      {open && <ImportFlow accounts={accounts.filter((a) => !a.archived)} onDone={onClose} />}
    </Dialog>
  );
}

function ImportFlow({ accounts, onDone }: { accounts: Account[]; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const run = useImport();

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setError(null);
    setResult(null);
    try {
      const p = await previewImport(picked);
      setFile(picked);
      setPreview(p);
      setMapping(p.guess);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file");
    }
  };

  if (!accounts.length) return <p className="text-sm text-ink-2">Add the account first, then import its statement into it.</p>;

  if (result) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">
          Added <strong>{result.added}</strong> {result.added === 1 ? "entry" : "entries"}
          {result.categorised > 0 && `, ${result.categorised} categorised`}.
        </p>
        {result.duplicates > 0 && <p className="text-sm text-ink-2">{result.duplicates} were already imported and were skipped.</p>}
        {result.skipped > 0 && <p className="text-sm text-ink-2">{result.skipped} rows had no readable date or amount.</p>}
        <p className="text-xs text-muted">Tip: add merchant words to a category (tap it under Your categories) and the next import picks it for you.</p>
        <button type="button" className="btn btn-primary self-end" onClick={onDone}>
          Done
        </button>
      </div>
    );
  }

  const ready = mapping && mapping.date !== null && (mapping.amount !== null || mapping.debit !== null || mapping.credit !== null);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Into account">
          <AccountSelect accounts={accounts} value={accountId} onChange={setAccountId} />
        </Field>
        <Field label="File (.csv or .xlsx, up to 5 MB)">
          <input type="file" accept=".csv,.xlsx,.txt" className="field py-2" onChange={(e) => void choose(e.target.files?.[0])} />
        </Field>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {preview && mapping && (
        <>
          <p className="text-[13px] text-ink-2">
            {preview.total_rows} rows found. Check which column is which; we guessed from the headings.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {COLUMNS.map((c) => (
              <Field key={c.key} label={c.hint ? `${c.label} · ${c.hint}` : c.label}>
                <select
                  className="field"
                  value={mapping[c.key] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [c.key]: e.target.value === "" ? null : Number(e.target.value) })}
                >
                  <option value="">Not in this file</option>
                  {preview.headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
            <Field label="Dates are written">
              <select className="field" value={mapping.date_format} onChange={(e) => setMapping({ ...mapping, date_format: e.target.value as ImportMapping["date_format"] })}>
                <option value="auto">Day first (19/12/2026), or work it out</option>
                <option value="mdy">Month first (12/19/2026)</option>
                <option value="ymd">Year first (2026-12-19)</option>
              </select>
            </Field>
          </div>
          <div className="max-h-56 overflow-auto rounded-[12px] border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-surface-2">
                <tr>
                  {preview.headers.map((h, i) => (
                    <th key={i} scope="col" className="whitespace-nowrap px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, r) => (
                  <tr key={r} className="border-t border-border">
                    {row.map((cell, i) => (
                      <td key={i} className="max-w-48 truncate whitespace-nowrap px-2 py-1.5 tabular-nums">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {run.error && <p role="alert" className="text-sm text-danger">{run.error.message}</p>}
          <button
            type="button"
            className="btn btn-primary self-end"
            disabled={!ready || run.isPending || !file}
            onClick={() =>
              file &&
              mapping &&
              run.mutate({ file, accountId, mapping }, { onSuccess: (r) => (setResult(r), toast(`Imported ${r.added} entries`)) })
            }
          >
            <Upload size={16} aria-hidden /> {run.isPending ? "Importing…" : `Import ${preview.total_rows} rows`}
          </button>
        </>
      )}
    </div>
  );
}
