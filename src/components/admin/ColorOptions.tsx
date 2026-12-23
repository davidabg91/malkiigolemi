"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { ChoiceMark, ColorDot } from "@/components/product/ColorTag";
import { FLAVOUR_GROUPS } from "@/lib/flavours";
import { parseEuro } from "@/lib/format";
import { parseCount } from "@/lib/on-hand";
import { cleanColorChoices, COLOR_PRESETS, isSizeName, MAX_COLOR_LENGTH, MAX_COLORS, SIZE_PRESETS, swatchOf, type ColorChoice } from "@/lib/product-colors";
import { CountField } from "./CountField";

/** One line of the list as it is being written; it is tidied only in what is sent. */
type Row = {
  id: number;
  name: string;
  /** As typed: "12,5" stays "12,5" while it is being written. */
  price: string;
  /** Pieces for the site, as typed; empty = not counted. */
  count: string;
  /** The name and the count the form was opened with; both null for one added in it. */
  from: string | null;
  was: number | null;
  /** A ready-made colour or size: its name says how it is painted, so it is not written over. */
  fixed: boolean;
};

const isFixed = (name: string) => Boolean(swatchOf(name)) || isSizeName(name);
const same = (a: string, b: string) => a.trim().toLocaleLowerCase("bg") === b.trim().toLocaleLowerCase("bg");

/**
 * The colours, sizes or flavours a product is sold in, in the admin's product form, each with its own price when it
 * costs something else than the product: tap ready-made ones or type any other name. A flavour's name can be added to
 * ("Телешко" → "Телешко със сьомга") and its picture follows. Left empty, the product has no choice.
 * Each one also has its own count for the site (lib/on-hand.ts).
 * Submitted as JSON (`[{ name, price, count, from, was }]`, the price in cents or null) in the hidden `colors` field.
 * `onChoice` hears whether there is anything to choose from.
 */
