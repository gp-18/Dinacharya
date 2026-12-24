import { SHORTCUT_ICONS, shortcutIcon } from "@/lib/shortcut-icons";

/** App shortcut icons: /pwa-icon/shortcut/quick-add, …/focus, …/expense, …/journal. */
export function generateStaticParams() {
  return SHORTCUT_ICONS.map((name) => ({ name }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  return shortcutIcon((await ctx.params).name) ?? new Response("Not found", { status: 404 });
}
