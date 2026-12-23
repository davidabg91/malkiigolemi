import "server-only";

/**
 * Client for Econt's SOAP/JSON API (https://ee.econt.com/services/).
 *
 * Without ECONT_USERNAME / ECONT_PASSWORD it talks to Econt's public test system, where waybills are not real.
 * With them it uses the live system, where every waybill is charged to the shop's Econt account and a requested
 * courier really comes. ECONT_ENV=demo forces the test system even with credentials set.
 */

const DEMO = { url: "https://demo.econt.com/ee/services", username: "iasp-dev", password: "1Asp-dev" };
const LIVE_URL = "https://ee.econt.com/services";

export function econtMode() {
  const username = process.env.ECONT_USERNAME;
  const password = process.env.ECONT_PASSWORD;
  const live = Boolean(username && password) && process.env.ECONT_ENV !== "demo";
  return live ? { live, url: LIVE_URL, username: username!, password: password! } : { live, ...DEMO };
}

/** An error from Econt, with its own (Bulgarian) messages. */
export class EcontError extends Error {}

type EcontFault = { type?: string; message?: string; innerErrors?: EcontFault[] };

function faultText(f: EcontFault): string {
  const own = f.message?.trim() ?? "";
  const inner = (f.innerErrors ?? []).map(faultText).filter(Boolean);
  return [own, ...inner].filter(Boolean).join(" ");
}

