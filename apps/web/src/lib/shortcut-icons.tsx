import { ImageResponse } from "next/og";

/**
 * Icons for the app shortcuts (long-press the app icon). A full-bleed --primary square with a
 * white glyph in the middle half, so it survives Android's circle mask. Glyphs are Lucide's
 * (ISC licence), drawn on its 24 grid. Images can't read CSS variables: #3451e8 mirrors the
 * light --primary token, like the manifest's theme_color.
 */
const GLYPHS: Record<string, string> = {
  "quick-add": '<path d="M5 12h14"/><path d="M12 5v14"/>',
  focus: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  expense:
    '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  journal: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
};

export const SHORTCUT_ICONS = Object.keys(GLYPHS);

export function shortcutIcon(name: string, size = 192): Response | null {
  const glyph = GLYPHS[name];
  if (!glyph) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="#3451e8"/>
  <g transform="translate(30 30) scale(1.5)" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
</svg>`;
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain <img>, not next/image.
      <img src={src} width={size} height={size} alt="" />
    ),
    { width: size, height: size },
  );
}
