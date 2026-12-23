import { ImageResponse } from "next/og";

/**
 * The app icon, drawn in code: a small version of Today's paper-art hero.
 * The sun rises out of a dawn sky over three layered green hills (the start of the day).
 * Images can't read CSS variables, so the colours mirror the hero scene and the light
 * tokens in globals.css (--primary, the sunrise sky, --hill-*).
 */
type Options = {
  /** Square corners (iOS and Android round the icon themselves). */
  square?: boolean;
  /** Android's maskable icon: full-bleed square; the sun already sits inside its safe circle. */
  maskable?: boolean;
};

/** The icon as an SVG string on a 512 grid; `small` simplifies it for browser tabs. */
export function appIconSvg(small = false, { square = false, maskable = false }: Options = {}) {
  const radius = square || maskable ? 0 : 116;
  const sun = small ? { cy: 286, r: 118 } : { cy: 292, r: 96 };
  const hills = small
    ? `<path d="M0 330 C120 285 250 300 330 325 S470 340 512 318 V512 H0Z" fill="#6cc28f"/>
       <path d="M0 410 C140 370 300 380 512 400 V512 H0Z" fill="#2c7d58"/>`
    : `<path d="M0 322 C110 290 210 296 300 318 S450 336 512 312 V512 H0Z" fill="#b9e2c5"/>
       <path d="M0 370 C120 336 250 344 350 366 S470 378 512 360 V512 H0Z" fill="#5fb582"/>
       <path d="M0 428 C150 396 320 404 512 420 V512 H0Z" fill="#2c7d58"/>
       <path d="M132 378 l20 -46 l20 46Z M160 384 l14 -32 l14 32Z" fill="#245f45"/>
       <path d="M368 392 l16 -38 l16 38Z" fill="#245f45"/>`;
  const extras = small
    ? ""
    : `<ellipse cx="128" cy="138" rx="58" ry="16" fill="#ffffff" opacity="0.75"/>
       <ellipse cx="158" cy="126" rx="30" ry="16" fill="#ffffff" opacity="0.75"/>
       <ellipse cx="398" cy="178" rx="40" ry="11" fill="#ffffff" opacity="0.5"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2f46d8"/>
      <stop offset="0.5" stop-color="#7a86f2"/>
      <stop offset="0.82" stop-color="#ffc4a8"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.4" r="0.6">
      <stop offset="0" stop-color="#fff2b8"/>
      <stop offset="0.55" stop-color="#ffd23f"/>
      <stop offset="1" stop-color="#ffa62b"/>
    </radialGradient>
    <radialGradient id="glow">
      <stop offset="0.5" stop-color="#ffe6a0" stop-opacity="0.75"/>
      <stop offset="0.75" stop-color="#ffd0a0" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#ffc4a8" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="tile"><rect width="512" height="512" rx="${radius}"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <rect width="512" height="512" fill="url(#sky)"/>
    <g>
      ${extras}
      <circle cx="256" cy="${sun.cy}" r="${sun.r * 1.75}" fill="url(#glow)"/>
      <circle cx="256" cy="${sun.cy}" r="${sun.r}" fill="url(#sun)"/>
      ${hills}
    </g>
  </g>
</svg>`;
}

/** The icon as a PNG response at `size` px; tab-sized icons (64px and under) use the simple drawing. */
export function appIcon(size: number, { rounded = true, maskable = false } = {}) {
  const svg = appIconSvg(size <= 64, { square: !rounded, maskable });
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain <img>, not next/image.
      <img src={src} width={size} height={size} alt="" />
    ),
    { width: size, height: size },
  );
}
