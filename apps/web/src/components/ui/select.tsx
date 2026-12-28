"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { Children, isValidElement, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { filterOptions, moveIndex, type Option, typeAhead } from "@/lib/picker";

import { Popover } from "./popover";
import { usePopover } from "./use-popover";

/** Lists longer than this get a search box. */
const SEARCH_FROM = 12;

type OptionProps = { value?: string | number; children?: ReactNode };

function readOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<OptionProps>(child)) return [];
    const label = Children.toArray(child.props.children).join("");
    return [{ value: String(child.props.value ?? label), label }];
  });
}

type Props = {
  value: string | number;
  onChange: (value: string) => void;
  /** Plain `<option>` elements, as in a native select. */
  children: ReactNode;
  className?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
};

/** The app's dropdown: a native select's behaviour (keys, type to jump) with the app's own menu. */
export function Select({ value, onChange, children, className = "field", id, disabled, "aria-label": ariaLabel }: Props) {
  const options = readOptions(children);
  const current = options.findIndex((o) => o.value === String(value));
  const pop = usePopover();
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const typed = useRef({ text: "", at: 0 });
  const listId = useId();
  const searchable = options.length > SEARCH_FROM;
  const shown = searchable ? filterOptions(options, query) : options;
  const longest = options.reduce((a, o) => (o.label.length > a.length ? o.label : a), "");

  const reset = () => {
    setActive(Math.max(current, 0));
    setQuery("");
  };
  const choose = (option: Option | undefined) => {
    pop.close();
    if (option && option.value !== String(value)) onChange(option.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.currentTarget.tagName === "INPUT";
    if (!pop.anchor) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        reset();
        pop.show(e.currentTarget);
      }
      return;
    }
    if (e.key === "Enter" || (e.key === " " && !typing)) {
      e.preventDefault();
      choose(shown[active]);
      return;
    }
    if (e.key === "Tab") {
      pop.dismissed();
      return;
    }
    const next = typing && (e.key === "Home" || e.key === "End") ? null : moveIndex(e.key, active, shown.length);
    if (next !== null) {
      e.preventDefault();
      setActive(next);
    } else if (!typing && e.key.length === 1) {
      e.preventDefault();
      typed.current = { text: e.timeStamp - typed.current.at < 700 ? typed.current.text + e.key : e.key, at: e.timeStamp };
      const found = typeAhead(shown.map((o) => o.label), typed.current.text, active);
      if (found >= 0) setActive(found);
    }
  };

  const activeId = pop.anchor && shown[active] ? `${listId}-${active}` : undefined;

  return (
    <>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={pop.anchor !== null}
        aria-controls={pop.anchor ? listId : undefined}
        aria-activedescendant={activeId}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`picker ${className}`}
        onKeyDown={onKeyDown}
        onPointerDown={pop.trigger.onPointerDown}
        onClick={(e) => {
          reset();
          pop.trigger.onClick(e);
        }}
      >
        {/* The longest label sets the width, so choosing another never moves the page. */}
        <span className="grid min-w-0 flex-1">
          <span className="col-start-1 row-start-1 truncate">{options[current]?.label ?? ""}</span>
          <span aria-hidden className="invisible col-start-1 row-start-1 h-0 truncate">
            {longest}
          </span>
        </span>
        <ChevronDown size={16} aria-hidden className="picker-icon" />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.dismissed} className={searchable ? "popover-tall" : ""}>
          {(label) => (
            <>
              {searchable && (
                <SearchBox
                  value={query}
                  listId={listId}
                  activeId={activeId}
                  onKeyDown={onKeyDown}
                  onChange={(q) => {
                    setQuery(q);
                    setActive(0);
                  }}
                />
              )}
              <List id={listId} label={label} options={shown} value={String(value)} active={active} onHover={setActive} onChoose={choose} />
            </>
          )}
        </Popover>
      )}
    </>
  );
}

function SearchBox({
  value,
  listId,
  activeId,
  onChange,
  onKeyDown,
}: {
  value: string;
  listId: string;
  activeId?: string;
  onChange: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  // On a phone the on-screen keyboard would cover the list, so it waits for a tap.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, []);
  return (
    <div className="relative shrink-0 border-b border-border p-1.5">
      <Search size={15} aria-hidden className="pointer-events-none absolute top-1/2 left-4.5 -translate-y-1/2 text-muted" />
      <input
        ref={ref}
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-label="Search the list"
        placeholder="Search"
        autoComplete="off"
        className="field !pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

function List({
  id,
  label,
  options,
  value,
  active,
  onHover,
  onChoose,
}: {
  id: string;
  label: string;
  options: Option[];
  value: string;
  active: number;
  onHover: (index: number) => void;
  onChoose: (option: Option) => void;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    ref.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <ul ref={ref} id={id} role="listbox" aria-label={label || "Options"} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
      {options.map((o, i) => (
        <li
          key={o.value}
          id={`${id}-${i}`}
          role="option"
          aria-selected={o.value === value}
          data-active={i === active || undefined}
          className="option"
          onPointerMove={() => i !== active && onHover(i)}
          onClick={() => onChoose(o)}
        >
          <span className="min-w-0 flex-1 break-words">{o.label}</span>
          {o.value === value && <Check size={16} aria-hidden className="shrink-0" />}
        </li>
      ))}
      {options.length === 0 && (
        <li role="presentation" className="px-3 py-3 text-sm text-muted">
          Nothing matches
        </li>
      )}
    </ul>
  );
}
