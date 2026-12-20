import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  /** Let the icon float gently (e.g. Inbox zero's paper plane). */
  floating?: boolean;
};

/** Friendly placeholder for a page or list with nothing in it yet. */
export function EmptyState({ icon: Icon, title, children, action, floating }: Props) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="pop grid size-16 place-items-center rounded-full bg-tint-lavender text-violet">
        <Icon size={28} strokeWidth={1.6} aria-hidden className={floating ? "float" : undefined} />
      </span>
      <h2 className="heading text-2xl text-ink">{title}</h2>
      <p className="max-w-md text-sm text-ink-2">{children}</p>
      {action}
    </div>
  );
}
