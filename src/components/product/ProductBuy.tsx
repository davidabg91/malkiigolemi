"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { discountPercent, formatPrice } from "@/lib/format";
import { isSoldOut, leftOf } from "@/lib/on-hand";
import { choiceTitle, choiceWord, colorChoices, ownColorPrice, priceRange } from "@/lib/product-colors";
import { useConsentAsking } from "@/lib/pixel";
import type { ProductCardData } from "@/lib/queries";
import { useCart } from "@/lib/store";
import { WishlistButton } from "./AddToCart";
import { ChoiceMark } from "./ColorTag";

/**
 * Buying on a product's page: the panel with the price, the colour or size and the quantity, then the heart and the
 * red button with the black "+", the same one as on the product cards. A colour (or size) with a price of its own
 * changes the price above it; until one is chosen the lowest is shown as "от …".
 *
 * What ran out (lib/on-hand.ts) cannot be added: a colour is crossed out, the whole product has a grey button.
 *
 * On a phone the heart and the button also stand along the bottom of the screen whenever the ones in the page are out
 * of sight. `delivery` is the box saying when the product arrives, which stands by the price as on the cards.
 */
export function ProductBuy({ product, delivery }: { product: ProductCardData; delivery: ReactNode }) {
  const colors = colorChoices(product);
  // "цвят", or "вариант" when the list holds sizes or models.
  const word = choiceWord(product.colors);
  // With one colour there is nothing to choose; with several the customer has to.
  const [color, setColor] = useState<string | null>(() => (product.colors?.length === 1 ? product.colors[0] : null));
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState(false);
  const [missing, setMissing] = useState(false);
  const [inSight, setInSight] = useState(true);
  // The cookie banner can lie over the buttons in the page, so the bar under it stays until it is answered.
  const asking = useConsentAsking((s) => s.asking);
  const away = inSight && !asking;
  const add = useCart((s) => s.add);
  const openCart = useCart((s) => s.setOpen);
  const row = useRef<HTMLDivElement>(null);
  const choice = useRef<HTMLFieldSetElement>(null);

  const own = ownColorPrice(product, color);
  const range = priceRange(product);
  // Each colour says what it costs once at least one of them costs something else.
  const priced = new Set(colors.map((c) => ownColorPrice(product, c.name)?.price ?? product.price)).size > 1;
  const from = !color && range.min < range.max;
  const price = own ? own.price : color ? product.price : range.min;
  // The product's crossed-out price belongs to the product's own price, not to "от …".
  const oldPrice = own ? own.oldPrice : from || price !== product.price ? null : product.oldPrice;
  const off = discountPercent(price, oldPrice);
  // The price for quantity is the product's; a colour with its own price is not part of it.
  const bulk = !own && product.bulkMinQty && product.bulkPrice ? { qty: product.bulkMinQty, price: product.bulkPrice } : null;

  // Pieces left of what is chosen; null = no limit, or a colour is still to be chosen.
  const left = colors.length > 0 && !color ? null : leftOf(product, color);
  const out = isSoldOut(product) || left === 0;
  const amount = left === null ? qty : Math.max(1, Math.min(qty, left));

  useEffect(() => {
    if (!row.current) return;
    const watch = new IntersectionObserver(
      (seen) => {
        const on = seen[seen.length - 1].isIntersecting;
        setInSight(on);
        document.documentElement.dataset.buyBar = on ? "away" : "";
      },
      { threshold: 0.9 },
    );
    watch.observe(row.current);
    // Tells the rest of the page that the bar is there: the header scrolls away, and the chat button, the messages and
    // the footer keep clear of it (globals.css). Set from here, because a page that was left stays in the document.
    document.documentElement.dataset.buyBar = "";
    return () => {
      watch.disconnect();
      delete document.documentElement.dataset.buyBar;
    };
  }, []);

  const buy = () => {
    if (colors.length > 0 && !color) {
      setMissing(true);
      choice.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const added = add(product, amount, color);
    if (added < amount) {
      toast(added === 0 ? "Всички налични вече са в количката ти" : `Добавени са ${added} бр., повече няма в наличност`, { description: product.name, duration: 4000 });
      openCart(true);
      return;
    }
    setDone(true);
    setTimeout(() => setDone(false), 1600);
    openCart(true);
  };

  const buttons = (
    <>
      <WishlistButton product={product} className="buy-heart" />
      {/* Just added the last ones: the tick is seen before the button turns grey. */}
      <button type="button" onClick={buy} disabled={out && !done} className="buy-button">
        <span>{done ? "Добавено" : out ? "Изчерпано" : "Добави в количката"}</span>
        {(!out || done) && (
          <span className="buy-plus" aria-hidden>
            {done ? <Check strokeWidth={2.8} /> : <Plus strokeWidth={2.6} />}
          </span>
        )}
      </button>
    </>
  );

  return (
    <>
      <div className="mt-4 rounded-2xl bg-[#faf4f0] p-4 ring-1 ring-line/60 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0" aria-live="polite">
            {off > 0 && oldPrice && (
              <p className="text-sm text-ink-soft">
                Стара цена: <span className="line-through tabular-nums">{formatPrice(oldPrice)}</span>
              </p>
            )}
            <p className="text-[1.85rem] font-bold leading-tight tracking-tight text-tomato min-[400px]:text-[2rem] sm:text-4xl">
              {from && <span className="mr-1.5 text-lg font-semibold">от</span>}
              <span className="whitespace-nowrap">{formatPrice(price)}</span>
            </p>
            {off > 0 && oldPrice && (
              <p className="mt-0.5 text-sm font-semibold">
                Спестяваш <span className="whitespace-nowrap tabular-nums">{formatPrice(oldPrice - price)}</span>
              </p>
            )}
          </div>
          <div className="buy-delivery">{delivery}</div>
        </div>
        <p className="mt-1 text-xs text-ink-soft">{from ? "Крайна цена — зависи от избора" : "Крайна цена"}</p>

        {bulk && (
          <p className="mt-3 flex items-center gap-2.5 border-t border-line pt-3 text-[0.95rem] font-medium">
            <span className="shrink-0 rounded-lg bg-tomato px-2 py-1 text-xs font-bold text-white">{bulk.qty}+ бр</span>
            <span>
              Вземи {bulk.qty} или повече за <strong className="whitespace-nowrap text-tomato tabular-nums">{formatPrice(bulk.price)}</strong> на брой
            </span>
          </p>
        )}

        {colors.length > 0 && (
          <fieldset ref={choice} className="mt-3 w-full border-t border-line pt-3">
            <legend className="float-left mb-2.5 w-full text-[0.95rem] font-semibold">
              {choiceTitle(product.colors)}
              {color ? <span className="font-normal text-ink-soft">: {color}</span> : <span className="text-tomato" aria-hidden> *</span>}
            </legend>
            <div className="clear-left flex flex-wrap gap-2">
              {colors.map((c) => {
                const gone = isSoldOut(product, c.name);
                return (
                  <label
                    key={c.name}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-3xl border border-line bg-paper px-4 py-1.5 has-[img]:py-1 has-[img]:pl-2 text-sm font-medium transition hover:border-forest has-[:checked]:border-forest has-[:checked]:bg-forest has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-forest has-[:focus-visible]:ring-offset-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:border-dashed has-[:disabled]:bg-transparent has-[:disabled]:text-ink-soft has-[:disabled]:hover:border-line"
                  >
                    <input
                      type="radio"
                      name={`color-${product.id}`}
                      value={c.name}
                      checked={color === c.name}
                      disabled={gone}
                      onChange={() => {
                        setColor(c.name);
                        setMissing(false);
                      }}
                      className="sr-only"
                    />
                    <ChoiceMark name={c.name} of={product.colors} className="h-4 w-4" plate="h-10 w-10" />
                    <span className={gone ? "line-through" : ""}>{c.name}</span>
                    {gone && <span className="whitespace-nowrap text-xs font-semibold">изчерпан</span>}
                    {priced && !gone && (
                      <span className="whitespace-nowrap text-xs font-semibold tabular-nums opacity-80">{formatPrice(ownColorPrice(product, c.name)?.price ?? product.price)}</span>
                    )}
                  </label>
                );
              })}
            </div>
            {missing && (
              <p role="alert" className="mt-2 text-sm font-medium text-tomato">
                Избери {word}, за да добавиш продукта в количката.
              </p>
            )}
          </fieldset>
        )}

        {out ? (
          <p className="mt-3 border-t border-line pt-3 text-[0.95rem]">В момента {color && !isSoldOut(product) ? `„${color}“ е изчерпан` : "продуктът е изчерпан"} и не може да се поръча.</p>
        ) : (
          <div className="mt-3 flex items-center justify-between gap-4 border-t border-line pt-3">
            <span className="text-[0.95rem] font-semibold">
              Количество
              {left !== null && amount >= left && <span className="block text-xs font-medium text-ink-soft">{left === 1 ? "Последна бройка" : `Налични са ${left} бр.`}</span>}
            </span>
            <div className="buy-stepper" role="group" aria-label="Количество">
              <button type="button" onClick={() => setQty(Math.max(1, amount - 1))} disabled={amount === 1} aria-label="Намали количеството">
                <Minus strokeWidth={2.6} aria-hidden />
              </button>
              <span aria-live="polite">{amount}</span>
              <button type="button" onClick={() => setQty(amount + 1)} disabled={left !== null && amount >= left} aria-label="Увеличи количеството">
                <Plus strokeWidth={2.6} aria-hidden />
              </button>
            </div>
          </div>
        )}
      </div>

      <div ref={row} className="buy-row mt-4">
        {buttons}
      </div>

      {/* Out of the way (and out of reach of the keyboard) while the same buttons are seen in the page. */}
      <div className="buy-bar lg:hidden" data-away={away || undefined} inert={away}>
        <div className="buy-row">{buttons}</div>
      </div>
    </>
  );
}
