"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, useMemo, useState, type ReactNode } from "react";
import { saveProduct, uploadProductPhoto, type AdminFormState } from "@/actions/admin";
import { PackShot } from "@/components/product/PackShot";
import { btn } from "@/components/ui";
import { DeliveryPill } from "@/components/product/DeliveryPill";
import { CategoryPicker } from "./CategoryPicker";
import { ColorOptions } from "./ColorOptions";
import { CountField } from "./CountField";
import { ProductPhotos, type FormPhoto } from "./ProductPhotos";
import { SuggestField } from "./SuggestField";
import type { Brand, Product } from "@/db/schema";
import { FreeDeliveryBanner } from "@/components/product/FreeDelivery";
import { AVAILABILITY_OPTIONS, availabilityOf, type Availability } from "@/lib/availability";
import { COUNTRIES, MAX_ORIGIN_LENGTH, originLabel } from "@/lib/countries";
import { COURIERS, type CourierId } from "@/lib/couriers";
import { FREE_DELIVERY_COURIERS, freeDeliveriesOf, freeDeliveryCourier, freeDeliveryCouriers, freeDeliveryNames, freeDeliveryWhere } from "@/lib/free-delivery";
import { useFreshForm, type FreshForm } from "@/lib/fresh-form";
import { PACKS } from "@/lib/listing";
import { colorChoices, DELIVERY_TIME_PRESETS, MAX_DELIVERY_TIME_LENGTH } from "@/lib/product-colors";
import { exactSuggestion } from "@/lib/suggest";

type CategoryOption = { id: number; name: string; children: { id: number; name: string }[] };

const COUNTRY_ITEMS = COUNTRIES.map((c) => ({ code: c.code, label: c.name, also: [c.code, ...c.also] }));
/** Offered before anything is typed, after the ones already used in the shop. */
const USUAL_ORIGINS = ["BG", "IT", "GR", "TR", "CN", "DE", "PL"];

const euros = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2));

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-card bg-paper p-5 shadow-soft sm:p-6">
      <legend className="float-left mb-4 font-display text-lg font-semibold">{title}</legend>
      <div className="clear-both grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

type Props = {
  product?: Product;
  brands: Brand[];
  categories: CategoryOption[];
  /** The origins products already have, the most used first. */
  origins: string[];
  /** The couriers switched on in Админ → Куриери, which a product can ship free with. */
  couriers: CourierId[];
  returnUrl?: string;
  /** A new product: whether „Публикувай в групата във Facebook“ starts ticked (Админ → От Facebook). */
  shareDefault?: boolean;
};

/**
 * The product form. `version` changes whenever the product does in the database (see ProductEditor): the
 * form then starts over with the new values, unless something is being typed in it (see useFreshForm).
 */
export function ProductForm({ version, ...props }: Props & { version: string }) {
  const { key, ...fresh } = useFreshForm(version);
  return <ProductFields key={key} {...props} fresh={fresh} />;
}

