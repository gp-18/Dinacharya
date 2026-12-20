"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useState } from "react";

type Props = { step: number; className?: string; labelledBy?: string; children: ReactNode };

/**
 * A ritual's step card (Plan my day, weekly planning) that slides between steps:
 * forward steps come in from the right, going back from the left (SPEC 5).
 * Under reduced motion the new step just appears.
 */
export function StepSlide({ step, className, labelledBy, children }: Props) {
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState(step);
  const [direction, setDirection] = useState(1);
  if (step !== prev) {
    setDirection(step > prev ? 1 : -1);
    setPrev(step);
  }
  const offset = reduce ? 0 : 48 * direction;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.section
        key={step}
        className={className}
        aria-labelledby={labelledBy}
        initial={{ opacity: reduce ? 1 : 0, x: offset }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: reduce ? 1 : 0, x: -offset }}
        transition={{ duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.section>
    </AnimatePresence>
  );
}
