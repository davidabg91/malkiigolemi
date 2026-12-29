"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Loader2, Minus, Package, Plus, Search, Undo2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { reviewEditAction, saveEditAction } from "@/actions/order-edit";
import { ProductVisual } from "@/components/product/PackShot";
import { btn } from "@/components/ui";
import { formatPrice, unitPriceFor } from "@/lib/format";
import { leftOf } from "@/lib/on-hand";
import type { EditReview, OrderEdit, ShippingAnswer } from "@/lib/order-edit";
import { dueWhere } from "@/lib/order-money";
import { choiceWord, lineName } from "@/lib/product-colors";
import type { ProductCardData } from "@/lib/queries";
import { Answer, Card, Row, Sum } from "./OrderWizard";

/** What is opened: the goods, or straight the review of another payer of the delivery. */
type Start = "goods" | "shop" | "customer";
const OPEN_EVENT = "order-editor";
const MAX_QTY = 99;

/** A button that opens the editor of the order's page (OrderEditor). */
export function OpenEditor({ orderId, start, className, children }: { orderId: number; start: Start; className: string; children: ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { orderId, start } }))}>
      {children}
    </button>
  );
}

type Picture = { image: string | null; pack: string; color: string; brand: string | null; name: string };
export type EditorLine = { id: number; name: string; color: string | null; qty: number; price: number; picture: Picture | null };
type Props = { orderId: number; number: string; email: string; lines: EditorLine[]; /** The site's count does not hold for an order from the Facebook group. */ fromGroup: boolean };

/**
 * Changing the goods of an order: more, fewer, others. And who pays its delivery. First the goods, then all that
 * changes with them; nothing is saved before the admin agrees to it there.
 */
export function OrderEditor(props: Props) {
  // A new number at each opening, so that it starts from the order as it is.
  const [opened, setOpened] = useState<{ start: Start; n: number } | null>(null);
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<{ orderId: number; start: Start }>).detail;
      if (d.orderId === props.orderId) setOpened((was) => ({ start: d.start, n: (was?.n ?? 0) + 1 }));
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, [props.orderId]);
  return opened && <Editor key={opened.n} {...props} start={opened.start} onClose={() => setOpened(null)} />;
}

type Added = { product: ProductCardData; color: string | null; qty: number };
const NO_NET = { ok: false as const, error: "Няма връзка със сайта. Опитай отново." };

