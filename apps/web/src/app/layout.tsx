import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif, Noto_Serif_Devanagari } from "next/font/google";

import { themeScript } from "@/lib/theme";

import "./globals.css";
import { Providers } from "./providers";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  adjustFontFallback: false, // its Times stand-in would draw the ₹ this font lacks
});
const devanagari = Noto_Serif_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500"],
  preload: false, // only the shloka card needs it
});

export const metadata: Metadata = {
  title: { default: "Dinacharya", template: "%s · Dinacharya" },
  description: "Your day on one calm screen.",
  applicationName: "Dinacharya",
};

export const viewport: Viewport = {
  // The keyboard shrinks the page instead of covering it, so a dialog's buttons stay in reach.
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f4fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0f1a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const fonts = [geist, geistMono, instrumentSerif, devanagari].map((f) => f.variable).join(" ");
  return (
    <html lang="en" data-theme="light" className={fonts} suppressHydrationWarning>
      <head>
        {/* Sets data-theme before first paint so there is no theme flash. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
