"use client";

import { Check, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { exactSuggestion, suggest, type Suggestion } from "@/lib/suggest";

/**
 * A text field that suggests known names while the admin types; made for a phone. What is written in it is its
 * value, whether a suggestion was tapped or not, so nothing typed is lost when the admin just goes on.
 */
export function SuggestField({
  id,
  value,
  onChange,
  items,
  starters,
  addLabel,
  moreHint,
  placeholder,
  maxLength,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  items: Suggestion[];
  /** What to offer before anything is typed; all the items when left out. */
  starters?: Suggestion[];
  /** The row for a name that is not among the items, e.g. „Добави нова марка“. */
  addLabel: string;
  /** Said under the starters, when there is more to find by typing. */
  moreHint?: string;
  placeholder?: string;
  maxLength?: number;
  invalid?: boolean;
  describedBy?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Until something is typed, the field holds an earlier choice and the list offers what else there is.
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);

  const text = value.trim();
  const exact = exactSuggestion(items, text);
  const searching = typed && text !== "";
  const matches = searching ? suggest(items, text) : (starters ?? items);
  const canAdd = searching && !exact;
  const total = matches.length + (canAdd ? 1 : 0);

  // Leaving the field: „италия“ becomes „Италия“; anything else stays as it was typed.
  const settle = () => {
    setOpen(false);
    if (exact && exact.label !== value) onChange(exact.label);
  };
  const latest = useRef(settle);
  useEffect(() => {
    latest.current = settle;
  });

  useEffect(() => {
    if (!open) return;
    // Pointer events, not mouse ones: on iPhone a tap on plain page background sends no mouse events.
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) latest.current();
    };
    document.addEventListener("pointerdown", onDown);
    // On a phone the keyboard takes the lower half of the screen: the field goes to the top, so the names under it are seen.
    const t = window.matchMedia("(pointer: coarse)").matches ? setTimeout(() => box.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 250) : undefined;
    return () => {
      document.removeEventListener("pointerdown", onDown);
      clearTimeout(t);
    };
  }, [open]);

  const openList = () => {
    setTyped(false);
    setActive(-1);
    setOpen(true);
  };

  /** Done: the phone's keyboard gets out of the way, and the next tap opens the list again. */
  const pick = (label: string) => {
    onChange(label);
    setOpen(false);
    field.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openList();
      else setActive((a) => Math.min(a + 1, total - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === "Enter") {
      // Never sends the form from here: on a phone this is the „Готово“ key.
      e.preventDefault();
      if (open && matches[active]) pick(matches[active].label);
      else {
        settle();
        field.current?.blur();
      }
    } else if (e.key === "Tab") {
      // Not done on blur: Safari does not focus a tapped button, so the list would close before the tap lands.
      settle();
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      settle();
    }
  };

  const row = (i: number) => `flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left active:bg-lime/40 ${active === i ? "bg-lime/40" : ""}`;

  return (
    <div ref={box} className="relative scroll-mt-10">
      <input
        ref={field}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
        aria-autocomplete="list"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        className="field pr-12"
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        onFocus={(e) => {
          // Typing replaces the earlier choice, with nothing to delete first.
          e.currentTarget.select();
          openList();
        }}
        onClick={() => !open && openList()}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {value !== "" && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            setTyped(false);
            field.current?.focus();
          }}
          className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:text-ink"
          aria-label="Изчисти"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}

      {open && (total > 0 || moreHint) && (
        <ul
          id={`${id}-list`}
          role="listbox"
          // Keeps the focus (and the phone's keyboard) in the field while a row is tapped.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-20 mt-1.5 max-h-64 w-full overflow-auto overscroll-contain rounded-2xl border border-line bg-paper p-1.5 shadow-lift"
        >
          {matches.map((m, i) => (
            <li key={m.label} id={`${id}-option-${i}`} role="option" aria-selected={exact === m}>
              <button type="button" tabIndex={-1} onClick={() => pick(m.label)} className={row(i)}>
                <span className="min-w-0 truncate">{m.label}</span>
                {exact === m && <Check className="h-4 w-4 shrink-0 text-forest" aria-hidden />}
              </button>
            </li>
          ))}
          {canAdd && (
            <li id={`${id}-option-${matches.length}`} role="option" aria-selected={false}>
              <button type="button" tabIndex={-1} onClick={() => pick(text)} className={`${row(matches.length)} font-medium text-forest`}>
                <span className="min-w-0 break-words">
                  {addLabel} „{text}“
                </span>
                <Plus className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </li>
          )}
          {!searching && moreHint && <li className="px-3 py-2 text-sm text-ink-soft">{moreHint}</li>}
        </ul>
      )}
    </div>
  );
}
