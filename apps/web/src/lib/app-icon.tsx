import { ImageResponse } from "next/og";

/**
 * The app icon, drawn in code: a sun rising over the horizon (the start of the day).
 * Images can't read CSS variables, so these mirror the light tokens --primary,
 * --accent-amber and --on-primary from globals.css.
 */
const PRIMARY = "#3451e8";
const SUN = "#ffc83d";
const LINE = "#ffffff";

/** `maskable` keeps the drawing inside the safe circle Android crops to. */
export function appIcon(size: number, { maskable = false, rounded = true } = {}) {
  const pad = maskable ? size * 0.2 : size * 0.12;
  const inner = size - pad * 2;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: PRIMARY,
          borderRadius: rounded && !maskable ? size * 0.22 : 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ width: inner, height: inner, position: "relative", display: "flex" }}>
          <div
            style={{
              position: "absolute",
              left: inner * 0.2,
              top: inner * 0.22,
              width: inner * 0.6,
              height: inner * 0.6,
              borderRadius: "50%",
              background: SUN,
            }}
          />
          {/* the ground hides the lower half of the sun */}
          <div
            style={{
              position: "absolute",
              left: 0,
              top: inner * 0.56,
              width: inner,
              height: inner * 0.44,
              background: PRIMARY,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: inner * 0.08,
              top: inner * 0.56,
              width: inner * 0.84,
              height: Math.max(2, inner * 0.06),
              borderRadius: inner,
              background: LINE,
            }}
          />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
