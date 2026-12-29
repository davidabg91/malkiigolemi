"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck, Loader2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { reviewChangeAction, saveChangeAction } from "@/actions/order-changes";
import { CourierOfficePicker } from "@/components/checkout/CourierOfficePicker";
import { btn } from "@/components/ui";
import type { CourierId, CourierOffice } from "@/lib/couriers";
import { dayMonth, formatPrice } from "@/lib/format";
import type { ChangeReview, DeliveryChange, DeliveryFee, OrderChange } from "@/lib/order-changes";
import { DELIVERY_METHODS, type DeliveryId } from "@/lib/site";

type Start = "merge" | "delivery";
const OPEN_EVENT = "order-wizard";

/** A button that opens the questions of the order's page (OrderWizard), from the merge or from the delivery. */
export function OpenWizard({ orderId, start, className, children }: { orderId: number; start: Start; className: string; children: ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { orderId, start } }))}>
      {children}
    </button>
  );
}

export type WizardOrder = {
  id: number;
  number: string;
  place: string;
  /** Its own delivery, to be chosen for the whole parcel. */
  delivery: DeliveryChange;
  total: number;
  /** "платена с карта", "наложен платеж". */
  payment: string;
  goods: string;
  email: string;
};

type Props = {
  main: WizardOrder & { office: CourierOffice | null; card: boolean; /** Why its delivery cannot be changed. */ fixed: string | null };
  /** The customer's other orders that are not sent, each with the reason when it cannot be put into this one. */
  others: (WizardOrder & { blocker: string | null })[];
};

/**
 * Putting orders together and changing the delivery, asked one thing at a time. The last step shows all that changes
 * and the order as it will be; nothing is saved before the admin agrees to it there.
 */
export function OrderWizard({ main, others }: Props) {
  // A new number at each opening, so the questions start over.
  const [opened, setOpened] = useState<{ start: Start; n: number } | null>(null);
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<{ orderId: number; start: Start }>).detail;
      if (d.orderId === main.id) setOpened((was) => ({ start: d.start, n: (was?.n ?? 0) + 1 }));
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, [main.id]);
  return opened && <Questions key={opened.n} start={opened.start} main={main} others={others} onClose={() => setOpened(null)} />;
}

type Step = "orders" | "delivery" | "fee" | "mail" | "review" | "done";

