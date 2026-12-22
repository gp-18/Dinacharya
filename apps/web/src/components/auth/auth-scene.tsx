"use client";

import { BellRing, HeartPulse, Sun } from "lucide-react";
import { useState } from "react";

import { type Phase, phaseAt } from "@/lib/sky";
import { prefersReducedMotion, useNow } from "@/lib/use-now";

// No profile (and so no city) before sign-in: assume a 6:30 sunrise and 18:30 sunset.
const SUNRISE = 6 * 60 + 30;
const SUNSET = 18 * 60 + 30;

/** The sky phase for the visitor's own clock; "day" while prerendering. */
export function useAuthPhase(): Phase {
  const now = useNow();
  return now ? phaseAt(now.getHours() * 60 + now.getMinutes(), SUNRISE, SUNSET) : "day";
}

const GREETING: Record<Phase, string> = {
  sunrise: "Good morning",
  day: "Good day",
  sunset: "Good evening",
  night: "Good night",
};

export function useAuthGreeting(): string {
  return GREETING[useAuthPhase()];
}

const FEATURES = [
  { icon: Sun, title: "Plan the day in two minutes", text: "Top three, then fit them into free time." },
  { icon: HeartPulse, title: "Habits, health and money", text: "One calm screen instead of five apps." },
  { icon: BellRing, title: "Gentle reminders", text: "On your phone and on Telegram." },
];

/**
 * The paper-art landscape beside the auth forms: the same hills, sun and house as Today's hero,
 * drawn tall. It is a banner on phones and a full-height panel from lg up.
 */
export function AuthScene() {
  const phase = useAuthPhase();
  const [hop, setHop] = useState(0);
  const isNight = phase === "night";

  return (
    <section
      aria-label="Dinacharya"
      data-phase={phase}
      className="scene relative h-[300px] overflow-hidden rounded-b-[32px] sm:h-[440px] lg:h-full lg:rounded-[30px]"
    >
      <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax slice" aria-hidden className="absolute inset-0 size-full">
        <defs>
          <linearGradient id="auth-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sky-top)" />
            <stop offset=".7" stopColor="var(--sky-bottom)" />
          </linearGradient>
          <filter id="auth-paper" x="-5%" y="-20%" width="110%" height="140%">
            <feDropShadow dx="0" dy="-4" stdDeviation="5" floodColor="var(--scene-shadow)" floodOpacity=".18" />
          </filter>
        </defs>
        <rect width="800" height="1000" fill="url(#auth-sky)" />
        <g fill="var(--scene-star)" style={{ opacity: "var(--scene-stars)" }}>
          {[[90, 120, 2], [230, 260, 1.4], [380, 90, 2.2], [520, 210, 1.5], [690, 140, 1.8], [740, 330, 1.3], [140, 430, 1.4], [460, 380, 1.2], [620, 470, 1.6]].map(
            ([cx, cy, r]) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} className="scene-twinkle" />
            ),
          )}
        </g>
        <circle cx="650" cy="575" r="74" fill="var(--sun)" opacity=".22" className="scene-glow" />
        <circle cx="650" cy="575" r="52" fill="var(--sun)" filter="url(#auth-paper)" />
        {!isNight && (
          <g className="scene-birds" fill="none" stroke="var(--tree)" strokeWidth="2.4" strokeLinecap="round">
            <path d="M0 470 q7 -7 14 0 q7 -7 14 0" />
            <path d="M36 488 q6 -6 12 0 q6 -6 12 0" />
            <path d="M-20 500 q5 -5 10 0 q5 -5 10 0" />
          </g>
        )}
        <g className="scene-cloud" fill="var(--scene-cloud)" style={{ opacity: "var(--scene-clouds)" }}>
          <ellipse cx="170" cy="540" rx="78" ry="22" />
          <ellipse cx="210" cy="525" rx="42" ry="25" />
          <ellipse cx="560" cy="300" rx="64" ry="18" />
          <ellipse cx="592" cy="288" rx="34" ry="19" />
          <ellipse cx="300" cy="190" rx="50" ry="14" />
        </g>
        <path d="M0 650 C120 590 240 612 340 636 S560 572 680 612 S780 600 800 604 V1000 H0Z" fill="var(--hill-1)" filter="url(#auth-paper)" />
        <path d="M0 730 C110 690 220 706 330 722 S540 680 690 706 S780 700 800 702 V1000 H0Z" fill="var(--hill-2)" filter="url(#auth-paper)" />
        <g fill="var(--tree)" filter="url(#auth-paper)">
          <path d="M104 742 l18 -52 l18 52z" />
          <path d="M138 748 l14 -40 l14 40z" />
          <path d="M676 724 l15 -44 l15 44z" />
        </g>
        <path d="M0 806 C150 770 290 790 430 798 S660 765 800 786 V1000 H0Z" fill="var(--hill-3)" filter="url(#auth-paper)" />
        <g
          key={hop}
          filter="url(#auth-paper)"
          className={hop ? "scene-hop" : undefined}
          onClick={() => !prefersReducedMotion() && setHop((n) => n + 1)}
          style={{ cursor: "pointer" }}
        >
          <rect x="540" y="752" width="54" height="36" fill="var(--scene-house)" />
          <path d="M532 756 L567 726 L602 756Z" fill="var(--scene-roof)" />
          <rect x="561" y="768" width="13" height="20" fill="var(--scene-door)" />
          <rect x="548" y="762" width="9" height="9" fill="var(--scene-door)" opacity=".35" />
        </g>
        <path d="M0 892 C200 864 380 880 560 874 S760 860 800 866 V1000 H0Z" fill="var(--hill-4)" filter="url(#auth-paper)" />
      </svg>

      <div className="relative flex h-full flex-col px-6 pt-6 sm:pt-9 lg:px-12 lg:pt-14" style={{ color: "var(--scene-ink)" }}>
        <p className="eyebrow opacity-80">Dinacharya · दिनचर्या</p>
        <h1 className="heading mt-2 text-[26px] leading-[1.04] sm:text-[40px] lg:max-w-[13ch] lg:text-[60px]">Your day on one calm screen</h1>
        <ul className="mt-9 hidden max-w-[400px] flex-col gap-3 lg:flex">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <li
              key={title}
              className="rise flex items-center gap-3.5 rounded-[18px] px-4 py-3 backdrop-blur-md"
              style={{ background: "var(--scene-glass)", color: "var(--scene-glass-ink)", animationDelay: `${0.15 + i * 0.08}s` }}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
                <Icon size={18} aria-hidden />
              </span>
              <span>
                <span className="block text-[14.5px] font-semibold">{title}</span>
                <span className="block text-[13px] opacity-80">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
