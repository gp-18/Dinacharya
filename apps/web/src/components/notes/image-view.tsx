"use client";

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";

import { getSupabase } from "@/lib/supabase/browser";

const cache = new Map<string, { url: string; until: number }>();
const TTL = 3600;

/** "storage:note-images/<uid>/x.png" -> a signed URL, reused for most of its hour. */
export async function signedUrl(src: string): Promise<string | null> {
  if (!src.startsWith("storage:")) return src.startsWith("https://") ? src : null;
  const hit = cache.get(src);
  if (hit && hit.until > Date.now()) return hit.url;
  const [bucket, ...rest] = src.slice("storage:".length).split("/");
  const { data } = await getSupabase().storage.from(bucket).createSignedUrl(rest.join("/"), TTL);
  if (!data) return null;
  cache.set(src, { url: data.signedUrl, until: Date.now() + (TTL - 300) * 1000 });
  return data.signedUrl;
}

export function ImageView({ node, selected }: ReactNodeViewProps) {
  const src = String(node.attrs.src ?? "");
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void signedUrl(src).then((u) => {
      if (!live) return;
      setUrl(u);
      setFailed(!u);
    });
    return () => {
      live = false;
    };
  }, [src]);

  return (
    <NodeViewWrapper as="figure" className={`note-image ${selected ? "is-selected" : ""}`} data-drag-handle>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs; next/image can't optimise them
        <img src={url} alt={String(node.attrs.alt ?? "")} loading="lazy" />
      ) : (
        <div className="grid h-32 place-items-center rounded-lg bg-surface-2 text-[13px] text-muted">
          {failed ? "This image couldn't be loaded" : "Loading image…"}
        </div>
      )}
    </NodeViewWrapper>
  );
}
