"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { StoredBackups } from "@/components/settings/stored-backups";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import type { components } from "@/lib/api/schema";

type ImportResult = components["schemas"]["BackupImportResult"];

/** The filename the server suggests, from Content-Disposition. */
function filenameOf(response: Response): string {
  const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
  return match?.[1] ?? "dinacharya-backup.json";
}

async function download() {
  const response = await api.send("get", "/api/backup/export");
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filenameOf(response);
  a.click();
  URL.revokeObjectURL(url);
}

async function restore(file: File): Promise<ImportResult> {
  const form = new FormData();
  form.append("file", file);
  return (await api.send("post", "/api/backup/import", form)).json() as Promise<ImportResult>;
}

/** JSON export and import of everything (SPEC 3.15). */
export function DataCard() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const exporter = useMutation({ mutationFn: download });
  const importer = useMutation({
    mutationFn: restore,
    onSuccess: async (result) => {
      const added = Object.values(result.added).reduce((sum, n) => sum + n, 0);
      toast(`Backup imported: ${added} added${result.skipped ? `, ${result.skipped} skipped` : ""}`);
      setFile(null);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(error.message, "error"),
  });

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="data-heading">
      <h2 id="data-heading" className="heading text-[25px]">
        Your data
      </h2>
      <p className="text-sm text-ink-2">
        Everything you&apos;ve put into Dinacharya as one JSON file: goals, to-dos, money, notes, habits, journal and the rest. Photos (receipts, note
        images) aren&apos;t included.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          disabled={exporter.isPending}
          onClick={() => exporter.mutate(undefined, { onError: (error) => toast(error.message, "error") })}
        >
          <Download size={16} aria-hidden /> {exporter.isPending ? "Preparing…" : "Export everything (JSON)"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={importer.isPending} onClick={() => input.current?.click()}>
          <Upload size={16} aria-hidden /> {importer.isPending ? "Importing…" : "Import a backup"}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Backup file to import"
          tabIndex={-1}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </div>
      <StoredBackups />
      <Dialog open={file !== null} onClose={() => setFile(null)} title="Import this backup?">
        <p className="text-sm text-ink-2">
          <strong className="text-ink">{file?.name}</strong> will be merged into this account. It adds what&apos;s missing; nothing is deleted, and your
          settings are replaced by the ones in the file.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setFile(null)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!file || importer.isPending} onClick={() => file && importer.mutate(file)}>
            {importer.isPending ? "Importing…" : "Import"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
