import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dinacharya",
    short_name: "Dinacharya",
    description: "Your day on one calm screen.",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // Mirrors the light --bg and --primary tokens (the manifest can't read CSS).
    background_color: "#f2f4fa",
    theme_color: "#3451e8",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Dinacharya in Android's share menu: a payment message becomes an expense preview,
    // anything else an Inbox item (src/app/(app)/share).
    share_target: {
      action: "/share",
      method: "GET",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "text", url: "url" },
    },
    // Long-press the app icon (Android) for these; each can be dragged to the home screen.
    shortcuts: [
      shortcut("Quick add", "Quick add", "Add a to-do, event, expense or note", "/today?open=quick-add", "quick-add"),
      shortcut("Start focus", "Focus", "A Pomodoro on your next task", "/focus", "focus"),
      shortcut("Add expense", "Expense", "Log money spent", "/money#add", "expense"),
      shortcut("Tonight's journal", "Journal", "Write today's entry", "/journal", "journal"),
    ],
  };
}

function shortcut(name: string, short_name: string, description: string, url: string, icon: string) {
  return {
    name,
    short_name,
    description,
    url,
    icons: [{ src: `/pwa-icon/shortcut/${icon}`, sizes: "192x192", type: "image/png", purpose: "maskable" as const }],
  };
}
