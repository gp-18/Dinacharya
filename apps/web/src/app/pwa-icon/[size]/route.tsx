import { appIcon } from "@/lib/app-icon";

/** Icons for the web app manifest: /pwa-icon/192, /pwa-icon/512, /pwa-icon/maskable. */
const SIZES: Record<string, { px: number; maskable?: boolean }> = {
  "192": { px: 192 },
  "512": { px: 512 },
  maskable: { px: 512, maskable: true },
};

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const spec = SIZES[(await ctx.params).size];
  if (!spec) return new Response("Not found", { status: 404 });
  return appIcon(spec.px, { maskable: spec.maskable });
}
