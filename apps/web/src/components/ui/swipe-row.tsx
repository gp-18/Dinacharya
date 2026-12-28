"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import type { ReactNode } from "react";

import { buzz, SWIPE_AT, swipeAction } from "@/lib/haptics";
import { useMedia } from "@/lib/use-media";

type Side = { label: string; tone: string; run: () => void };

/**
 * A list row that can be swiped on touch screens: right for `right`, left for `left`.
 * The same actions must also exist as buttons in the row; swiping is a shortcut.
 */
export function SwipeRow({ children, right, left, className = "" }: { children: ReactNode; right?: Side; left?: Side; className?: string }) {
  const touch = useMedia("(pointer: coarse)");
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const rightOpacity = useTransform(x, [0, SWIPE_AT], [0, 1]);
  const leftOpacity = useTransform(x, [-SWIPE_AT, 0], [1, 0]);

  if (!touch || (!right && !left)) return <li className={className}>{children}</li>;

  return (
    <li className="relative overflow-hidden">
      {right && (
        <motion.span aria-hidden style={{ opacity: rightOpacity }} className={`absolute inset-0 flex items-center px-4 text-[13px] font-semibold ${right.tone}`}>
          {right.label}
        </motion.span>
      )}
      {left && (
        <motion.span aria-hidden style={{ opacity: leftOpacity }} className={`absolute inset-0 flex items-center justify-end px-4 text-[13px] font-semibold ${left.tone}`}>
          {left.label}
        </motion.span>
      )}
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: left ? -140 : 0, right: right ? 140 : 0 }}
        dragElastic={0.15}
        style={{ x }}
        onDragEnd={(_, info) => {
          const action = swipeAction(info.offset.x, info.velocity.x);
          const side = action === "right" ? right : action === "left" ? left : undefined;
          if (side) {
            buzz();
            side.run();
          }
          if (reduce) x.set(0);
          else animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });
        }}
        className={`relative bg-surface ${className}`}
      >
        {children}
      </motion.div>
    </li>
  );
}
