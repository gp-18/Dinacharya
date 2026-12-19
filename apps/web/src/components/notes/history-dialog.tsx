"use client";

import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { usePageVersions, useRestoreVersion } from "@/lib/api/notes";
import { editedAgo } from "@/lib/notes";

/** The last 20 saves of a page; restoring one makes it the newest save (SPEC 3.11). */
export function HistoryDialog({
  pageId,
  open,
  onClose,
  onRestored,
}: {
  pageId: string;
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const versions = usePageVersions(pageId, open);
  const restore = useRestoreVersion();
  return (
    <Dialog open={open} onClose={onClose} title="Version history">
      {versions.isPending ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !versions.data?.length ? (
        <p className="text-sm text-ink-2">No saved versions yet. A version is kept every couple of minutes while you write.</p>
      ) : (
        <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
          {versions.data.map((v, i) => (
            <li key={v.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2">
              <div className="min-w-0">
                <p className="truncate text-sm text-ink">{v.title || "Untitled"}</p>
                <p className="text-[12px] text-muted">
                  {new Date(v.saved_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {editedAgo(v.saved_at)}
                  {i === 0 && " · latest"}
                </p>
              </div>
              {i > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost shrink-0"
                  disabled={restore.isPending}
                  onClick={() =>
                    restore.mutate(
                      { id: pageId, version: v.id },
                      {
                        onSuccess: () => {
                          toast("Version restored");
                          onRestored();
                          onClose();
                        },
                        onError: (e) => toast(e.message, "error"),
                      },
                    )
                  }
                >
                  Restore
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
