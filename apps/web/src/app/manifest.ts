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
  };
}
