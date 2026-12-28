"use client";

import { Building2, Check, FlaskConical, Loader2, PlugZap, ShieldCheck, User, XCircle } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useState, useTransition } from "react";
import { saveEcontSettingsAction, testEcontConnectionAction, type EcontConnection } from "@/actions/econt";
import { btn } from "@/components/ui";
import type { EcontProfile } from "@/lib/econt";
import type { EcontSettings } from "@/lib/econt-settings";
import { PACKING_KG } from "@/lib/product-weight";

type Office = { code: string; name: string; address: string };

/** Admin → Куриери: how the shop sends with Econt (sender, office or pickup address, who pays). */
export function EcontSettingsForm({ initial, live }: { initial: EcontSettings; live: boolean }) {
  const [state, action, pending] = useActionState(saveEcontSettingsAction, undefined);
  const [mode, setMode] = useState(initial.senderMode);
  const [city, setCity] = useState(initial.senderCity);
  const [offices, setOffices] = useState<Office[] | null>(null);
  const uid = useId();
  const err = state?.fieldErrors ?? {};
  const [checking, startCheck] = useTransition();
  const [connection, setConnection] = useState<EcontConnection | null>(null);
  // The Econt profile waybills go out for: the company, not one of its authorised people.
  const [chosen, setChosen] = useState<{ id: number | null; name: string; company: boolean }>({
    id: initial.senderClientId,
    name: initial.senderClientName,
    company: initial.senderClientCompany,
  });
  const profiles: EcontProfile[] = connection?.ok ? connection.profiles : [];
  const chosenProfile = profiles.find((p) => p.id === chosen.id);
  // The agreement the cash on delivery is paid out by (by bank, if the profile has one).
  const [cod, setCod] = useState(initial.codTemplate);
  const agreements = chosenProfile?.codAgreements ?? [];
  const agreement = agreements.find((a) => a.num === cod);
  const untouched = cod === initial.codTemplate;

  /** Keeps the agreement if the profile has it; otherwise the profile's agreement by bank, or none. */
  const codFor = (profile: EcontProfile | undefined, current: string) =>
    !profile || profile.codAgreements.some((a) => a.num === current) ? current : (profile.codAgreements.find((a) => a.method === "bank")?.num ?? "");

  const loadProfiles = () =>
    startCheck(async () => {
      const result = await testEcontConnectionAction();
      setConnection(result);
      if (!result.ok) return;
      let profile = result.profiles.find((p) => p.id === chosen.id);
      // Nothing chosen yet, or the saved profile is gone: take the company.
      if (!profile) {
        profile = result.profiles.find((p) => p.company);
        setChosen(profile ? { id: profile.id, name: profile.name, company: true } : { id: null, name: "", company: false });
      }
      setCod((current) => codFor(profile, current));
    });

  // Read the profiles once when the page opens, so the choice below always matches Econt.
  useEffect(() => {
    loadProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  // The Econt offices in the chosen town, to pick the one parcels are taken to.
  useEffect(() => {
    if (mode !== "office" || city.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/couriers?action=offices&courier=econt&type=office&city=${encodeURIComponent(city.trim())}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d: { offices?: Office[] }) => setOffices(d.offices ?? []))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [mode, city]);

  const field = (name: keyof EcontSettings, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`${uid}-${name}`} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input id={`${uid}-${name}`} name={name} defaultValue={String(initial[name] ?? "")} className="field" aria-invalid={err[name] ? true : undefined} {...props} />
      {err[name] && <p className="mt-1.5 text-sm font-medium text-tomato">{err[name]}</p>}
    </div>
  );

  const radio = (name: "senderMode" | "payer" | "senderPayment" | "refusal", value: string, label: string, hint: string, checked: boolean, onChange?: () => void) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 transition has-[:checked]:border-forest has-[:checked]:bg-lime/20">
      <input type="radio" name={name} value={value} defaultChecked={checked} onChange={onChange} className="mt-1 h-4 w-4 accent-[#2e2320]" />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="text-sm text-ink-soft">{hint}</span>
      </span>
    </label>
  );

  return (
    <form
      action={action}
      // Sent by hand: after a form action React puts the fields back to how they were first drawn, and the
      // agreement's select then shows (and next time sends) "none", whatever is chosen.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
    >
      {live ? (
        <p className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
          <span>
            <strong>Връзка с истинската система на Еконт.</strong> Всяка товарителница се таксува по договора ти, а заявеният куриер наистина идва.
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2.5 rounded-2xl border border-sun/60 bg-sun/15 p-4 text-sm text-ink">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-forest" aria-hidden />
          <span>
            <strong>Тестов режим.</strong> Сайтът е свързан с тестовата система на Еконт: товарителниците не са истински и нищо не се таксува. Щом получиш
            потребител за e-Econt, въведи го във Vercel като <code className="rounded bg-paper px-1">ECONT_USERNAME</code> и{" "}
            <code className="rounded bg-paper px-1">ECONT_PASSWORD</code>.
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-start gap-3">
        <button type="button" disabled={checking} onClick={loadProfiles} className={btn.sm}>
          {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PlugZap className="h-4 w-4" aria-hidden />}
          Провери връзката с Еконт
        </button>
        {connection &&
          (connection.ok ? (
            <p role="status" className="flex items-start gap-2 text-sm text-forest">
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                Връзката с Еконт работи{connection.live ? "" : " (тестова система)"} · профили към потребителя: {connection.profiles.length}
              </span>
            </p>
          ) : (
            <p role="alert" className="flex max-w-xl items-start gap-2 text-sm font-medium text-tomato">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{connection.error}</span>
            </p>
          ))}
      </div>

      <input type="hidden" name="senderClientId" value={chosen.id ?? ""} />
      <input type="hidden" name="senderClientName" value={chosen.name} />
      <input type="hidden" name="senderClientCompany" value={chosen.company ? "1" : ""} />

      <fieldset>
        <legend className="mb-1 font-semibold">Подател в Еконт</legend>
        <p className="mb-3 text-sm text-ink-soft">Товарителниците се издават от името на избрания профил и по неговия договор. Избери фирмата.</p>
        {profiles.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {profiles.map((p) => (
              <label
                key={p.id}
                className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 transition has-[:checked]:border-forest has-[:checked]:bg-lime/20"
              >
                <input
                  type="radio"
                  name="econtProfile"
                  checked={chosen.id === p.id}
                  onChange={() => {
                    setChosen({ id: p.id, name: p.name, company: p.company });
                    setCod(codFor(p, cod));
                  }}
                  className="mt-1 h-4 w-4 accent-[#2e2320]"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-medium">
                    {p.company ? <Building2 className="h-4 w-4 shrink-0 text-forest" aria-hidden /> : <User className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />}
                    {p.name}
                  </span>
                  <span className="block text-sm text-ink-soft">
                    {p.company ? "Фирма" : "Физическо лице"}
                    {p.ein && ` · ЕИК ${p.ein}`}
                    {p.clientNumber && ` · клиентски № ${p.clientNumber}`}
                  </span>
                </span>
              </label>
            ))}
          </div>
        ) : chosen.id ? (
          <p className="rounded-2xl border border-line p-3.5 text-sm">
            Избран профил: <strong>{chosen.name}</strong>
          </p>
        ) : (
          <p className="text-sm text-ink-soft">{checking ? "Зареждане на профилите от Еконт…" : "Натисни „Провери връзката с Еконт“, за да се заредят профилите."}</p>
        )}
        {chosen.id && !chosen.company && profiles.length > 0 && (
          <p className="mt-2 text-sm font-medium text-tomato">Избран е профил на физическо лице: товарителниците няма да са на фирмата.</p>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {chosen.id && chosen.company ? (
            field("senderAgent", "Упълномощено лице (име и фамилия)", { required: true, maxLength: 80, placeholder: "Изисква се от Еконт за фирма" })
          ) : (
            <input type="hidden" name="senderAgent" value={initial.senderAgent} />
          )}
          {chosen.id ? <input type="hidden" name="senderName" value={initial.senderName} /> : field("senderName", "Име на подателя", { required: true, maxLength: 80 })}
          {field("senderPhone", "Телефон за връзка", { required: true, inputMode: "tel" })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-3 font-semibold">Откъде тръгват пратките</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {radio("senderMode", "office", "Нося ги в офис на Еконт", "Пратките се оставят в избран офис.", initial.senderMode === "office", () => setMode("office"))}
          {radio("senderMode", "address", "Куриер ги взема от адрес", "При създаване на товарителница можеш да заявиш куриер.", initial.senderMode === "address", () => setMode("address"))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-senderCity`} className="mb-1.5 block text-sm font-medium">
              Населено място
            </label>
            <input id={`${uid}-senderCity`} name="senderCity" value={city} onChange={(e) => setCity(e.target.value)} className="field" />
            {err.senderCity && <p className="mt-1.5 text-sm font-medium text-tomato">{err.senderCity}</p>}
          </div>
          {mode === "office" ? (
            <div>
              <label htmlFor={`${uid}-senderOfficeCode`} className="mb-1.5 block text-sm font-medium">
                Офис на Еконт
              </label>
              <select id={`${uid}-senderOfficeCode`} name="senderOfficeCode" defaultValue={initial.senderOfficeCode} key={offices?.length ?? 0} className="field">
                <option value="">{offices === null ? "Зареждане…" : offices.length ? "Избери офис…" : "Няма офиси в това място"}</option>
                {initial.senderOfficeCode && !offices?.some((o) => o.code === initial.senderOfficeCode) && (
                  <option value={initial.senderOfficeCode}>Код {initial.senderOfficeCode}</option>
                )}
                {offices?.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.name} — {o.address} (код {o.code})
                  </option>
                ))}
              </select>
              {err.senderOfficeCode && <p className="mt-1.5 text-sm font-medium text-tomato">{err.senderOfficeCode}</p>}
            </div>
          ) : (
            <>
              <input type="hidden" name="senderOfficeCode" value={initial.senderOfficeCode} />
              {field("senderAddress", "Адрес (улица, №, блок, етаж)", { maxLength: 200 })}
            </>
          )}
          {mode === "office" && <input type="hidden" name="senderAddress" value={initial.senderAddress} />}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-3 font-semibold">Кой плаща на Еконт</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {radio("payer", "sender", "Магазинът", "Клиентът вече е платил доставката с поръчката; наложеният платеж е цялата сума.", initial.payer === "sender")}
          {radio("payer", "receiver", "Клиентът при получаване", "Само при наложен платеж. Безплатната и платената с карта доставка винаги плаща магазинът.", initial.payer === "receiver")}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {radio("senderPayment", "cash", "Магазинът плаща в брой", "При предаване на пратката в офиса.", initial.senderPayment === "cash")}
          {radio("senderPayment", "credit", "Магазинът плаща по договор", "Еконт фактурира по фирмения договор. Ако фирмата няма клиентски номер в Еконт, сайтът сам минава на „в брой“.", initial.senderPayment === "credit")}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1 font-semibold">Ако клиентът откаже пратката след преглед или тест</legend>
        <p className="mb-3 text-sm text-ink-soft">Кой плаща на Еконт доставката до клиента и връщането на пратката при теб. Може да се смени за отделна товарителница.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {radio("refusal", "customer", "Клиентът — и двете", "Плаща доставката и връщането, когато откаже.", initial.refusal === "customer")}
          {radio("refusal", "delivery", "Клиентът — само доставката", "Връщането остава за сметка на магазина.", initial.refusal === "delivery")}
          {radio("refusal", "shop", "Магазинът", "Както е по подразбиране в Еконт.", initial.refusal === "shop")}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-semibold">Пратки и наложен платеж</legend>
        {field("defaultWeight", "Тегло на продуктите, когато не пише (кг)", { inputMode: "decimal", required: true })}
        <div>
          <label htmlFor={`${uid}-codTemplate`} className="mb-1.5 block text-sm font-medium">
            Как Еконт ти изплаща наложения платеж
          </label>
          {agreements.length > 0 ? (
            <select id={`${uid}-codTemplate`} name="codTemplate" value={cod} onChange={(e) => setCod(e.target.value)} className="field">
              <option value="">Без споразумение (на каса, по подразбиране)</option>
              {cod && !agreement && <option value={cod}>Споразумение № {cod}</option>}
              {agreements.map((a) => (
                <option key={a.num} value={a.num}>
                  {a.text}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={`${uid}-codTemplate`}
              name="codTemplate"
              value={cod}
              onChange={(e) => setCod(e.target.value)}
              placeholder="№ на споразумението от Еконт, по желание"
              maxLength={60}
              className="field"
            />
          )}
          {/* What the waybill needs to know about the agreement, as Econt describes it. */}
          <input type="hidden" name="codLabel" value={agreement ? agreement.text : untouched ? initial.codLabel : ""} />
          <input type="hidden" name="codClient" value={agreement ? agreement.client : untouched ? initial.codClient : ""} />
          <input type="hidden" name="codPacking" value={(agreement ? agreement.department : untouched && initial.codPacking) ? "1" : ""} />
          {agreement?.method === "bank" && !untouched && (
            <p className="mt-1.5 text-sm font-medium text-forest">Избрано е споразумението по банка. Натисни „Запази“, за да важи за товарителниците.</p>
          )}
          {agreement && agreement.method !== "bank" && <p className="mt-1.5 text-sm text-ink-soft">Това споразумение не е по банка.</p>}
          {chosenProfile && !agreements.some((a) => a.method === "bank") && (
            <p className="mt-1.5 text-sm text-ink-soft">
              В профила ти в Еконт няма споразумение за изплащане по банка. Сключва се с Еконт (в офис или в e-Econt → „Наложен платеж“) и после се появява
              тук.
            </p>
          )}
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 has-[:checked]:border-forest has-[:checked]:bg-lime/20">
          <input type="checkbox" name="inspectBeforePay" defaultChecked={initial.inspectBeforePay} className="mt-1 h-4 w-4 accent-[#2e2320]" />
          <span>
            <span className="block font-medium">Преглед преди плащане</span>
            <span className="text-sm text-ink-soft">Клиентът отваря пратката, преди да плати.</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 has-[:checked]:border-forest has-[:checked]:bg-lime/20">
          <input type="checkbox" name="testBeforePay" defaultChecked={initial.testBeforePay} className="mt-1 h-4 w-4 accent-[#2e2320]" />
          <span>
            <span className="block font-medium">Преглед и тест преди плащане</span>
            <span className="text-sm text-ink-soft">Клиентът може и да изпробва стоката, преди да плати. Не важи за автомати (Еконтомат).</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 has-[:checked]:border-forest has-[:checked]:bg-lime/20">
          <input type="checkbox" name="sms" defaultChecked={initial.sms} className="mt-1 h-4 w-4 accent-[#2e2320]" />
          <span>
            <span className="block font-medium">SMS известие до клиента</span>
            <span className="text-sm text-ink-soft">Допълнителна услуга на Еконт (таксува се).</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 has-[:checked]:border-forest has-[:checked]:bg-lime/20 sm:col-span-2">
          <input type="checkbox" name="exactPrice" defaultChecked={initial.exactPrice} className="mt-1 h-4 w-4 accent-[#2e2320]" />
          <span>
            <span className="block font-medium">Точна цена на доставката от Еконт в касата</span>
            <span className="text-sm text-ink-soft">
              Клиентът вижда и плаща цената, която Еконт изчислява за неговия офис или населено място (по твоя договор, за теглото, което пише в
              продуктите, или {String(initial.defaultWeight).replace(".", ",")} кг, когато не пише, и {PACKING_KG} кг за опаковката, с таксата за наложен платеж). Изключено — важат твърдите цени на магазина.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          Запази настройките за Еконт
        </button>
        {state?.ok && (
          <p role="status" className="inline-flex items-center gap-2 text-sm font-semibold text-forest">
            <Check className="h-4 w-4" aria-hidden />
            Запазено.
          </p>
        )}
        {state?.error && <p role="alert" className="text-sm font-medium text-tomato">{state.error}</p>}
      </div>
    </form>
  );
}
