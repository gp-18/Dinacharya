"use client";

import { CloudUpload, Download } from "lucide-react";

import { toast } from "@/components/ui/toast";
import { useBackUpNow, useDownloadStored, useStoredBackups } from "@/lib/api/backup";
import { formatDay } from "@/lib/format";

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const onError = (error: Error) => toast(error.message, "error");

/** The last 8 weekly backups in Supabase Storage. */
export function StoredBackups() {
  const { data } = useStoredBackups();
  const save = useBackUpNow();
  const open = useDownloadStored();
  if (!data) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-[15px] font-semibold">Weekly backups</h3>
      {!data.enabled ? (
        <p className="text-sm text-muted">Not set up on the server yet (SUPABASE_SECRET_KEY).</p>
      ) : (
        <>
          <p className="text-sm text-ink-2">
            Saved by itself on Sundays at 9 pm, keeping the last 8. They live in the same Supabase project as your data, so export a copy now and then
            too.
          </p>
          {data.files.length > 0 ? (
            <ul className="flex flex-col">
              {data.files.map((file) => {
                const day = formatDay(file.name.slice(11, 21));
                return (
                  <li key={file.name} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                    <span>
                      {day} <span className="text-muted">· {size(file.size)}</span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Download the backup of ${day}`}
                      disabled={open.isPending}
                      onClick={() => open.mutate(file.name, { onError })}
                    >
                      <Download size={16} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">None yet.</p>
          )}
          <button
            type="button"
            className="btn btn-ghost self-start"
            disabled={save.isPending}
            onClick={() => save.mutate(undefined, { onSuccess: () => toast("Backup saved"), onError })}
          >
            <CloudUpload size={16} aria-hidden /> {save.isPending ? "Saving…" : "Back up now"}
          </button>
        </>
      )}
    </div>
  );
}
