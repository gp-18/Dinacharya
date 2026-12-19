"use client";

import { Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import type { Entry } from "@/lib/api";
import { useSaveEntry } from "@/lib/api/money";
import { getSupabase } from "@/lib/supabase/browser";

const BUCKET = "receipts";
const MAX_BYTES = 5 * 1024 * 1024;

/** A receipt photo per entry (SPEC 3.10), kept in a private Supabase Storage folder of the user's own. */
export function ReceiptField({ entry }: { entry: Entry }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const save = useSaveEntry();

  const upload = async (file: File) => {
    if (file.size > MAX_BYTES) return toast("Receipts can be up to 5 MB", "error");
    setBusy(true);
    try {
      const supabase = getSupabase();
      const userId = (await supabase.auth.getUser()).data.user?.id;
      if (!userId) throw new Error("Sign in again to add a receipt");
      const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
      const path = `${userId}/${entry.id}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(error.message);
      if (entry.receipt_path) await supabase.storage.from(BUCKET).remove([entry.receipt_path]);
      await save.mutateAsync({ id: entry.id, body: { receipt_path: path } });
      toast("Receipt added");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't add the receipt", "error");
    } finally {
      setBusy(false);
    }
  };

  const view = async () => {
    if (!entry.receipt_path) return;
    const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(entry.receipt_path, 300);
    if (error || !data) return toast(error?.message ?? "Couldn't open the receipt", "error");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const removeReceipt = async () => {
    if (!entry.receipt_path) return;
    setBusy(true);
    try {
      await getSupabase().storage.from(BUCKET).remove([entry.receipt_path]);
      await save.mutateAsync({ id: entry.id, body: { receipt_path: null } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      {entry.receipt_path ? (
        <>
          <button type="button" className="btn btn-ghost" onClick={view}>
            <Paperclip size={16} aria-hidden /> View receipt
          </button>
          <button type="button" className="btn btn-ghost px-3" onClick={removeReceipt} disabled={busy} aria-label="Remove receipt">
            <X size={16} aria-hidden />
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()} disabled={busy}>
          <Paperclip size={16} aria-hidden /> {busy ? "Uploading…" : "Add receipt photo"}
        </button>
      )}
    </div>
  );
}