function ProductFields({ product, brands, categories, origins, couriers, returnUrl, shareDefault = false, fresh }: Props & { fresh: FreshForm }) {
  // Per-form id prefix: the new and edit pages can both stay mounted (hidden) after navigating.
  const uid = useId();
  const [savedPhotos] = useState<FormPhoto[]>(() => [product?.image, ...(product?.images ?? [])].filter((u) => u != null).map((url) => ({ key: url, src: url, url })));
  const [photos, setPhotos] = useState(savedPhotos);
  /** Sends the new photos one by one (a request has room for one) and puts all their addresses in the form; gives back what went wrong. */
  const sendPhotos = async (formData: FormData) => {
    // Untouched: the server keeps what it has, even if another device changed it meanwhile.
    if (photos.length === savedPhotos.length && photos.every((p, i) => p.key === savedPhotos[i].key)) return null;
    const sent = [...photos];
    for (const [i, photo] of sent.entries()) {
      if (photo.url || !photo.file) continue;
      const body = new FormData();
      body.set("photo", photo.file);
      const answer = await uploadProductPhoto(body).catch(() => ({ error: "Връзката прекъсна. Опитай пак." }));
      if ("error" in answer) return `Снимка ${i + 1} не се качи. ${answer.error}`;
      // Remembered, so that saving again after a mistake elsewhere in the form does not send it twice.
      sent[i] = { ...photo, url: answer.url, added: true };
      setPhotos([...sent]);
    }
    formData.set("photos", JSON.stringify(sent.map((p) => ({ url: p.url, added: Boolean(p.added) }))));
    return null;
  };
  const [state, action, pending] = useActionState(async (prev: AdminFormState, formData: FormData) => {
    const failed = await sendPhotos(formData);
    if (failed) {
      fresh.done(false);
      return { error: failed };
    }
    const next = await saveProduct(product?.id ?? null, prev, formData);
    // An answer means the product was not saved (a save leads to another page): keep what was typed.
    if (next?.error) fresh.done(false);
    return next;
  }, undefined);
  const [pack, setPack] = useState(product?.pack ?? "box");
  const [color, setColor] = useState(product?.color ?? "#1F5C3F");
  const brandItems = useMemo(() => brands.map((b) => ({ id: b.id, label: b.name })), [brands]);
  const [brandText, setBrandText] = useState(() => brands.find((b) => b.id === product?.brandId)?.name ?? "");
  const brand = exactSuggestion(brandItems, brandText);
  const [originText, setOriginText] = useState(product?.origin ? originLabel(product.origin) : "");
  // The countries the shop already has come first, before anything is typed and among those that fit equally well.
  const [originItems, originStarters] = useMemo(() => {
    const first = [...new Set([...origins, ...USUAL_ORIGINS])].map((o) => COUNTRY_ITEMS.find((c) => c.code === o) ?? { code: o, label: o, also: [] });
    return [[...first, ...COUNTRY_ITEMS.filter((c) => !first.includes(c))], first];
  }, [origins]);
  const [initialColors] = useState(() => colorChoices({ colors: product?.colorOptions, colorPrices: product?.colorPrices }).map((c, i) => ({ ...c, count: product?.colorOnHand[i] ?? null })));
  const [hasChoice, setHasChoice] = useState(initialColors.length > 0);
  // Pieces for the site; sent together with what stood here at first, so orders placed meanwhile are not lost.
  const [countWas] = useState(() => (product?.onHand == null ? "" : String(product.onHand)));
  const [count, setCount] = useState(countWas);
  const [availability, setAvailability] = useState<Availability>(() => (product ? availabilityOf(product) : "available"));
  const [deliveryTime, setDeliveryTime] = useState(product?.deliveryTime ?? "");
  // Free delivery of its own: the couriers it ships free with (none = usual prices) and whether a street address is covered too.
  const [freeChosen, setFreeChosen] = useState<CourierId[]>(() => freeDeliveryCouriers(product?.freeDelivery));
  const [freeAddress, setFreeAddress] = useState(product?.freeDeliveryAddress ?? false);
  const freeSource = { freeDelivery: freeChosen.join(","), freeDeliveryAddress: freeAddress };
  const free = freeDeliveriesOf(freeSource);
  // A courier switched off after the product was marked stays in the list, so saving does not drop it unnoticed.
  const freeCouriers = FREE_DELIVERY_COURIERS.filter((c) => couriers.includes(c) || freeChosen.includes(c));
  const freeOff = free.filter((f) => !couriers.includes(f.courier));
  const toggleFree = (c: CourierId, on: boolean) => setFreeChosen((list) => (on ? [...list, c] : list.filter((x) => x !== c)));
  const [shrinking, setShrinking] = useState(false);
  const errors = state?.fieldErrors ?? {};
  const previewLabel = brand?.label || brandText.trim() || "Марка";

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label htmlFor={`${uid}-${name}`} className="mb-1.5 block text-sm font-medium">
        {label} {props.required && <span className="text-tomato" aria-hidden>*</span>}
      </label>
      <input id={`${uid}-${name}`} name={name} className="field" aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `${uid}-${name}-error` : undefined} {...props} />
      {errors[name] && (
        <p id={`${uid}-${name}-error`} role="alert" className="mt-1.5 text-sm font-medium text-tomato">
          {errors[name]}
        </p>
      )}
    </div>
  );

  const check = (name: string, label: string, hint: string, defaultChecked: boolean) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 transition has-[:checked]:border-forest has-[:checked]:bg-lime/25">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 h-5 w-5 accent-[#2e2320]" />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="text-sm text-ink-soft">{hint}</span>
      </span>
    </label>
  );

  return (
    <form
      // Submitting by hand (instead of the action prop) keeps what the admin typed when validation fails.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        fresh.done();
        startTransition(() => action(formData));
      }}
      onInput={fresh.touch}
      // Adding or removing a colour is a button, not a field.
      onClick={(e) => (e.target as HTMLElement).closest("button") && fresh.touch()}
      className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]"
    >
      {returnUrl && <input type="hidden" name="returnUrl" value={returnUrl} />}
      <div className="space-y-6">
        <Group title="Основни данни">
          {input("name", "Име на продукта", { required: true, defaultValue: product?.name, maxLength: 160 }, true)}
          <div>
            {input("sku", "Артикулен №", { defaultValue: product?.sku, maxLength: 40, placeholder: "Автоматично" })}
            {!errors.sku && <p className="mt-1.5 text-xs text-ink-soft">Остави празно и сайтът ще даде следващия свободен номер.</p>}
          </div>
          {input("unit", "Разфасовка", { defaultValue: product?.unit, placeholder: "напр. 500 г, 1 л, 10 бр" })}
          <div>
            {input("seoName", "Име за Google", { defaultValue: product?.seoName ?? "", maxLength: 120, placeholder: "По желание" })}
            <p className="mt-1.5 text-xs text-ink-soft">Кажи с прости думи какво е, напр. „Нощна лампа с луна и звезди“. Празно = взима се от името.</p>
          </div>
          <div>
            {input("gtin", "Баркод", { defaultValue: product?.gtin ?? "", maxLength: 20, inputMode: "numeric", placeholder: "По желание" })}
            {!errors.gtin && <p className="mt-1.5 text-xs text-ink-soft">Числото под чертичките на опаковката. Помага на Google да познае продукта.</p>}
          </div>
          <div>
            <label htmlFor={`${uid}-categoryId-search`} className="mb-1.5 block text-sm font-medium">
              Категория <span className="text-tomato" aria-hidden>*</span>
            </label>
            <CategoryPicker categories={categories} defaultValue={product?.categoryId} invalid={!!errors.categoryId} inputId={`${uid}-categoryId`} />
            {errors.categoryId && <p role="alert" className="mt-1.5 text-sm font-medium text-tomato">{errors.categoryId}</p>}
          </div>
          <div>
            <label htmlFor={`${uid}-brand`} className="mb-1.5 block text-sm font-medium">
              Марка
            </label>
            <SuggestField
              id={`${uid}-brand`}
              value={brandText}
              onChange={setBrandText}
              items={brandItems}
              addLabel="Добави нова марка"
              placeholder="Пиши и избери, или добави нова"
              maxLength={80}
              describedBy={`${uid}-brand-hint`}
            />
            {/* An existing brand goes by its number, a new one by its name. */}
            <input type="hidden" name="brandId" value={brand?.id ?? ""} />
            <input type="hidden" name="newBrand" value={brand ? "" : brandText.trim()} />
            <p id={`${uid}-brand-hint`} className="mt-1.5 text-xs text-ink-soft">
              {brandText.trim() === "" ? "Празно = без марка." : brand ? "Марката вече е в сайта." : `Нова марка „${brandText.trim()}“. Ще се добави при запис.`}
            </p>
          </div>
          <div>
            <label htmlFor={`${uid}-origin`} className="mb-1.5 block text-sm font-medium">
              Държава на произход
            </label>
            <SuggestField
              id={`${uid}-origin`}
              value={originText}
              onChange={setOriginText}
              items={originItems}
              starters={originStarters}
              addLabel="Запиши"
              moreHint="Започни да пишеш и ще излязат всички държави."
              placeholder="Пиши, напр. Турция"
              maxLength={MAX_ORIGIN_LENGTH}
              invalid={!!errors.origin}
              describedBy={`${uid}-origin-hint`}
            />
            <input type="hidden" name="origin" value={originText.trim()} />
            <p id={`${uid}-origin-hint`} className="mt-1.5 text-xs text-ink-soft">
              {originText.trim() === "" ? "Празно = не се показва." : exactSuggestion(originItems, originText) ? "Клиентът я вижда при продукта." : `„${originText.trim()}“ не е в списъка с държави. Ще се запише, както е написано.`}
            </p>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={`${uid}-description`} className="mb-1.5 block text-sm font-medium">
              Описание
            </label>
            <textarea id={`${uid}-description`} name="description" rows={5} maxLength={4000} defaultValue={product?.description} className="field h-auto py-3" />
          </div>
        </Group>

        <Group title="Цена и срок за доставка">
          {input("price", "Цена (€)", { required: true, inputMode: "decimal", defaultValue: euros(product?.price), placeholder: "0.00" })}
          {input("oldPrice", "Стара цена (€) — за промоция", { inputMode: "decimal", defaultValue: euros(product?.oldPrice), placeholder: "празно = без промо" })}
          {input("bulkMinQty", "Цена за количество — от брой", { inputMode: "numeric", defaultValue: product?.bulkMinQty ?? "", placeholder: "напр. 3" })}
          {input("bulkPrice", "Цена за количество (€/бр)", { inputMode: "decimal", defaultValue: euros(product?.bulkPrice) })}
          <fieldset className="min-w-0 sm:col-span-2">
            <legend className="mb-1.5 block text-sm font-medium">Кога го получава клиентът</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {AVAILABILITY_OPTIONS.map((o) => (
                <label
                  key={o.id}
                  className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 transition has-[:checked]:border-forest has-[:checked]:bg-lime/25 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-forest has-[:focus-visible]:ring-offset-2"
                >
                  <input type="radio" name="availability" value={o.id} checked={availability === o.id} onChange={() => setAvailability(o.id)} className="sr-only" />
                  <span className="min-w-0">
                    <DeliveryPill always product={{ availability: o.id, deliveryTime: o.id === "delivery" ? deliveryTime.trim() || "7 дни" : null }} />
                    <span className="mt-1.5 block text-xs text-ink-soft">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {availability !== "available" && (
              <div className="mt-3">
                <label htmlFor={`${uid}-deliveryTime`} className="mb-1.5 block text-sm font-medium">
                  {availability === "delivery" ? (
                    <>
                      Срок за доставка <span className="text-tomato" aria-hidden>*</span>
                    </>
                  ) : (
                    <>
                      Кога се очаква <span className="font-normal text-ink-soft">(по желание)</span>
                    </>
                  )}
                </label>
                <input
                  id={`${uid}-deliveryTime`}
                  name="deliveryTime"
                  list={availability === "delivery" ? `${uid}-deliveryTimes` : undefined}
                  value={deliveryTime}
                  onChange={(e) => setDeliveryTime(e.target.value)}
                  maxLength={MAX_DELIVERY_TIME_LENGTH}
                  placeholder={availability === "delivery" ? "напр. 7 дни" : "напр. до 20 декември"}
                  className="field"
                  aria-invalid={errors.deliveryTime ? true : undefined}
                  aria-describedby={`${uid}-deliveryTime-hint`}
                />
                <datalist id={`${uid}-deliveryTimes`}>
                  {DELIVERY_TIME_PRESETS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                {errors.deliveryTime && <p role="alert" className="mt-1.5 text-sm font-medium text-tomato">{errors.deliveryTime}</p>}
              </div>
            )}
            <p id={`${uid}-deliveryTime-hint`} className="mt-2 text-xs text-ink-soft">
              Клиентът вижда срока при продукта, а той се записва и в поръчката.
            </p>
          </fieldset>
        </Group>

        <Group title="Наличност за сайта">
          <div className="sm:col-span-2">
            {hasChoice ? (
              <p>Продуктът има избор, затова всеки цвят, размер или вкус си има своя бройка. Напиши я срещу него в „Цветове и размери“.</p>
            ) : (
              <>
                <label htmlFor={`${uid}-onHand`} className="mb-1.5 block text-sm font-medium">
                  Колко бройки има
                </label>
                <CountField id={`${uid}-onHand`} value={count} onChange={setCount} of={product?.name ?? "новия продукт"} describedBy={`${uid}-onHand-hint`} />
              </>
            )}
            {/* With a choice the counts go with it, in `colors`. */}
            <input type="hidden" name="onHand" value={hasChoice ? "" : count} />
            <input type="hidden" name="onHandWas" value={countWas} />
            <p id={`${uid}-onHand-hint`} className="mt-2 text-sm text-ink-soft">
              Всяка поръчка от сайта намалява бройката. На 0 продуктът излиза „Изчерпано“ и не може да се поръча. Остави празно, ако не искаш да се брои: тогава се продава без ограничение. Поръчките от Facebook
              и ботът не гледат бройката и не я променят.
            </p>
          </div>
        </Group>

        <Group title="Цветове и размери">
          <ColorOptions initial={initialColors} onChoice={setHasChoice} />
        </Group>

        <Group title="Безплатна доставка">
          <fieldset className="sm:col-span-2" aria-describedby={`${uid}-freeDelivery-hint`}>
            <legend className="mb-1.5 block text-sm font-medium">Безплатна доставка с (избери един или повече куриери)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {freeCouriers.map((c) => (
                <label
                  key={c}
                  className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-3 transition has-[:checked]:border-forest has-[:checked]:bg-lime/25"
                >
                  <input
                    type="checkbox"
                    name="freeDelivery"
                    value={c}
                    checked={freeChosen.includes(c)}
                    onChange={(e) => toggleFree(c, e.target.checked)}
                    className="h-5 w-5 accent-[#2e2320]"
                  />
                  <span className="font-medium">
                    {COURIERS[c].name}
                    {couriers.includes(c) ? "" : <span className="ml-1 text-sm font-normal text-ink-soft">(изключен)</span>}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-sm text-ink-soft">Без отметка клиентът плаща доставката по обичайните цени.</p>
          </fieldset>
          {free.some((f) => COURIERS[f.courier].hasAddress) && (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 transition has-[:checked]:border-forest has-[:checked]:bg-lime/25 sm:col-span-2">
              <input type="checkbox" name="freeDeliveryAddress" checked={freeAddress} onChange={(e) => setFreeAddress(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#2e2320]" />
              <span>
                <span className="block font-medium">Безплатна и до адрес</span>
                <span className="text-sm text-ink-soft">
                  Без отметка е безплатна само до офис или автомат на куриера; до адрес клиентът плаща.{free.some((f) => f.courier === "boxnow") ? " BoxNow няма доставка до адрес." : ""}
                </span>
              </span>
            </label>
          )}
          <div id={`${uid}-freeDelivery-hint`} className="space-y-3 text-sm text-ink-soft sm:col-span-2">
            {free.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="block w-44 shrink-0 overflow-hidden rounded-xl">
                    <FreeDeliveryBanner product={freeSource} />
                  </span>
                  <span>Този печат излиза върху снимката на продукта в каталога.</span>
                </div>
                <p>
                  Клиентът не плаща доставка, когато избере{" "}
                  {free.map((f, i) => (
                    <span key={f.courier}>
                      {i > 0 && (i === free.length - 1 ? " или " : ", ")}
                      <strong className="font-semibold text-ink">{freeDeliveryCourier(f)}</strong> {freeDeliveryWhere(f)}
                    </span>
                  ))}{" "}
                  и плати <strong className="font-semibold text-ink">с карта онлайн</strong>. Важи за цялата поръчка, в която е този продукт, защото тя пътува като една пратка.
                  С наложен платеж или с друг куриер плаща обичайната цена. Поръчките от Facebook групата са с наложен платеж, затова там доставката се плаща.
                </p>
                {freeOff.length > 0 && (
                  <p role="status" className="rounded-2xl bg-sun/40 px-4 py-3 font-medium text-ink">
                    {freeDeliveryNames(freeOff)} {freeOff.length > 1 ? "са изключени" : "е изключен"} в Админ → Куриери: докато не {freeOff.length > 1 ? "ги" : "го"} включиш, с{" "}
                    {freeOff.length > 1 ? "тях" : "него"} доставката се плаща{freeOff.length === free.length ? " и печатът не се показва" : ""}.
                  </p>
                )}
              </>
            ) : (
              <p>Избери куриер и продуктът получава печат „Безплатна доставка“ в каталога, а поръчката с него не плаща доставка с този куриер, когато е платена с карта.</p>
            )}
          </div>
        </Group>

        <Group title="Видимост">
          {check("active", "Показвай в магазина", "Изключи, за да скриеш временно.", product?.active ?? true)}
          {check("isNew", "Нов продукт", "Етикет „Ново“ и страница „Нови“. Пада сам 2 седмици след добавянето, но поне 40 продукта винаги остават нови.", product?.isNew ?? false)}
          {check("isFeatured", "Препоръчан", "По-напред в списъците и началната страница.", product?.isFeatured ?? false)}
          {!product &&
            check("fbShare", "Публикувай в групата във Facebook", "Разширението пуска пост със снимката, описанието, цената и линка, ако продуктът е показан в магазина.", shareDefault)}
        </Group>
      </div>

      <div className="space-y-6 xl:sticky xl:top-8">
        <fieldset className="rounded-card bg-paper p-5 shadow-soft">
          <legend className="float-left mb-4 font-display text-lg font-semibold">Визия</legend>
          <div className="clear-both grid place-items-center rounded-2xl p-4" style={{ background: `color-mix(in srgb, ${color} 12%, #f1e4dc)` }}>
            {photos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element -- admin uploads are served as-is
              <img src={photos[0].src} alt="" className="h-44 w-44 object-contain" />
            ) : (
              <PackShot pack={pack} color={color} label={previewLabel} className="h-44 w-40" />
            )}
          </div>
          <div className="mt-4 space-y-4">
            <ProductPhotos photos={photos} onChange={setPhotos} onBusy={setShrinking} disabled={pending} />
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <div>
                <label htmlFor={`${uid}-pack`} className="mb-1.5 block text-sm font-medium">
                  Илюстрация
                </label>
                <select id={`${uid}-pack`} name="pack" value={pack} onChange={(e) => setPack(e.target.value)} className="field">
                  {Object.entries(PACKS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${uid}-color`} className="mb-1.5 block text-sm font-medium">
                  Цвят
                </label>
                <input id={`${uid}-color`} name="color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-12 w-16 cursor-pointer rounded-xl border border-line bg-paper p-1" />
              </div>
            </div>
          </div>
        </fieldset>

        {state?.error && (
          <p role="alert" className="rounded-2xl bg-tomato/10 px-4 py-3 text-sm font-medium text-tomato">
            {state.error}
          </p>
        )}
        <div className="flex gap-3">
          <button type="submit" disabled={pending || shrinking} className={`${btn.primary} flex-1`}>
            {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
            {product ? "Запази промените" : "Създай продукта"}
          </button>
          <Link href={returnUrl || "/admin/produkti"} onClick={() => fresh.done()} className={btn.ghost}>
            Отказ
          </Link>
        </div>
      </div>
    </form>
  );
}