function Questions({ start, main, others: othersNow, onClose }: Props & { start: Start; onClose: () => void }) {
  // As they were at the opening: once saved, the page under the window has no other orders any more.
  const [others] = useState(othersNow);
  const [mainAtStart] = useState(main);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [pending, run] = useTransition();
  const [error, setError] = useState("");
  const [review, setReview] = useState<ChangeReview | null>(null);

  const first: Step = others.length ? "orders" : "delivery";
  const [path, setPath] = useState<Step[]>([first]);
  const step = path[path.length - 1];

  const [mergeIds, setMergeIds] = useState<number[]>(start === "merge" ? others.filter((o) => !o.blocker).map((o) => o.id) : []);
  /** "now", the id of an order whose delivery is taken, or "other" (chosen below). */
  const [way, setWay] = useState<"now" | "other" | number | null>(start === "delivery" ? "other" : null);
  const [kind, setKind] = useState<DeliveryId | null>(null);
  const [courier, setCourier] = useState<CourierId>("econt");
  const [city, setCity] = useState(main.delivery.delivery === "store" ? "" : (main.office?.city ?? main.delivery.city));
  const [address, setAddress] = useState(main.delivery.delivery === "address" ? main.delivery.address : "");
  const [office, setOffice] = useState<CourierOffice | null>(null);
  const [fee, setFee] = useState<DeliveryFee | null>(null);
  const [notify, setNotify] = useState<boolean | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  // Every question starts from its top.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [step]);

  const chosen = others.filter((o) => mergeIds.includes(o.id));
  const email = mainAtStart.email || chosen.find((o) => o.email)?.email || "";

  // Other ways the parcel can go: as the orders it is put together with. Each place once.
  const ways = chosen.filter((o, i) => o.place !== mainAtStart.place && chosen.findIndex((x) => x.place === o.place) === i);
  const currentWay = way === "now" && chosen.length === 0 ? null : typeof way === "number" && !ways.some((o) => o.id === way) ? null : way;
  const toOffice = kind === "office" || kind === "box";
  const whole = kind === "store" || (toOffice ? office != null : kind === "address" && city.trim().length >= 2 && address.trim().length >= 3);
  const deliveryAnswered = currentWay === "other" ? whole : currentWay != null;
  const delivery: DeliveryChange | null =
    currentWay === "other" && kind
      ? { delivery: kind, courier: kind === "store" ? null : courier, officeCode: toOffice ? (office?.code ?? null) : null, city: city.trim(), address: address.trim() }
      : typeof currentWay === "number"
        ? (ways.find((o) => o.id === currentWay)?.delivery ?? null)
        : null;

  const go = (next: Step) => setPath((p) => [...p, next]);
  const back = () => {
    setError("");
    setPath((p) => p.slice(0, -1));
  };
  // What was worked out for other answers does not hold any more.
  const forget = () => {
    setReview(null);
    setFee(null);
    setError("");
  };

  /** Asks the server what the answers so far come to, then goes on to the next question that has to be asked. */
  const workOut = (answers: { fee: DeliveryFee | null; notify: boolean | null; from: Step }) => {
    const change: OrderChange = { mergeIds, delivery, fee: answers.fee ?? undefined };
    setError("");
    run(async () => {
      const r = await reviewChangeAction(mainAtStart.id, change).catch(() => ({ ok: false as const, error: "Няма връзка със сайта. Опитай отново." }));
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setReview(r.review);
      if (r.review.ask && !answers.fee) go("fee");
      else if (email && answers.from !== "mail") go("mail");
      else go("review");
    });
  };

  const next = () => {
    if (step === "orders" && !mainAtStart.fixed) go("delivery");
    else workOut({ fee, notify, from: step });
  };

  const save = () => {
    if (!review) return;
    setError("");
    run(async () => {
      const change: OrderChange = { mergeIds, delivery, fee: fee ?? undefined };
      const r = await saveChangeAction(mainAtStart.id, change, review.seen, notify === true).catch(() => ({ ok: false as const, error: "Няма връзка със сайта. Обнови страницата и виж дали промяната е записана." }));
      if (r.ok) {
        setPath(["done"]);
        return;
      }
      setError(r.error);
      // Shown anew as the orders are now, to be looked over again.
      const again = await reviewChangeAction(mainAtStart.id, change).catch(() => null);
      if (again?.ok) setReview(again.review);
    });
  };

  const ready =
    step === "orders"
      ? !mainAtStart.fixed || chosen.length > 0
      : step === "delivery"
        ? deliveryAnswered
        : step === "fee"
          ? fee != null
          : step === "mail"
            ? notify != null
            : true;

  const titles: Record<Step, string> = {
    orders: "Кои поръчки да пътуват заедно?",
    delivery: "Как ще пътува пратката?",
    fee: review?.ask?.now === 0 ? "Доставката остава ли безплатна?" : review?.card ? "Доплаща ли клиентът за новата доставка?" : "Колко плаща клиентът за доставка?",
    mail: "Да пишем ли на клиента?",
    review: "Провери, преди да запишеш",
    done: "Готово, промените са записани",
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="order-wizard-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-paper p-0 text-ink open:flex backdrop:bg-ink/60 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-xl sm:rounded-3xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">{step === "review" ? "Преглед" : step === "done" ? `Поръчка ${mainAtStart.number}` : `Въпрос ${path.length}`}</p>
          <h2 id="order-wizard-title" className="font-display text-xl font-semibold leading-snug">
            {titles[step]}
          </h2>
        </div>
        <button type="button" onClick={onClose} disabled={pending} aria-label="Затвори" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        {step === "orders" && (
          <>
            <p className="text-ink-soft">Отбележи тези, които да влязат в поръчка {mainAtStart.number}. Продуктите и плащанията им се събират в нея.</p>
            <div className="mt-4 space-y-2.5">
              <Card fixed>
                <OrderText order={mainAtStart} label="Тази поръчка" />
              </Card>
              {others.map((o) =>
                o.blocker ? (
                  <Card key={o.id} fixed>
                    <OrderText order={o} />
                    <p className="mt-2 rounded-xl bg-sand px-3 py-2 text-sm">
                      Не може да се добави. {o.blocker}{" "}
                      <Link href={`/admin/porachki/${o.id}`} onClick={onClose} className="whitespace-nowrap font-semibold underline underline-offset-2">
                        Отвори я
                      </Link>
                    </p>
                  </Card>
                ) : (
                  <Card
                    key={o.id}
                    type="checkbox"
                    checked={mergeIds.includes(o.id)}
                    onChange={() => {
                      forget();
                      setMergeIds((ids) => (ids.includes(o.id) ? ids.filter((x) => x !== o.id) : [...ids, o.id]));
                    }}
                  >
                    <OrderText order={o} />
                  </Card>
                ),
              )}
            </div>
          </>
        )}

        {step === "delivery" && (
          <div className="space-y-2.5">
            {chosen.length > 0 && (
              <Card type="radio" name="way" checked={currentWay === "now"} onChange={() => (forget(), setWay("now"))}>
                <Answer title="Остава както е" text={mainAtStart.place} />
              </Card>
            )}
            {ways.map((o) => (
              <Card key={o.id} type="radio" name="way" checked={currentWay === o.id} onChange={() => (forget(), setWay(o.id))}>
                <Answer title={`Както е поръчка ${o.number}`} text={o.place} />
              </Card>
            ))}
            {chosen.length > 0 ? (
              <Card type="radio" name="way" checked={currentWay === "other"} onChange={() => (forget(), setWay("other"))}>
                <Answer title="По друг начин" text="Избираш друг куриер или място." />
              </Card>
            ) : (
              <p className="text-ink-soft">
                Сега е: <span className="font-semibold text-ink">{mainAtStart.place}</span>
              </p>
            )}
            {currentWay === "other" && (
              <div className={chosen.length > 0 ? "pt-2" : "pt-1"}>
                <div role="group" aria-label="Вид доставка" className="grid grid-cols-2 gap-2">
                  {DELIVERY_METHODS.filter((m) => m.id !== "box" || mainAtStart.card).map((m) => (
                    <label
                      key={m.id}
                      className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-sm font-semibold transition has-focus-visible:ring-2 has-focus-visible:ring-ink ${kind === m.id ? "border-forest bg-lime/25" : "border-line hover:border-ink/30"}`}
                    >
                      <input
                        type="radio"
                        name="kind"
                        checked={kind === m.id}
                        onChange={() => {
                          forget();
                          setKind(m.id);
                          setOffice(null);
                        }}
                        className="sr-only"
                      />
                      {m.label}
                    </label>
                  ))}
                </div>
                {kind && kind !== "store" && (
                  <div className="mt-3">
                    <CourierOfficePicker
                      idPrefix="order-wizard-"
                      narrow
                      delivery={kind as "office" | "box" | "address"}
                      courier={courier}
                      onCourierChange={(c) => (forget(), setCourier(c))}
                      city={city}
                      onCityChange={(c) => {
                        forget();
                        setCity(c);
                        // An office belongs to its town.
                        if (office && c.trim().toLowerCase() !== office.city.toLowerCase()) setOffice(null);
                      }}
                      selectedOffice={office}
                      onOfficeChange={(o) => (forget(), setOffice(o))}
                      address={address}
                      onAddressChange={(a) => (forget(), setAddress(a))}
                      errors={{}}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {step === "fee" && review?.ask && <FeeQuestion review={review} ask={review.ask} fee={fee} onChange={setFee} />}

        {step === "mail" && (
          <div className="space-y-2.5">
            <Card type="radio" name="notify" checked={notify === true} onChange={() => setNotify(true)}>
              <Answer title="Да, изпрати му имейл" text={`На ${email}, с новите данни на поръчката.`} />
            </Card>
            <Card type="radio" name="notify" checked={notify === false} onChange={() => setNotify(false)}>
              <Answer title="Не, няма нужда" text="Ще му кажа аз или вече знае." />
            </Card>
          </div>
        )}

        {step === "review" && review && <Review review={review} mail={!email ? "Клиентът няма имейл в поръчката." : notify ? `Ще получи имейл на ${email}.` : "Няма да получи имейл."} />}

        {step === "done" && review && (
          <div className="py-2">
            <CircleCheck className="h-12 w-12 fill-[#0b7a12] text-white" aria-hidden />
            <p className="mt-3 text-lg font-semibold">{review.after.place}</p>
            <p className="mt-1 text-ink-soft">
              {review.after.lines.reduce((n, l) => n + l.qty, 0)} бр продукти, общо {formatPrice(review.after.total)}.
              {review.card && ` Платени с карта: ${formatPrice(review.after.paid)}.`}
              {review.after.refund > 0 && ` За връщане на клиента: ${formatPrice(review.after.refund)}.`}
              {review.after.collect > 0 && ` ${review.after.pickup ? "Плаща в магазина" : "Плаща при получаване"}: ${formatPrice(review.after.collect)}.`}
            </p>
            {!review.after.pickup && <p className="mt-3 rounded-2xl bg-sand px-4 py-3">Остава да направиш товарителница от „Доставка & Товарителница“.</p>}
          </div>
        )}
      </div>

      {/* Outside the scrolling part, right above the buttons: on a phone the end of the review is far below the screen. */}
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
            <button type="button" onClick={path.length > 1 ? back : onClose} disabled={pending} className={`${btn.ghost} px-4!`}>
              {path.length > 1 && <ArrowLeft className="h-4 w-4" aria-hidden />}
              {path.length > 1 ? "Назад" : "Отказ"}
            </button>
            <button type="button" onClick={step === "review" ? save : next} disabled={pending || !ready} className={`${btn.primary} flex-1 whitespace-nowrap px-3!`}>
              {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
              {step === "review" ? "Запиши промените" : step === "orders" && chosen.length === 0 ? "Само тази поръчка" : "Напред"}
              {!pending && (step === "review" ? <Check className="h-5 w-5" aria-hidden /> : <ArrowRight className="h-5 w-5" aria-hidden />)}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

/** One answer to a question: a whole card to press, with its mark on the left. */
export function Card(props: { children: ReactNode } & ({ fixed: true } | { fixed?: undefined; type: "radio" | "checkbox"; name?: string; checked: boolean; onChange: () => void })) {
  if (props.fixed) return <div className="rounded-2xl border border-line bg-cream px-3.5 py-3">{props.children}</div>;
  const { type, name, checked, onChange, children } = props;
  return (
    <label className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-2 px-3.5 py-3 transition has-focus-visible:ring-2 has-focus-visible:ring-ink ${checked ? "border-forest bg-lime/25" : "border-line hover:border-ink/30"}`}>
      <input type={type} name={name} checked={checked} onChange={onChange} className="mt-0.5 h-5 w-5 shrink-0 accent-[#2e2320]" />
      <span className="block min-w-0 flex-1">{children}</span>
    </label>
  );
}

export const Answer = ({ title, text }: { title: string; text: string }) => (
  <>
    <span className="block font-semibold">{title}</span>
    <span className="block text-sm text-ink-soft">{text}</span>
  </>
);

const OrderText = ({ order, label }: { order: WizardOrder; label?: string }) => (
  <>
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 font-semibold">
        {order.number}
        {label && <span className="font-normal text-ink-soft"> · {label}</span>}
      </span>
      <span className="shrink-0 font-bold tabular-nums">{formatPrice(order.total)}</span>
    </span>
    <span className="mt-0.5 block text-sm">{order.goods}</span>
    <span className="mt-0.5 block text-sm text-ink-soft">
      {order.payment} · {order.place}
    </span>
  </>
);

function FeeQuestion({ review, ask, fee, onChange }: { review: ChangeReview; ask: NonNullable<ChangeReview["ask"]>; fee: DeliveryFee | null; onChange: (fee: DeliveryFee) => void }) {
  const price = (n: number) => (n === 0 ? "безплатна" : formatPrice(n));
  const keep = review.card
    ? { title: ask.now === 0 ? "Да, остава безплатна" : "Не, не доплаща нищо", text: `Клиентът не плаща нищо повече. ${formatPrice(ask.price - ask.now)} са за сметка на магазина.` }
    : { title: ask.now === 0 ? "Да, остава безплатна" : `Остава ${price(ask.now)}`, text: `Клиентът плаща общо ${formatPrice(ask.keep.total)}.` };
  const charge = review.card
    ? { title: `${ask.now === 0 ? "Не, клиентът" : "Да,"} доплаща ${formatPrice(ask.price - ask.now)}`, text: "Куриерът ги взема при получаване. Платеното с карта не се пипа." }
    : { title: ask.now === 0 ? `Не, плаща ${price(ask.price)}` : `Става ${price(ask.price)}`, text: `Клиентът плаща общо ${formatPrice(ask.charge.total)}.` };
  return (
    <>
      <p className="text-ink-soft">
        Новата доставка струва <strong className="text-ink">{price(ask.price)}</strong> по цените на сайта. {review.card ? "Клиентът вече е платил" : "Досега за клиента е"}{" "}
        <strong className="text-ink">{review.card ? formatPrice(ask.now) : price(ask.now)}</strong>
        {review.card ? " за доставка." : "."}
      </p>
      <div className="mt-4 space-y-2.5">
        <Card type="radio" name="fee" checked={fee === "keep"} onChange={() => onChange("keep")}>
          <Answer {...keep} />
        </Card>
        <Card type="radio" name="fee" checked={fee === "charge"} onChange={() => onChange("charge")}>
          <Answer {...charge} />
        </Card>
      </div>
    </>
  );
}

/** All that changes, then the order as it will be. */
function Review({ review, mail }: { review: ChangeReview; mail: string }) {
  const { before, after } = review;
  const merged = before.length > 1;
  const list = (f: (o: ChangeReview["before"][number]) => number) => before.map((o) => formatPrice(f(o))).join(" + ");
  const places = [...new Set(before.map((o) => o.place))];
  const delivery = (n: number) => (n === 0 ? "Безплатна" : formatPrice(n));
  const receiving = after.pickup ? "Плаща в магазина" : "Плаща при получаване";
  const deliveriesPaid = before.filter((o) => o.paid > 0 && o.shipping > 0).length;
  return (
    <>
      <p className="rounded-2xl bg-sun/25 px-4 py-3 text-sm font-semibold">Още нищо не е записано.</p>

      <h3 className="mt-5 text-base font-semibold">Какво се променя</h3>
      <dl className="mt-1 divide-y divide-line">
        {merged && <Row label="Поръчки" was={before.map((o) => `${o.number} за ${formatPrice(o.total)}`)} now={`Една: ${after.number}`} />}
        <Row label="Доставка" was={places} now={after.place} />
        <Row label="Цена на доставката" was={[...new Set(before.map((o) => o.shipping))].join() === "0" ? delivery(0) : list((o) => o.shipping)} now={delivery(after.shipping)} />
        <Row label="Общо" was={list((o) => o.total)} now={formatPrice(after.total)} />
        <Row label={receiving} was={before.some((o) => o.collect > 0) ? list((o) => o.collect) : formatPrice(0)} now={formatPrice(after.collect)} strong />
      </dl>
      {after.refund > 0 && (
        <p className="mt-2 rounded-2xl bg-sun/30 px-4 py-3">
          <strong>За връщане на клиента: {formatPrice(after.refund)}</strong>, заради сменени продукти. Сайтът не връща пари сам.
        </p>
      )}
      {merged && after.shipOn && <p className="mt-2 rounded-2xl bg-sand px-4 py-3 text-sm">Датата за изпращане е {dayMonth(after.shipOn)}.</p>}
      {review.card && (
        <p className="mt-2 flex items-start gap-2.5 rounded-2xl bg-[#d3f5cf] px-4 py-3 text-[#0b3d10]">
          <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 fill-[#0b7a12] text-white" aria-hidden />
          <span className="min-w-0">
            <strong>Платено с карта: {formatPrice(after.paid)}</strong>
            {merged && ` (${list((o) => o.paid)})`}. {merged ? "Всички плащания остават" : "Плащането остава"}, нищо не се отказва и не се връща.
          </span>
        </p>
      )}
      {merged && deliveriesPaid > 1 && <p className="mt-2 rounded-2xl bg-sand px-4 py-3 text-sm">Клиентът е платил {deliveriesPaid} доставки, а пратката е една. Ако решиш да му върнеш едната, това става отделно от Stripe.</p>}
      {review.shopPays > 0 && <p className="mt-2 rounded-2xl bg-sand px-4 py-3 text-sm">На автомат не може да се доплаща, затова разликата в доставката от {formatPrice(review.shopPays)} е за сметка на магазина.</p>}
      {review.parcel && (
        <p className="mt-2 flex items-start gap-2.5 rounded-2xl bg-sun/25 px-4 py-3 text-sm">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Пратка {review.parcel.number} с {review.parcel.courier} ще се анулира при куриера. Поръчката и плащането остават.
          </span>
        </p>
      )}

      <h3 className="mt-6 text-base font-semibold">Така остава поръчка {after.number}</h3>
      <div className="mt-2 rounded-2xl border border-line px-4 py-3">
        <p className="font-semibold">{after.name}</p>
        <p className="text-sm text-ink-soft">{[after.phone, after.email].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 text-sm">{after.place}</p>
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
          {after.lines.map((l, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span className="min-w-0">
                {l.name} <strong className="whitespace-nowrap">× {l.qty}</strong>
                {merged && l.from !== after.number && <span className="block text-xs text-ink-soft">от {l.from}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatPrice(l.sum)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 text-sm">
          <Sum label="Продукти" value={formatPrice(after.subtotal)} />
          <Sum label="Доставка" value={delivery(after.shipping)} />
          {after.discount > 0 && <Sum label={`Отстъпка с ${after.pointsUsed} точки`} value={`−${formatPrice(after.discount)}`} />}
          <Sum label="Общо" value={formatPrice(after.total)} strong />
          {review.card && <Sum label="Платено с карта" value={formatPrice(after.paid)} />}
          <Sum label={receiving} value={formatPrice(after.collect)} strong />
        </dl>
      </div>
      <p className="mt-3 text-sm text-ink-soft">{mail}</p>
    </>
  );
}

export function Row({ label, was: before, now, strong = false }: { label: string; was: string | string[]; now: string; strong?: boolean }) {
  const was = typeof before === "string" ? [before] : before;
  const same = was.length === 1 && was[0] === now;
  return (
    <div className="py-2.5">
      <dt className="text-sm text-ink-soft">{label}</dt>
      {same ? (
        <dd>
          <span className={strong ? "font-bold" : "font-semibold"}>{now}</span> <span className="text-sm text-ink-soft">(без промяна)</span>
        </dd>
      ) : (
        // One under the other: side by side they are too narrow to read on a phone.
        <dd className="mt-1 grid grid-cols-[3.75rem_1fr] items-baseline gap-x-2 gap-y-1">
          <span className="text-sm text-ink-soft">Беше</span>
          <span className="min-w-0 text-sm text-ink-soft">
            {was.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </span>
          <span className="text-sm font-semibold">Става</span>
          <span className={`min-w-0 justify-self-start rounded-lg bg-lime/40 px-2.5 py-1 ${strong ? "font-bold" : "font-semibold"}`}>{now}</span>
        </dd>
      )}
    </div>
  );
}

export const Sum = ({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) => (
  <div className={`flex justify-between gap-3 ${strong ? "text-base font-bold" : ""}`}>
    <dt className={strong ? "" : "text-ink-soft"}>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);