function Editor({ orderId, number, email, lines: linesNow, fromGroup, start, onClose }: Props & { start: Start; onClose: () => void }) {
  // As they were at the opening: once saved, the page under the window has other lines.
  const [lines] = useState(linesNow);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const [pending, run] = useTransition();
  const [error, setError] = useState("");
  const [qty, setQty] = useState<Record<number, number>>(() => Object.fromEntries(lines.map((l) => [l.id, l.qty])));
  const [added, setAdded] = useState<Added[]>([]);
  const [review, setReview] = useState<EditReview | null>(null);
  const [answer, setAnswer] = useState<ShippingAnswer>("new");
  const [notify, setNotify] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);
  const step = done ? "done" : review ? "review" : "goods";

  const edit: OrderEdit = {
    lines: start === "goods" ? lines.filter((l) => qty[l.id] !== l.qty).map((l) => ({ id: l.id, qty: qty[l.id] })) : [],
    added: added.map((a) => ({ productId: a.product.id, color: a.color, qty: a.qty })),
    payer: start === "goods" ? undefined : start,
  };
  const changed = edit.lines.length > 0 || edit.added.length > 0;
  const nothingLeft = added.length === 0 && lines.every((l) => qty[l.id] === 0);

  const lookOver = () => {
    setError("");
    run(async () => {
      const r = await reviewEditAction(orderId, edit).catch(() => NO_NET);
      if (!r.ok) return setError(r.error);
      setAnswer("new");
      setReview(r.review);
    });
  };

  const opening = useRef(lookOver);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    // Another payer has nothing to be chosen first: what it comes to is worked out at once.
    if (start !== "goods") opening.current();
    return () => d?.close();
  }, [start]);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [step]);

  const save = () => {
    if (!review) return;
    // The question is the last thing in the window, on a phone below the screen.
    if (email && notify === null) {
      setError("Избери дали да пишем на клиента.");
      question.current?.scrollIntoView({ block: "center" });
      return;
    }
    setError("");
    run(async () => {
      const r = await saveEditAction(orderId, edit, answer, review.seen, notify === true).catch(() => ({ ok: false as const, error: "Няма връзка със сайта. Обнови страницата и виж дали промяната е записана." }));
      if (r.ok) return setDone(true);
      setError(r.error);
      // Shown anew as the order is now, to be looked over again.
      const again = await reviewEditAction(orderId, edit).catch(() => null);
      if (again?.ok) setReview(again.review);
    });
  };

  const add = (product: ProductCardData, color: string | null) => {
    setError("");
    setAdded((list) => {
      const same = list.find((a) => a.product.id === product.id && a.color === color);
      return same ? list.map((a) => (a === same ? { ...a, qty: Math.min(MAX_QTY, a.qty + 1) } : a)) : [...list, { product, color, qty: 1 }];
    });
  };

  const title = step === "done" ? "Готово, поръчката е променена" : step === "review" ? "Провери, преди да запишеш" : start === "goods" ? "Промени продуктите" : start === "shop" ? "Магазинът поема доставката" : "Клиентът плаща доставката";
  const sums = review && (answer === "keep" && review.keep ? review.keep : review.after);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="order-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-paper p-0 text-ink open:flex backdrop:bg-ink/60 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-xl sm:rounded-3xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">Поръчка {number}</p>
          <h2 id="order-editor-title" className="font-display text-xl font-semibold leading-snug">
            {title}
          </h2>
        </div>
        <button type="button" onClick={onClose} disabled={pending} aria-label="Затвори" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:min-h-[22rem] sm:px-6">
        {step === "goods" && start !== "goods" && !error && (
          <p className="grid place-items-center py-16 text-ink-soft">
            <Loader2 className="h-6 w-6 animate-spin" aria-label="Смятам" />
          </p>
        )}
        {step === "goods" && start === "goods" && (
          <>
            <ProductSearch onPick={add} counted={!fromGroup} />
            <h3 className="mt-5 text-base font-semibold">В поръчката</h3>
            <ul className="divide-y divide-line">
              {added.map((a) => (
                <GoodsLine
                  key={`${a.product.id}|${a.color}`}
                  picture={{ ...a.product }}
                  name={lineName(a.product.name, a.color)}
                  note={<span className="rounded-full bg-[#cdebd3] px-2 py-0.5 text-xs font-bold text-[#0f3d26]">Ново</span>}
                  price={unitPriceFor(a.product, a.qty, a.color)}
                  qty={a.qty}
                  onQty={(n) => setAdded((list) => (n === 0 ? list.filter((x) => x !== a) : list.map((x) => (x === a ? { ...x, qty: n } : x))))}
                />
              ))}
              {lines.map((l) => (
                <GoodsLine
                  key={l.id}
                  picture={l.picture}
                  name={lineName(l.name, l.color)}
                  note={qty[l.id] !== l.qty && qty[l.id] > 0 ? <span className="rounded-full bg-sun/40 px-2 py-0.5 text-xs font-bold">Беше {l.qty} бр</span> : null}
                  price={l.price}
                  qty={qty[l.id]}
                  onQty={(n) => (setError(""), setQty((q) => ({ ...q, [l.id]: n })))}
                  onBack={() => setQty((q) => ({ ...q, [l.id]: l.qty }))}
                />
              ))}
            </ul>
            {nothingLeft ? (
              <p className="mt-3 rounded-2xl bg-sun/25 px-4 py-3 text-sm">Последният продукт не се маха. Ако клиентът не иска нищо, затвори прозореца и откажи поръчката от „Статус“.</p>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">Цените за повече бройки, доставката и общата сума се смятат в следващата стъпка.</p>
            )}
          </>
        )}

        {step === "review" && review && sums && (
          <>
            <Review review={review} sums={sums} answer={answer} onAnswer={setAnswer} />
            <h3 ref={question} className="mt-6 text-base font-semibold">Да пишем ли на клиента?</h3>
            {email ? (
              <div className="mt-2 space-y-2.5">
                <Card type="radio" name="edit-notify" checked={notify === true} onChange={() => (setNotify(true), setError(""))}>
                  <Answer title="Да, изпрати му имейл" text={`На ${email}, с новите данни на поръчката.`} />
                </Card>
                <Card type="radio" name="edit-notify" checked={notify === false} onChange={() => (setNotify(false), setError(""))}>
                  <Answer title="Не, няма нужда" text="Ще му кажа аз или вече знае." />
                </Card>
              </div>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">Клиентът няма имейл в поръчката, кажи му за промяната.</p>
            )}
          </>
        )}

        {step === "done" && review && sums && (
          <div className="py-2">
            <CircleCheck className="h-12 w-12 fill-[#0b7a12] text-white" aria-hidden />
            <p className="mt-3 text-lg font-semibold">Общо {formatPrice(sums.total)}</p>
            <MoneyText review={review} sums={sums} />
          </div>
        )}
      </div>

      {error && !pending && (
        <p role="alert" className="max-h-[35dvh] overflow-y-auto border-t border-tomato/30 bg-tomato/10 px-4 py-3 text-[0.9375rem] font-medium text-tomato sm:px-6">
          {error}
        </p>
      )}

      <div className="flex gap-2 border-t border-line bg-paper px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-b-3xl sm:px-6">
        {step === "done" ? (
          <button type="button" onClick={onClose} className={`${btn.primary} flex-1`}>
            Към поръчката
          </button>
        ) : (
          <>
            <button type="button" onClick={step === "review" && start === "goods" ? () => (setError(""), setReview(null)) : onClose} disabled={pending} className={`${btn.ghost} px-4!`}>
              {step === "review" && start === "goods" && <ArrowLeft className="h-4 w-4" aria-hidden />}
              {step === "review" && start === "goods" ? "Назад" : "Отказ"}
            </button>
            {step === "review" ? (
              <button type="button" onClick={save} disabled={pending} className={`${btn.primary} flex-1 whitespace-nowrap px-3!`}>
                {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />}
                Запиши промените
              </button>
            ) : (
              start === "goods" && (
                <button type="button" onClick={lookOver} disabled={pending || !changed || nothingLeft} className={`${btn.primary} flex-1 whitespace-nowrap px-3!`}>
                  {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                  Напред
                  {!pending && <ArrowRight className="h-5 w-5" aria-hidden />}
                </button>
              )
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

const Thumb = ({ picture }: { picture: Picture | null }) => (
  <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-sand">
    {picture ? <ProductVisual product={picture} size={96} className="h-12 w-12" /> : <Package className="h-6 w-6 text-ink-soft" aria-hidden />}
  </span>
);

/** One product of the order with its number of pieces; at 0 it is on its way out and can be put back. */
function GoodsLine({ picture, name, note, price, qty, onQty, onBack }: { picture: Picture | null; name: string; note: ReactNode; price: number; qty: number; onQty: (n: number) => void; onBack?: () => void }) {
  const round = "grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-paper transition hover:border-ink disabled:opacity-35";
  if (qty === 0) {
    return (
      <li className="flex items-center gap-3 py-3">
        <span className="opacity-40">
          <Thumb picture={picture} />
        </span>
        <span className="min-w-0 flex-1 text-ink-soft">
          <span className="line-through">{name}</span>
          <span className="block text-sm font-semibold text-tomato">Маха се от поръчката</span>
        </span>
        <button type="button" onClick={onBack} className={btn.sm}>
          <Undo2 className="h-4 w-4" aria-hidden />
          Върни
        </button>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-3 py-3">
      <Thumb picture={picture} />
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
          <span className="tabular-nums">{formatPrice(price)}</span>
          {note}
        </p>
        <div className="mt-2 flex items-center gap-1.5">
          <button type="button" onClick={() => onQty(qty - 1)} disabled={qty <= 1} aria-label={`Една бройка по-малко от ${name}`} className={round}>
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <span className="min-w-12 text-center text-lg font-bold tabular-nums" aria-live="polite">
            {qty}
          </span>
          <button type="button" onClick={() => onQty(qty + 1)} disabled={qty >= MAX_QTY} aria-label={`Още една бройка от ${name}`} className={round}>
            <Plus className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" onClick={() => onQty(0)} aria-label={`Махни ${name} от поръчката`} className="ml-auto min-h-11 px-2 text-sm font-semibold text-tomato underline underline-offset-2">
            Махни
          </button>
        </div>
      </div>
    </li>
  );
}

/** The products of the shop, found while typing. One with colours, sizes or flavours asks which first. */
function ProductSearch({ onPick, counted }: { onPick: (p: ProductCardData, color: string | null) => void; counted: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ term: string; list: ProductCardData[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<number | null>(null);
  const term = q.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?broi=12&q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        setFound({ term, list: await res.json() });
        setFailed(false);
      } catch {
        if (!ctrl.signal.aborted) setFailed(true);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [term]);

  const pick = (p: ProductCardData, color: string | null) => {
    onPick(p, color);
    setQ("");
    setFound(null);
    setAsking(null);
  };
  const left = (p: ProductCardData, color: string | null) => {
    const n = counted ? leftOf(p, color) : null;
    return n === null ? null : n === 0 ? "изчерпан" : `има ${n} бр`;
  };

  return (
    <div>
      <label htmlFor="editor-search" className="text-base font-semibold">
        Добави продукт
      </label>
      <div className="relative mt-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          id="editor-search"
          type="search"
          value={q}
          onChange={(e) => (setQ(e.target.value), setAsking(null))}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Пиши име или марка"
          className="field pl-11 text-base"
        />
      </div>
      {term.length >= 2 && (
        <div className="mt-2 rounded-2xl border border-line p-1.5" aria-live="polite">
          {failed ? (
            <p className="px-3 py-5 text-center text-sm text-tomato">Търсенето не успя. Провери връзката и пиши пак.</p>
          ) : !found ? (
            <p className="grid place-items-center py-5 text-ink-soft">
              <Loader2 className="h-5 w-5 animate-spin" aria-label="Търся" />
            </p>
          ) : found.list.length === 0 ? (
            <p className="px-3 py-5 text-center text-sm text-ink-soft">Няма продукт за „{found.term}“.</p>
          ) : (
            <ul>
              {found.list.map((p) => {
                const options = p.colors ?? [];
                const small = left(p, null);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => (options.length ? setAsking(asking === p.id ? null : p.id) : pick(p, null))}
                      aria-expanded={options.length ? asking === p.id : undefined}
                      className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-sand"
                    >
                      <Thumb picture={p} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-medium leading-snug">{p.name}</span>
                        <span className="block text-xs text-ink-soft">{[p.brand, p.unit, small, options.length && `${options.length} вида`].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="shrink-0 text-sm font-bold tabular-nums">{formatPrice(p.price)}</span>
                      <Plus className="h-5 w-5 shrink-0 text-forest" aria-hidden />
                    </button>
                    {asking === p.id && (
                      <div className="px-1.5 pb-3 pt-1">
                        <p className="text-sm font-semibold">Избери {choiceWord(options)}:</p>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {options.map((c) => (
                            <button key={c} type="button" onClick={() => pick(p, c)} className="min-h-11 rounded-xl border-2 border-line px-3 py-1.5 text-left text-sm font-semibold transition hover:border-forest">
                              {c}
                              <span className="block text-xs font-normal text-ink-soft">{[formatPrice(unitPriceFor(p, 1, c)), left(p, c)].filter(Boolean).join(" · ")}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

type Sums = EditReview["before"] | EditReview["after"] | NonNullable<EditReview["keep"]>;
const deliveryPrice = (n: number) => (n === 0 ? "Безплатна" : formatPrice(n));

/** What happens with the money, in words: nothing is charged or given back by the site itself. */
function MoneyText({ review, sums }: { review: EditReview; sums: Sums }) {
  const box = "mt-3 rounded-2xl px-4 py-3";
  if (review.money === "unpaid") return <p className={`${box} bg-sand`}>Поръчката още не е платена. Старата сума вече не може да се плати: от страницата на поръчката клиентът плаща с карта {formatPrice(sums.total)}.</p>;
  if (review.money === "cash") return <p className={`${box} bg-sand`}>Клиентът плаща {formatPrice(sums.total)} {review.delivery === "store" ? "в магазина" : "при получаване"}.</p>;
  if (sums.refund > 0)
    return (
      <p className={`${box} bg-sun/30`}>
        <strong>За връщане на клиента: {formatPrice(sums.refund)}.</strong> Платил е с карта {formatPrice(sums.paid)}. Сайтът не връща пари сам: върни ги от Stripe и после го отбележи в поръчката.
      </p>
    );
  if (sums.collect > 0)
    return (
      <p className={`${box} bg-sun/30`}>
        <strong>
          Клиентът доплаща {formatPrice(sums.collect)} {dueWhere(review.delivery)}.
        </strong>{" "}
        Платил е с карта {formatPrice(sums.paid)}, от нея не се тегли нищо.
        {review.delivery === "box" && " На автомат не може да се плаща."}
      </p>
    );
  return <p className={`${box} bg-[#d3f5cf] text-[#0b3d10]`}>Платеното с карта ({formatPrice(sums.paid)}) стига точно, няма разлика.</p>;
}

function Review({ review, sums, answer, onAnswer }: { review: EditReview; sums: Sums; answer: ShippingAnswer; onAnswer: (a: ShippingAnswer) => void }) {
  const { before, after, keep } = review;
  const same = (l: EditReview["lines"][number]) => l.was != null && l.was.qty === l.qty && l.was.price === l.price;
  return (
    <>
      <p className="rounded-2xl bg-sun/25 px-4 py-3 text-sm font-semibold">Още нищо не е записано.</p>

      {review.lines.some((l) => !same(l)) && (
        <>
          <h3 className="mt-5 text-base font-semibold">Продукти</h3>
          <ul className="mt-1 divide-y divide-line">
            {review.lines.map((l, i) => {
              const gone = l.qty === 0;
              return (
                <li key={i} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className={gone ? "text-ink-soft line-through" : "font-medium"}>{l.name}</span>
                    <span className="block text-sm text-ink-soft">
                      {gone ? (
                        <span className="font-semibold text-tomato">Маха се ({l.was!.qty} бр)</span>
                      ) : (
                        <>
                          {l.qty} бр × {formatPrice(l.price)}
                          {!l.was && <span className="font-semibold text-[#0f5a26]"> · ново</span>}
                          {l.was && l.was.qty !== l.qty && ` · беше ${l.was.qty} бр`}
                          {l.was && l.was.price !== l.price && ` · беше по ${formatPrice(l.was.price)}`}
                        </>
                      )}
                    </span>
                  </span>
                  {!gone && <span className="shrink-0 font-semibold tabular-nums">{formatPrice(l.qty * l.price)}</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {keep && (
        <>
          <h3 className="mt-5 text-base font-semibold">Колко плаща клиентът за доставка?</h3>
          <p className="text-sm text-ink-soft">С тези продукти доставката има друга цена по правилата на сайта.</p>
          <div className="mt-2 space-y-2.5">
            <Card type="radio" name="edit-shipping" checked={answer === "new"} onChange={() => onAnswer("new")}>
              <Answer title={`${deliveryPrice(after.shipping)}, по правилата на сайта`} text={`Поръчката става общо ${formatPrice(after.total)}.`} />
            </Card>
            <Card type="radio" name="edit-shipping" checked={answer === "keep"} onChange={() => onAnswer("keep")}>
              <Answer title={`${deliveryPrice(keep.shipping)}, както беше`} text={`Поръчката става общо ${formatPrice(keep.total)}.`} />
            </Card>
          </div>
        </>
      )}

      <h3 className="mt-5 text-base font-semibold">Сумата</h3>
      <dl className="mt-1 divide-y divide-line">
        <Row label="Доставка" was={deliveryPrice(before.shipping)} now={`${deliveryPrice(sums.shipping)}${review.shopPays ? ", плаща я магазинът" : ""}`} />
        <Row label="Общо" was={formatPrice(before.total)} now={formatPrice(sums.total)} strong />
      </dl>
      <dl className="mt-2 space-y-1 rounded-2xl border border-line px-4 py-3 text-sm">
        <Sum label="Продукти" value={formatPrice(after.subtotal)} />
        <Sum label="Доставка" value={deliveryPrice(sums.shipping)} />
        {after.discount > 0 && <Sum label={`Отстъпка с ${after.pointsUsed} точки`} value={`−${formatPrice(after.discount)}`} />}
        <Sum label="Общо" value={formatPrice(sums.total)} strong />
      </dl>
      {after.discount < before.discount && (
        <p className="mt-2 rounded-2xl bg-sand px-4 py-3 text-sm">Точките плащат само част от продуктите. Отстъпката става {formatPrice(after.discount)}, а останалите точки се връщат в профила на клиента.</p>
      )}
      <MoneyText review={review} sums={sums} />
    </>
  );
}
