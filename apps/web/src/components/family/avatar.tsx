import type { Person } from "@/lib/api";
import { initial, PERSON_COLORS } from "@/lib/family";

/** A round initial in the person's colour. */
export function Avatar({ person, size = "md" }: { person: Pick<Person, "name" | "color"> | undefined; size?: "sm" | "md" }) {
  const c = PERSON_COLORS[person?.color ?? "violet"];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${c.soft} ${c.ink} ${
        size === "sm" ? "size-7 text-[11px]" : "size-9 text-[13px]"
      }`}
    >
      {person ? initial(person.name) : "?"}
    </span>
  );
}