async function call<T>(method: string, body: unknown, timeoutMs = 20_000): Promise<T> {
  const { url, username, password } = econtMode();
  let res: Response;
  try {
    res = await fetch(`${url}/${method}.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    throw new EcontError("Еконт не отговаря. Опитай отново след малко.");
  }
  const text = await res.text();
  let json: (T & EcontFault) | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON: an outage page or a proxy error.
  }
  if (res.status === 401 || res.status === 403) throw new EcontError("Еконт отказа достъп: провери потребителя и паролата за e-Econt.");
  if (!res.ok || !json || (json.type && /Exception|Ex[A-Z]/.test(json.type))) {
    const text = json ? faultText(json) || "Еконт върна грешка." : `Еконт върна грешка (${res.status}).`;
    // Econt answers a wrong login like any other bad request; say where the login comes from.
    if (/потребителско име|парола/i.test(text)) {
      throw new EcontError(
        `${text} Провери ECONT_USERNAME и ECONT_PASSWORD във Vercel: с тях трябва да можеш да влезеш в ee.econt.com. След промяна направи Redeploy.`,
      );
    }
    throw new EcontError(text);
  }
  return json;
}

/** One of the client profiles an e-Econt login may act for: the company itself, or a person authorised by it. */
export type EcontProfile = {
  id: number;
  name: string;
  clientNumber: string | null;
  ein: string | null;
  /** A company (юридическо лице): its waybills also need an authorised person. */
  company: boolean;
  /** The profile's cash-on-delivery agreements (their numbers go into the waybill). */
  codAgreements: EcontPayout[];
};

/** An agreement with Econt on how collected cash on delivery reaches the shop: by bank, at an office or to an address. */
export type EcontPayout = {
  num: string;
  method: "bank" | "office" | "address" | "other";
  /** In words, for the admin. The bank account shows only its last four characters. */
  text: string;
  /** The client the agreement is with: Econt refuses a waybill whose sender is not named exactly so. */
  client: string;
  /** "По департамент": Econt takes the money in the merchant's name and wants a list of the goods with the waybill. */
  department: boolean;
};

type RawPayout = {
  num?: string | null;
  client?: { name?: string | null } | null;
  moneyTransfer?: boolean;
  method?: string | null;
  address?: { city?: { name?: string | null } | null } | null;
  officeCode?: string | null;
  IBAN?: string | null;
  payDays?: number[] | null;
  payWeekdays?: string[] | null;
  /** Econt's own spelling. */
  departamentNum?: number | null;
};

const WEEKDAY: Record<string, string> = { monday: "пн", tuesday: "вт", wednesday: "ср", thursday: "чт", friday: "пт", saturday: "сб", sunday: "нд" };

function payout(o: RawPayout, profileName: string): EcontPayout | null {
  const num = o.num?.trim();
  if (!num) return null;
  const raw = (o.method ?? "").toLowerCase();
  const method = raw === "bank" ? "bank" : raw === "office" ? "office" : raw === "door" || raw === "address" ? "address" : "other";
  const iban = (o.IBAN ?? "").replace(/\s+/g, "");
  const week = (o.payWeekdays ?? []).map((d) => WEEKDAY[String(d).toLowerCase()]).filter(Boolean);
  const dates = (o.payDays ?? []).filter((d) => d >= 1 && d <= 31);
  let text =
    method === "bank"
      ? `По банка${iban.length >= 8 ? ` — сметка …${iban.slice(-4)}` : ""}`
      : method === "office"
        ? `На каса в офис на Еконт${o.officeCode ? ` № ${o.officeCode}` : ""}`
        : method === "address"
          ? `На адрес${o.address?.city?.name ? ` — ${o.address.city.name}` : ""}`
          : "Друг начин";
  if (method === "bank" && week.length) text += week.length >= 5 ? ", всеки работен ден" : `, в ${week.join(", ")}`;
  else if (method === "bank" && dates.length) text += `, на ${dates.join(", ")} число`;
  if (o.moneyTransfer) text += " (пощенски паричен превод)";
  return { num, method, text: `${text} · № ${num}`, client: (o.client?.name ?? profileName).trim(), department: Number(o.departamentNum) > 0 };
}

/**
 * Every profile the configured login may send for. Doubles as the connection check: it fails on a wrong login.
 * A login often has several (the company and its authorised people), in no particular order.
 */
export async function econtProfiles(): Promise<EcontProfile[]> {
  type Raw = { client?: { id?: number; name?: string; clientNumber?: string | null; ein?: string | null; juridicalEntity?: boolean }; cdPayOptions?: RawPayout[] };
  const res = await call<{ profiles?: Raw[] }>("Profile/ProfileService.getClientProfiles", {});
  const list = (res.profiles ?? [])
    .filter((p) => p.client?.id)
    .map((p) => ({
      id: p.client!.id!,
      name: (p.client!.name ?? "—").trim(),
      clientNumber: p.client!.clientNumber?.trim() || null,
      ein: p.client!.ein?.trim() || null,
      company: Boolean(p.client!.juridicalEntity),
      codAgreements: (p.cdPayOptions ?? [])
        .map((o) => payout(o, (p.client!.name ?? "").trim()))
        .filter((o, i, all): o is EcontPayout => o !== null && all.findIndex((x) => x?.num === o.num) === i)
        // Bank first: that is what a shop wants.
        .sort((a, b) => Number(b.method === "bank") - Number(a.method === "bank")),
    }));
  if (list.length === 0) throw new EcontError("Входът в Еконт е успешен, но към потребителя няма клиентски профил.");
  return list;
}

// ---------------------------------------------------------------------------------------------- labels

export type EcontParty = {
  name: string;
  phone: string;
  /** The Econt client profile to send for (the shop's company), so the waybill goes under its contract. */
  clientId?: number | null;
  /** That client's number at Econt. Paying on account ("credit") is refused without it for most clients. */
  clientNumber?: string | null;
  /** The authorised person, required by Econt when the client is a company. */
  agentName?: string | null;
  /** Econt office or locker code; when empty the address below is used. */
  officeCode?: string | null;
  city?: string;
  address?: string;
};

export type RefusalPayer = "shop" | "customer" | "delivery";

export type EcontLabelInput = {
  sender: EcontParty;
  receiver: EcontParty;
  orderNumber: string;
  description: string;
  weight: number;
  packCount: number;
  /** Cash on delivery in euro; 0 for none. */
  cod: number;
  /** Who pays Econt: the shop (sender) or the customer when collecting (receiver). */
  payer: "sender" | "receiver";
  /** How the shop pays: cash at the office, or on account under its contract. */
  senderPayment: "cash" | "credit";
  /** The customer may open and check the parcel before paying. */
  inspectBeforePay: boolean;
  /** …and also try it out ("преглед и тест"). */
  testBeforePay?: boolean;
  /**
   * Who pays Econt when the customer refuses the parcel after looking at it: the shop (Econt's default), the
   * customer both ways, or the customer the way there and the shop the way back.
   */
  refusal?: RefusalPayer;
  sms: boolean;
  /** Econt's number of the shop's cash-on-delivery agreement (e.g. payout by bank), if it has one. */
  codTemplate?: string | null;
  /** The client that agreement is with; the sender is named so. */
  codClient?: string | null;
  /** The goods, for an agreement "по департамент"; their prices add up to the cash on delivery. */
  packingList?: { description: string; weight: number; price: number }[] | null;
  /** Ask Econt to send a courier to the sender's address, between these "HH:mm" times. */
  pickup?: { from: string; to: string } | null;
};

export type EcontLabelResult = {
  shipmentNumber: string | null;
  pdfUrl: string | null;
  /** Total price in euro, and how much of it each side owes. */
  price: number;
  senderDue: number;
  receiverDue: number;
  currency: string;
  expectedDelivery: Date | null;
  services: { description: string; price: number }[];
  /** In words, how the cash on delivery reaches the shop (set by lib/shipments.ts for a waybill with one). */
  payout?: string | null;
  /** How the shop pays this waybill, when it is the shop's to pay (set by lib/shipments.ts). */
  shopPays?: "cash" | "credit";
};

function party(p: EcontParty) {
  const client = { ...(p.clientId ? { id: p.clientId } : {}), ...(p.clientNumber ? { clientNumber: p.clientNumber } : {}), name: p.name.trim(), phones: [p.phone.trim()] };
  if (p.officeCode) return { client, officeCode: p.officeCode };
  return { client, address: { city: { country: { code3: "BGR" }, name: (p.city ?? "").trim() }, other: (p.address ?? "").trim() } };
}

type RawLabel = {
  shipmentNumber?: string | null;
  pdfURL?: string | null;
  totalPrice?: number;
  senderDueAmount?: number;
  receiverDueAmount?: number;
  currency?: string;
  expectedDeliveryDate?: number | null;
  services?: { description?: string; price?: number }[];
};

/**
 * One waybill. "calculate" only prices it, "validate" checks it, "create" makes the real waybill
 * (and, with `pickup`, books the courier).
 */
export async function econtLabel(input: EcontLabelInput, mode: "calculate" | "validate" | "create", timeoutMs?: number): Promise<EcontLabelResult> {
  const s = party(input.sender);
  const r = party(input.receiver);
  const agreement = input.cod > 0 && input.codTemplate ? input.codTemplate : null;
  const refusal = input.refusal ?? "shop";
  const label = {
    senderClient: agreement && input.codClient?.trim() ? { ...s.client, name: input.codClient.trim() } : s.client,
    ...(input.sender.clientId && input.sender.agentName?.trim()
      ? { senderAgent: { name: input.sender.agentName.trim(), phones: [input.sender.phone.trim()] } }
      : {}),
    ...(s.officeCode ? { senderOfficeCode: s.officeCode } : { senderAddress: s.address }),
    receiverClient: r.client,
    ...(r.officeCode ? { receiverOfficeCode: r.officeCode } : { receiverAddress: r.address }),
    packCount: input.packCount,
    shipmentType: "PACK",
    weight: input.weight,
    shipmentDescription: input.description.slice(0, 200),
    orderNumber: input.orderNumber,
    // Without a choice Econt refuses address deliveries that would fall on a weekend.
    holidayDeliveryDay: "workday",
    // A test includes the look inside.
    payAfterAccept: input.inspectBeforePay || Boolean(input.testBeforePay),
    ...(input.testBeforePay ? { payAfterTest: true } : {}),
    // Econt keeps the two payers only together with what happens to a refused parcel (tried on its test system).
    ...(refusal !== "shop"
      ? {
          instructions: [
            {
              type: "return",
              returnInstructionParams: {
                rejectAction: "return_to_sender",
                rejectOriginalParcelPaySide: "receiver",
                rejectReturnParcelPaySide: refusal === "customer" ? "receiver" : "sender",
              },
            },
          ],
        }
      : {}),
    ...(agreement && input.packingList?.length
      ? {
          packingListType: "digital",
          packingList: input.packingList.map((r, i) => ({ inventoryNum: String(i + 1), description: r.description, weight: r.weight, count: 1, price: r.price })),
        }
      : {}),
    ...(input.payer === "sender" ? { paymentSenderMethod: input.senderPayment } : { paymentReceiverMethod: "cash" }),
    services: {
      ...(input.cod > 0 ? { cdAmount: Math.round(input.cod * 100) / 100, cdType: "GET", cdCurrency: "EUR" } : {}),
      ...(agreement ? { cdPayOptionsTemplate: agreement } : {}),
      ...(input.sms ? { smsNotification: true } : {}),
    },
  };
  const res = await call<{ label?: RawLabel }>(
    "Shipments/LabelService.createLabel",
    {
      label,
      mode,
      ...(mode === "create" && input.pickup ? { requestCourierTimeFrom: input.pickup.from, requestCourierTimeTo: input.pickup.to } : {}),
    },
    timeoutMs,
  );
  const l = res.label ?? {};
  return {
    shipmentNumber: l.shipmentNumber || null,
    pdfUrl: l.pdfURL ? l.pdfURL.replace(/^http:\/\//, "https://") : null,
    price: l.totalPrice ?? 0,
    senderDue: l.senderDueAmount ?? 0,
    receiverDue: l.receiverDueAmount ?? 0,
    currency: l.currency ?? "EUR",
    expectedDelivery: l.expectedDeliveryDate ? new Date(l.expectedDeliveryDate) : null,
    services: (l.services ?? []).map((x) => ({ description: x.description ?? "", price: x.price ?? 0 })),
  };
}

/** Cancels waybills Econt has not accepted yet. Returns Econt's message for each one it refused. */
export async function deleteEcontLabels(numbers: string[]): Promise<Record<string, string>> {
  const res = await call<{ results?: { shipmentNum?: string; error?: EcontFault | null }[] }>("Shipments/LabelService.deleteLabels", { shipmentNumbers: numbers });
  const refused: Record<string, string> = {};
  for (const r of res.results ?? []) if (r.shipmentNum && r.error) refused[r.shipmentNum] = faultText(r.error) || "Еконт отказа изтриването.";
  return refused;
}

// -------------------------------------------------------------------------------------------- tracking

export type TrackingEvent = { time: string; text: string; place: string | null };

export type EcontShipmentStatus = {
  shipmentNumber: string;
  /** Econt's own short status, e.g. "Очаква предаване към Еконт", "Доставена". */
  status: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  /** Cash on delivery collected from the customer, and paid out to the shop. */
  codCollected: number;
  codPaid: number;
  returned: boolean;
  events: TrackingEvent[];
  error: string | null;
};

type RawStatus = {
  shipmentNumber?: string;
  shortDeliveryStatus?: string | null;
  sendTime?: number | string | null;
  deliveryTime?: number | string | null;
  cdCollectedAmount?: number;
  cdPaidAmount?: number;
  nextShipments?: { shipmentNumber?: string; reason?: string }[];
  trackingEvents?: { destinationType?: string; destinationDetails?: string; officeName?: string; cityName?: string; time?: number | string }[];
};

const toDate = (v: number | string | null | undefined) => (v == null || v === "" ? null : new Date(v));

/** Status and history of up to 100 shipments at a time. */
export async function econtStatuses(numbers: string[]): Promise<EcontShipmentStatus[]> {
  if (numbers.length === 0) return [];
  const res = await call<{ shipmentStatuses?: { status?: RawStatus | null; error?: EcontFault | null }[] }>(
    "Shipments/ShipmentService.getShipmentStatuses",
    { shipmentNumbers: numbers.slice(0, 100) },
  );
  return (res.shipmentStatuses ?? []).map((x, i) => {
    const s = x.status ?? {};
    const short = s.shortDeliveryStatus ?? null;
    return {
      shipmentNumber: s.shipmentNumber ?? numbers[i],
      status: short,
      sentAt: toDate(s.sendTime),
      deliveredAt: toDate(s.deliveryTime),
      codCollected: s.cdCollectedAmount ?? 0,
      codPaid: s.cdPaidAmount ?? 0,
      returned: Boolean(short && /върн|отказ/i.test(short)) || (s.nextShipments ?? []).some((n) => /return|връщ/i.test(n.reason ?? "")),
      events: (s.trackingEvents ?? [])
        .map((e) => ({
          time: toDate(e.time)?.toISOString() ?? "",
          text: (e.destinationDetails || e.destinationType || "").trim(),
          place: e.officeName || e.cityName || null,
        }))
        .filter((e) => e.time && e.text)
        .sort((a, b) => a.time.localeCompare(b.time)),
      error: x.error ? faultText(x.error) || "Неизвестна пратка." : null,
    };
  });
}

/** The tracking history as stored on an order (JSON in orders.tracking_events). */
export function parseEvents(json: string | null | undefined): TrackingEvent[] {
  if (!json) return [];
  try {
    const list = JSON.parse(json);
    return Array.isArray(list) ? list.filter((e) => e && typeof e.time === "string" && typeof e.text === "string") : [];
  } catch {
    return [];
  }
}

/** Econt's public tracking page for a shipment. */
export const econtTrackingUrl = (shipmentNumber: string) => `https://www.econt.com/services/track-shipment/${encodeURIComponent(shipmentNumber)}`;
