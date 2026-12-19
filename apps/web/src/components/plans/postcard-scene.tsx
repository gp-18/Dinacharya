import type { Trip } from "@/lib/api";

const ALT: Record<Trip["scene"], string> = {
  hills: "Green hills and a river",
  beach: "A beach with the sea and the sun",
  city: "A city skyline at dusk",
  desert: "Sand dunes under a low sun",
  lake: "A lake with a palace at sunset",
  snow: "Snowy mountains",
};

/** A small paper-cut scene for a trip postcard; colours come from `.postcard[data-scene]`. */
export function PostcardScene({ scene }: { scene: Trip["scene"] }) {
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label={ALT[scene]} data-scene={scene} className="postcard block w-full rounded-[10px]">
      <rect width="320" height="150" fill="var(--pc-sky)" />
      <circle cx="250" cy="48" r="20" fill="var(--pc-sun)" />
      {scene === "city" ? (
        <>
          <path d="M0 110 L0 70 h30 v-20 h24 v30 h20 v-44 h28 v52 h22 v-28 h30 v40 h26 v-60 h24 v50 h30 v-24 h26 v34 h60 V150 H0Z" fill="var(--pc-far)" />
          <path d="M0 150 V112 h60 v-14 h40 v22 h80 v-18 h50 v12 h90 V150Z" fill="var(--pc-near)" />
          <path d="M84 48 h8 M84 60 h8 M160 46 h8 M160 58 h8 M246 52 h8" stroke="var(--pc-build)" strokeWidth="4" />
        </>
      ) : scene === "desert" ? (
        <>
          <path d="M0 104 C60 80 110 82 170 98 S270 84 320 92 V150 H0Z" fill="var(--pc-far)" />
          <path d="M0 126 C80 104 150 112 210 124 S290 112 320 118 V150 H0Z" fill="var(--pc-near)" />
        </>
      ) : scene === "beach" ? (
        <>
          <rect y="84" width="320" height="34" fill="var(--pc-water)" />
          <path d="M20 96 h50 M130 104 h70 M240 92 h50" stroke="var(--pc-foam)" strokeWidth="2" opacity=".7" />
          <path d="M0 118 C80 108 200 112 320 106 V150 H0Z" fill="var(--pc-near)" />
        </>
      ) : scene === "lake" ? (
        <>
          <path d="M0 96 L60 70 L120 92 L190 64 L260 88 L320 74 V150 H0Z" fill="var(--pc-far)" />
          <rect x="70" y="72" width="120" height="30" fill="var(--pc-build)" />
          <rect x="92" y="58" width="22" height="14" fill="var(--pc-build)" />
          <rect x="146" y="58" width="22" height="14" fill="var(--pc-build)" />
          <rect y="102" width="320" height="48" fill="var(--pc-water)" />
          <path d="M20 122 h60 M120 132 h80 M230 118 h60" stroke="var(--pc-foam)" strokeWidth="2" opacity=".7" />
        </>
      ) : (
        <>
          <path d="M0 90 L70 40 L130 84 L200 30 L280 80 L320 60 V150 H0Z" fill="var(--pc-far)" />
          {scene === "snow" && <path d="M56 50 L70 40 L84 50 L76 54 L70 48 L64 56Z M186 40 L200 30 L214 40 L206 44 L200 38 L194 46Z" fill="var(--pc-foam)" />}
          <path d="M0 110 L90 80 L170 104 L250 76 L320 96 V150 H0Z" fill="var(--pc-near)" />
          {scene === "hills" && <path d="M130 150 C150 120 170 118 190 104 S230 96 250 92" stroke="var(--pc-water)" strokeWidth="12" fill="none" />}
        </>
      )}
    </svg>
  );
}