export function ColorOptions({ initial, onChoice }: { initial: ColorChoice[]; onChoice: (any: boolean) => void }) {
  const uid = useId();
  const [{ rows }, setList] = useState(() => {
    const rows = cleanColorChoices(initial).map(
      (c, id): Row => ({ id, name: c.name, price: c.price ? (c.price / 100).toFixed(2) : "", count: c.count == null ? "" : String(c.count), from: c.name, was: c.count ?? null, fixed: isFixed(c.name) }),
    );
    return { rows, next: rows.length };
  });
  const [typed, setTyped] = useState("");
  const [group, setGroup] = useState(0);
  const full = rows.length >= MAX_COLORS;
  const has = (name: string) => rows.some((r) => same(r.name, name));
  const names = rows.map((r) => r.name);

  const any = rows.length > 0;
  useEffect(() => onChoice(any), [any, onChoice]);

  const add = (wanted: string[]) =>
    setList((list) => {
      const rows = [...list.rows];
      let next = list.next;
      for (const { name } of cleanColorChoices(wanted.map((name) => ({ name })))) {
        if (rows.length < MAX_COLORS && !rows.some((r) => same(r.name, name))) rows.push({ id: next++, name, price: "", count: "", from: null, was: null, fixed: isFixed(name) });
      }
      return { rows, next };
    });
  const change = (id: number, to: Partial<Row>) => setList((list) => ({ ...list, rows: list.rows.map((r) => (r.id === id ? { ...r, ...to } : r)) }));
  const remove = (id: number) => setList((list) => ({ ...list, rows: list.rows.filter((r) => r.id !== id) }));

  const addTyped = () => {
    // Several at once, separated by commas: "червен, син, зелен".
    add(typed.split(/[,;]/));
    setTyped("");
  };

  const chip = "inline-flex items-center gap-2 rounded-full border border-line bg-paper text-sm font-medium transition hover:border-forest disabled:opacity-40";

  return (
    <div className="sm:col-span-2">
      <input type="hidden" name="colors" value={JSON.stringify(cleanColorChoices(rows.map((r) => ({ name: r.name, price: parseEuro(r.price), count: parseCount(r.count), from: r.from, was: r.was }))))} />
      <p className="text-sm text-ink-soft">
        По желание. Ако продуктът се предлага в няколко цвята, размера или вкуса, отбележи ги и клиентът ще избира при поръчка. Каквото вече не
        предлагаш, махни от списъка. Ако нещо е с различна цена, напиши я срещу него — празно означава цената на продукта. В „бр.“ е наличността му за
        сайта. Остави списъка празен за продукт без избор.
      </p>

      {rows.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line" aria-label="Избрани цветове, размери и вкусове">
          {rows.map((r) => {
            const twice = rows.some((x) => x.id < r.id && same(x.name, r.name));
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
                {/* On a phone the name has a line of its own with the "x" at its end; price and count come under it. */}
                <div className="flex w-[calc(100%-3.25rem)] min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
                  <ChoiceMark name={r.name} of={names} className="h-5 w-5" plate="h-11 w-11" />
                  {r.fixed ? (
                    <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                  ) : (
                    <label className="relative min-w-0 flex-1">
                      <span className="sr-only">Име на {r.name || "варианта"}</span>
                      <input
                        value={r.name}
                        onChange={(e) => change(r.id, { name: e.target.value })}
                        // Enter must not save the whole product.
                        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                        onBlur={() => !r.name.trim() && remove(r.id)}
                        maxLength={MAX_COLOR_LENGTH}
                        aria-invalid={twice || undefined}
                        title="Може да допълниш името, напр. „Телешко със сьомга“"
                        className="field h-11 w-full pr-9 font-medium"
                      />
                      <Pencil className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
                    </label>
                  )}
                </div>
                <label className="flex items-center gap-2 text-sm text-ink-soft max-sm:order-2">
                  <span className="sr-only">Цена за {r.name}, ако е различна от цената на продукта</span>
                  <input
                    inputMode="decimal"
                    value={r.price}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => change(r.id, { price: e.target.value })}
                    // The browser stops the save on something that is not a sum, instead of saving no price.
                    pattern=" *[0-9]{1,6}([.,][0-9]{1,2})? *"
                    title="Цена в евро, напр. 12,50. Остави празно за цената на продукта."
                    placeholder="цена"
                    className="field h-11 w-24 text-right tabular-nums"
                  />
                  €
                </label>
                <span className="max-sm:order-2">
                  <CountField value={r.count} onChange={(count) => change(r.id, { count })} of={r.name || "варианта"} />
                </span>
                <button
                  type="button"
                  onClick={() => remove(r.id)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-tomato max-sm:order-1"
                  aria-label={`Махни ${r.name}`}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
                {twice && (
                  <p role="alert" className="w-full text-sm font-medium text-tomato max-sm:order-3">
                    Това име вече е в списъка и ще се запише само веднъж. Допълни го, за да се различава.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mb-2 mt-4 text-sm font-medium">Добави цвят</p>
      <div className="flex flex-wrap gap-2">
        {COLOR_PRESETS.filter((p) => !has(p.name)).map((p) => (
          <button key={p.name} type="button" disabled={full} onClick={() => add([p.name])} className={`${chip} h-10 px-3.5`}>
            <ColorDot name={p.name} className="h-4 w-4" />
            {p.name}
          </button>
        ))}
      </div>

      <p className="mb-2 mt-4 text-sm font-medium">Добави размер</p>
      <div className="flex flex-wrap gap-2">
        {SIZE_PRESETS.filter((name) => !has(name)).map((name) => (
          <button key={name} type="button" disabled={full} onClick={() => add([name])} className={`${chip} h-10 px-3.5`}>
            {name}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm font-medium">Добави вкус</p>
      <p className="mb-2 mt-0.5 text-xs text-ink-soft">
        След като го добавиш, можеш да допълниш името му в списъка горе, напр. „Телешко със сьомга“. Картинката се сменя сама.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Видове вкусове">
        {FLAVOUR_GROUPS.map((g, i) => (
          <button
            key={g.title}
            type="button"
            aria-pressed={i === group}
            onClick={() => setGroup(i)}
            className={`min-h-9 rounded-full px-3.5 py-1 text-sm font-semibold transition ${i === group ? "bg-ink text-cream" : "bg-sand hover:bg-line"}`}
          >
            {g.title}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {FLAVOUR_GROUPS[group].flavours
          .filter((f) => !has(f.name))
          .map((f) => (
            <button key={f.id} type="button" disabled={full} onClick={() => add([f.name])} className={`${chip} h-12 pl-1.5 pr-4`}>
              <ChoiceMark name={f.name} plate="h-9 w-9" />
              {f.name}
            </button>
          ))}
      </div>

      <div className="mt-4 flex gap-2">
        <label htmlFor={`${uid}-typed`} className="sr-only">
          Друг цвят, размер или вкус
        </label>
        <input
          id={`${uid}-typed`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            // Enter must add the colour, not save the whole product.
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (typed.trim()) addTyped();
          }}
          maxLength={MAX_COLOR_LENGTH * 4}
          disabled={full}
          placeholder="Друг цвят, размер или вкус, напр. Шарен, XL, Пиле със зеленчуци…"
          className="field flex-1"
        />
        <button
          type="button"
          onClick={addTyped}
          disabled={full || !typed.trim()}
          className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-sand px-4 text-sm font-semibold transition hover:brightness-95 disabled:opacity-40"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Добави
        </button>
      </div>
      {full && <p className="mt-2 text-xs text-ink-soft">Най-много {MAX_COLORS} възможности на продукт.</p>}
    </div>
  );
}
