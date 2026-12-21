"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { ChoiceMark, ColorDot } from "@/components/product/ColorTag";
import { FLAVOUR_GROUPS } from "@/lib/flavours";
import { parseEuro } from "@/lib/format";
import { cleanColorChoices, COLOR_PRESETS, isSizeName, MAX_COLOR_LENGTH, MAX_COLORS, SIZE_PRESETS, swatchOf, type ColorChoice } from "@/lib/product-colors";

/** One line of the list as it is being written; it is tidied only in what is sent. */
type Row = {
  id: number;
  name: string;
  /** As typed: "12,5" stays "12,5" while it is being written. */
  price: string;
  /** A ready-made colour or size: its name says how it is painted, so it is not written over. */
  fixed: boolean;
};

const isFixed = (name: string) => Boolean(swatchOf(name)) || isSizeName(name);
const same = (a: string, b: string) => a.trim().toLocaleLowerCase("bg") === b.trim().toLocaleLowerCase("bg");

/**
 * The colours, sizes or flavours a product is sold in, in the admin's product form, each with its own price when it
 * costs something else than the product: tap ready-made ones or type any other name. A flavour's name can be added to
 * ("Телешко" → "Телешко със сьомга") and its picture follows. Left empty, the product has no choice.
 * Submitted as JSON (`[{ name, price }]`, the price in cents or null) in the hidden `colors` field.
 */
export function ColorOptions({ initial }: { initial: ColorChoice[] }) {
  const uid = useId();
  const [{ rows }, setList] = useState(() => {
    const rows = cleanColorChoices(initial).map((c, id): Row => ({ id, name: c.name, price: c.price ? (c.price / 100).toFixed(2) : "", fixed: isFixed(c.name) }));
    return { rows, next: rows.length };
  });
  const [typed, setTyped] = useState("");
  const [group, setGroup] = useState(0);
  const full = rows.length >= MAX_COLORS;
  const has = (name: string) => rows.some((r) => same(r.name, name));
  const names = rows.map((r) => r.name);

  const add = (wanted: string[]) =>
    setList((list) => {
      const rows = [...list.rows];
      let next = list.next;
      for (const { name } of cleanColorChoices(wanted.map((name) => ({ name })))) {
        if (rows.length < MAX_COLORS && !rows.some((r) => same(r.name, name))) rows.push({ id: next++, name, price: "", fixed: isFixed(name) });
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
      <input type="hidden" name="colors" value={JSON.stringify(cleanColorChoices(rows.map((r) => ({ name: r.name, price: parseEuro(r.price) }))))} />
      <p className="text-sm text-ink-soft">
        По желание. Ако продуктът се предлага в няколко цвята, размера или вкуса, отбележи ги и клиентът ще избира при поръчка. Каквото вече не
        предлагаш, махни от списъка. Ако нещо е с различна цена, напиши я срещу него — празно означава цената на продукта. Остави списъка празен за
        продукт без избор.
      </p>

      {rows.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line" aria-label="Избрани цветове, размери и вкусове">
          {rows.map((r) => {
            const twice = rows.some((x) => x.id < r.id && same(x.name, r.name));
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
                {/* A name that is written gets a line of its own on a phone. */}
                <div className={`flex min-w-0 items-center gap-3 ${r.fixed ? "flex-1" : "w-full sm:w-auto sm:flex-1"}`}>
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
                <label className="flex items-center gap-2 text-sm text-ink-soft">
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
                <button
                  type="button"
                  onClick={() => remove(r.id)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-tomato"
                  aria-label={`Махни ${r.name}`}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
                {twice && (
                  <p role="alert" className="w-full text-sm font-medium text-tomato">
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
